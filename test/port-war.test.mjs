// War on the sea (the owner, 6–7 Dec 2026): hits on the port and on ships at sea, repairs, «الميناء الحربي» with
// «توماهوك» and «الكاسر», and «هجمة وحدة» for a bigger town that caught a thief.
import test from "node:test";
import assert from "node:assert/strict";
import { newGame, pack, idx } from "../js/sim.js";
import { WAR, WEAPONS } from "../js/war.js";
import { NAVY, NAVY_SHOT, PORT_FIX, PORT_HURT, PORT_RAID } from "../js/port.js";
import { WarServer, memWarDb } from "../js/warserver.js";

const HOUR = 3600000, MIN = 60000;
const BASE = [[34, 34, "milhq"], [36, 34, "dronebase"], [38, 34, "missilepad"], [40, 34, "radar"], [42, 34, "house"], [44, 34, "house"], [46, 34, "house"]];
let n = 0; const req = () => `w${++n}`;
function makeWorld() {
  let now = Date.UTC(2026, 11, 7);
  const towns = new Map(), players = new Map();
  const world = { town: (p) => towns.get(p) || null, player: (nm) => players.get(nm) || null };
  const war = new WarServer(memWarDb(), world, { now: () => now, rand: () => 0.5 });
  const addTown = (plot, name, era) => {
    const s = newGame(plot + 1, { site: "world", name }); s.era = era; s.money = 60000000; s.war = { seq: 0 };
    for (const [x, y, id, lvl = 0] of BASE) s.tiles[idx(x, y)].b = { id, lvl, res: 0, cond: 100 };
    players.set(name, { name, plot, created: now - 30 * 24 * HOUR });
    towns.set(plot, { plot, owner: name, town: name, era, pop: 2000, updated: now, snapshot: pack(s), s });
    const a = war.acct(plot), port = war.portOf(a); port.built = true; port.ships[0] = { up: 0, state: "dock" }; port.ships[1] = { up: 0, state: "dock" };
    a.arsenal.missile = 10; a.arsenal.drone = 10; war.saveAcct(plot, a);
    return { name, plot, created: now - 30 * 24 * HOUR };
  };
  const port = (me, kind, extra = {}) => war.handle("port", { req: req(), kind, ...extra }, me);
  return { war, addTown, port, tick: (ms) => { now += ms; } };
}
const atWar = (W, a, b) => { assert.equal(W.war.handle("rel", { req: req(), other: b.plot, act: "war" }, a).ok, true); W.tick(WAR.T.warning + MIN); };

test("a missile on a ship at sea: half its catch burns, it comes home damaged, the repair is paid and takes its time", () => {
  const W = makeWorld(), a = W.addTown(10, "الرافعية", 5), b = W.addTown(11, "المرسى", 5);
  assert.equal(W.port(b, "send", { ship: 1 }).ok, true); W.tick(20 * MIN); // full: 33 sardines, 27 salmon
  assert.match(W.war.handle("launch", { op: req(), to: b.plot, sea: 1, load: { missile: 1 } }, a).error, /حرب/);
  atWar(W, a, b);
  const r = W.war.handle("launch", { op: req(), to: b.plot, sea: 1, load: { missile: 1 } }, a);
  assert.equal(r.ok, true, r.error);
  W.tick(30 * MIN);
  const st = W.war.handle("state", {}, b).port, sh = st.ships[1];
  assert.equal(sh.state, "dock"); assert.equal(sh.dmg.tier, 1); assert.equal(sh.dmg.name, PORT_HURT[1].name);
  assert.equal(st.wh.sardine, 16); assert.equal(st.wh.salmon, 13); // half burned, the rest home
  assert.match(W.port(b, "send", { ship: 1 }).error, /صلّح/);
  const f = W.port(b, "fix", { ship: 1 });
  assert.equal(f.ok, true, f.error); assert.equal(f.charge.amount, PORT_FIX.ship[5]);
  W.tick(PORT_HURT[1].mins * MIN);
  assert.equal(W.port(b, "send", { ship: 1 }).ok, true);
});

