import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AutomationService } from "../desktop/services/automation.js";
import { MAX_TITLE_LENGTH } from "../desktop/services/listing-utils.js";

const testDirectory = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(testDirectory, "..");

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

// 1x1 transparent PNG; enough for extension/signature validation.
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

function payloadFor(title, photo) {
  return {
    photos: [photo],
    title,
    price: "1000",
    locationTargets: [{ value: "Surabaya", kind: "location", city: "Surabaya" }],
    locations: ["Surabaya"],
    category: "vehicles",
    subcategory: "",
    condition: "new",
    loops: 1,
    maxPosts: 1,
    locationCity: "Surabaya",
  };
}

test("title limit is 99 characters across UI, IPC validation, and payload validation", async () => {
  assert.equal(MAX_TITLE_LENGTH, 99);

  const html = read("desktop/renderer/index.html");
  assert.match(html, /<input[^>]*id="title"[^>]*maxlength="99"/);
  assert.match(html, /Maksimal 99 karakter/);

  const app = read("desktop/renderer/app.js");
  assert.match(app, /const MAX_TITLE_LENGTH = 99;/);
  assert.match(app, /els\.title\.value\.trim\(\)\.length > MAX_TITLE_LENGTH/);

  const main = read("desktop/main.js");
  assert.match(main, /MAX_TITLE_LENGTH/);
  assert.match(main, /payload\.title\.trim\(\)\.length > MAX_TITLE_LENGTH/);
  assert.doesNotMatch(main, /payload\.title\.trim\(\)\.length > 200/);
});

test("validatePayload accepts 99-character titles and rejects 100", async () => {
  const photo = path.join(os.tmpdir(), `title-limit-${process.pid}.png`);
  fs.writeFileSync(photo, TINY_PNG);
  try {
    const automation = new AutomationService({
      sessionDirectory: path.join(os.tmpdir(), "title-limit-test"),
    });

    const accepted = await automation.validatePayload(
      payloadFor("A".repeat(MAX_TITLE_LENGTH), photo),
    );
    assert.equal(accepted.title.length, MAX_TITLE_LENGTH);

    await assert.rejects(
      () => automation.validatePayload(payloadFor("A".repeat(MAX_TITLE_LENGTH + 1), photo)),
      /maksimal 99 karakter/i,
    );
  } finally {
    fs.rmSync(photo, { force: true });
  }
});
