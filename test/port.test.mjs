// «الميناء» (the owner, 7 Dec 2026): ships fish in real time on the server, the warehouse, the yard, upgrades, protection, pearls.
import test from "node:test";
import assert from "node:assert/strict";
import { newGame, pack } from "../js/sim.js";
import { PORT_SHIPS, PORT_LEVELS, PORT_PROTECT, PORT_BUILD, portCap, portSum, portAtSea } from "../js/port.js";
import { WarServer, memWarDb } from "../js/warserver.js";

const MIN = 60000, HOUR = 3600000;
function makeWorld({ era = 3, money = 40000000, rand = () => 0.5, built = true } = {}) {
  let now = Date.UTC(2026, 11, 7);
  const towns = new Map(), players = new Map();
  const world = { town: (p) => towns.get(p) || null, player: (n) => players.get(n) || null };
  const war = new WarServer(memWarDb(), world, { now: () => now, rand });
  const s = newGame(11, { site: "world", name: "الرافعية" }); s.era = era; s.money = money; s.war = { seq: 0 };
  players.set("أبو", { name: "أبو", plot: 10, created: now - 3 * 24 * HOUR });
  towns.set(10, { plot: 10, owner: "أبو", town: "الرافعية", era, pop: 5000, updated: now, snapshot: pack(s), s });
  let n = 0;
  const act = (kind, extra = {}) => war.handle("port", { req: `r${++n}`, kind, ...extra }, { name: "أبو", plot: 10 });
  if (built) { const a = war.acct(10), port = war.portOf(a); port.built = true; port.ships[0] = { up: 0, state: "dock" }; war.saveAcct(10, a); }
  return { war, act, me: { name: "أبو", plot: 10 }, tick: (ms) => { now += ms; } };
}

test("the port opens at «محافظة», with the rowing boat at its pier", () => {
  assert.match(makeWorld({ era: 2 }).act("sendAll").error, /المحافظة/);
  const W = makeWorld(), st = W.war.handle("state", {}, W.me).port;
  assert.equal(st.open, true);
  assert.equal(st.ships[0].own, true); assert.equal(st.ships[0].state, "dock");
  assert.equal(st.ships[1].own, false);
  assert.equal(st.whCap, PORT_LEVELS[0].wh);
});

test("the port is built once, for riyals, and comes with the rowing boat", () => {
  const W = makeWorld({ built: false });
  assert.equal(W.war.handle("state", {}, W.me).port.built, false);
  assert.match(W.act("sendAll").error, /ابنِ الميناء/);
  const b = W.act("buildPort");
  assert.equal(b.ok, true, b.error); assert.equal(b.charge.amount, PORT_BUILD.money);
  assert.match(W.act("buildPort").error, /ينبني/);
  W.tick(PORT_BUILD.mins * MIN);
  const st = W.war.handle("state", {}, W.me).port;
  assert.equal(st.built, true); assert.equal(st.ships[0].state, "dock");
  assert.equal(W.act("send", { ship: 0 }).ok, true);
});

test("a trip: fishes in real minutes while away, comes home on call, fills the warehouse", () => {
  const W = makeWorld();
  assert.equal(W.act("send", { ship: 0 }).ok, true);
  assert.match(W.act("send", { ship: 0 }).error, /مو بالميناء/);
  W.tick(7.5 * MIN);
  const half = W.war.handle("state", {}, W.me).port.ships[0];
  assert.equal(half.full, false); assert.equal(half.load.sardine, 15); // half the trip: half the catch (the roll at 0.5 is the base)
  W.tick(8 * MIN);
  const r = W.act("recall", { ship: 0 });
  assert.equal(r.ok, true); assert.equal(r.got.sardine, 30);
  assert.equal(r.port.wh.sardine, 30); assert.equal(r.port.ships[0].state, "dock");
});

test("a full ship left at sea spoils: 10% an hour after the first hour, half at most", () => {
  const sea = { at: 0, roll: { sardine: 100 } }, trip = PORT_SHIPS[0].trip * MIN;
  assert.equal(portAtSea(0, sea, trip + 59 * MIN).load.sardine, 100);
  assert.equal(portAtSea(0, sea, trip + 61 * MIN).load.sardine, 90);
  assert.equal(portAtSea(0, sea, trip + 3.5 * HOUR).load.sardine, 70);
  assert.equal(portAtSea(0, sea, trip + 20 * HOUR).load.sardine, 50);
});

