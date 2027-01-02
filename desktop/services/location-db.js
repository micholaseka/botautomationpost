import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { stripListNumbering } from "./listing-utils.js";

function escapeLike(value) {
  return value.replace(/[\\%_]/g, "\\$&");
}

function normalizeLocationId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error("ID lokasi tidak valid.");
  }
  return id;
}

function normalizeCityName(value) {
  return String(value ?? "").trim().toUpperCase();
}

function normalizeLocationInput(input = {}) {
  const city = normalizeCityName(input?.city);
  const province = String(input?.province ?? "").trim();
  const value = String(input?.value ?? "").trim();
  const kind = String(input?.kind ?? "location").trim();
  const verifiedLabel = String(input?.verifiedLabel ?? "").trim();
  if (!city) throw new Error("Nama kota wajib diisi.");
  if (!value) throw new Error("Nilai lokasi wajib diisi.");
  if (kind !== "postal_code" && kind !== "location") {
    throw new Error("Jenis lokasi harus location atau postal_code.");
  }
  return { city, province, value, kind, verifiedLabel };
}

function normalizeTransferKind(rawKind, value) {
  const raw = String(rawKind ?? "").trim().toLowerCase();
  if (!raw) {
    return /^\d{5}$/.test(value) ? "postal_code" : "location";
  }
  if (["postal_code", "postal", "postal code", "kode pos", "kodepos"].includes(raw)) {
    return "postal_code";
  }
  if (["location", "lokasi", "alamat"].includes(raw)) {
    return "location";
  }
  throw new Error(`Jenis lokasi tidak dikenal: "${rawKind}".`);
}

function normalizeTransferRow(input = {}) {
  const city = normalizeCityName(stripListNumbering(input.city));
  const value = stripListNumbering(input.value);
  if (!city && !value) return null;
  if (!city) throw new Error(`Kota wajib diisi untuk lokasi "${value}".`);
  return {
    city,
    province: stripListNumbering(input.province),
    value,
    kind: value ? normalizeTransferKind(input.kind, value) : "",
    verifiedLabel: stripListNumbering(input.verifiedLabel),
  };
}

export class LocationDatabase {
  constructor(databasePath) {
    this.databasePath = databasePath;
    // The database is user-editable through the UI, so it must be opened
    // read-write.
    this.db = new DatabaseSync(databasePath);
    this.ensureVerifiedLabelColumn();
  }

  ensureVerifiedLabelColumn() {
    const columns = this.db.prepare("PRAGMA table_info(location_values)").all();
    if (!columns.some((column) => column.name === "verified_label")) {
      this.db.exec("ALTER TABLE location_values ADD COLUMN verified_label TEXT");
    }
  }

  withTransaction(callback) {
    this.db.exec("BEGIN");
    try {
      const result = callback();
      this.db.exec("COMMIT");
      return result;
    } catch (err) {
      try {
        this.db.exec("ROLLBACK");
      } catch {
        /* Transaction may already be aborted. */
      }
      throw err;
    }
  }

  findCity(name) {
    return this.db
      .prepare("SELECT id, name, province FROM cities WHERE name = ? COLLATE NOCASE")
      .get(String(name ?? "").trim());
  }

  ensureCity(city, province) {
    const existing = this.findCity(city);
    if (existing) {
      return { id: existing.id, name: existing.name, province: existing.province };
    }
    if (!province) {
      throw new Error("Provinsi wajib diisi untuk kota baru.");
    }
    const result = this.db
      .prepare("INSERT INTO cities(name, province) VALUES (?, ?)")
      .run(city, province);
    return { id: Number(result.lastInsertRowid), name: city, province };
  }

  listCities() {
    return this.db.prepare(`
      SELECT c.id, c.name, c.province, COUNT(v.id) AS valueCount
      FROM cities c
      LEFT JOIN location_values v ON v.city_id = c.id
      GROUP BY c.id, c.name, c.province
      ORDER BY CASE
        WHEN lower(c.province) IN ('jawa timur', 'east java') THEN 0
        ELSE 1
      END, c.name
    `).all();
  }

