import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const root = path.resolve(import.meta.dirname, "..");
const csvPath = process.argv[2] || path.join(root, "AKUN BARU STRATEGI BARU(kota).csv");
const outputPath = process.argv[3] || path.join(root, "data", "locations.sqlite");

function parseCsvLine(line) {
  const fields = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      fields.push(field.trim());
      field = "";
    } else {
      field += char;
    }
  }
  fields.push(field.trim());
  return fields;
}

function importCsv(csv) {
  const rows = csv.replace(/^\uFEFF/, "").split(/\r?\n/).map(parseCsvLine);
  const headers = rows[0] || [];
  const cities = headers.filter((value, index) => index % 2 === 0 && value);
  const records = [];
  for (let column = 0; column < headers.length; column += 2) {
    const city = headers[column]?.trim();
    if (!city) continue;
    for (const row of rows.slice(2)) {
      const value = row[column]?.trim();
      if (!value || value.toUpperCase() === "LOKASI") continue;
      records.push({
        city: city.toUpperCase(),
        value,
        // Postal values are candidate-only data. They do not prove a postal-label pair.
        type: /^\d{5}$/.test(value) ? "postal_code" : "location",
      });
    }
  }
  return { cities, records };
}

const { cities, records } = importCsv(fs.readFileSync(csvPath, "utf8"));
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
const tempPath = `${outputPath}.tmp`;
try { fs.rmSync(tempPath, { force: true }); } catch {}
const db = new DatabaseSync(tempPath);
db.exec(`
  CREATE TABLE cities (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, province TEXT NOT NULL);
  CREATE TABLE location_values (
    id INTEGER PRIMARY KEY,
    city_id INTEGER NOT NULL REFERENCES cities(id),
    value TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('postal_code', 'location')),
    verified_label TEXT,
    UNIQUE(city_id, value, kind)
  );
  CREATE INDEX location_values_city_idx ON location_values(city_id);
  CREATE INDEX location_values_value_idx ON location_values(value);
`);
const cityInsert = db.prepare("INSERT INTO cities(name, province) VALUES (?, 'Jawa Timur')");
const valueInsert = db.prepare("INSERT OR IGNORE INTO location_values(city_id, value, kind) VALUES (?, ?, ?)");
const cityIds = new Map();
db.exec("BEGIN");
try {
  for (const city of cities) cityIds.set(city, Number(cityInsert.run(city).lastInsertRowid));
  for (const record of records) valueInsert.run(cityIds.get(record.city), record.value, record.type);
  db.exec("COMMIT");
} catch (error) {
  db.exec("ROLLBACK");
  throw error;
}
db.close();
fs.renameSync(tempPath, outputPath);
console.log(`Imported ${cities.length} cities and ${records.length} values into ${outputPath}`);
