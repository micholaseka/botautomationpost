import test from "node:test";
import assert from "node:assert/strict";
import { openLocationDatabase } from "../desktop/services/location-db.js";

test("queries imported locations by city and postal code", () => {
  const db = openLocationDatabase("data/locations.sqlite");
  assert.ok(db.byCity("SURABAYA").length > 0);
  assert.equal(db.byPostal("60111")[0].kind, "postal_code");
  db.close();
});
