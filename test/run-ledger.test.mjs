import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { RunLedger, openRunLedger } from "../desktop/services/run-ledger.js";

function tempDatabasePath() {
  return path.join(
    os.tmpdir(),
    `run-ledger-test-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`
  );
}

function withLedger(t) {
  const databasePath = tempDatabasePath();
  const ledger = openRunLedger(databasePath);
  t.after(() => {
    try {
      ledger.close();
    } catch {
      // already closed
    }
    for (const suffix of ["", "-wal", "-shm"]) {
      fs.rmSync(`${databasePath}${suffix}`, { force: true });
    }
  });
  return ledger;
}

function seedThreeItems(ledger) {
  const runId = ledger.createRun({
    totalPlanned: 3,
    listing: { title: "Sepeda Lipat", price: "1500000", category: "Bike" }
  });
  const itemIds = [
    ledger.addItem(runId, { position: 1, targetValue: "60111", targetKind: "location", city: "SURABAYA" }),
    ledger.addItem(runId, { position: 2, targetValue: "MALANG", city: "MALANG" }),
    ledger.addItem(runId, { position: 3, targetValue: "JAKARTA", city: "JAKARTA" })
  ];
  return { runId, itemIds };
}

test("creates run and items, startItem increments attempts, finishItem sets status", (t) => {
  const ledger = withLedger(t);
  const run = ledger.getRun(ledger.createRun({ totalPlanned: 1, listing: { title: "Meja" } }));
  assert.equal(run.status, "RUNNING");
  assert.equal(run.total_planned, 1);
  assert.equal(run.listing_title, "Meja");
  assert.ok(run.started_at);

  const itemId = ledger.addItem(run.id, { position: 1, targetValue: "BANDUNG", city: "BANDUNG" });
  let item = ledger.listItems(run.id)[0];
  assert.equal(item.status, "QUEUED");
  assert.equal(item.attempts, 0);

  ledger.startItem(itemId);
  item = ledger.listItems(run.id)[0];
  assert.equal(item.status, "FILLING");
  assert.equal(item.attempts, 1);
  assert.ok(item.started_at);

  ledger.startItem(itemId, { status: "LOCATING" });
  item = ledger.listItems(run.id)[0];
  assert.equal(item.status, "LOCATING");
  assert.equal(item.attempts, 2);

  ledger.finishItem(itemId, { status: "PUBLISHED", selectedTier: 2, selectedLabel: "BANDUNG" });
  item = ledger.listItems(run.id)[0];
  assert.equal(item.status, "PUBLISHED");
  assert.equal(item.selected_tier, 2);
  assert.equal(item.selected_label, "BANDUNG");
  assert.ok(item.finished_at);
});

test("summary counts match finished item statuses", (t) => {
  const ledger = withLedger(t);
  const { runId, itemIds } = seedThreeItems(ledger);

  ledger.startItem(itemIds[0]);
  ledger.finishItem(itemIds[0], { status: "PUBLISHED" });
  ledger.startItem(itemIds[1]);
  ledger.finishItem(itemIds[1], { status: "PUBLISHED" });
  ledger.startItem(itemIds[2]);
  ledger.finishItem(itemIds[2], { status: "SKIPPED", message: "Lokasi tidak tersedia" });

  const { run, counts } = ledger.summary(runId);
  assert.equal(run.id, runId);
  assert.equal(counts.PUBLISHED, 2);
  assert.equal(counts.SKIPPED, 1);
  assert.equal(counts.FAILED, 0);
  assert.equal(counts.UNCONFIRMED, 0);
  assert.equal(counts.QUEUED, 0);
  assert.equal(counts.FILLING, 0);
  assert.equal(counts.LOCATING, 0);
  assert.equal(counts.PUBLISHING, 0);
  assert.equal(counts.total, 3);
});

test("getLatestRun returns run, items ordered by position, and counts", (t) => {
  const ledger = withLedger(t);
  const { runId, itemIds } = seedThreeItems(ledger);
  ledger.finishItem(itemIds[0], { status: "PUBLISHED" });

  const latest = ledger.getLatestRun();
  assert.equal(latest.run.id, runId);
  assert.equal(latest.items.length, 3);
  assert.deepEqual(latest.items.map((item) => item.position), [1, 2, 3]);
  assert.equal(latest.counts.PUBLISHED, 1);
  assert.equal(latest.counts.total, 3);
});

test("findResumableRun finds RUNNING run with queued item, null after completion", (t) => {
  const ledger = withLedger(t);
  const { runId } = seedThreeItems(ledger);

  const resumable = ledger.findResumableRun();
  assert.ok(resumable);
  assert.equal(resumable.run.id, runId);
  assert.equal(resumable.items.length, 3);
  assert.equal(resumable.counts.QUEUED, 3);
  assert.equal(resumable.counts.total, 3);

  ledger.finishRun(runId, "COMPLETED");
  assert.equal(ledger.getRun(runId).status, "COMPLETED");
  assert.ok(ledger.getRun(runId).finished_at);
  assert.equal(ledger.findResumableRun(), null);
});

