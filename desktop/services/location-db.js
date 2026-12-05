import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

function escapeLike(value) {
  return value.replace(/[\\%_]/g, "\\$&");
}

export class LocationDatabase {
  constructor(databasePath) {
    this.databasePath = databasePath;
    this.db = new DatabaseSync(databasePath, { readOnly: true });
  }

  listCities() {
    return this.db.prepare(`
      SELECT name, province
      FROM cities
      ORDER BY CASE
        WHEN lower(province) IN ('jawa timur', 'east java') THEN 0
        ELSE 1
      END, name
    `).all();
  }

  byCity(city, limit = 100) {
    const safeLimit = Math.min(1000, Math.max(1, Number(limit) || 100));
    return this.db.prepare(`
      SELECT c.name AS city, c.province, v.value, v.kind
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
      SELECT c.name AS city, c.province, v.value, v.kind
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
      SELECT c.name AS city, c.province, v.value, v.kind
      FROM location_values v
      JOIN cities c ON c.id = v.city_id
      WHERE c.name LIKE ? ESCAPE '\\' OR v.value LIKE ? ESCAPE '\\'
      ORDER BY c.name, v.kind, v.value
      LIMIT ?
    `).all(pattern, pattern, safeLimit);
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
