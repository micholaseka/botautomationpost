import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import XLSX from "xlsx";
import { stripListNumbering } from "./listing-utils.js";

export const EXPORT_HEADERS = [
  "Kota",
  "Provinsi",
  "Nilai",
  "Jenis",
  "Label Verifikasi",
];

function kindToLabel(kind) {
  return kind === "postal_code" ? "postal_code" : "location";
}

export function rowsToMatrix(rows = []) {
  const matrix = [EXPORT_HEADERS];
  for (const row of rows) {
    if (!row?.city) continue;
    matrix.push([
      row.city,
      row.province ?? "",
      row.value ?? "",
      kindToLabel(row.kind),
      row.verifiedLabel ?? "",
    ]);
  }
  return matrix;
}

function csvEscape(value) {
  const text = String(value ?? "");
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function rowsToCsv(rows = []) {
  const lines = rowsToMatrix(rows).map((line) => line.map(csvEscape).join(","));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function rowsToXlsx(rows = []) {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet(rowsToMatrix(rows));
  sheet["!cols"] = [
    { wch: 22 },
    { wch: 22 },
    { wch: 32 },
    { wch: 14 },
    { wch: 32 },
  ];
  XLSX.utils.book_append_sheet(workbook, sheet, "Lokasi");
  return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
}

export function parseCsvMatrix(text) {
  const source = String(text ?? "").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function normalizeHeader(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, " ");
}

const HEADER_ALIASES = {
  city: ["kota", "city", "nama kota"],
  province: ["provinsi", "province"],
  value: ["nilai", "value", "nilai lokasi", "lokasi", "kode pos"],
  kind: ["jenis", "kind", "tipe", "type"],
  verifiedLabel: [
    "label verifikasi",
    "label",
    "verifikasi",
    "verified label",
    "verifiedlabel",
  ],
};

function mapHeaderIndex(headerRow) {
  const map = {};
  headerRow.forEach((cell, index) => {
    const header = normalizeHeader(cell);
    if (!header) return;
    for (const [key, aliases] of Object.entries(HEADER_ALIASES)) {
      if (aliases.includes(header) && map[key] === undefined) {
        map[key] = index;
      }
    }
  });
  return map;
}

function rowsFromLegacyMatrix(matrix) {
  const headers = matrix[0] || [];
  const records = [];
  for (let column = 0; column < headers.length; column += 2) {
    const city = stripListNumbering(headers[column]);
    if (!city) continue;
    for (const row of matrix.slice(2)) {
      const value = stripListNumbering(row[column]);
      if (!value || value.toUpperCase() === "LOKASI") continue;
      records.push({
        city: city.toUpperCase(),
        province: "Jawa Timur",
        value,
        kind: /^\d{5}$/.test(value) ? "postal_code" : "location",
        verifiedLabel: "",
      });
    }
  }
  return records;
}

export function rowsFromMatrix(matrix = []) {
  const cleanMatrix = matrix.filter((row) =>
    Array.isArray(row) && row.some((cell) => String(cell ?? "").trim() !== ""),
  );
  if (!cleanMatrix.length) {
    throw new Error("File impor kosong atau tidak berisi data.");
  }
  const headerMap = mapHeaderIndex(cleanMatrix[0]);
  if (headerMap.value !== undefined && (headerMap.city !== undefined || headerMap.province !== undefined)) {
    const records = [];
    for (const row of cleanMatrix.slice(1)) {
      const get = (key) =>
        headerMap[key] === undefined ? "" : String(row[headerMap[key]] ?? "").trim();
      const record = {
        city: stripListNumbering(get("city")),
        province: stripListNumbering(get("province")),
        value: stripListNumbering(get("value")),
        kind: get("kind"),
        verifiedLabel: stripListNumbering(get("verifiedLabel")),
      };
      if (!record.city && !record.value) continue;
      records.push(record);
    }
    return records;
  }
  const legacy = rowsFromLegacyMatrix(cleanMatrix);
  if (!legacy.length) {
    throw new Error(
      "Format tabel tidak dikenali. Gunakan kolom Kota, Provinsi, Nilai, Jenis, Label Verifikasi.",
    );
  }
  return legacy;
}

export function parseCsvLocations(text) {
  return rowsFromMatrix(parseCsvMatrix(text));
}

export function parseXlsxLocations(buffer) {
  const workbook = XLSX.read(buffer, { type: "buffer", cellDates: false });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) throw new Error("Workbook tidak memiliki sheet.");
  const sheet = workbook.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: "",
    raw: false,
  });
  return rowsFromMatrix(matrix);
}

export function readDbLocations(filePath) {
  let db;
  try {
    db = new DatabaseSync(filePath, { readOnly: true });
  } catch (err) {
    throw new Error(
      `File database tidak dapat dibuka: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  try {
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((row) => row.name);
    if (!tables.includes("cities") || !tables.includes("location_values")) {
      throw new Error("File SQLite bukan database lokasi (tabel cities/location_values tidak ada).");
    }
    const columns = db
      .prepare("PRAGMA table_info(location_values)")
      .all()
      .map((column) => column.name);
    const verifiedColumn = columns.includes("verified_label")
      ? "v.verified_label"
      : "''";
    return db
      .prepare(
        `SELECT c.name AS city, c.province AS province, v.value AS value,
                v.kind AS kind, COALESCE(${verifiedColumn}, '') AS verifiedLabel
         FROM cities c
         LEFT JOIN location_values v ON v.city_id = c.id`,
      )
      .all()
      .map((row) => ({
        city: stripListNumbering(row.city),
        province: stripListNumbering(row.province),
        value: stripListNumbering(row.value ?? ""),
        kind: row.kind ?? "",
        verifiedLabel: stripListNumbering(row.verifiedLabel ?? ""),
      }));
  } finally {
    db.close();
  }
}

export function importLocationsFromFile(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  if (extension === ".db" || extension === ".sqlite" || extension === ".sqlite3") {
    return readDbLocations(filePath);
  }
  if (extension === ".xlsx" || extension === ".xls") {
    return parseXlsxLocations(fs.readFileSync(filePath));
  }
  if (extension === ".csv" || extension === ".txt") {
    return parseCsvLocations(fs.readFileSync(filePath, "utf8"));
  }
  throw new Error(`Format file tidak didukung: ${extension || "(tanpa ekstensi)"}.`);
}

export function writeLocationsExport(database, format, filePath) {
  const normalized = String(format ?? "").toLowerCase();
  const rows = database.exportRows();
  if (normalized === "csv") {
    fs.writeFileSync(filePath, rowsToCsv(rows), "utf8");
  } else if (normalized === "xlsx") {
    fs.writeFileSync(filePath, rowsToXlsx(rows));
  } else if (normalized === "db") {
    database.vacuumInto(filePath);
  } else {
    throw new Error(`Format ekspor tidak didukung: ${format}.`);
  }
  return {
    path: filePath,
    rows: rows.filter((row) => row.value).length,
    cities: new Set(rows.map((row) => row.city)).size,
  };
}