test("the yard, upgrades and the port's levels are paid in fish; the warehouse has its size", () => {
  const W = makeWorld();
  assert.match(W.act("build", { ship: 1 }).error, /ساردين/);
  const a = W.war.acct(10); W.war.portOf(a).wh = { sardine: 900, salmon: 500 }; W.war.saveAcct(10, a);
  const b = W.act("build", { ship: 1 });
  assert.equal(b.ok, true, b.error); assert.equal(b.charge.amount, 50000); assert.equal(b.port.wh.sardine, 700);
  assert.equal(b.port.ships[1].state, "yard");
  assert.match(W.act("build", { ship: 2 }).error, /يتسع/); // level 1: two ships
  W.tick(10 * MIN);
  assert.equal(W.war.handle("state", {}, W.me).port.ships[1].state, "dock");
  assert.equal(W.act("upgrade", { ship: 0 }).ok, true); // 100 sardines
  assert.deepEqual(W.war.handle("state", {}, W.me).port.ships[0].cap, portCap(0, 1));
  const l = W.act("level");
  assert.equal(l.ok, true, l.error); assert.equal(l.port.lvl, 1); assert.equal(l.port.whCap, PORT_LEVELS[1].wh);
  assert.equal(l.port.wh.sardine, 300); assert.equal(l.port.wh.salmon, 300);
  // a full warehouse: what does not fit is lost
  const a2 = W.war.acct(10); W.war.portOf(a2).wh = { sardine: PORT_LEVELS[1].wh - 10 }; W.war.saveAcct(10, a2);
  W.act("send", { ship: 0 }); W.tick(16 * MIN);
  const r = W.act("recall", { ship: 0 });
  assert.equal(r.got.sardine, 10); assert.equal(r.lost, portCap(0, 1).sardine - 10);
  assert.equal(portSum(r.port.wh), PORT_LEVELS[1].wh);
});

test("protection: by the stage's price, eight hours, once a day", () => {
  const W = makeWorld({ era: 4 });
  const p = W.act("protect");
  assert.equal(p.ok, true); assert.equal(p.charge.amount, PORT_PROTECT.money[4]);
  assert.match(W.act("protect").error, /شغالة/);
  W.tick(9 * HOUR); assert.match(W.act("protect").error, /مرة كل يوم/);
  W.tick(15 * HOUR); assert.equal(W.act("protect").ok, true);
});

test("the giant ship finds pearls on a full trip; they go to the town's pearls", () => {
  const W = makeWorld({ era: 5, rand: () => 0.1 });
  const a = W.war.acct(10), port = W.war.portOf(a);
  port.lvl = 4; port.ships[5] = { up: 3, state: "dock" }; W.war.saveAcct(10, a);
  W.act("send", { ship: 5 });
  W.tick(30 * MIN); assert.equal(W.act("recall", { ship: 5 }).pearls, 0); // called home early: no pearls
  W.act("send", { ship: 5 }); W.tick(61 * MIN);
  const r = W.act("recall", { ship: 5 });
  assert.ok(r.pearls >= 1 && r.pearls <= 3, String(r.pearls));
  assert.equal(r.port.pearl, r.pearls);
});

test("fish from the port go to «سوق الجوف» as «أسماك», from the warehouse", () => {
  const W = makeWorld();
  const a = W.war.acct(10); W.war.portOf(a).wh = { sardine: 50, whale: 2 }; W.war.saveAcct(10, a);
  assert.match(W.act("sell", { fish: "whale", n: 1 }).error, /ما ينحط/);
  assert.match(W.act("sell", { fish: "sardine", n: 60 }).error, /الكمية/);
  const r = W.act("sell", { fish: "sardine", n: 20 });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.port.wh.sardine, 30);
  assert.ok(r.fish >= 20);
});

test("three ships at most (the owner, 7 Dec 2026): he scraps one to build another, and older fleets stay", () => {
  assert.ok(PORT_LEVELS.every((l) => l.ships <= 3));
  const W = makeWorld({ era: 5 }), a = W.war.acct(10), port = W.war.portOf(a);
  port.lvl = PORT_LEVELS.length - 1; port.ships[1] = { up: 0, state: "dock" }; port.ships[2] = { up: 2, state: "dock" };
  port.wh = { clown: 500, hamour: 500 }; W.war.saveAcct(10, a);
  assert.match(W.act("build", { ship: 5 }).error, /فكّ/);
  assert.match(W.act("scrap", { ship: 4 }).error, /ما عندك/);
  const s = W.act("scrap", { ship: 1 });
  assert.equal(s.ok, true, s.error); assert.equal(s.port.ships[1].own, false);
  const b = W.act("build", { ship: 5 });
  assert.equal(b.ok, true, b.error); assert.equal(b.port.ships[5].state, "yard");
  assert.match(W.act("scrap", { ship: 5 }).error, /راسية/);
  const W2 = makeWorld(), a2 = W2.war.acct(10); for (const i of [1, 2, 3, 4]) W2.war.portOf(a2).ships[i] = { up: 0, state: "dock" }; W2.war.saveAcct(10, a2);
  assert.equal(W2.war.handle("state", {}, W2.me).port.ships.filter((x) => x.own).length, 5);
  assert.equal(W2.act("sendAll").ok, true);
});
