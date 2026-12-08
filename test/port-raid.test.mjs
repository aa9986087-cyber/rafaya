// «السرقة» between two real towns' ports (the owner, 5–7 Dec 2026): rob, catch, the bigger town's right, compensation.
import test from "node:test";
import assert from "node:assert/strict";
import { newGame, pack } from "../js/sim.js";
import { PORT_RAID } from "../js/port.js";
import { WarServer, memWarDb } from "../js/warserver.js";

const MIN = 60000, HOUR = 3600000;
function two({ thiefEra = 3, victimEra = 4 } = {}) {
  let now = Date.UTC(2026, 11, 7);
  const towns = new Map(), players = new Map();
  const world = { town: (p) => towns.get(p) || null, player: (n) => players.get(n) || null };
  const war = new WarServer(memWarDb(), world, { now: () => now, rand: () => 0.5 });
  for (const [plot, name, town, era] of [[10, "أبو", "الرافعية", thiefEra], [20, "بو", "المرسى", victimEra]]) {
    const s = newGame(plot, { site: "world", name: town }); s.era = era; s.money = 40000000; s.war = { seq: 0 };
    players.set(name, { name, plot, created: now - 30 * 24 * HOUR });
    towns.set(plot, { plot, owner: name, town, era, pop: 5000, updated: now, snapshot: pack(s), s });
  }
  for (const plot of [10, 20]) { const a = war.acct(plot), port = war.portOf(a); port.built = true; port.ships[0] = { up: 0, state: "dock" }; war.saveAcct(plot, a); }
  let n = 0;
  const T = { name: "أبو", plot: 10, created: now - 30 * 24 * HOUR }, V = { name: "بو", plot: 20, created: now - 30 * 24 * HOUR };
  const act = (me, kind, extra = {}) => war.handle("port", { req: `r${++n}`, kind, ...extra }, me);
  return { war, act, T, V, tick: (ms) => { now += ms; } };
}

test("a robbery: a docked ship takes 30% of a ship at sea after 3 minutes; the robbed ship comes home with the rest", () => {
  const W = two();
  W.act(W.V, "send", { ship: 0 }); W.tick(15 * MIN); // full: 30 sardines
  const sea = W.war.handle("portsea", { to: 20 }, W.T);
  assert.equal(sea.ships.length, 1); assert.equal(sea.ships[0].load.sardine, 30);
  const r = W.act(W.T, "raid", { to: 20, ship: 0, with: 0 });
  assert.equal(r.ok, true, r.error); assert.equal(r.raid.take.sardine, 9);
  assert.match(W.act(W.T, "raid", { to: 20, ship: 0, with: 0 }).error, /انسرقت|راسية/);
  assert.match(W.act(W.V, "recall", { ship: 0 }).error, /يسرقها/);
  assert.equal(W.war.handle("state", {}, W.V).port.raids.in.length, 1);
  W.tick(3 * MIN);
  const t = W.war.handle("state", {}, W.T).port, v = W.war.handle("state", {}, W.V).port;
  assert.equal(t.wh.sardine, 9); assert.equal(t.ships[0].state, "dock");
  assert.equal(v.wh.sardine, 21); assert.equal(v.ships[0].state, "dock");
});

test("caught in time: nothing taken, a reward by stage, and a bigger town gets its hour", () => {
  const W = two();
  W.act(W.V, "send", { ship: 0 }); W.tick(15 * MIN);
  const id = W.act(W.T, "raid", { to: 20, ship: 0, with: 0 }).raid.id;
  W.tick(MIN);
  const c = W.act(W.V, "catch", { raid: id });
  assert.equal(c.ok, true, c.error); assert.equal(c.reward, PORT_RAID.reward[4]); assert.equal(c.right, true);
  assert.equal(c.port.raids.rights.length, 1);
  W.tick(3 * MIN);
  assert.equal(W.war.handle("state", {}, W.T).port.wh.sardine || 0, 0);
  // sink: the thief's ship is gone
  W.act(W.T, "level"); // nothing (no fish): the thief keeps only the rowing boat
  const s = W.act(W.V, "right", { raid: id, how: "sink" });
  assert.equal(s.ok, true, s.error);
  assert.equal(W.war.handle("state", {}, W.T).port.ships[0].own, false);
});

