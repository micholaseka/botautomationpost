import test from "node:test";
import assert from "node:assert/strict";
import { AutomationService } from "../desktop/services/automation.js";

function service() {
  return new AutomationService({ sessionDirectory: "/tmp/automation-test" });
}

test("locationMatches accepts normalized exact and containing location labels", () => {
  const automation = service();

  assert.equal(automation.locationMatches("  Surabaya  ", "surabaya"), true);
  assert.equal(automation.locationMatches("Surabaya, Jawa Timur", "Surabaya"), true);
  assert.equal(automation.locationMatches("Malang", "Surabaya"), false);
  assert.equal(automation.locationMatches("Surabaya, East Java, 60111", "60111"), true);
  assert.equal(automation.locationMatches("Surabaya, 60111", "Malang, 60111"), true);
  assert.equal(automation.locationMatches("JOMBANG, Jawa Timur", "JOMBANG"), true);
  assert.equal(automation.locationMatches("61411 JOMBANG", "61411"), true);
});

test("autoPublish throws when publish confirmation times out", async () => {
  const automation = service();
  let pollCount = 0;
  automation.pollUntil = async (getter) => {
    pollCount += 1;
    if (pollCount === 1) return "Surabaya";
    return getter();
  };
  automation.page = {
    url: () => "https://example.test/marketplace/create/item",
    locator: () => ({ innerText: async () => "" }),
  };
  automation.selectDeliveryPreferences = async () => {};
  automation.findActionButton = async () => ({
    click: async () => {},
    isVisible: async () => true,
  });
  automation.humanScrollTo = async () => {};
  automation.humanMouseMove = async () => {};

  await assert.rejects(
    automation.autoPublish("[1]", "Surabaya"),
    /Penerbitan tidak terkonfirmasi; tab tetap dibuka\./,
  );
});

test("selectDeliveryPreferences verifies every checkbox after clicking unchecked controls", async () => {
  const automation = service();
  const checkboxes = [0, 1, 2].map(() => ({
    checked: false,
    isChecked: async function () {
      return this.checked;
    },
    getAttribute: async () => "",
    count: async () => 1,
    nth: function () { return this; },
    isVisible: async () => true,
    click: async function () {
      this.checked = true;
    },
  }));
  let calls = 0;
  let index = 0;
  automation.page = { getByText: () => ({}) };
  automation.findFirstVisible = async (locator) => {
    calls += 1;
    if (calls % 2 === 1) {
      const checkbox = checkboxes[index];
      return { locator: () => ({ locator: () => checkbox }) };
    }
    return checkboxes[index++];
  };
  automation.humanScrollTo = async () => {};
  automation.humanDelay = async () => {};

  await automation.selectDeliveryPreferences("[1]");
  assert.deepEqual(checkboxes.map(({ checked }) => checked), [true, true, true]);
});

test("cancelBatch resolves pending manual action and marks cancellation", () => {
  const automation = service();
  automation.running = true;
  let resolved = false;
  automation.manualAction = { resolve: () => { resolved = true; } };

  assert.equal(automation.cancelBatch(), true);
  assert.equal(automation.stopRequested, true);
  assert.equal(resolved, true);
  assert.throws(
    () => automation.throwIfCancelled(),
    (error) => error.code === "BATCH_CANCELLED",
  );
});
