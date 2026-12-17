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

test("main process forwards manual-location events and serves the alarm song", () => {
  const main = read("desktop/main.js");
  assert.match(main, /location_manual_required/);
  assert.match(main, /location-manual-required/);
  assert.match(main, /location_manual_resolved/);
  assert.match(main, /location-manual-resolved/);
  assert.match(main, /autoplay-policy/);
  assert.match(main, /alarm:get-song/);
  assert.match(main, /alarm:set-song/);
  assert.match(main, /alarm:reset-song/);
});

test("preload exposes alarm events and song selection IPC", () => {
  const preload = read("desktop/preload.cjs");
  for (const name of [
    "getAlarmSong",
    "setAlarmSong",
    "resetAlarmSong",
    "onLocationManualRequired",
    "onLocationManualResolved",
  ]) {
    assert.match(preload, new RegExp(`${name}:`));
  }
});

test("renderer plays looping alarm audio and supports changing the song", () => {
  const app = read("desktop/renderer/app.js");
  assert.match(app, /new Audio\(\)/);
  assert.match(app, /alarmAudio\.loop = true/);
  assert.match(app, /api\.onLocationManualRequired/);
  assert.match(app, /api\.onLocationManualResolved/);
  assert.match(app, /api\.setAlarmSong/);
  assert.match(app, /api\.resetAlarmSong/);
  assert.match(app, /api\.getAlarmSong/);
});

test("location textarea stays database-driven and alarm controls are present", () => {
  const html = read("desktop/renderer/index.html");
  assert.match(html, /media-src[^"]*blob:/);
  assert.match(html, /<textarea id="location"[^>]*readonly[^>]*>/);
  for (const id of [
    "alarmSongFile",
    "alarmSongName",
    "btnChooseAlarmSong",
    "btnResetAlarmSong",
    "btnTestAlarmSong",
    "alarmStatus",
    "alarmMessage",
    "btnDismissAlarm",
  ]) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
});
