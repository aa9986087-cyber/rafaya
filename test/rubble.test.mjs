// ابو طربي (6 Dec 2026): «شلت الردام وبنيت جديد ويتهدم»: a cleared spot is razed once, for the building that fell.
import test from "node:test";
import assert from "node:assert/strict";
import { WarServer, memWarDb } from "../js/warserver.js";

test("a spot cleared of rubble is razed once (with its time and level); a damaged building taken down takes its damage with it", () => {
  let now = Date.UTC(2026, 11, 1);
  const war = new WarServer(memWarDb(), { town: () => null, player: () => null }, { now: () => now, rand: () => 0.5 });
  war.db.put("dmg", "10:60:60", { x: 60, y: 60, bid: "house", wd: 100, flat: true, lvl: 3, at: now, clr: { start: now - 2, end: now - 1 } }, { k1: "10", at: now });
  war.db.put("dmg", "10:62:60", { x: 62, y: 60, bid: "house", wd: 50, at: now }, { k1: "10", at: now });
  assert.deepEqual(war.cleared(10, [{ x: 60, y: 60, id: "house" }, { x: 62, y: 60, id: "house" }]), [{ x: 60, y: 60, bid: "house", lvl: 3, end: now - 1 }]);
  assert.equal(war.cleared(10, [{ x: 60, y: 60, id: "house" }]).length, 1); // the house at 62:60 gone from the save
  assert.equal(war.db.get("dmg", "10:62:60"), null);
  assert.equal(war.cleared(10, []).length, 0);
  assert.equal(war.db.get("dmg", "10:60:60"), null);
});
