import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openLocationDatabase } from "../desktop/services/location-db.js";

function makeDatabase() {
  const databasePath = path.join(
    os.tmpdir(),
    `location-db-test-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`,
  );
  fs.rmSync(databasePath, { force: true });
  const db = new DatabaseSync(databasePath);
  db.exec(`
    DROP TABLE IF EXISTS location_values;
    DROP TABLE IF EXISTS cities;
    CREATE TABLE cities (id INTEGER PRIMARY KEY, name TEXT NOT NULL, province TEXT NOT NULL);
    CREATE TABLE location_values (id INTEGER PRIMARY KEY, city_id INTEGER NOT NULL, value TEXT NOT NULL, kind TEXT NOT NULL);
    INSERT INTO cities VALUES (1, 'SURABAYA', 'Jawa Timur');
    INSERT INTO cities VALUES (2, 'MALANG', 'Jawa Timur');
    INSERT INTO location_values VALUES (1, 1, '60111', 'postal_code');
    INSERT INTO location_values VALUES (2, 1, 'JALAN A', 'location');
    INSERT INTO location_values VALUES (3, 2, '60111', 'postal_code');
  `);
  db.close();
  return databasePath;
}

test("queries imported locations by city and postal code", () => {
  const db = openLocationDatabase("data/locations.sqlite");
  assert.ok(db.byCity("SURABAYA").length > 0);
  assert.equal(db.byPostal("60111")[0].kind, "postal_code");
  db.close();
});

test("prioritizes East Java cities and postal values", () => {
  const db = openLocationDatabase(makeDatabase());
  assert.deepEqual(db.listCities().map(({ name }) => name), ["MALANG", "SURABAYA"]);
  assert.equal(db.byCity("SURABAYA")[0].kind, "postal_code");
  db.close();
});

test("postal mode returns candidate cities, including unpaired postal values", () => {
  const db = openLocationDatabase(makeDatabase());
  assert.deepEqual(db.byPostal("60111").map(({ city, value, kind }) => ({ city, value, kind })), [
    { city: "MALANG", value: "60111", kind: "postal_code" },
    { city: "SURABAYA", value: "60111", kind: "postal_code" },
  ]);
  assert.deepEqual(db.byPostal("6011"), []);
  assert.deepEqual(db.byPostal("60111%"), []);
  db.close();
});

test("search treats LIKE wildcards as literal text", () => {
  const db = openLocationDatabase(makeDatabase());
  assert.deepEqual(db.search("%"), []);
  assert.deepEqual(db.search("JALAN%").map(({ value }) => value), []);
  db.close();
});

test("listLocations filters by city and search text with editable row ids", () => {
  const db = openLocationDatabase(makeDatabase());
  const all = db.listLocations();
  assert.equal(all.length, 3);
  assert.ok(all.every((row) => Number.isInteger(row.id) && row.id > 0));
  assert.ok(all.some((row) => row.id === 1 && row.cityId === 1 && row.city === "SURABAYA"));

  const cityRows = db.listLocations({ city: "surabaya" });
  assert.deepEqual(cityRows.map(({ value, kind }) => ({ value, kind })), [
    { value: "60111", kind: "postal_code" },
    { value: "JALAN A", kind: "location" },
  ]);

  const searchRows = db.listLocations({ query: "jalan" });
  assert.deepEqual(searchRows.map(({ value }) => value), ["JALAN A"]);
  assert.deepEqual(db.listLocations({ query: "%" }), []);
  assert.deepEqual(
    db.listLocations({ kind: "postal_code" }).map(({ value }) => value),
    ["60111", "60111"],
  );
  assert.throws(() => db.listLocations({ kind: "unknown" }), /jenis/i);
  db.close();
});

test("addLocation creates a new city when needed and rejects invalid or duplicate rows", () => {
  const db = openLocationDatabase(makeDatabase());
  const added = db.addLocation({
    city: "Sidoarjo",
    province: "Jawa Timur",
    value: "61234",
    kind: "postal_code",
  });
  assert.equal(added.city, "SIDOARJO");
  assert.equal(added.province, "Jawa Timur");
  assert.equal(added.value, "61234");
  assert.equal(added.kind, "postal_code");
  assert.ok(db.listCities().some(({ name }) => name === "SIDOARJO"));

  const existingCity = db.addLocation({
    city: "SURABAYA",
    province: "Provinsi Lain",
    value: "JALAN C",
    kind: "location",
  });
  assert.equal(existingCity.province, "Jawa Timur");
  assert.ok(
    db.listCities().some(({ name, province }) => name === "SURABAYA" && province === "Jawa Timur"),
  );

  assert.throws(
    () => db.addLocation({ city: "SURABAYA", value: "JALAN A", kind: "location" }),
    /sudah ada/i,
  );
  assert.throws(
    () => db.addLocation({ city: "BARU", value: "X", kind: "location" }),
    /provinsi/i,
  );
  assert.throws(
    () => db.addLocation({ city: "SURABAYA", value: "", kind: "location" }),
    /wajib diisi/i,
  );
  assert.throws(
    () => db.addLocation({ city: "SURABAYA", value: "X", kind: "unknown" }),
    /jenis/i,
  );
  db.close();
});

