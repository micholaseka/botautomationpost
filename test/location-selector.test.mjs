import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_CONFIG_PATH,
  DEFAULT_PRIORITIES,
  isRelevantSuggestion,
  loadLocationPriorities,
  normalizeLocationText,
  rankSuggestions,
  resolvePriorityTiers,
  suggestionTier,
  verifySelectedLabel,
} from "../desktop/services/location-selector.js";

const postalTarget = { value: "60111", kind: "postal_code", city: "Surabaya" };
const locationTarget = { value: "Surabaya", kind: "location", city: "Surabaya" };

test("normalizeLocationText applies NFKC, lowercase, punctuation, and whitespace rules", () => {
  assert.equal(
    normalizeLocationText("ＳＵＲＡＢＡＹＡ，ＥＡＳＴ　ＪＡＶＡ"),
    "surabaya east java",
  );
  assert.equal(normalizeLocationText("EAST JAWA TIMUR"), "east jawa timur");
  assert.equal(
    normalizeLocationText("Surabaya, East-Java!!!"),
    "surabaya east java",
  );
  assert.equal(
    normalizeLocationText("  Surabaya   East \n Java  "),
    "surabaya east java",
  );
  assert.equal(normalizeLocationText("６０１１１"), "60111");
});

test("resolvePriorityTiers replaces the postal token and drops empty tiers", () => {
  assert.deepEqual(resolvePriorityTiers(DEFAULT_PRIORITIES, { postalCode: "60111" }), [
    ["east java", "jawa timur"],
    ["indonesia"],
    ["60111"],
  ]);
  assert.deepEqual(resolvePriorityTiers(DEFAULT_PRIORITIES), [
    ["east java", "jawa timur"],
    ["indonesia"],
  ]);
});

test("isRelevantSuggestion gates by target value or city", () => {
  assert.equal(isRelevantSuggestion("Surabaya, East Java", postalTarget), true);
  assert.equal(isRelevantSuggestion("60111 Surabaya", postalTarget), true);
  assert.equal(isRelevantSuggestion("Malang, East Java", postalTarget), false);
  assert.equal(isRelevantSuggestion("", postalTarget), false);
});

test("suggestionTier assigns 1-based tiers in priority order", () => {
  const tiers = resolvePriorityTiers(DEFAULT_PRIORITIES, { postalCode: "60111" });
  assert.equal(suggestionTier("Surabaya, East Java", tiers), 1);
  assert.equal(suggestionTier("Surabaya, Jawa Timur", tiers), 1);
  assert.equal(suggestionTier("Surabaya, Indonesia", tiers), 2);
  assert.equal(suggestionTier("60111 Surabaya", tiers), 3);
  assert.equal(suggestionTier("Bandung", tiers), null);
});

test("PRD 5.4: tier 1 wins when all tiers are present", () => {
  const result = rankSuggestions(
    ["Surabaya, East Java", "Surabaya, Indonesia", "60111 Surabaya"],
    postalTarget,
  );
  assert.deepEqual(result, {
    status: "selected",
    index: 0,
    text: "Surabaya, East Java",
    tier: 1,
    candidateCount: 3,
    reason: null,
    relevantCount: 3,
  });
});

test("PRD 5.4: tier 2 wins when tier 1 is absent", () => {
  const result = rankSuggestions(
    ["Surabaya, Indonesia", "60111 Surabaya"],
    postalTarget,
  );
  assert.equal(result.status, "selected");
  assert.equal(result.index, 0);
  assert.equal(result.text, "Surabaya, Indonesia");
  assert.equal(result.tier, 2);
});

test("PRD 5.4: tier 3 wins when only the postal label is present", () => {
  const result = rankSuggestions(["60111 Surabaya"], postalTarget);
  assert.equal(result.status, "selected");
  assert.equal(result.index, 0);
  assert.equal(result.tier, 3);
});

test("PRD 5.4: equal best candidates are ambiguous instead of guessing", () => {
  const result = rankSuggestions(
    ["Surabaya, Jawa Timur", "Surabaya, East Java"],
    postalTarget,
  );
  assert.equal(result.status, "ambiguous");
  assert.equal(result.index, null);
  assert.equal(result.text, null);
  assert.equal(result.tier, 1);
  assert.equal(result.reason, "AMBIGUOUS_SUGGESTION");
  assert.equal(result.candidateCount, 2);
  assert.equal(result.relevantCount, 2);
});

