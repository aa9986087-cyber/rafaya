// «المطار العسكري» (the owner, 6 Dec 2026): the building's dinars, the three planes, a sortie and «B-52»'s hidden name.
import test from "node:test";
import assert from "node:assert/strict";
import { newGame, pack, idx, cantBuild } from "../js/sim.js";
import { WAR, WEAPONS, PLANES, AIRBASE_PRICE, ANON_TOWN, PEARL_ON, planePearl, weaponBlocker, milProfile } from "../js/war.js";
import { B } from "../js/data.js";
import { WarServer, memWarDb } from "../js/warserver.js";

const HOUR = 3600000, MIN = 60000;
function makeWorld() {
  let now = Date.UTC(2026, 11, 1);
  const towns = new Map(), players = new Map();
  const world = { town: (p) => towns.get(p) || null, player: (n) => players.get(n) || null };
  const war = new WarServer(memWarDb(), world, { now: () => now, rand: () => 0.5 });
  const addTown = (plot, name, { era = 3, money = 40000000, mil = [] } = {}) => {
    const s = newGame(plot + 1, { site: "world", name });
    s.era = era; s.money = money; s.war = { seq: 0 };
    for (const [x, y, id, lvl = 0] of mil) s.tiles[idx(x, y)].b = { id, lvl, res: 0, cond: 100 };
    players.set(name, { name, plot, created: now - 3 * 24 * HOUR });
    towns.set(plot, { plot, owner: name, town: name, era, pop: 2000, updated: now, snapshot: pack(s), s });
    if (mil.some((m) => m[2] === "airbase")) { const x = war.acct(plot); war.airOf(x).permit = now; war.saveAcct(plot, x); } // its 3 dinars paid
    return { name, plot, created: now - 3 * 24 * HOUR };
  };
  return { war, addTown, tick: (ms) => { now += ms; }, now: () => now };
}
const BASE = [[34, 34, "milhq"], [36, 34, "dronebase"], [38, 34, "missilepad"], [40, 34, "radar"], [42, 34, "airdef"]];
let n = 0;
const req = () => `a${++n}`;

test("the airport: 5 million riyals in the game, 3 dinars on the server, from a governorate, after the command centre", () => {
  assert.equal(B.airbase.cost, 5000000);
  assert.equal(AIRBASE_PRICE.dinar, 3);
  const s = newGame(2, { site: "world" }); s.world = { plot: 1 }; s.era = 3; s.money = 6e6;
  assert.match(cantBuild(s, 40, 40, "airbase"), /مركز القيادة/);
  s.tiles[idx(30, 30)].b = { id: "milhq", lvl: 0, res: 0, cond: 100 };
  assert.equal(cantBuild(s, 40, 40, "airbase"), "");
  const W = makeWorld(), a = W.addTown(10, "الرافعية", { mil: BASE });
  assert.match(W.war.handle("air", { req: req(), kind: "permit" }, a).error, /دينار/);
  W.war.addDinar(a.plot, 4, "test");
  const r = W.war.handle("air", { req: req(), kind: "permit" }, a);
  assert.equal(r.ok, true); assert.equal(r.paid, 3);
  assert.equal(W.war.handle("air", { req: req(), kind: "permit" }, a).paid, 0); // never twice
  assert.equal(W.war.dinarOf(a.plot), 1);
});

