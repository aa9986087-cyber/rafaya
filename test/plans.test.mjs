import { test } from "node:test";
import assert from "node:assert/strict";
import { layoutApply, layoutOf } from "../js/plans.js";
import { autoplay } from "./balance.mjs";

test("a plan of one's own puts the buildings back where they were", () => {
  const s = autoplay(600, 3);
  const text = layoutOf(s), where = new Map(s.tiles.map((t, i) => [t.b, i]).filter(([b]) => b && b.id !== "decopart"));
  const { tiles, tray } = layoutApply(s, text);
  assert.equal(tray.length, 0);
  tiles.forEach((b, i) => { if (b && b.id !== "decopart") assert.equal(s.tiles[i].b.id, b.id); });
  assert.equal(tiles.filter((b) => b && b.id !== "decopart").length, where.size);
});

test("half-done work: what was in the store when saved goes back to the store, what is in the store now finds its place", () => {
  const s = autoplay(600, 3);
  const full = layoutOf(s);
  // saved half-done: two homes were in the store then
  const homes = s.tiles.map((t, i) => [t.b, i]).filter(([b]) => b?.id === "house").slice(0, 2);
  assert.equal(homes.length, 2);
  const half = full.split(";").filter((l) => !homes.some(([, i]) => l.startsWith(`${i}:`))).join(";");
  const a = layoutApply(s, half);
  assert.equal(a.tray.length, 2, "the two homes wait in the store");
  // later, with everything lifted into the store, the full plan puts all of them back
  const loose = s.tiles.map((t) => t.b).filter((b) => b && b.id !== "decopart" && !(b.build > 0 || b.wd > 0 || b.flat || b.ruin > 0));
  const w = { ...s, tiles: s.tiles.map((t) => ({ ...t, b: loose.includes(t.b) || t.b?.id === "decopart" ? null : t.b })) };
  const b = layoutApply(w, full, loose);
  assert.equal(b.tray.length, 0, "nothing left over");
  const placed = b.tiles.filter((x) => x && x.id !== "decopart");
  assert.equal(new Set(placed).size, placed.length, "no building twice");
});
