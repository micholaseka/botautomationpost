import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { AutomationService } from "../desktop/services/automation.js";
import { openLocationDatabase } from "../desktop/services/location-db.js";

function makeDatabase() {
  const databasePath = path.join(
    os.tmpdir(),
    `location-memory-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`,
  );
  fs.rmSync(databasePath, { force: true });
  const db = new DatabaseSync(databasePath);
  db.exec(`
    CREATE TABLE cities (id INTEGER PRIMARY KEY, name TEXT NOT NULL, province TEXT NOT NULL);
    CREATE TABLE location_values (id INTEGER PRIMARY KEY, city_id INTEGER NOT NULL, value TEXT NOT NULL, kind TEXT NOT NULL);
    INSERT INTO cities VALUES (1, 'SURABAYA', 'Jawa Timur');
    INSERT INTO location_values VALUES (1, 1, '60111', 'postal_code');
    INSERT INTO location_values VALUES (2, 1, 'JALAN A', 'location');
  `);
  db.close();
  return databasePath;
}

function locationAutomation(db) {
  const automation = new AutomationService({
    sessionDirectory: path.join(os.tmpdir(), "location-memory-test"),
    locations: db,
  });
  let typed = "";
  let suggestionsVisible = true;
  let clicks = 0;
  const field = { inputValue: async () => typed };
  const suggestions = () => [
    {
      locator: {
        click: async () => {
          clicks += 1;
          typed = "Surabaya, Jawa Timur";
        },
      },
      text: "Surabaya, Jawa Timur",
    },
    {
      locator: {
        click: async () => {
          clicks += 1;
          typed = "Surabaya, East Java";
        },
      },
      text: "Surabaya, East Java",
    },
  ];

  automation.page = { locator: () => ({}) };
  automation.findFirstVisible = async () => field;
  automation.setMarketplaceText = async (_field, value) => {
    typed = value;
  };
  automation.collectLocationSuggestions = async () =>
    suggestionsVisible ? suggestions() : [];
  automation.pollUntil = async (getter) => getter();
  automation.humanDelay = async () => {};
  automation.humanScrollTo = async () => {};
  automation.humanMouseMove = async () => {};

  return {
    automation,
    field,
    getClicks: () => clicks,
    setSuggestionsVisible: (value) => {
      suggestionsVisible = value;
    },
    setTyped: (value) => {
      typed = value;
    },
    resetClicks: () => {
      clicks = 0;
    },
  };
}

test("manual location verification is saved and reused without another alarm", async (t) => {
  const databasePath = makeDatabase();
  const db = openLocationDatabase(databasePath);
  t.after(() => {
    db.close();
    fs.rmSync(databasePath, { force: true });
  });

  const harness = locationAutomation(db);
  const target = { value: "60111", kind: "postal_code", city: "SURABAYA" };
  let manualAlarms = 0;
  harness.automation.on("location_manual_required", () => {
    manualAlarms += 1;
    harness.setTyped("Surabaya, East Java");
    harness.setSuggestionsVisible(false);
  });

  const first = await harness.automation.typeLocation("60111", "[1]", target);

  assert.equal(first.manual, true);
  assert.equal(manualAlarms, 1);
  assert.equal(harness.getClicks(), 0);
  assert.equal(db.getVerifiedLabel(target), "Surabaya, East Java");

  // The same ambiguous suggestions now resolve to the label the user picked.
  harness.setSuggestionsVisible(true);
  harness.resetClicks();
  manualAlarms = 0;
  const second = await harness.automation.typeLocation("60111", "[1]", target);

  assert.equal(manualAlarms, 0);
  assert.equal(second.manual, undefined);
  assert.equal(second.remembered, true);
  assert.equal(second.label, "Surabaya, East Java");
  assert.equal(harness.getClicks(), 1);
});