test("updateLocation edits a row and moves it to another city", () => {
  const db = openLocationDatabase(makeDatabase());
  const updated = db.updateLocation(2, {
    city: "Sidoarjo",
    province: "Jawa Timur",
    value: "JALAN B",
    kind: "location",
  });
  assert.equal(updated.id, 2);
  assert.equal(updated.city, "SIDOARJO");
  assert.equal(updated.value, "JALAN B");
  assert.deepEqual(db.byCity("SURABAYA").map(({ value }) => value), ["60111"]);
  assert.deepEqual(db.byCity("SIDOARJO").map(({ value }) => value), ["JALAN B"]);

  assert.throws(
    () => db.updateLocation(999, { city: "SURABAYA", value: "X", kind: "location" }),
    /tidak ditemukan/i,
  );
  assert.throws(
    () => db.updateLocation(2, { city: "SURABAYA", value: "60111", kind: "postal_code" }),
    /sudah ada/i,
  );
  db.close();
});

test("deleteLocation removes only the selected row", () => {
  const db = openLocationDatabase(makeDatabase());
  assert.deepEqual(db.deleteLocation(2), { id: 2, deleted: true });
  assert.deepEqual(db.byCity("SURABAYA").map(({ value }) => value), ["60111"]);
  assert.throws(() => db.deleteLocation(2), /tidak ditemukan/i);
  db.close();
});

test("database edits persist after reopening the file", () => {
  const databasePath = makeDatabase();
  let db = openLocationDatabase(databasePath);
  const added = db.addLocation({
    city: "SURABAYA",
    value: "JALAN BARU",
    kind: "location",
  });
  db.updateLocation(2, { city: "SURABAYA", value: "JALAN DIEDIT", kind: "location" });
  db.deleteLocation(3);
  db.close();

  db = openLocationDatabase(databasePath);
  const values = db.byCity("SURABAYA").map(({ value }) => value);
  assert.ok(values.includes(added.value));
  assert.ok(values.includes("JALAN DIEDIT"));
  assert.equal(values.includes("JALAN A"), false);
  assert.deepEqual(db.byCity("MALANG"), []);
  db.close();
});

test("remembered manual verification is stored, listed, updated, and cleared", () => {
  const databasePath = makeDatabase();
  let db = openLocationDatabase(databasePath);
  const target = { city: "surabaya", value: "60111", kind: "postal_code" };

  assert.equal(db.getVerifiedLabel(target), "");
  const saved = db.rememberVerifiedLabel(target, "Surabaya, East Java");
  assert.equal(saved.verifiedLabel, "Surabaya, East Java");
  assert.equal(db.getVerifiedLabel(target), "Surabaya, East Java");
  assert.equal(
    db.listLocations({ query: "60111" }).find((row) => row.city === "SURABAYA")
      .verifiedLabel,
    "Surabaya, East Java",
  );

  // The database remembers the exact city/value/kind combination only.
  assert.equal(
    db.getVerifiedLabel({ city: "MALANG", value: "60111", kind: "postal_code" }),
    "",
  );

  db.updateLocation(1, {
    city: "SURABAYA",
    value: "60111",
    kind: "postal_code",
    verifiedLabel: "Surabaya, Jawa Timur",
  });
  assert.equal(db.getVerifiedLabel(target), "Surabaya, Jawa Timur");
  db.updateLocation(1, {
    city: "SURABAYA",
    value: "60111",
    kind: "postal_code",
    verifiedLabel: "",
  });
  assert.equal(db.getVerifiedLabel(target), "");
  db.close();

  db = openLocationDatabase(databasePath);
  assert.equal(db.getVerifiedLabel(target), "");
  assert.throws(
    () => db.rememberVerifiedLabel({ city: "SURABAYA", value: "TIDAK ADA", kind: "location" }, "X"),
    /tidak ditemukan/i,
  );
  assert.throws(
    () => db.rememberVerifiedLabel(target, ""),
    /wajib diisi/i,
  );
  db.close();
});

test("city helpers add, rename, and remove cities with their locations", () => {
  const db = openLocationDatabase(makeDatabase());
  const city = db.addCity({ name: "Gresik", province: "Jawa Timur" });
  assert.equal(city.name, "GRESIK");
  assert.throws(
    () => db.addCity({ name: "surabaya", province: "Jawa Timur" }),
    /sudah ada/i,
  );
  const renamed = db.updateCity(city.id, { name: "Gresik Kota", province: "Jawa Timur" });
  assert.equal(renamed.name, "GRESIK KOTA");
  db.addLocation({ city: "GRESIK KOTA", value: "61111", kind: "postal_code" });
  const removed = db.deleteCity(city.id);
  assert.equal(removed.deleted, true);
  assert.ok(removed.deletedLocations >= 1);
  assert.equal(db.listCities().some(({ id }) => id === city.id), false);
  assert.throws(() => db.updateCity(999, { name: "X", province: "Y" }), /tidak ditemukan/i);
  db.close();
});