  listLocations({ city = "", query = "", kind = "", limit = 500 } = {}) {
    const safeLimit = Math.min(5000, Math.max(1, Number(limit) || 500));
    const clauses = [];
    const params = [];
    const cityValue = String(city ?? "").trim();
    if (cityValue) {
      clauses.push("c.name = ? COLLATE NOCASE");
      params.push(cityValue);
    }
    const kindValue = String(kind ?? "").trim();
    if (kindValue) {
      if (kindValue !== "postal_code" && kindValue !== "location") {
        throw new Error("Jenis lokasi harus location atau postal_code.");
      }
      clauses.push("v.kind = ?");
      params.push(kindValue);
    }
    const queryValue = String(query ?? "").trim();
    if (queryValue) {
      const pattern = `%${escapeLike(queryValue)}%`;
      clauses.push(
        "(v.value LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\' OR c.province LIKE ? ESCAPE '\\')",
      );
      params.push(pattern, pattern, pattern);
    }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    return this.db.prepare(`
      SELECT v.id AS id, c.id AS cityId, c.name AS city,
             c.province AS province, v.value AS value, v.kind AS kind,
             v.verified_label AS verifiedLabel
      FROM location_values v
      JOIN cities c ON c.id = v.city_id
      ${where}
      ORDER BY c.name COLLATE NOCASE,
        CASE WHEN v.kind = 'postal_code' THEN 0 ELSE 1 END,
        v.value COLLATE NOCASE
      LIMIT ?
    `).all(...params, safeLimit);
  }

  addLocation(input = {}) {
    const data = normalizeLocationInput(input);
    const duplicate = this.db.prepare(`
      SELECT v.id
      FROM location_values v JOIN cities c ON c.id = v.city_id
      WHERE c.name = ? COLLATE NOCASE AND v.value = ? AND v.kind = ?
    `).get(data.city, data.value, data.kind);
    if (duplicate) {
      throw new Error(`Lokasi "${data.value}" sudah ada untuk kota ${data.city}.`);
    }
    return this.withTransaction(() => {
      const city = this.ensureCity(data.city, data.province);
      const result = this.db
        .prepare(
          "INSERT INTO location_values(city_id, value, kind, verified_label) VALUES (?, ?, ?, ?)",
        )
        .run(city.id, data.value, data.kind, data.verifiedLabel || null);
      return {
        id: Number(result.lastInsertRowid),
        cityId: city.id,
        city: city.name,
        province: city.province,
        value: data.value,
        kind: data.kind,
        verifiedLabel: data.verifiedLabel,
      };
    });
  }

  updateLocation(id, input = {}) {
    const locationId = normalizeLocationId(id);
    const current = this.db.prepare(`
      SELECT v.id, v.value, v.kind, v.verified_label AS verifiedLabel,
             c.id AS cityId, c.name AS city, c.province AS province
      FROM location_values v JOIN cities c ON c.id = v.city_id
      WHERE v.id = ?
    `).get(locationId);
    if (!current) throw new Error("Data lokasi tidak ditemukan.");

    const data = normalizeLocationInput(input);
    const verifiedLabel = Object.prototype.hasOwnProperty.call(
      input,
      "verifiedLabel",
    )
      ? data.verifiedLabel
      : current.verifiedLabel || "";
    const duplicate = this.db.prepare(`
      SELECT v.id
      FROM location_values v JOIN cities c ON c.id = v.city_id
      WHERE c.name = ? COLLATE NOCASE AND v.value = ? AND v.kind = ? AND v.id <> ?
    `).get(data.city, data.value, data.kind, locationId);
    if (duplicate) {
      throw new Error(`Lokasi "${data.value}" sudah ada untuk kota ${data.city}.`);
    }
    return this.withTransaction(() => {
      const city = this.ensureCity(data.city, data.province);
      this.db
        .prepare(
          "UPDATE location_values SET city_id = ?, value = ?, kind = ?, verified_label = ? WHERE id = ?",
        )
        .run(city.id, data.value, data.kind, verifiedLabel || null, locationId);
      return {
        id: locationId,
        cityId: city.id,
        city: city.name,
        province: city.province,
        value: data.value,
        kind: data.kind,
        verifiedLabel,
      };
    });
  }

  deleteLocation(id) {
    const locationId = normalizeLocationId(id);
    const result = this.db
      .prepare("DELETE FROM location_values WHERE id = ?")
      .run(locationId);
    if (Number(result.changes) === 0) {
      throw new Error("Data lokasi tidak ditemukan.");
    }
    return { id: locationId, deleted: true };
  }

  addCity(input = {}) {
    const name = normalizeCityName(input?.name);
    const province = String(input?.province ?? "").trim();
    if (!name) throw new Error("Nama kota wajib diisi.");
    if (!province) throw new Error("Provinsi wajib diisi.");
    if (this.findCity(name)) {
      throw new Error("Kota tersebut sudah ada di database.");
    }
    const result = this.db
      .prepare("INSERT INTO cities(name, province) VALUES (?, ?)")
      .run(name, province);
    return {
      id: Number(result.lastInsertRowid),
      name,
      province,
      valueCount: 0,
    };
  }

