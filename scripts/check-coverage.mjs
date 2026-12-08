import fs from "node:fs";

const report = fs.readFileSync("coverage.txt", "utf8");
const required = ["location-selector.js", "run-ledger.js"];
for (const file of required) {
  const line = report.split("\\n").find((entry) => entry.includes(file));
  const match = line?.match(/\\|\\s*([0-9]+(?:\\.[0-9]+)?)\\s*\\|/);
  if (!match || Number(match[1]) < 90) {
    throw new Error(`Coverage gate failed for ${file}: expected line coverage >= 90%`);
  }
}
console.log("Coverage gate passed: location-selector.js and run-ledger.js line coverage >= 90%.");