test("the planes: bought once each from a standing airport, for riyals, dinars and pearls; their bombs are never sold", () => {
  const W = makeWorld(), a = W.addTown(10, "الرافعية", { mil: BASE });
  W.war.addDinar(a.plot, 40, "test");
  assert.match(W.war.handle("air", { req: req(), kind: "buy", plane: "f15" }, a).error, /المطار العسكري/);
  const W2 = makeWorld(), b = W2.addTown(10, "الرافعية", { mil: [...BASE, [50, 50, "airbase"]] });
  W2.war.addDinar(b.plot, 30, "test");
  { const x = W2.war.acct(b.plot); x.pearl = 100; W2.war.saveAcct(b.plot, x); }
  const r = W2.war.handle("air", { req: req(), kind: "buy", plane: "f15" }, b);
  assert.equal(r.ok, true);
  assert.equal(r.charge.amount, PLANES.f15.money);
  assert.equal(W2.war.dinarOf(b.plot), 30 - PLANES.f15.dinar);
  assert.equal(r.air.planes.f15, 1);
  assert.match(W2.war.handle("air", { req: req(), kind: "buy", plane: "f15" }, b).error, /بالحظيرة/);
  assert.equal(W2.war.handle("air", { req: req(), kind: "buy", plane: "b52" }, b).ok, true); // 20 dinars left: 15 go
  assert.match(W2.war.handle("air", { req: req(), kind: "buy", plane: "spit" }, b).ok ? "" : "x", /^$/); // and the last 5
  assert.equal(W2.war.dinarOf(b.plot), 0);
  assert.match(W2.war.handle("buy", { req: req(), kind: "f15m", n: 1 }, b).error, /ما تنباع/);
  assert.equal(weaponBlocker(milProfile([]), "spitb"), "يحتاج «المطار العسكري»");
});

test("a sortie: F-15 hits three spots at once, rests after; B-52's town is hidden from the town it hits", () => {
  const W = makeWorld();
  const a = W.addTown(10, "الرافعية", { mil: [...BASE, [50, 50, "airbase"]] }), b = W.addTown(11, "هجرة الشعيب", { mil: BASE });
  W.war.addDinar(a.plot, 60, "test");
  { const x = W.war.acct(a.plot); x.pearl = 100; W.war.saveAcct(a.plot, x); }
  for (const p of ["f15", "b52"]) assert.equal(W.war.handle("air", { req: req(), kind: "buy", plane: p }, a).ok, true);
  assert.match(W.war.handle("air", { op: "x0", kind: "sortie", plane: "f15", to: b.plot, targets: [{ x: 36, y: 34 }] }, a).error, /حرب/);
  assert.equal(W.war.handle("rel", { req: req(), other: b.plot, act: "war" }, a).ok, true);
  W.tick(WAR.T.warning + MIN);
  const r = W.war.handle("air", { op: "f1", kind: "sortie", plane: "f15", to: b.plot, targets: [{ x: 36, y: 34 }, { x: 38, y: 34 }, { x: 40, y: 34 }, { x: 42, y: 34 }] }, a);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.ops.length, 3); // three targets at most
  assert.ok(r.ops.every((o) => o.load.f15m === 1 && o.plane === "f15"));
  assert.equal(r.charge.amount, WEAPONS.f15m.fee * 3);
  assert.match(W.war.handle("air", { op: "f2", kind: "sortie", plane: "f15", to: b.plot, targets: [{ x: 36, y: 34 }] }, a).error, /ترتاح/);
  W.tick(30 * MIN);
  const ra = W.war.handle("state", {}, a);
  assert.ok(ra.ops.filter((o) => o.salvo === "f1").every((o) => o.status === "done"));
  assert.ok(ra.ops.some((o) => o.salvo === "f1" && o.result.dmg > 0));
  // B-52: the town it hits, and everyone else, see no name and no plot
  W.tick(10 * HOUR);
  const s = W.war.handle("air", { op: "b1", kind: "sortie", plane: "b52", to: b.plot, targets: [{ x: 34, y: 34 }] }, a);
  assert.equal(s.ok, true, s.error);
  assert.equal(s.ops[0].fromTown, "الرافعية"); // its own town sees itself
  assert.ok(!W.war.flights().some((f) => f.id === s.ops[0].id)); // not on the map
  W.tick(30 * MIN);
  const theirs = W.war.handle("state", {}, b).ops.find((o) => o.salvo === "b1");
  assert.equal(theirs.fromTown, ANON_TOWN); assert.equal(theirs.from, -1); assert.equal(theirs.realTown, undefined);
  const hit = W.war.handle("state", {}, b).notes.find((x) => x.op === s.ops[0].id && x.kind === "hit");
  assert.ok(hit && hit.text.includes(ANON_TOWN) && !hit.text.includes("الرافعية"), hit?.text);
  const feed = W.war.feed().items.filter((x) => x.salvo === "b1");
  assert.ok(feed.length && feed.every((x) => x.fromTown === ANON_TOWN && x.from === -1));
  assert.equal(W.war.handle("state", {}, a).ops.find((o) => o.salvo === "b1").fromTown, "الرافعية");
});