test("a hit on the port: its moored ships are damaged, 20% of the warehouse burns, it sends nothing until repaired", () => {
  const W = makeWorld(), a = W.addTown(10, "الرافعية", 5), b = W.addTown(11, "المرسى", 5);
  const ab = W.war.acct(b.plot); W.war.portOf(ab).wh = { tuna: 100 }; W.war.saveAcct(b.plot, ab);
  atWar(W, a, b);
  assert.equal(W.war.handle("launch", { op: req(), to: b.plot, sea: "port", load: { drone: 1 } }, a).ok, true);
  W.tick(40 * MIN);
  const st = W.war.handle("state", {}, b).port;
  assert.equal(st.wh.tuna, 80); assert.ok(st.down); assert.ok(st.ships[0].dmg && st.ships[1].dmg);
  assert.match(W.port(b, "send", { ship: 0 }).error, /الميناء متعطل/);
  assert.equal(W.port(b, "fixPort").charge.amount, PORT_FIX.port[5]);
});

test("protection keeps war off the ships at sea", () => {
  const W = makeWorld(), a = W.addTown(10, "الرافعية", 5), b = W.addTown(11, "المرسى", 5);
  W.port(b, "protect"); W.port(b, "send", { ship: 0 });
  atWar(W, a, b);
  assert.match(W.war.handle("launch", { op: req(), to: b.plot, sea: 0, load: { missile: 1 } }, a).error, /حماية/);
});

test("«الميناء الحربي»: the base, then the battleship, for pearls, fish and riyals; «توماهوك» in a war, then its reload", () => {
  const W = makeWorld(), a = W.addTown(10, "الرافعية", 5), b = W.addTown(11, "المرسى", 5);
  assert.match(W.port(a, "navy", { k: "bs" }).error, /لولو|الميناء الحربي أول/);
  const aa = W.war.acct(a.plot), p = W.war.portOf(aa); aa.pearl = 40; p.wh = { hamour: 2000, clown: 600, whale: 40 }; W.war.saveAcct(a.plot, aa);
  assert.match(W.port(a, "navy", { k: "bs" }).error, /أول/);
  const base = W.port(a, "navy", { k: "base" });
  assert.equal(base.ok, true, base.error); assert.equal(base.charge.amount, NAVY.base.money);
  W.tick(NAVY.base.hours * HOUR);
  { const nv = W.war.handle("state", {}, a).port.navy; assert.equal(nv.base.state, "done"); assert.equal(nv.sub.state, "none"); assert.equal(nv.bs.state, "none"); } // the base comes alone
  assert.ok(WEAPONS.kasir.power > WEAPONS.toma.power && NAVY.sub.money > NAVY.bs.money); // the submarine is the stronger one
  assert.equal(W.port(a, "navy", { k: "bs" }).ok, true);
  W.tick(NAVY.bs.hours * HOUR);
  const st = W.war.handle("state", {}, a).port.navy;
  assert.equal(st.bs.state, "done"); assert.equal(st.pearl, 40 - NAVY.base.pearl - NAVY.bs.pearl);
  assert.match(W.war.handle("navy", { op: req(), w: "toma", to: b.plot, x: 42, y: 34 }, a).error, /حرب/);
  atWar(W, a, b);
  assert.match(W.war.handle("navy", { op: req(), w: "kasir", to: b.plot, x: 42, y: 34 }, a).error, /الغواصة/);
  const r = W.war.handle("navy", { op: req(), w: "toma", to: b.plot, x: 42, y: 34 }, a);
  assert.equal(r.ok, true, r.error); assert.equal(r.charge.amount, NAVY_SHOT.toma.money);
  assert.match(W.war.handle("navy", { op: req(), w: "toma", to: b.plot, x: 44, y: 34 }, a).error, /تجهز/);
  W.tick(30 * MIN);
  const done = W.war.handle("state", {}, a).ops.find((o) => o.id === r.op.id);
  assert.equal(done.status, "done"); assert.ok(done.result.flat >= 1); // everything in its small reach falls
  assert.match(W.war.handle("buy", { req: req(), kind: "toma", n: 1 }, a).error, /ما تنباع/);
  assert.ok(!WEAPONS.toma.price);
});

