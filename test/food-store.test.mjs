// The pantry (the owner, 8 Dec 2026): one store for all food, a million to start, silos add half a million per level.
import test from "node:test";
import assert from "node:assert/strict";
import { foodStoreCap } from "../js/jouf-market.js";

test("a million to start; each silo adds half a million per level", () => {
  assert.equal(foodStoreCap([]), 1000000);
  assert.equal(foodStoreCap([0]), 1500000);
  assert.equal(foodStoreCap([3]), 3000000);
  assert.equal(foodStoreCap([0, 1]), 2500000);
});