  updateCity(id, input = {}) {
    const cityId = normalizeLocationId(id);
    const current = this.db
      .prepare("SELECT id, name, province FROM cities WHERE id = ?")
      .get(cityId);
    if (!current) throw new Error("Kota tidak ditemukan.");
    const name = normalizeCityName(input?.name ?? current.name);
    const province = String(input?.province ?? current.province).trim();
    if (!name) throw new Error("Nama kota wajib diisi.");
    if (!province) throw new Error("Provinsi wajib diisi.");
    const duplicate = this.db
      .prepare(
        "SELECT id FROM cities WHERE name = ? COLLATE NOCASE AND id <> ?",
      )
      .get(name, cityId);
    if (duplicate) throw new Error("Kota tersebut sudah ada di database.");
    this.db
      .prepare("UPDATE cities SET name = ?, province = ? WHERE id = ?")
      .run(name, province, cityId);
    const valueCount = this.db
      .prepare("SELECT COUNT(*) AS count FROM location_values WHERE city_id = ?")
      .get(cityId).count;
    return { id: cityId, name, province, valueCount };
  }

  deleteCity(id) {
    const cityId = normalizeLocationId(id);
    const current = this.db
      .prepare("SELECT id FROM cities WHERE id = ?")
      .get(cityId);
    if (!current) throw new Error("Kota tidak ditemukan.");
    return this.withTransaction(() => {
      const valuesResult = this.db
        .prepare("DELETE FROM location_values WHERE city_id = ?")
        .run(cityId);
      this.db.prepare("DELETE FROM cities WHERE id = ?").run(cityId);
      return {
        id: cityId,
        deleted: true,
        deletedLocations: Number(valuesResult.changes),
      };
    });
  }

  byCity(city, limit = 100) {
    const safeLimit = Math.min(1000, Math.max(1, Number(limit) || 100));
    return this.db.prepare(`
      SELECT c.name AS city, c.province, v.value, v.kind,
             v.verified_label AS verifiedLabel
      FROM location_values v JOIN cities c ON c.id = v.city_id
      WHERE c.name = ? COLLATE NOCASE
      ORDER BY CASE WHEN v.kind = 'postal_code' THEN 0 ELSE 1 END, v.value LIMIT ?
    `).all(String(city).trim(), safeLimit);
  }

  // Postal mode returns candidate cities only. It cannot prove a postal-label pair.
  byPostal(postal, limit = 100) {
    const safeLimit = Math.min(1000, Math.max(1, Number(limit) || 100));
    const value = String(postal).trim();
    if (!/^\d{5}$/.test(value)) return [];
    return this.db.prepare(`
      SELECT c.name AS city, c.province, v.value, v.kind,
             v.verified_label AS verifiedLabel
      FROM location_values v JOIN cities c ON c.id = v.city_id
      WHERE v.value = ? AND v.kind = 'postal_code'
      ORDER BY c.name LIMIT ?
    `).all(value, safeLimit);
  }

  search(query = "", limit = 50) {
    const value = String(query).trim();
    const safeLimit = Math.min(100, Math.max(1, Number(limit) || 50));
    if (!value) return [];
    const pattern = `%${escapeLike(value)}%`;
    return this.db.prepare(`
      SELECT c.name AS city, c.province, v.value, v.kind,
             v.verified_label AS verifiedLabel
      FROM location_values v
      JOIN cities c ON c.id = v.city_id
      WHERE c.name LIKE ? ESCAPE '\\' OR v.value LIKE ? ESCAPE '\\'
      ORDER BY c.name, v.kind, v.value
      LIMIT ?
    `).all(pattern, pattern, safeLimit);
  }

  getVerifiedLabel(target = {}) {
    const city = normalizeCityName(target?.city);
    const value = String(target?.value ?? "").trim();
    const kind = target?.kind === "postal_code" ? "postal_code" : "location";
    if (!city || !value) return "";
    const row = this.db.prepare(`
      SELECT v.verified_label AS verifiedLabel
      FROM location_values v JOIN cities c ON c.id = v.city_id
      WHERE c.name = ? COLLATE NOCASE AND v.value = ? COLLATE NOCASE AND v.kind = ?
    `).get(city, value, kind);
    return String(row?.verifiedLabel ?? "").trim();
  }

