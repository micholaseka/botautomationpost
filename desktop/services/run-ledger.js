import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const ITEM_STATUSES = new Set([
  "QUEUED",
  "FILLING",
  "LOCATING",
  "PUBLISHING",
  "PUBLISHED",
  "SKIPPED",
  "FAILED",
  "UNCONFIRMED"
]);

const RUN_STATUSES = new Set(["RUNNING", "COMPLETED", "CANCELLED", "FAILED", "PAUSED"]);

const COUNT_STATUSES = [
  "PUBLISHED",
  "SKIPPED",
  "FAILED",
  "UNCONFIRMED",
  "QUEUED",
  "FILLING",
  "LOCATING",
  "PUBLISHING"
];

const RESUMABLE_STATUSES = ["QUEUED", "FILLING", "LOCATING"];

export const SUMMARY_STATUSES = ["PUBLISHED", "SKIPPED", "FAILED", "UNCONFIRMED"];

// Explicit camelCase -> column map. Unknown keys are rejected, never interpolated.
const ITEM_PATCH_COLUMNS = {
  status: "status",
  attempts: "attempts",
  selectedTier: "selected_tier",
  selectedLabel: "selected_label",
  errorCode: "error_code",
  message: "message",
  startedAt: "started_at",
  finishedAt: "finished_at"
};

const CSV_HEADER = [
  "id",
  "position",
  "city",
  "target_value",
  "target_kind",
  "status",
  "attempts",
  "selected_tier",
  "selected_label",
  "error_code",
  "message",
  "started_at",
  "finished_at"
].join(",");

function assertItemStatus(status) {
  if (!ITEM_STATUSES.has(status)) {
    throw new Error(`Status item tidak dikenal: ${status}`);
  }
}

function assertRunStatus(status) {
  if (!RUN_STATUSES.has(status)) {
    throw new Error(`Status run tidak dikenal: ${status}`);
  }
}

function textOrNull(value) {
  if (value === undefined || value === null || value === "") return null;
  return String(value);
}

function csvValue(value) {
  if (value === undefined || value === null) return "";
  return String(value);
}