test("a spot cleared of rubble is razed once (with its time); a damaged building taken down takes its damage with it", () => {
  const W = makeWorld(), a = W.addTown(10, "الطربيون", { mil: [...BASE, [60, 60, "house", 3], [62, 60, "house", 3]] });
  const now = W.now();
  W.war.db.put("dmg", "10:60:60", { x: 60, y: 60, bid: "house", wd: 100, flat: true, lvl: 3, at: now, clr: { start: now - 2, end: now - 1 } }, { k1: "10", at: now });
  W.war.db.put("dmg", "10:62:60", { x: 62, y: 60, bid: "house", wd: 50, at: now }, { k1: "10", at: now });
  const c = W.war.cleared(10, [{ x: 60, y: 60, id: "house" }, { x: 62, y: 60, id: "house" }]);
  assert.deepEqual(c, [{ x: 60, y: 60, bid: "house", lvl: 3, end: now - 1 }]);
  assert.equal(W.war.cleared(10, [{ x: 60, y: 60, id: "house" }]).length, 1); // the house at 62:60 gone from the save
  assert.equal(W.war.db.get("dmg", "10:62:60"), null);
  assert.equal(W.war.cleared(10, []).length, 0);
  assert.equal(W.war.db.get("dmg", "10:60:60"), null);
});

test("the Jouf market never lists a plane's bombs", () => {
  const W = makeWorld(), a = W.addTown(10, "الرافعية", { mil: BASE });
  const r = W.war.handle("trade", { act: "view", item: "arms" }, a);
  assert.ok(!r.error, r.error);
  for (const id of ["spitb", "f15m", "b52b"]) assert.ok(!(id in (r.items || {})), id);
  assert.ok(W.war.handle("trade", { act: "sell", item: "f15m", n: 1, price: 30000 }, a).error);
});

test("pearls: a plane asks them of a greater city only (where its pearls come from)", () => {
  assert.equal(planePearl(PLANES.f15, 3), 0);
  assert.equal(planePearl(PLANES.f15, 5), PEARL_ON ? PLANES.f15.pearl : 0);
  const W = makeWorld(), g = W.addTown(10, "الرافعية", { era: 5, mil: [...BASE, [50, 50, "airbase"]] });
  W.war.addDinar(g.plot, 30, "test");
  if (PEARL_ON) assert.match(W.war.handle("air", { req: req(), kind: "buy", plane: "f15" }, g).error, /لولو/);
  { const x = W.war.acct(g.plot); x.pearl = 12; W.war.saveAcct(g.plot, x); }
  assert.equal(W.war.handle("air", { req: req(), kind: "buy", plane: "f15" }, g).ok, true);
  assert.equal(W.war.acct(g.plot).pearl, PEARL_ON ? 2 : 12);
});

test("no plane is bought before the airport's 3 dinars are paid", () => {
  const W = makeWorld(), a = W.addTown(10, "الرافعية", { mil: [...BASE, [50, 50, "airbase"]] });
  { const x = W.war.acct(a.plot); x.pearl = 100; delete W.war.airOf(x).permit; W.war.saveAcct(a.plot, x); }
  W.war.addDinar(a.plot, 40, "test");
  assert.match(W.war.handle("air", { req: req(), kind: "buy", plane: "f15" }, a).error, /ادفع رسوم/);
});

