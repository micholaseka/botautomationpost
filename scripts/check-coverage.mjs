import fs from "node:fs";

const report = fs.readFileSync("coverage.txt", "utf8");
// run-controller.js is intentionally not gated at 90% line coverage: it is
// Playwright orchestration, and its safety-critical branches are covered by
// test/run-lifecycle.test.mjs without a real browser. The pure ranking and
// ledger modules below must stay at or above 90% line coverage.
const required = ["location-selector.js", "run-ledger.js"];
for (const file of required) {
  const line = report
    .split(/\r?\n/)
    .find((entry) => entry.includes(file));
  const match = line?.match(/\|\s*([0-9]+(?:\.[0-9]+)?)\s*\|/);
  if (!match || Number(match[1]) < 90) {
    throw new Error(`Coverage gate failed for ${file}: expected line coverage >= 90%`);
  }
}
console.log("Coverage gate passed: location-selector.js and run-ledger.js line coverage >= 90%.");