  rememberVerifiedLabel(target = {}, label) {
    const city = normalizeCityName(target?.city);
    const value = String(target?.value ?? "").trim();
    const kind = target?.kind === "postal_code" ? "postal_code" : "location";
    const verifiedLabel = String(label ?? "").trim();
    if (!city) throw new Error("Kota target wajib diisi untuk menyimpan verifikasi.");
    if (!value) throw new Error("Nilai lokasi target wajib diisi untuk menyimpan verifikasi.");
    if (!verifiedLabel) throw new Error("Label verifikasi lokasi wajib diisi.");
    const row = this.db.prepare(`
      SELECT v.id
      FROM location_values v JOIN cities c ON c.id = v.city_id
      WHERE c.name = ? COLLATE NOCASE AND v.value = ? COLLATE NOCASE AND v.kind = ?
    `).get(city, value, kind);
    if (!row) throw new Error("Data lokasi target tidak ditemukan di database.");
    this.db
      .prepare("UPDATE location_values SET verified_label = ? WHERE id = ?")
      .run(verifiedLabel, row.id);
    return { id: row.id, city, value, kind, verifiedLabel };
  }

  exportRows() {
    return this.db.prepare(`
      SELECT c.name AS city, c.province AS province, v.value AS value,
             v.kind AS kind, COALESCE(v.verified_label, '') AS verifiedLabel
      FROM cities c
      LEFT JOIN location_values v ON v.city_id = c.id
      ORDER BY c.name COLLATE NOCASE,
        CASE WHEN v.kind = 'postal_code' THEN 0 ELSE 1 END,
        v.value COLLATE NOCASE
    `).all().map((row) => ({
      city: row.city,
      province: row.province,
      value: row.value ?? "",
      kind: row.kind ?? "",
      verifiedLabel: row.verifiedLabel ?? "",
    }));
  }

  importRows(rows = [], { replace = false } = {}) {
    const stats = {
      citiesAdded: 0,
      locationsAdded: 0,
      locationsUpdated: 0,
      skipped: 0,
    };
    return this.withTransaction(() => {
      if (replace) {
        this.db.exec("DELETE FROM location_values");
        this.db.exec("DELETE FROM cities");
      }
      for (const raw of rows) {
        const row = normalizeTransferRow(raw);
        if (!row) {
          stats.skipped++;
          continue;
        }
        let city = this.findCity(row.city);
        if (!city) {
          if (!row.province) {
            throw new Error(
              `Provinsi wajib diisi untuk kota baru ${row.city}.`,
            );
          }
          city = this.ensureCity(row.city, row.province);
          stats.citiesAdded++;
        } else if (
          row.province &&
          city.province &&
          row.province.toLowerCase() !== city.province.toLowerCase()
        ) {
          this.db
            .prepare("UPDATE cities SET province = ? WHERE id = ?")
            .run(row.province, city.id);
          city.province = row.province;
        }
        if (!row.value) continue;
        const existing = this.db.prepare(`
          SELECT v.id, v.verified_label AS verifiedLabel
          FROM location_values v
          WHERE v.city_id = ? AND v.value = ? COLLATE NOCASE AND v.kind = ?
        `).get(city.id, row.value, row.kind);
        if (existing) {
          const nextLabel = row.verifiedLabel || existing.verifiedLabel || "";
          if (nextLabel !== (existing.verifiedLabel || "")) {
            this.db
              .prepare("UPDATE location_values SET verified_label = ? WHERE id = ?")
              .run(nextLabel || null, existing.id);
            stats.locationsUpdated++;
          } else {
            stats.skipped++;
          }
          continue;
        }
        this.db
          .prepare(
            "INSERT INTO location_values(city_id, value, kind, verified_label) VALUES (?, ?, ?, ?)",
          )
          .run(city.id, row.value, row.kind, row.verifiedLabel || null);
        stats.locationsAdded++;
      }
      return stats;
    });
  }

  vacuumInto(destinationPath) {
    const escaped = String(destinationPath).replace(/'/g, "''");
    fs.rmSync(destinationPath, { force: true });
    this.db.exec(`VACUUM INTO '${escaped}'`);
  }

  close() {
    this.db.close();
  }
}

export function openLocationDatabase(databasePath) {
  if (!fs.existsSync(databasePath)) {
    throw new Error(`Location database tidak ditemukan: ${path.basename(databasePath)}`);
  }
  return new LocationDatabase(databasePath);
}
