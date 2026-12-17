import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPostingPlan,
  clampMaxPosts,
  estimateRunMinutes,
  formatPriceInput,
  parsePriceInput,
} from "../desktop/services/listing-utils.js";

test("formatPriceInput adds Indonesian thousands separators", () => {
  assert.equal(formatPriceInput("1500000"), "1.500.000");
  assert.equal(formatPriceInput("1500"), "1.500");
  assert.equal(formatPriceInput("999"), "999");
  assert.equal(formatPriceInput("Rp 1.500.000"), "1.500.000");
  assert.equal(formatPriceInput("001500"), "1.500");
  assert.equal(formatPriceInput("0"), "0");
  assert.equal(formatPriceInput(""), "");
  assert.equal(formatPriceInput("abc"), "");
  assert.equal(parsePriceInput(formatPriceInput("1500000")), "1500000");
});

test("parsePriceInput keeps a decimal comma as a decimal, never as thousands", () => {
  assert.equal(parsePriceInput("1,5"), "1.5");
  assert.equal(parsePriceInput("0,5"), "0.5");
  assert.equal(parsePriceInput("12,75"), "12.75");
});

test("parsePriceInput reads thousand separators in Indonesian and English formats", () => {
  assert.equal(parsePriceInput("1.500"), "1500");
  assert.equal(parsePriceInput("1,500"), "1500");
  assert.equal(parsePriceInput("Rp 1.500.000"), "1500000");
  assert.equal(parsePriceInput("1,500,000"), "1500000");
  assert.equal(parsePriceInput("1.500,50"), "1500.5");
  assert.equal(parsePriceInput("1,500.50"), "1500.5");
  assert.equal(parsePriceInput("150000"), "150000");
});

test("parsePriceInput rejects empty and non-numeric input", () => {
  assert.equal(parsePriceInput(""), "");
  assert.equal(parsePriceInput("abc"), "");
  assert.equal(parsePriceInput(null), "");
});

test("clampMaxPosts applies a safe default and hard ceiling", () => {
  assert.equal(clampMaxPosts(undefined, 100), 100);
  assert.equal(clampMaxPosts(0, 100), 100);
  assert.equal(clampMaxPosts("25", 100), 25);
  assert.equal(clampMaxPosts(1000), 200);
  assert.equal(clampMaxPosts(5000, 100), 200);
});

test("buildPostingPlan orders loops then locations and caps the total", () => {
  const targets = [
    { value: "60111", kind: "postal_code", city: "SURABAYA" },
    { value: "JALAN A", kind: "location", city: "SURABAYA" },
  ];
  const result = buildPostingPlan(targets, 3, 4);
  assert.equal(result.planned, 6);
  assert.equal(result.capped, true);
  assert.equal(result.plan.length, 4);
  assert.deepEqual(
    result.plan.map(({ value, loop }) => ({ value, loop })),
    [
      { value: "60111", loop: 1 },
      { value: "JALAN A", loop: 1 },
      { value: "60111", loop: 2 },
      { value: "JALAN A", loop: 2 },
    ],
  );
});

test("estimateRunMinutes gives a positive estimate", () => {
  assert.equal(estimateRunMinutes(0), 0);
  assert.equal(estimateRunMinutes(1), 1);
  assert.equal(estimateRunMinutes(40), 30);
});
