// The pantry's room (the owner, 8 Dec 2026): 4 days of need per food, and the silos add a day per level.
import test from "node:test";
import assert from "node:assert/strict";
import { FOOD_STORE, foodStoreDays, foodStoreCap } from "../js/jouf-market.js";

test("the pantry keeps 4 days without silos, exactly as before", () => {
  assert.equal(foodStoreDays([]), 4);
  assert.equal(foodStoreCap(100, 4), 100 * 96); // the old rule: need × 96 hours
  assert.equal(foodStoreCap(1, 4), 240);        // and its least
});

test("each working silo adds a day per level, up to the most", () => {
  assert.equal(foodStoreDays([0]), 5);
  assert.equal(foodStoreDays([3]), 8);
  assert.equal(foodStoreDays([0, 1]), 7);
  assert.equal(foodStoreDays([3, 3, 3, 3, 3]), FOOD_STORE.maxDays);
  assert.equal(foodStoreCap(100, 8), 100 * 24 * 8);
});
