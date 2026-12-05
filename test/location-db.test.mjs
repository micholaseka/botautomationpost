import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openLocationDatabase } from "../desktop/services/location-db.js";

function makeDatabase() {
  const databasePath = path.join(os.tmpdir(), `location-db-test-${process.pid}.sqlite`);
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