function csvEscape(value) {
  const text = csvValue(value);
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export class RunLedger {
  constructor(databasePath) {
    this.databasePath = databasePath;
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
    this.db = new DatabaseSync(databasePath);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS runs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        started_at TEXT NOT NULL,
        finished_at TEXT,
        status TEXT NOT NULL DEFAULT 'RUNNING',
        total_planned INTEGER NOT NULL DEFAULT 0,
        listing_title TEXT,
        listing_price TEXT,
        listing_category TEXT,
        listing_summary TEXT
      );
      CREATE TABLE IF NOT EXISTS run_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        run_id INTEGER NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        target_value TEXT NOT NULL,
        target_kind TEXT NOT NULL,
        city TEXT,
        status TEXT NOT NULL DEFAULT 'QUEUED',
        attempts INTEGER NOT NULL DEFAULT 0,
        selected_tier INTEGER,
        selected_label TEXT,
        error_code TEXT,
        message TEXT,
        started_at TEXT,
        finished_at TEXT
      );
    `);
  }

  createRun({ totalPlanned = 0, listing = {} } = {}) {
    const result = this.db.prepare(`
      INSERT INTO runs (
        started_at, status, total_planned,
        listing_title, listing_price, listing_category, listing_summary
      ) VALUES (?, 'RUNNING', ?, ?, ?, ?, ?)
    `).run(
      new Date().toISOString(),
      Math.max(0, Number(totalPlanned) || 0),
      textOrNull(listing.title),
      textOrNull(listing.price),
      textOrNull(listing.category),
      JSON.stringify(listing ?? {})
    );
    return Number(result.lastInsertRowid);
  }

  addItem(runId, { position, targetValue, targetKind = "location", city = "" } = {}) {
    if (position === undefined || position === null) {
      throw new Error("position wajib diisi");
    }
    if (targetValue === undefined || targetValue === null) {
      throw new Error("targetValue wajib diisi");
    }
    const result = this.db.prepare(`
      INSERT INTO run_items (run_id, position, target_value, target_kind, city, status)
      VALUES (?, ?, ?, ?, ?, 'QUEUED')
    `).run(
      Number(runId),
      Number(position),
      String(targetValue),
      String(targetKind),
      String(city ?? "")
    );
    return Number(result.lastInsertRowid);
  }

  startItem(itemId, { status = "FILLING" } = {}) {
    assertItemStatus(status);
    this.db.prepare(`
      UPDATE run_items
      SET status = ?, attempts = attempts + 1, started_at = COALESCE(started_at, ?)
      WHERE id = ?
    `).run(status, new Date().toISOString(), Number(itemId));
    return Number(itemId);
  }

  updateItem(itemId, patch = {}) {
    const columns = [];
    const values = [];
    for (const [key, value] of Object.entries(patch)) {
      const column = ITEM_PATCH_COLUMNS[key];
      if (!column) {
        throw new Error(`Kolom item tidak dikenal: ${key}`);
      }
      if (key === "status") assertItemStatus(value);
      columns.push(`${column} = ?`);
      values.push(value === undefined ? null : value);
    }
    if (columns.length === 0) return Number(itemId);
    values.push(Number(itemId));
    this.db.prepare(`
      UPDATE run_items SET ${columns.join(", ")} WHERE id = ?
    `).run(...values);
    return Number(itemId);
  }

  finishItem(itemId, {
    status,
    selectedTier = null,
    selectedLabel = null,
    errorCode = null,
    message = null
  } = {}) {
    if (!status) {
      throw new Error("status wajib diisi");
    }
    assertItemStatus(status);
    this.db.prepare(`
      UPDATE run_items
      SET status = ?, selected_tier = ?, selected_label = ?, error_code = ?,
          message = ?, finished_at = ?
      WHERE id = ?
    `).run(
      status,
      selectedTier,
      selectedLabel,
      errorCode,
      message,
      new Date().toISOString(),
      Number(itemId)
    );
    return Number(itemId);
  }

  finishRun(runId, status = "COMPLETED") {
    assertRunStatus(status);
    this.db.prepare(`
      UPDATE runs SET status = ?, finished_at = ? WHERE id = ?
    `).run(status, new Date().toISOString(), Number(runId));
    return Number(runId);
  }

  resumeRun(runId) {
    this.db.prepare(`
      UPDATE runs SET status = 'RUNNING', finished_at = NULL WHERE id = ?
    `).run(Number(runId));
    return Number(runId);
  }

  recoverInterrupted() {
    const publishingRows = this.db.prepare(`
      SELECT id, run_id FROM run_items WHERE status = 'PUBLISHING'
    `).all();
    if (!publishingRows.length) return 0;

    const affectedRuns = new Set();
    for (const row of publishingRows) {
      this.finishItem(row.id, {
        status: "UNCONFIRMED",
        errorCode: "CRASH_DURING_PUBLISH",
        message:
          "Aplikasi berhenti saat menerbitkan. Periksa daftar listing akun sebelum mengulang.",
      });
      affectedRuns.add(row.run_id);
    }

    const placeholders = RESUMABLE_STATUSES.map(() => "?").join(", ");
    const pendingStatement = this.db.prepare(`
      SELECT COUNT(*) AS total FROM run_items
      WHERE run_id = ? AND status IN (${placeholders})
    `);
    for (const runId of affectedRuns) {
      const run = this.getRun(runId);
      if (!run || run.status === "COMPLETED" || run.status === "CANCELLED") {
        continue;
      }
      const pending = pendingStatement.get(Number(runId), ...RESUMABLE_STATUSES);
      if (Number(pending?.total ?? 0) === 0) {
        this.finishRun(runId, "COMPLETED");
      }
    }
    return publishingRows.length;
  }

  getRun(runId) {
    const row = this.db.prepare("SELECT * FROM runs WHERE id = ?").get(Number(runId));
    return row ?? null;
  }

  listItems(runId) {
    return this.db.prepare(`
      SELECT * FROM run_items WHERE run_id = ? ORDER BY position ASC, id ASC
    `).all(Number(runId));
  }

  getLatestRun() {
    const run = this.db.prepare("SELECT * FROM runs ORDER BY id DESC LIMIT 1").get();
    if (!run) return null;
    const items = this.listItems(run.id);
    return { run, items, counts: this.#counts(run.id) };
  }

  summary(runId) {
    const run = this.getRun(runId);
    if (!run) return null;
    return { run, counts: this.#counts(run.id) };
  }

  findResumableRun() {
    const placeholders = RESUMABLE_STATUSES.map(() => "?").join(", ");
    const run = this.db.prepare(`
      SELECT * FROM runs r
      WHERE r.status IN ('RUNNING', 'PAUSED', 'FAILED')
        AND EXISTS (
          SELECT 1 FROM run_items i
          WHERE i.run_id = r.id AND i.status IN (${placeholders})
        )
      ORDER BY r.id DESC
      LIMIT 1
    `).get(...RESUMABLE_STATUSES);
    if (!run) return null;
    const items = this.listItems(run.id);
    return { run, items, counts: this.#counts(run.id) };
  }

  listRuns(limit = 20) {
    const safeLimit = Math.min(1000, Math.max(1, Number(limit) || 20));
    return this.db.prepare(`
      SELECT * FROM runs ORDER BY id DESC LIMIT ?
    `).all(safeLimit);
  }

  toCsv(runId) {
    const items = this.listItems(runId);
    const lines = [CSV_HEADER];
    for (const item of items) {
      lines.push([
        item.id,
        item.position,
        item.city,
        item.target_value,
        item.target_kind,
        item.status,
        item.attempts,
        item.selected_tier,
        item.selected_label,
        item.error_code,
        item.message,
        item.started_at,
        item.finished_at
      ].map(csvEscape).join(","));
    }
    return lines.join("\n");
  }

  close() {
    this.db.close();
  }

  #counts(runId) {
    const counts = Object.fromEntries(COUNT_STATUSES.map((status) => [status, 0]));
    const rows = this.db.prepare(`
      SELECT status, COUNT(*) AS total FROM run_items
      WHERE run_id = ? GROUP BY status
    `).all(Number(runId));
    for (const row of rows) {
      if (row.status in counts) counts[row.status] = Number(row.total);
    }
    const totalRow = this.db.prepare(`
      SELECT COUNT(*) AS total FROM run_items WHERE run_id = ?
    `).get(Number(runId));
    counts.total = Number(totalRow?.total ?? 0);
    return counts;
  }
}

export function openRunLedger(databasePath) {
  return new RunLedger(databasePath);
}