test("«هجمة وحدة»: a bigger town that caught a thief strikes it once, without a war; then no more", () => {
  const W = makeWorld(), big = W.addTown(10, "الرافعية", 5), thief = W.addTown(11, "الصغيرة", 3);
  W.port(big, "send", { ship: 0 }); W.tick(15 * MIN);
  const id = W.port(thief, "raid", { to: big.plot, ship: 0, with: 1 }).raid.id;
  assert.equal(W.port(big, "catch", { raid: id }).right, true);
  assert.match(W.war.handle("launch", { op: req(), to: thief.plot, x: 42, y: 34, load: { missile: 1 } }, big).error, /حرب|تقدر|مرحلة|صغير|ما/);
  assert.equal(W.port(big, "right", { raid: id, how: "attack" }).ok, true);
  assert.equal(W.war.handle("state", {}, big).port.raids.revenge.length, 1);
  const r = W.war.handle("salvo", { op: req(), to: thief.plot, targets: [{ x: 42, y: 34, load: { missile: 1 } }, { x: 44, y: 34, load: { drone: 1 } }] }, big);
  assert.equal(r.ok, true, r.error);
  W.tick(40 * MIN);
  const ops = W.war.handle("state", {}, big).ops.filter((o) => o.salvo === r.ops[0].salvo);
  assert.ok(ops.every((o) => o.status === "done" && !o.result.blocked), JSON.stringify(ops.map((o) => o.result?.blocked)));
  assert.equal(W.war.handle("state", {}, big).port.raids.revenge.length, 0);
  assert.ok(W.war.handle("launch", { op: req(), to: thief.plot, x: 46, y: 34, load: { missile: 1 } }, big).error);
  assert.equal(W.war.rel(big.plot, thief.plot)?.state ?? "peace", "peace"); // never a war
  void PORT_RAID;
});

test("⚓ the owner's panel: a town's ships listed, one sunk with a message, a war ship too (the owner, 9 Dec 2026)", () => {
  const W = makeWorld(), a = W.addTown(10, "أ", { mil: BASE });
  const aa = W.war.acct(a.plot); W.war.portOf(aa).navy = { base: { state: "done" }, bs: { state: "done", up: 1 } }; W.war.saveAcct(a.plot, aa);
  const p = W.war.adminPort(a.plot);
  assert.equal(p.built, true); assert.equal(p.ships.length, 2); assert.deepEqual(p.navy.map((x) => x.id), ["bs"]);
  assert.match(W.war.adminSink(a.plot, "ship", "1", "").error, /رسالة/);
  assert.equal(W.war.adminSink(a.plot, "ship", "1", "مخالفة").ok, true);
  assert.equal(W.war.adminSink(a.plot, "navy", "bs", "مخالفة").name, NAVY.bs.name);
  assert.match(W.war.adminSink(a.plot, "navy", "base", "x").error, /ما لقيت/);
  const q = W.war.adminPort(a.plot);
  assert.equal(q.ships.length, 1); assert.equal(q.navy.length, 0); assert.equal(q.base, "done");
  assert.ok(W.war.db.list("note", { k1: String(a.plot), limit: 60 }).some((n) => n.kind === "shipgone" && n.text.includes("مخالفة")));
});

test("the submarine fires once every 24 hours, upgrades or not (the owner, 18 Dec 2026)", async () => {
  const { navyReloadMs, navyHoursMs } = await import("../js/port.js");
  for (const up of [0, 1, 2, 3]) assert.equal(navyReloadMs("kasir", up), navyHoursMs(24));
  assert.ok(navyReloadMs("toma", 1) < navyReloadMs("toma", 0)); // the battleship's upgrade still loads it faster
});
