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

test("price input formats thousands with dots while typing", () => {
  const html = read("desktop/renderer/index.html");
  assert.match(
    html,
    /<input[^>]*type="text"[^>]*id="price"[^>]*inputmode="numeric"[^>]*placeholder="1\.500\.000"/,
  );
  assert.match(html, /Pemisah ribuan titik ditambahkan otomatis/);
  assert.doesNotMatch(html, /<input[^>]*type="number"[^>]*id="price"/);

  const app = read("desktop/renderer/app.js");
  assert.match(app, /function formatPriceInput\(value\)/);
  assert.match(app, /els\.price\.addEventListener\("input", handlePriceInput\)/);
  assert.match(app, /digits\.replace\(\/\\B\(\?=\(\\d\{3\}\)\+\(\?!\\d\)\)\/g, "\."\)/);
});
