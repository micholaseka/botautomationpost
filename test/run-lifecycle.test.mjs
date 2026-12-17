import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { AutomationService } from "../desktop/services/automation.js";
import { RunLedger } from "../desktop/services/run-ledger.js";

class FakePage {
  constructor(body = "Your listings") {
    this.body = body;
    this.currentUrl = "https://www.facebook.com/marketplace/create/item";
  }

  url() {
    return this.currentUrl;
  }

  isClosed() {
    return false;
  }

  async goto(url) {
    this.currentUrl = url;
  }

  locator() {
    return {
      innerText: async () => this.body,
    };
  }
}

function tempDatabasePath() {
  return path.join(
    os.tmpdir(),
    `lifecycle-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`,
  );
}

function withLedger(t) {
  const databasePath = tempDatabasePath();
  const ledger = new RunLedger(databasePath);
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

function validatedPayload() {
  return {
    photoPaths: ["/tmp/photo-1.jpg"],
    locations: ["60111", "JALAN A", "MALANG"],
    locationTargets: [
      { value: "60111", kind: "postal_code", city: "SURABAYA" },
      { value: "JALAN A", kind: "location", city: "SURABAYA" },
      { value: "MALANG", kind: "location", city: "MALANG" },
    ],
    title: "Sepatu",
    price: "150000",
    sku: "",
    label: "",
    brand: "",
    category: "hobbies",
    subcategory: "bicycles",
    condition: "new",
    description: "",
    loops: 1,
    maxPosts: 10,
    locationCity: "SURABAYA",
  };
}

function seedRun(ledger, statuses) {
  const runId = ledger.createRun({
    totalPlanned: statuses.length,
    listing: { title: "Sepatu", price: "150000", category: "hobbies" },
  });
  const itemIds = statuses.map((status, index) => {
    const itemId = ledger.addItem(runId, {
      position: index + 1,
      targetValue: `LOC-${index + 1}`,
      targetKind: "location",
      city: "SURABAYA",
    });
    if (status !== "QUEUED") ledger.startItem(itemId, { status: "FILLING" });
    if (status === "PUBLISHING" || status === "QUEUED") {
      ledger.updateItem(itemId, { status });
    } else if (["PUBLISHED", "SKIPPED", "FAILED", "UNCONFIRMED"].includes(status)) {
      ledger.finishItem(itemId, { status });
    } else {
      ledger.updateItem(itemId, { status });
    }
    return itemId;
  });
  return { runId, itemIds };
}

function lifecycleService(t, ledger, { fakePage = new FakePage() } = {}) {
  const automation = new AutomationService({
    sessionDirectory: os.tmpdir(),
    ledger,
  });
  automation.page = fakePage;
  automation.checkLoginStatus = async () => true;
  automation.validatePayload = async () => validatedPayload();
  automation.waitWithCancellation = async () => {};
  automation.captureFailureScreenshot = async () => null;
  return automation;
}

async function resume(automation, runId) {
  return automation.postBatch({ resumeRunId: runId });
}

function statuses(ledger, runId) {
  return ledger.listItems(runId).map(({ status }) => status);
}

function assertSummaryInvariant(summary) {
  const { counts } = summary;
  assert.equal(
    counts.PUBLISHED + counts.SKIPPED + counts.FAILED + counts.UNCONFIRMED,
    counts.total,
  );
}

test("resume continues safe items and marks PUBLISHING as UNCONFIRMED without retry", async (t) => {
  const ledger = withLedger(t);
  const { runId } = seedRun(ledger, [
    "PUBLISHED",
    "PUBLISHING",
    "QUEUED",
    "FILLING",
    "LOCATING",
  ]);
  const automation = lifecycleService(t, ledger);
  const executed = [];
  automation.executeSinglePost = async (item) => {
    executed.push(item.expectedLocation);
    return { status: "PUBLISHED", evidence: "url" };
  };

  const result = await resume(automation, runId);

  assert.deepEqual(executed, ["LOC-3", "LOC-4", "LOC-5"]);
  const items = ledger.listItems(runId);
  assert.deepEqual(
    items.map(({ status }) => status),
    ["PUBLISHED", "UNCONFIRMED", "PUBLISHED", "PUBLISHED", "PUBLISHED"],
  );
  assert.equal(items[1].error_code, "CRASH_DURING_PUBLISH");
  assert.equal(items[1].attempts, 1);
  assert.equal(items[2].attempts, 1);
  assertSummaryInvariant(result.summary);
  assert.equal(ledger.getRun(runId).status, "COMPLETED");
});

test("completed item stays PUBLISHED when login is lost before the next item", async (t) => {
  const ledger = withLedger(t);
  const { runId } = seedRun(ledger, ["QUEUED", "QUEUED"]);
  const automation = lifecycleService(t, ledger);
  let loginChecks = 0;
  automation.checkLoginStatus = async () => {
    loginChecks += 1;
    return loginChecks === 1;
  };
  const executed = [];
  automation.executeSinglePost = async (item) => {
    executed.push(item.expectedLocation);
    return { status: "PUBLISHED", evidence: "message" };
  };

  const result = await resume(automation, runId);

  assert.deepEqual(executed, ["LOC-1"]);
  assert.equal(result.paused, true);
  assert.deepEqual(statuses(ledger, runId), ["PUBLISHED", "QUEUED"]);
});

test("crash after publish click is UNCONFIRMED and never reposted automatically", async (t) => {
  const ledger = withLedger(t);
  const { runId } = seedRun(ledger, ["QUEUED"]);
  const automation = lifecycleService(t, ledger, {
    fakePage: new FakePage("Login required"),
  });
  let calls = 0;
  automation.executeSinglePost = async () => {
    calls += 1;
    automation.publishAttempted = true;
    throw new Error("browser crashed after publish");
  };

  const result = await resume(automation, runId);
  const [item] = ledger.listItems(runId);

  assert.equal(calls, 1);
  assert.equal(item.status, "UNCONFIRMED");
  assert.equal(item.error_code, "CRASH_DURING_PUBLISH");
  assert.equal(item.attempts, 1);
  assertSummaryInvariant(result.summary);
});

test("UNCONFIRMED is final and never retried automatically", async (t) => {
  const ledger = withLedger(t);
  const { runId } = seedRun(ledger, ["QUEUED"]);
  const automation = lifecycleService(t, ledger, {
    fakePage: new FakePage("Your listings"),
  });
  let calls = 0;
  automation.executeSinglePost = async () => {
    calls += 1;
    return { status: "UNCONFIRMED", errorCode: "PUBLISH_UNCONFIRMED" };
  };

  const result = await resume(automation, runId);
  const [item] = ledger.listItems(runId);

  assert.equal(calls, 1);
  assert.equal(item.status, "UNCONFIRMED");
  assert.equal(item.error_code, "PUBLISH_UNCONFIRMED");
  assert.equal(item.attempts, 1);
  assertSummaryInvariant(result.summary);
});

test("UNCONFIRMED is not reposted even when the listing page shows the item absent", async (t) => {
  const ledger = withLedger(t);
  const { runId } = seedRun(ledger, ["QUEUED"]);
  const automation = lifecycleService(t, ledger, {
    fakePage: new FakePage("Your listings"),
  });
  let calls = 0;
  automation.executeSinglePost = async () => {
    calls += 1;
    if (calls === 1) {
      return { status: "UNCONFIRMED", errorCode: "PUBLISH_UNCONFIRMED" };
    }
    return { status: "PUBLISHED", evidence: "message" };
  };

  await resume(automation, runId);
  const [item] = ledger.listItems(runId);

  assert.equal(calls, 1);
  assert.equal(item.status, "UNCONFIRMED");
  assert.equal(item.attempts, 1);
});

test("UNCONFIRMED stays final when the listing page is unreadable", async (t) => {
  const ledger = withLedger(t);
  const { runId } = seedRun(ledger, ["QUEUED"]);
  const automation = lifecycleService(t, ledger, {
    fakePage: new FakePage("Login required"),
  });
  let calls = 0;
  automation.executeSinglePost = async () => {
    calls += 1;
    return { status: "UNCONFIRMED", errorCode: "PUBLISH_UNCONFIRMED" };
  };

  const result = await resume(automation, runId);
  const [item] = ledger.listItems(runId);

  assert.equal(calls, 1);
  assert.equal(item.status, "UNCONFIRMED");
  assert.equal(item.attempts, 1);
  assertSummaryInvariant(result.summary);
});

test("three consecutive UI failures store UI_CHANGED and stop unsafe continuation", async (t) => {
  const ledger = withLedger(t);
  const { runId } = seedRun(ledger, ["QUEUED", "QUEUED", "QUEUED"]);
  const automation = lifecycleService(t, ledger);
  let calls = 0;
  automation.executeSinglePost = async () => {
    calls += 1;
    const error = new Error("form control missing");
    error.code = "FORM_ERROR";
    throw error;
  };
  const errors = [];
  automation.on("error", (message) => errors.push(message));

  await assert.rejects(() => resume(automation, runId), /UI Facebook berubah/i);

  assert.equal(calls, 9);
  assert.deepEqual(statuses(ledger, runId), ["FAILED", "FAILED", "FAILED"]);
  assert.equal(ledger.getRun(runId).status, "PAUSED");
  assert.ok(errors.some((message) => /UI Facebook berubah/i.test(message)));
  const summary = ledger.summary(runId);
  assertSummaryInvariant(summary);
  assert.equal(summary.counts.FAILED, 3);
});

test("closing Chromium before publish fails the run with BROWSER_CLOSED", async (t) => {
  const ledger = withLedger(t);
  const { runId } = seedRun(ledger, ["QUEUED", "QUEUED"]);
  const automation = lifecycleService(t, ledger);
  automation.executeSinglePost = async () => {
    automation.browserDisconnectedUnexpectedly = true;
    throw new Error("target closed");
  };
  automation.on("error", () => {});

  await assert.rejects(
    () => resume(automation, runId),
    (error) => error.code === "BROWSER_CLOSED",
  );

  const items = ledger.listItems(runId);
  assert.equal(items[0].status, "FAILED");
  assert.equal(items[0].error_code, "BROWSER_CLOSED");
  assert.equal(items[1].status, "QUEUED");
  assert.equal(ledger.getRun(runId).status, "PAUSED");
  assert.equal(ledger.summary(runId).counts.total, 2);
});

test("PAUSED and FAILED runs with queued items can be resumed without repeating PUBLISHED items", async (t) => {
  for (const runStatus of ["PAUSED", "FAILED"]) {
    const ledger = withLedger(t);
    const { runId } = seedRun(ledger, ["PUBLISHED", "QUEUED", "QUEUED"]);
    ledger.finishRun(runId, runStatus);
    const automation = lifecycleService(t, ledger);
    const executed = [];
    let statusDuringRun = null;
    automation.executeSinglePost = async (item) => {
      statusDuringRun = ledger.getRun(runId).status;
      executed.push(item.expectedLocation);
      return { status: "PUBLISHED", evidence: "message" };
    };

    const result = await resume(automation, runId);

    assert.equal(statusDuringRun, "RUNNING");
    assert.deepEqual(executed, ["LOC-2", "LOC-3"]);
    assert.deepEqual(statuses(ledger, runId), [
      "PUBLISHED",
      "PUBLISHED",
      "PUBLISHED",
    ]);
    assert.equal(ledger.getRun(runId).status, "COMPLETED");
    assertSummaryInvariant(result.summary);
  }
});

test("closing Chromium after publish click keeps the item UNCONFIRMED", async (t) => {
  const ledger = withLedger(t);
  const { runId } = seedRun(ledger, ["QUEUED"]);
  const automation = lifecycleService(t, ledger);
  automation.executeSinglePost = async () => {
    automation.publishAttempted = true;
    automation.browserDisconnectedUnexpectedly = true;
    throw new Error("target closed after publish");
  };
  automation.on("error", () => {});

  await assert.rejects(
    () => resume(automation, runId),
    (error) => error.code === "BROWSER_CLOSED",
  );

  const [item] = ledger.listItems(runId);
  assert.equal(item.status, "UNCONFIRMED");
  assert.equal(item.error_code, "CRASH_DURING_PUBLISH");
  assertSummaryInvariant(ledger.summary(runId));
});

test("two-item run paused after first item resumes without duplicate posting", async (t) => {
  const ledger = withLedger(t);
  const { runId } = seedRun(ledger, ["QUEUED", "QUEUED"]);
  const automation = lifecycleService(t, ledger);
  const executed = [];
  automation.executeSinglePost = async (item) => {
    executed.push(item.expectedLocation);
    if (executed.length === 1) automation.pauseRequested = true;
    return { status: "PUBLISHED", evidence: "message" };
  };

  const first = await resume(automation, runId);

  assert.equal(first.paused, true);
  assert.deepEqual(executed, ["LOC-1"]);
  assert.deepEqual(statuses(ledger, runId), ["PUBLISHED", "QUEUED"]);
  assert.equal(ledger.getRun(runId).status, "PAUSED");
  assert.equal(ledger.findResumableRun()?.run.id, runId);

  const second = await resume(automation, runId);

  assert.deepEqual(executed, ["LOC-1", "LOC-2"]);
  assert.deepEqual(statuses(ledger, runId), ["PUBLISHED", "PUBLISHED"]);
  assert.equal(ledger.getRun(runId).status, "COMPLETED");
  assertSummaryInvariant(second.summary);
});

test("summary invariant holds for mixed final statuses", async (t) => {
  const ledger = withLedger(t);
  const { runId } = seedRun(ledger, [
    "PUBLISHED",
    "SKIPPED",
    "FAILED",
    "UNCONFIRMED",
    "QUEUED",
  ]);
  const automation = lifecycleService(t, ledger);
  automation.executeSinglePost = async () => ({ status: "PUBLISHED" });

  const result = await resume(automation, runId);

  assertSummaryInvariant(result.summary);
  assert.deepEqual(statuses(ledger, runId), [
    "PUBLISHED",
    "SKIPPED",
    "FAILED",
    "UNCONFIRMED",
    "PUBLISHED",
  ]);
  assert.equal(result.summary.counts.total, 5);
});
