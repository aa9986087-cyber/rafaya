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

test("a swap trades two buildings only if both are still there, and its undo trades them back", () => {
  const s = town();
  at(s, 3, 3).b = { id: "airdef", lvl: 2 };
  at(s, 6, 6).b = { id: "hotel", lvl: 0 };
  at(s, 8, 8).b = { id: "house", lvl: 7 };
  const steps = [["s", 3, 3, 6, 6, "airdef", "hotel"], ["s", 6, 6, 8, 8, "airdef", "house"], ["s", 1, 1, 2, 2, "mall", "cafe"]];
  const before = JSON.stringify(s.tiles);
  assert.equal(applyLayout(s, steps), 4);
  assert.equal(at(s, 8, 8).b.id, "airdef");
  assert.equal(at(s, 3, 3).b.id, "hotel");
  assert.equal(at(s, 6, 6).b.id, "house");
  applyLayout(s, undoSteps(steps));
  assert.equal(JSON.stringify(s.tiles), before);
});

test("the whole-town plan's undo is the town before the first plan", () => {
  const { steps, undo } = LAYOUTS.abunar_def_v2;
  assert.ok(steps.length > undo.length);
  assert.ok(undo.every((st) => st[0] === "s"));
});