test("B-52 (17 Dec 2026): any town with no war, never one at war now, once every 24 hours, and the name stays hidden", () => {
  const W = makeWorld();
  const a = W.addTown(10, "الرافعية", { mil: [...BASE, [50, 50, "airbase"]] }), b = W.addTown(11, "هجرة الشعيب", { mil: BASE }), c = W.addTown(12, "الجعيدية", { mil: BASE }), d = W.addTown(13, "النخيل", { mil: BASE });
  W.war.addDinar(a.plot, 60, "test");
  { const x = W.war.acct(a.plot); x.pearl = 100; W.war.saveAcct(a.plot, x); }
  assert.equal(W.war.handle("air", { req: req(), kind: "buy", plane: "b52" }, a).ok, true);
  // c and d fight each other: nobody steps in between
  assert.equal(W.war.handle("rel", { req: req(), other: d.plot, act: "war" }, c).ok, true);
  W.tick(WAR.T.warning + MIN);
  assert.match(W.war.handle("air", { op: "g0", kind: "sortie", plane: "b52", to: c.plot, targets: [{ x: 34, y: 34 }] }, a).error, /في حرب/);
  // b: no war with anyone, it is hit, and never learns by whom
  const s = W.war.handle("air", { op: "g1", kind: "sortie", plane: "b52", to: b.plot, targets: [{ x: 34, y: 34 }] }, a);
  assert.equal(s.ok, true, s.error);
  // everyone sees it roam 3 minutes: no town and no target in what the map gets; it strikes after
  const gs = W.war.ghosts();
  assert.equal(gs.length, 1); assert.deepEqual(Object.keys(gs[0]).sort(), ["at", "id", "seed", "until"]);
  assert.equal(gs[0].until - gs[0].at, 3 * MIN);
  assert.ok(s.ops[0].arriveAt - s.ops[0].launchAt >= 3 * MIN);
  const hits = []; W.war.world.ghostHit = (h) => hits.push(h);
  W.tick(30 * MIN);
  const theirs = W.war.handle("state", {}, b).ops.find((o) => o.salvo === "g1");
  // everyone open gets «🎬 شوف ضربة الشبح»: the strike and the town hit, never who sent it
  assert.equal(hits.length, 1); assert.equal(hits[0].op, "g1-0"); assert.equal(hits[0].toTown, "هجرة الشعيب"); assert.ok(!JSON.stringify(hits[0]).includes("الرافعية"));
  assert.ok(theirs.result && !theirs.result.blocked && theirs.result.dmg > 0, JSON.stringify(theirs.result?.blocked));
  assert.equal(theirs.fromTown, ANON_TOWN);
  // two reaches (the owner): the middle falls to rubble, around it high damage that drops the farther out
  const dist = (x) => Math.hypot(x.x - 34, x.y - 34), ar = theirs.result.area, mid = ar.filter((x) => dist(x) <= WEAPONS.b52b.core), out = ar.filter((x) => dist(x) > WEAPONS.b52b.core);
  assert.ok(mid.length && mid.every((x) => x.flat), JSON.stringify(mid));
  if (out.length > 1) { const near = out.reduce((m, x) => (dist(x) < dist(m) ? x : m)), far = out.reduce((m, x) => (dist(x) > dist(m) ? x : m)); assert.ok(near.dmg >= far.dmg, JSON.stringify(out)); }
  assert.equal(W.war.rel(a.plot, b.plot)?.state ?? "peace", "peace"); // no war came of it
  // once a day from its launch
  W.tick(22 * HOUR);
  assert.match(W.war.handle("air", { op: "g2", kind: "sortie", plane: "b52", to: b.plot, targets: [{ x: 36, y: 34 }] }, a).error, /ترتاح/);
  W.tick(2 * HOUR);
  assert.equal(W.war.handle("air", { op: "g3", kind: "sortie", plane: "b52", to: b.plot, targets: [{ x: 36, y: 34 }] }, a).ok, true);
});