test("findResumableRun finds PAUSED and FAILED runs with queued items", (t) => {
  const ledger = withLedger(t);
  const { runId, itemIds } = seedThreeItems(ledger);
  ledger.finishItem(itemIds[0], { status: "PUBLISHED" });

  ledger.finishRun(runId, "PAUSED");
  const paused = ledger.findResumableRun();
  assert.ok(paused);
  assert.equal(paused.run.id, runId);
  assert.equal(paused.run.status, "PAUSED");
  assert.equal(paused.counts.PUBLISHED, 1);
  assert.equal(paused.counts.QUEUED, 2);

  ledger.finishRun(runId, "FAILED");
  const failed = ledger.findResumableRun();
  assert.ok(failed);
  assert.equal(failed.run.id, runId);
  assert.equal(failed.run.status, "FAILED");

  ledger.resumeRun(runId);
  const resumed = ledger.getRun(runId);
  assert.equal(resumed.status, "RUNNING");
  assert.equal(resumed.finished_at, null);

  ledger.finishRun(runId, "CANCELLED");
  assert.equal(ledger.findResumableRun(), null);
});

test("recoverInterrupted marks PUBLISHING as UNCONFIRMED and closes runs without queue", (t) => {
  const ledger = withLedger(t);

  const onlyPublishingRun = ledger.createRun({ totalPlanned: 1 });
  const publishingItem = ledger.addItem(onlyPublishingRun, {
    position: 1,
    targetValue: "60111",
    city: "SURABAYA",
  });
  ledger.startItem(publishingItem, { status: "PUBLISHING" });

  const queuedRun = ledger.createRun({ totalPlanned: 2 });
  const interruptedItem = ledger.addItem(queuedRun, {
    position: 1,
    targetValue: "MALANG",
    city: "MALANG",
  });
  ledger.startItem(interruptedItem, { status: "PUBLISHING" });
  const queuedItem = ledger.addItem(queuedRun, {
    position: 2,
    targetValue: "JAKARTA",
    city: "JAKARTA",
  });

  const cancelledRun = ledger.createRun({ totalPlanned: 1 });
  const cancelledItem = ledger.addItem(cancelledRun, {
    position: 1,
    targetValue: "BANDUNG",
    city: "BANDUNG",
  });
  ledger.startItem(cancelledItem, { status: "PUBLISHING" });
  ledger.finishRun(cancelledRun, "CANCELLED");

  assert.equal(ledger.recoverInterrupted(), 3);

  const [recoveredOnly] = ledger.listItems(onlyPublishingRun);
  assert.equal(recoveredOnly.status, "UNCONFIRMED");
  assert.equal(recoveredOnly.error_code, "CRASH_DURING_PUBLISH");
  assert.equal(ledger.getRun(onlyPublishingRun).status, "COMPLETED");

  const items = ledger.listItems(queuedRun);
  assert.equal(items[0].status, "UNCONFIRMED");
  assert.equal(items[0].error_code, "CRASH_DURING_PUBLISH");
  assert.equal(items[1].id, queuedItem);
  assert.equal(items[1].status, "QUEUED");
  assert.equal(ledger.getRun(queuedRun).status, "RUNNING");

  const [cancelledRecovered] = ledger.listItems(cancelledRun);
  assert.equal(cancelledRecovered.status, "UNCONFIRMED");
  assert.equal(ledger.getRun(cancelledRun).status, "CANCELLED");

  assert.equal(ledger.recoverInterrupted(), 0);
});

test("toCsv writes header and escapes comma, quote and newline", (t) => {
  const ledger = withLedger(t);
  const runId = ledger.createRun({ totalPlanned: 1 });
  const itemId = ledger.addItem(runId, {
    position: 1,
    targetValue: "60111",
    targetKind: "postal_code",
    city: "SURABAYA"
  });
  ledger.startItem(itemId);
  ledger.finishItem(itemId, {
    status: "FAILED",
    errorCode: "LOCATION_NOT_FOUND",
    message: 'Gagal, lokasi "60111"\nbaris kedua'
  });

  const csv = ledger.toCsv(runId);
  const lines = csv.split("\n");
  assert.equal(
    lines[0],
    "id,position,city,target_value,target_kind,status,attempts,selected_tier,selected_label,error_code,message,started_at,finished_at"
  );
  assert.ok(csv.includes('"Gagal, lokasi ""60111""\nbaris kedua"'));
  assert.ok(csv.includes("1,1,SURABAYA,60111,postal_code,FAILED,1"));
});

test("updateItem maps camelCase columns and rejects unknown keys", (t) => {
  const ledger = withLedger(t);
  const runId = ledger.createRun();
  const itemId = ledger.addItem(runId, { position: 1, targetValue: "X" });

  ledger.updateItem(itemId, { status: "PUBLISHING", selectedTier: 1, errorCode: "E1", message: "ok" });
  const item = ledger.listItems(runId)[0];
  assert.equal(item.status, "PUBLISHING");
  assert.equal(item.selected_tier, 1);
  assert.equal(item.error_code, "E1");
  assert.equal(item.message, "ok");

  assert.throws(() => ledger.updateItem(itemId, { evil: "1; DROP TABLE runs" }), /Kolom item tidak dikenal/);
});

test("invalid statuses throw for item and run operations", (t) => {
  const ledger = withLedger(t);
  const runId = ledger.createRun();
  const itemId = ledger.addItem(runId, { position: 1, targetValue: "X" });

  assert.throws(() => ledger.startItem(itemId, { status: "DONE" }), /Status item tidak dikenal/);
  assert.throws(() => ledger.finishItem(itemId, { status: "OK" }), /Status item tidak dikenal/);
  assert.throws(() => ledger.finishItem(itemId), /status wajib diisi/);
  assert.throws(() => ledger.finishRun(runId, "DONE"), /Status run tidak dikenal/);
  assert.throws(() => ledger.updateItem(itemId, { status: "DONE" }), /Status item tidak dikenal/);
});
