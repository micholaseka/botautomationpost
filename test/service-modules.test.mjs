import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AutomationService } from "../desktop/services/automation.js";
import {
  SELECTORS,
  SELECTOR_LAST_VERIFIED,
  UI_TEXT,
} from "../desktop/services/selectors.js";
import { MARKETPLACE_FIELDS } from "../desktop/services/marketplace-fields.js";
import { parseSpintax, randomInt } from "../desktop/services/listing-utils.js";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const serviceDirectory = path.join(testDirectory, "../desktop/services");

function source(file) {
  return fs.readFileSync(path.join(serviceDirectory, file), "utf8");
}

function service(options = {}) {
  return new AutomationService({ sessionDirectory: "/tmp/module-test", ...options });
}

test("AutomationService keeps the public facade methods from every module", () => {
  const automation = service();
  for (const method of [
    "openBrowser",
    "checkLoginStatus",
    "fillTitle",
    "fillDescription",
    "typeLocation",
    "autoPublish",
    "lookupListingOnAccount",
    "postBatch",
    "validatePayload",
    "pauseBatch",
    "cancelBatch",
    "close",
  ]) {
    assert.equal(typeof automation[method], "function", `${method} must stay public`);
  }
});

test("selector registry covers every moved marketplace control", () => {
  assert.match(SELECTOR_LAST_VERIFIED, /^\d{4}-\d{2}-\d{2}$/);
  for (const key of [
    "photoInput",
    "uploadProgress",
    "title",
    "price",
    "category",
    "condition",
    "sku",
    "label",
    "brand",
    "description",
    "locationInput",
    "locationSuggestion",
    "actionButton",
    "optionChoice",
    "exactOptionRoles",
    "checkbox",
    "moreDetailsButton",
    "aiLabelSwitch",
  ]) {
    assert.ok(SELECTORS[key], `missing selector: ${key}`);
  }
  assert.match(SELECTORS.label, /label:has-text\("Label"\) textarea/);
  assert.doesNotMatch(SELECTORS.label, /(?:^|,)\s*input\[aria-label\*="Label"/);
  assert.match(SELECTORS.aiLabelSwitch, /role="switch"/);
  assert.ok(UI_TEXT.aiLabelTexts.includes("Tambahkan label AI"));
  assert.ok(UI_TEXT.moreDetailsLabels.includes("Detail selengkapnya"));
  assert.ok(UI_TEXT.categoryFieldLabels.includes("Kategori"));
  assert.ok(UI_TEXT.categoryFieldLabels.includes("Category"));
  assert.ok(UI_TEXT.deliveryLabels.length > 0);
});

test("moved modules contain no inline marketplace locators", () => {
  const inlineLocator = /locator\(\s*['"`]\s*(?:input|button|textarea|\[role|input\[)/;
  for (const file of ["listing-form.js", "publisher.js"]) {
    assert.doesNotMatch(source(file), inlineLocator, `${file} still has an inline locator`);
  }
});

test("Chromium stays visible and no focus-stealing API is used", () => {
  const browserSource = source("browser-session.js");
  assert.match(browserSource, /headless:\s*false/);
  assert.match(browserSource, /showBrowser !== false/);
  assert.match(browserSource, /--start-minimized/);

  for (const file of [
    "browser-session.js",
    "listing-form.js",
    "publisher.js",
    "run-controller.js",
    "automation.js",
  ]) {
    const text = source(file);
    assert.doesNotMatch(text, /bringToFront/, `${file} must not use bringToFront`);
    assert.doesNotMatch(text, /window\.focus\s*\(/, `${file} must not call window.focus`);
    assert.doesNotMatch(
      text,
      /BrowserWindow[^\n]*\.focus\s*\(/,
      `${file} must not focus the Electron window`,
    );
    assert.doesNotMatch(text, /\.focus\(\s*\)/, `${file} must not call element.focus`);
  }
});

test("showBrowser defaults to visible and can be turned off without headless mode", () => {
  assert.equal(service().showBrowser, true);
  assert.equal(service({ showBrowser: false }).showBrowser, false);
  assert.doesNotMatch(source("browser-session.js"), /headless:\s*true/);
});

test("a closed browser stops the run with BROWSER_CLOSED", async () => {
  const automation = service();
  await assert.rejects(
    () => automation.executeSinglePost({}, "[1]"),
    (error) => error.code === "BROWSER_CLOSED",
  );
});

test("location and listing helpers keep pure behavior", () => {
  const automation = service();
  assert.equal(typeof automation.collectLocationSuggestions, "function");
  assert.equal(typeof automation.findExactMarketplaceOption, "function");
  assert.equal(parseSpintax("warna {merah|biru}").startsWith("warna "), true);
  const value = randomInt(3, 3);
  assert.equal(value, 3);
  assert.ok(MARKETPLACE_FIELDS.categories.hobbies);
});
