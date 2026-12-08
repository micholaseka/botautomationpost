import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { rankSuggestions } from "../desktop/services/location-selector.js";

const fixture = JSON.parse(fs.readFileSync(path.join(process.cwd(), "test/fixtures/location-suggestions.json"), "utf8"));

test("location fixture covers at least 100 suggestions", () => {
  assert.ok(fixture.length >= 100);
});

test("fixture selects target city or skips unrelated suggestions", () => {
  for (const entry of fixture) {
    const result = rankSuggestions([entry.text], entry.target);
    if (result.status === "selected") {
      assert.match(result.text, new RegExp(entry.target.city, "i"), `${entry.text} selected wrong city`);
    } else {
      assert.equal(result.status, "skipped");
    }
  }
});

test("location and postal targets preserve exact input values", () => {
  const location = fixture.find((entry) => entry.target.kind === "location");
  const postal = fixture.find((entry) => entry.target.kind === "postal_code");
  assert.equal(rankSuggestions([location.text], location.target).text, location.text);
  assert.equal(rankSuggestions([postal.text], postal.target).text, postal.text);
});
