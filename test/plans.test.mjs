import { test } from "node:test";
import assert from "node:assert/strict";
import { analyze } from "../js/sim.js";
import { applyPlan, layoutApply, layoutOf, makePlan, planMetrics, planOk } from "../js/plans.js";
import { autoplay } from "./balance.mjs";

const objs = (s) => s.tiles.map((t) => t.b).filter((b) => b && b.id !== "decopart");

test("a ready plan keeps every building (none lost, none twice) and is offered only when no number is worse", async () => {
  const s = autoplay(900, 2);
  const before = new Set(objs(s)), snap = s.tiles.map((t) => t.b);
  for (const style of ["grid", "rings"]) {
    const r = await makePlan(s, style, { budgetMs: 1500 });
    assert.deepEqual(s.tiles.map((t) => t.b), snap, "working out a plan changes nothing in the town");
    if (!r.tiles) continue;
    const w = { ...s, tiles: s.tiles.map((t) => ({ ...t })) };
    applyPlan(w, r.tiles);
    const after = objs(w);
    assert.equal(after.length, before.size, style);
    assert.equal(new Set(after).size, after.length, "no building twice");
    for (const b of after) assert.ok(before.has(b), "only the town's own buildings");
    if (r.ok) assert.ok(planOk(planMetrics(s), planMetrics(w)), "every number the same or better");
  }
});

test("a plan of one's own puts the buildings back where they were", () => {
  const s = autoplay(600, 3);
  const text = layoutOf(s), where = new Map(s.tiles.map((t, i) => [t.b, i]).filter(([b]) => b && b.id !== "decopart"));
  const { tiles, tray } = layoutApply(s, text);
  assert.equal(tray.length, 0);
  tiles.forEach((b, i) => { if (b && b.id !== "decopart") assert.equal(s.tiles[i].b.id, b.id); });
  assert.equal(tiles.filter((b) => b && b.id !== "decopart").length, where.size);
});
