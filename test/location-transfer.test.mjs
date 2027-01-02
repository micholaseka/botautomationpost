import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { LocationDatabase } from "../desktop/services/location-db.js";
import {
  importLocationsFromFile,
  parseCsvLocations,
  parseXlsxLocations,
  rowsToCsv,
  rowsToXlsx,
  writeLocationsExport,
} from "../desktop/services/location-transfer.js";

function makeDatabase() {
  const databasePath = path.join(
    os.tmpdir(),
    `location-transfer-test-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`,
  );
  fs.rmSync(databasePath, { force: true });
  const db = new DatabaseSync(databasePath);
  db.exec(`
    CREATE TABLE cities (id INTEGER PRIMARY KEY, name TEXT NOT NULL, province TEXT NOT NULL);
    CREATE TABLE location_values (id INTEGER PRIMARY KEY, city_id INTEGER NOT NULL, value TEXT NOT NULL, kind TEXT NOT NULL, verified_label TEXT);
    INSERT INTO cities VALUES (1, 'SURABAYA', 'Jawa Timur');
    INSERT INTO cities VALUES (2, 'MALANG', 'Jawa Timur');
    INSERT INTO location_values VALUES (1, 1, '60111', 'postal_code', 'Surabaya, Jawa Timur');
    INSERT INTO location_values VALUES (2, 1, 'JALAN A', 'location', NULL);
    INSERT INTO location_values VALUES (3, 2, '60111', 'postal_code', NULL);
  `);
  db.close();
  return databasePath;
}

test("CSV export/import roundtrip preserves city, province, kind, and verified label", () => {
  const db = new LocationDatabase(makeDatabase());
  const rows = db.exportRows();
  const csv = rowsToCsv(rows);
  const parsed = parseCsvLocations(csv);
  assert.equal(parsed.length, 3);
  assert.deepEqual(parsed[0], {
    city: "MALANG",
    province: "Jawa Timur",
    value: "60111",
    kind: "postal_code",
    verifiedLabel: "",
  });
  db.close();
});

test("XLSX export/import roundtrip preserves rows", () => {
  const db = new LocationDatabase(makeDatabase());
  const rows = db.exportRows();
  const parsed = parseXlsxLocations(rowsToXlsx(rows));
  assert.equal(parsed.length, rows.length);
  const surabaya = parsed.find((row) => row.value === "60111" && row.city === "SURABAYA");
  assert.equal(surabaya.verifiedLabel, "Surabaya, Jawa Timur");
  assert.equal(surabaya.kind, "postal_code");
  db.close();
});

test("legacy wide CSV format is still importable", () => {
  const csv = [
    "SURABAYA,,MALANG,,",
    "LOKASI,,LOKASI,,",
    "60111,,65111,,",
    "JALAN A,,JALAN B,,",
  ].join("\n");
  const rows = parseCsvLocations(csv);
  assert.deepEqual(
    rows.map(({ city, value, kind }) => ({ city, value, kind })),
    [
      { city: "SURABAYA", value: "60111", kind: "postal_code" },
      { city: "SURABAYA", value: "JALAN A", kind: "location" },
      { city: "MALANG", value: "65111", kind: "postal_code" },
      { city: "MALANG", value: "JALAN B", kind: "location" },
    ],
  );
});

test("import strips list numbering from city, value, and verified label", () => {
  const csv = [
    "Kota,Provinsi,Nilai,Jenis,Label Verifikasi",
    "1. SURABAYA,Jawa Timur,1. 60111,Kode Pos,2. Surabaya Kota",
    "2. MALANG,Jawa Timur,3. Jl. Mawar,Lokasi,4. Malang Kota",
  ].join("\n");
  const rows = parseCsvLocations(csv);
  assert.deepEqual(rows, [
    {
      city: "SURABAYA",
      province: "Jawa Timur",
      value: "60111",
      kind: "Kode Pos",
      verifiedLabel: "Surabaya Kota",
    },
    {
      city: "MALANG",
      province: "Jawa Timur",
      value: "Jl. Mawar",
      kind: "Lokasi",
      verifiedLabel: "Malang Kota",
    },
  ]);

  const db = new LocationDatabase(makeDatabase());
  const stats = db.importRows(rows, { replace: true });
  assert.equal(stats.citiesAdded, 2);
  assert.equal(stats.locationsAdded, 2);
  assert.deepEqual(db.listCities().map((city) => city.name), ["MALANG", "SURABAYA"]);
  const imported = db.listLocations({ limit: 10 }).find((row) => row.city === "SURABAYA");
  assert.equal(imported.value, "60111");
  assert.equal(imported.kind, "postal_code");
  assert.equal(imported.verifiedLabel, "Surabaya Kota");
  db.close();
});

test("DB export and import reads a valid SQLite location database", () => {
  const sourcePath = makeDatabase();
  const db = new LocationDatabase(sourcePath);
  const exportPath = `${sourcePath}.export.db`;
  const result = writeLocationsExport(db, "db", exportPath);
  assert.equal(result.rows, 3);
  const rows = importLocationsFromFile(exportPath);
  assert.equal(rows.length, 3);
  db.close();
  fs.rmSync(sourcePath, { force: true });
  fs.rmSync(exportPath, { force: true });
});

test("importRows merges and replaces data with stats", () => {
  const db = new LocationDatabase(makeDatabase());
  const merge = db.importRows(
    [
      { city: "SURABAYA", province: "Jawa Timur", value: "60112", kind: "postal_code" },
      { city: "KEDIRI", province: "Jawa Timur", value: "64111", kind: "postal_code" },
      { city: "SURABAYA", province: "Jawa Timur", value: "JALAN A", kind: "location" },
    ],
    { replace: false },
  );
  assert.equal(merge.citiesAdded, 1);
  assert.equal(merge.locationsAdded, 2);
  assert.equal(merge.skipped, 1);
  assert.ok(db.listCities().some((city) => city.name === "KEDIRI"));

  const replace = db.importRows(
    [{ city: "BLITAR", province: "Jawa Timur", value: "66111", kind: "postal_code" }],
    { replace: true },
  );
  assert.equal(replace.citiesAdded, 1);
  assert.equal(replace.locationsAdded, 1);
  assert.deepEqual(db.listCities().map((city) => city.name), ["BLITAR"]);
  assert.equal(db.listLocations().length, 1);
  db.close();
});
