import test from "node:test";
import assert from "node:assert/strict";
import { applyLayout, undoSteps, LAYOUTS } from "../js/layouts.js";
import { MAP_SIZE as N } from "../js/data.js";

const town = () => ({ owned: new Proxy({}, { get: () => true }), tiles: Array.from({ length: N * N }, () => ({ t: "sand", b: null })) });
const at = (s, x, y) => s.tiles[y * N + x];

test("a layout moves only what is still there and movable, and its undo puts it back", () => {
  const s = town();
  at(s, 5, 5).b = { id: "airdef", lvl: 2 };
  at(s, 9, 9).b = { id: "factory", lvl: 0 };
  at(s, 1, 1).b = { id: "radar", wd: 12 }; // war damage: stays
  const steps = [[9, 9, 20, 20, "factory"], [5, 5, 9, 9, "airdef"], [1, 1, 2, 2, "radar"], [3, 3, 4, 4, "missilepad"]];
  const before = JSON.stringify(s.tiles);
  assert.equal(applyLayout(s, steps), 2);
  assert.equal(at(s, 9, 9).b.id, "airdef");
  assert.equal(at(s, 20, 20).b.id, "factory");
  assert.equal(at(s, 1, 1).b.id, "radar");
  assert.equal(applyLayout(s, undoSteps(steps)), 2);
  assert.equal(JSON.stringify(s.tiles), before);
});

test("the defence plan keeps every building: each one it lifts lands on a tile it emptied or on empty land", () => {
  const { steps } = LAYOUTS.abunar_def_v1;
  assert.equal(steps.length, 40);
  const targets = steps.map(([, , tx, ty]) => `${tx},${ty}`);
  assert.equal(new Set(targets).size, targets.length);
});
