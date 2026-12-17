import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(testDirectory, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

test("workspace uses side-panel tabs for listing, database, monitor, and log", () => {
  const html = read("desktop/renderer/index.html");
  assert.match(html, /class="workspace"/);
  assert.match(html, /class="side-panel"/);
  for (const panel of ["listing", "database", "monitor", "log"]) {
    assert.match(html, new RegExp(`data-panel-tab="${panel}"`));
    assert.match(html, new RegExp(`id="panel-${panel}"`));
    assert.match(html, new RegExp(`data-panel-view="${panel}"`));
  }

  const listingStart = html.indexOf('id="panel-listing"');
  const formIndex = html.indexOf('id="formCard"');
  const databaseStart = html.indexOf('id="panel-database"');
  const databaseCardIndex = html.indexOf('id="locationDatabaseCard"');
  const monitorStart = html.indexOf('id="panel-monitor"');
  const monitorIndex = html.indexOf('id="monitorActive"');
  const logStart = html.indexOf('id="panel-log"');
  const logCardIndex = html.indexOf('id="logContainer"');
  assert.ok(listingStart >= 0 && listingStart < formIndex);
  assert.ok(formIndex < databaseStart);
  assert.ok(databaseStart < databaseCardIndex && databaseCardIndex < monitorStart);
  assert.ok(monitorStart < monitorIndex && monitorIndex < logStart);
  assert.ok(logStart < logCardIndex);
});

test("renderer switches side-panel tabs and opens monitor on manual alarm", () => {
  const app = read("desktop/renderer/app.js");
  assert.match(app, /activateWorkspacePanel/);
  assert.match(app, /data-panel-tab/);
  assert.match(app, /data-panel-view/);

  const start = app.indexOf("function showManualAlarm");
  const end = app.indexOf("function downloadFile");
  assert.ok(start >= 0 && end > start);
  assert.match(app.slice(start, end), /activateWorkspacePanel\("monitor"\)/);
});