test("same stage: caught, and the same right as a bigger town (the owner, 8 Dec 2026)", () => {
  const W = two({ thiefEra: 4, victimEra: 4 });
  W.act(W.V, "send", { ship: 0 }); W.tick(15 * MIN);
  const id = W.act(W.T, "raid", { to: 20, ship: 0, with: 0 }).raid.id;
  const c = W.act(W.V, "catch", { raid: id });
  assert.equal(c.right, true); assert.equal(c.port.raids.rights.length, 1);
});

test("sink: a thief's ship out at sea sinks too (the owner, 8 Dec 2026)", () => {
  const W = two();
  W.act(W.V, "send", { ship: 0 }); W.tick(15 * MIN);
  const id = W.act(W.T, "raid", { to: 20, ship: 0, with: 0 }).raid.id;
  W.act(W.V, "catch", { raid: id });
  assert.equal(W.act(W.T, "send", { ship: 0 }).ok, true);
  assert.equal(W.act(W.V, "right", { raid: id, how: "sink" }).ok, true);
  assert.equal(W.war.handle("state", {}, W.T).port.ships[0].own, false);
});

test("a bigger thief: caught, but no right", () => {
  const W = two({ thiefEra: 5, victimEra: 4 });
  W.act(W.V, "send", { ship: 0 }); W.tick(15 * MIN);
  const id = W.act(W.T, "raid", { to: 20, ship: 0, with: 0 }).raid.id;
  const c = W.act(W.V, "catch", { raid: id });
  assert.equal(c.right, false); assert.equal(c.port.raids.rights.length, 0);
});

test("compensation: twice the fish in 15 minutes; unpaid, the bigger town picks war or forgive", () => {
  const W = two();
  W.act(W.V, "send", { ship: 0 }); W.tick(15 * MIN);
  const id = W.act(W.T, "raid", { to: 20, ship: 0, with: 0 }).raid.id;
  W.act(W.V, "catch", { raid: id });
  assert.equal(W.act(W.V, "right", { raid: id, how: "comp" }).ok, true);
  const debt = W.war.handle("state", {}, W.T).port.raids.debts[0];
  assert.equal(debt.amount.sardine, 18);
  assert.match(W.act(W.T, "pay", { raid: id, how: "pay" }).error, /ما عندك/);
  const a = W.war.acct(10); W.war.portOf(a).wh = { sardine: 50 }; W.war.saveAcct(10, a);
  assert.equal(W.act(W.T, "pay", { raid: id, how: "pay" }).ok, true);
  assert.equal(W.war.handle("state", {}, W.T).port.wh.sardine, 32);
  assert.equal(W.war.handle("state", {}, W.V).port.raids.rights.length, 0);
  // a second robbery, unpaid this time
  assert.equal(W.act(W.V, "recall", { ship: 0 }).ok, true); // caught: the ship was never robbed, it comes home full
  W.act(W.V, "send", { ship: 0 }); W.tick(15 * MIN);
  const id2 = W.act(W.T, "raid", { to: 20, ship: 0, with: 0 }).raid.id;
  W.act(W.V, "catch", { raid: id2 }); W.act(W.V, "right", { raid: id2, how: "comp" });
  W.tick(16 * MIN);
  const v = W.war.handle("state", {}, W.V).port.raids.rights[0];
  assert.equal(v.unpaid, true);
  assert.equal(W.act(W.V, "right", { raid: id2, how: "forgive" }).ok, true);
});

test("protection keeps robbers off", () => {
  const W = two();
  W.act(W.V, "protect"); W.act(W.V, "send", { ship: 0 }); W.tick(15 * MIN);
  assert.match(W.act(W.T, "raid", { to: 20, ship: 0, with: 0 }).error, /حماية/);
});