test("exact target match wins over a broader same-tier label", () => {
  const exactTarget = {
    value: "Surabaya, East Java",
    kind: "location",
    city: "Surabaya",
  };
  const result = rankSuggestions(
    ["Surabaya, East Java, Indonesia", "Surabaya, East Java"],
    exactTarget,
  );
  assert.equal(result.status, "selected");
  assert.equal(result.index, 1);
  assert.equal(result.text, "Surabaya, East Java");
  assert.equal(result.tier, 1);
});

test("identical normalized labels are not treated as ambiguous", () => {
  const result = rankSuggestions(
    ["Surabaya, East Java", "Surabaya,  East Java"],
    postalTarget,
  );
  assert.equal(result.status, "selected");
  assert.equal(result.index, 0);
  assert.equal(result.text, "Surabaya, East Java");
});

test("location target requires the value in the suggestion, not only the city", () => {
  const streetTarget = {
    value: "JALAN A",
    kind: "location",
    city: "SURABAYA",
  };
  assert.equal(isRelevantSuggestion("Surabaya, East Java", streetTarget), false);
  assert.equal(
    isRelevantSuggestion("Jalan A, Surabaya, East Java", streetTarget),
    true,
  );
  const result = rankSuggestions(["Surabaya, East Java"], streetTarget);
  assert.equal(result.status, "skipped");
  assert.equal(result.reason, "NO_QUALIFIED_SUGGESTION");
  assert.equal(
    verifySelectedLabel("Surabaya, East Java", streetTarget).ok,
    false,
  );
});

test("PRD 5.4: irrelevant city is rejected by the relevance gate", () => {
  const result = rankSuggestions(["Malang, East Java"], postalTarget);
  assert.equal(result.status, "skipped");
  assert.equal(result.index, null);
  assert.equal(result.text, null);
  assert.equal(result.tier, null);
  assert.equal(result.candidateCount, 1);
  assert.equal(result.relevantCount, 0);
  assert.equal(result.reason, "NO_QUALIFIED_SUGGESTION");
});

test("PRD 5.4: empty dropdown returns NO_SUGGESTIONS", () => {
  const result = rankSuggestions([], postalTarget);
  assert.deepEqual(result, {
    status: "skipped",
    index: null,
    text: null,
    tier: null,
    candidateCount: 0,
    reason: "NO_SUGGESTIONS",
    relevantCount: 0,
  });
});

test("kind location ranks Surabaya and drops Malang", () => {
  const result = rankSuggestions(
    ["Malang, East Java", "Surabaya, East Java"],
    locationTarget,
  );
  assert.equal(result.status, "selected");
  assert.equal(result.index, 1);
  assert.equal(result.text, "Surabaya, East Java");
  assert.equal(result.tier, 1);
  assert.equal(result.relevantCount, 1);
});

test("verifySelectedLabel accepts a valid tier 1 label", () => {
  const result = verifySelectedLabel("Surabaya, East Java", postalTarget);
  assert.deepEqual(result, { ok: true, tier: 1, reason: "OK" });
});

test("verifySelectedLabel rejects an unrelated city", () => {
  const result = verifySelectedLabel("Malang, East Java", postalTarget);
  assert.equal(result.ok, false);
  assert.equal(result.reason, "LOCATION_VERIFY_FAILED");
});

test("loadLocationPriorities reads the real config file", () => {
  const tiers = loadLocationPriorities(DEFAULT_CONFIG_PATH);
  assert.equal(tiers.length, 3);
  assert.deepEqual(tiers, [
    ["east java", "jawa timur"],
    ["indonesia"],
    ["{postal_code}"],
  ]);
});

test("loadLocationPriorities falls back to defaults for a missing path", () => {
  const tiers = loadLocationPriorities("/nonexistent/location-priority.json");
  assert.deepEqual(tiers, DEFAULT_PRIORITIES);
});

test("AC-L1: rank returns the original suggestion text unchanged", () => {
  const weirdLabel = "Surabaya,  East Java";
  const result = rankSuggestions([weirdLabel], postalTarget);
  assert.equal(result.status, "selected");
  assert.equal(result.text, weirdLabel);
  assert.notEqual(result.text, normalizeLocationText(weirdLabel));
});
