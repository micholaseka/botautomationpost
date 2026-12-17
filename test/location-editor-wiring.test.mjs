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

test("main process opens an editable location database and exposes CRUD IPC", () => {
  const main = read("desktop/main.js");
  assert.match(main, /fs\.copyFileSync\(bundledLocationDbPath, editableLocationDbPath\)/);
  for (const channel of [
    "locations:list",
    "locations:add",
    "locations:update",
    "locations:delete",
    "locations:add-city",
    "locations:update-city",
    "locations:delete-city",
  ]) {
    assert.match(main, new RegExp(`ipcMain\\.handle\\('${channel}'`));
  }
});

test("preload exposes location database CRUD methods", () => {
  const preload = read("desktop/preload.cjs");
  for (const name of [
    "listLocations",
    "addLocation",
    "updateLocation",
    "deleteLocation",
    "addCity",
    "updateCity",
    "deleteCity",
  ]) {
    assert.match(preload, new RegExp(`${name}:`));
  }
});

test("renderer interface contains the editable location database card", () => {
  const html = read("desktop/renderer/index.html");
  assert.match(html, /id="locationDatabaseCard"/);
  for (const id of [
    "locationDbCount",
    "cityDbName",
    "cityDbProvince",
    "btnSaveCityDb",
    "cityDbTableBody",
    "locationDbSearch",
    "locationDbCityFilter",
    "locationDbKindFilter",
    "locationDbCity",
    "locationDbProvince",
    "locationDbKind",
    "locationDbValue",
    "locationDbVerifiedLabel",
    "btnSaveLocationDb",
    "btnReloadLocationDb",
    "locationDbTableBody",
  ]) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
});

test("renderer wires database CRUD and refreshes location choices", () => {
  const app = read("desktop/renderer/app.js");
  assert.match(app, /api\.listLocations/);
  assert.match(app, /api\.addLocation/);
  assert.match(app, /api\.updateLocation/);
  assert.match(app, /api\.deleteLocation/);
  assert.match(app, /api\.addCity/);
  assert.match(app, /api\.updateCity/);
  assert.match(app, /api\.deleteCity/);
  assert.match(app, /refreshLocationDatabaseData/);
  assert.match(app, /loadLocationChoices\(\{ preserveText/);
});
