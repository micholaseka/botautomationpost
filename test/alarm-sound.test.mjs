import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  clearCustomAlarm,
  readAlarmFile,
  resolveAlarmPath,
  saveCustomAlarm,
  validateAlarmFile,
} from "../desktop/services/alarm-sound.js";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(testDirectory, "..");
const defaultAlarm = path.join(
  projectRoot,
  "desktop",
  "assets",
  "erbj-sirene-boa-207574.mp3",
);

function tempDirectory() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "alarm-sound-test-"));
  return directory;
}

function writeAudio(directory, name, header) {
  const filePath = path.join(directory, name);
  fs.writeFileSync(filePath, Buffer.concat([Buffer.from(header), Buffer.alloc(64)]));
  return filePath;
}

test("bundled default alarm song exists", () => {
  assert.equal(fs.existsSync(defaultAlarm), true);
  assert.ok(fs.statSync(defaultAlarm).size > 0);
});

test("validateAlarmFile accepts the bundled MP3 and common audio files", async () => {
  const info = await validateAlarmFile(defaultAlarm);
  assert.equal(info.extension, ".mp3");
  assert.equal(info.mimeType, "audio/mpeg");
  assert.ok(info.size > 0);

  const directory = tempDirectory();
  const wav = writeAudio(directory, "sound.wav", "RIFF\0\0\0\0WAVE");
  const wavInfo = await validateAlarmFile(wav);
  assert.equal(wavInfo.mimeType, "audio/wav");
  fs.rmSync(directory, { recursive: true, force: true });
});

test("validateAlarmFile rejects missing, empty, oversized, wrong-extension, and fake audio files", async () => {
  const directory = tempDirectory();
  await assert.rejects(
    () => validateAlarmFile(path.join(directory, "missing.mp3")),
    /tidak ditemukan/i,
  );

  const empty = path.join(directory, "empty.mp3");
  fs.writeFileSync(empty, "");
  await assert.rejects(() => validateAlarmFile(empty), /kosong/i);

  const textFile = writeAudio(directory, "song.txt", "hello");
  await assert.rejects(() => validateAlarmFile(textFile), /Format lagu alarm/i);

  const fakeMp3 = path.join(directory, "fake.mp3");
  fs.writeFileSync(fakeMp3, "not really an mp3");
  await assert.rejects(() => validateAlarmFile(fakeMp3), /Isi file tidak cocok/i);

  fs.rmSync(directory, { recursive: true, force: true });
});

test("saveCustomAlarm copies a valid song and replaces previous custom extensions", async () => {
  const sourceDirectory = tempDirectory();
  const destinationDirectory = path.join(sourceDirectory, "alarm-sounds");
  const first = writeAudio(sourceDirectory, "first.mp3", Buffer.from([0xff, 0xfb, 0xd4, 0x44]));
  const second = writeAudio(sourceDirectory, "second.wav", "RIFF\0\0\0\0WAVE");

  const savedFirst = await saveCustomAlarm(first, destinationDirectory);
  assert.equal(savedFirst.name, "first.mp3");
  assert.equal(path.basename(savedFirst.path), "alarm-song.mp3");
  assert.equal(fs.existsSync(savedFirst.path), true);

  const savedSecond = await saveCustomAlarm(second, destinationDirectory);
  assert.equal(savedSecond.name, "second.wav");
  assert.equal(path.basename(savedSecond.path), "alarm-song.wav");
  assert.equal(fs.existsSync(savedFirst.path), false);
  assert.equal(fs.existsSync(savedSecond.path), true);

  await clearCustomAlarm(destinationDirectory);
  assert.equal(fs.existsSync(savedSecond.path), false);
  fs.rmSync(sourceDirectory, { recursive: true, force: true });
});

test("resolveAlarmPath uses the custom song when present and falls back otherwise", () => {
  const directory = tempDirectory();
  const custom = writeAudio(directory, "alarm-song.mp3", Buffer.from([0xff, 0xfb]));
  const selected = resolveAlarmPath({
    customPath: custom,
    customName: "Lagu Saya.mp3",
    defaultPath: defaultAlarm,
  });
  assert.equal(selected.path, custom);
  assert.equal(selected.name, "Lagu Saya.mp3");
  assert.equal(selected.custom, true);

  const fallback = resolveAlarmPath({
    customPath: path.join(directory, "missing.mp3"),
    customName: "Hilang.mp3",
    defaultPath: defaultAlarm,
  });
  assert.equal(fallback.path, defaultAlarm);
  assert.equal(fallback.name, "erbj-sirene-boa-207574.mp3");
  assert.equal(fallback.custom, false);
  fs.rmSync(directory, { recursive: true, force: true });
});

test("readAlarmFile returns bytes, MIME type, and display name", async () => {
  const result = await readAlarmFile(defaultAlarm);
  assert.equal(result.mimeType, "audio/mpeg");
  assert.equal(result.name, "erbj-sirene-boa-207574.mp3");
  assert.equal(result.bytes.length, fs.statSync(defaultAlarm).size);
});
