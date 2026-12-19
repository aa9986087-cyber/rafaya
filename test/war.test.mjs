// «صراع الجوف»: the server decides everything. These tests drive js/warserver.js with two towns.
import test from "node:test";
import assert from "node:assert/strict";
import { newGame, pack, unpack, idx, analyze, cantBuild, build, condFactor, step, riseStage, demolish, moveBlocker, warLocked, WAR_LOCK, UNDER_ATTACK } from "../js/sim.js";
import { WAR, WEAPONS, HEAVY_ON, interceptChance, milProfile, warFactor, relNow, weaponBlocker, worthOf, ruinOf, warPrize, repairCostOf, deputyBudget, weaponPrice, weaponFee } from "../js/war.js";
import { B } from "../js/data.js";
import { WarServer, memWarDb, sqlWarDb } from "../js/warserver.js";

const HOUR = 3600000, MIN = 60000;
/** A war just declared: "war" at once since 28 Nov 2026 (no warning), "warning" if a wait comes back. */
const START = WAR.T.warning ? "warning" : "war";

/** A world of towns with fake clock and dice. */
function makeWorld({ db = memWarDb(), rolls } = {}) {
  let now = Date.UTC(2026, 11, 1);
  const towns = new Map(), players = new Map();
  const dice = rolls ? [...rolls] : null;
  const rand = () => (dice && dice.length ? dice.shift() : 0.5);
  const world = { town: (p) => towns.get(p) || null, player: (n) => players.get(n) || null };
  const war = new WarServer(db, world, { now: () => now, rand });
  const addTown = (plot, name, { era = 2, money = 200000, mil = [], seq = 0 } = {}) => {
    const s = newGame(plot + 1, { site: "world", name });
    s.era = era; s.money = money; s.war = { seq };
    for (const [x, y, id, lvl = 0] of mil) s.tiles[idx(x, y)].b = { id, lvl, res: 0, cond: 100 };
    players.set(name, { name, plot, created: now - 3 * 24 * HOUR });
    towns.set(plot, { plot, owner: name, town: name, era, pop: 2000, updated: now, snapshot: pack(s), s });
    return { name, plot, created: now - 3 * 24 * HOUR };
  };
  const resync = (plot, f) => { const t = towns.get(plot); f?.(t.s); t.snapshot = pack(t.s); t.updated = now; };
  return { war, db, world, towns, addTown, resync, tick: (ms) => { now += ms; }, now: () => now, dice };
}
const BASE = [[20, 20, "milhq"], [22, 20, "dronebase"], [24, 20, "missilepad"], [26, 20, "radar"], [28, 20, "airdef"]];
const atWar = (W, a, b) => {
  assert.equal(W.war.handle("rel", { req: "w1", other: b.plot, act: "war" }, a).ok, true);
  W.tick(WAR.T.warning + MIN);
};
/** A war from before «حرب بلا ضرب» (12 Dec 2026): no look after an hour, for tests that strike only near its end. */
const oldWar = (W, a, b) => {
  atWar(W, a, b);
  const r = W.war.rel(a.plot, b.plot); delete r.calm5; W.war.saveRel(r.a, r.b, r);
};

test("military buildings: world only, need the command centre, wear war damage separately", () => {
  const solo = newGame(1); solo.era = 2; solo.money = 1e6;
  assert.match(cantBuild(solo, 34, 34, "milhq"), /عالم الجوف/);
  const s = newGame(2, { site: "world" }); s.world = { plot: 1 }; s.era = 2; s.money = 1e6;
  assert.match(cantBuild(s, 36, 36, "radar"), /مركز القيادة/);
  assert.equal(build(s, 34, 34, "milhq"), "");
  assert.equal(cantBuild(s, 36, 36, "radar"), "");
  // war damage is its own field, kept in the save, and slows the building down
  const t = s.tiles[idx(34, 34)];
  t.b.wd = 50;
  const back = unpack(pack(s));
  assert.equal(back.tiles[idx(34, 34)].b.wd, 50);
  assert.equal(back.tiles[idx(34, 34)].b.cond, 100);
  assert.ok(condFactor(back.tiles[idx(34, 34)].b) < 0.7);
  assert.equal(warFactor(90), 0);
  // levels of military buildings survive a save
  s.tiles[idx(24, 24)].b = { id: "missilepad", lvl: 2, res: 0, cond: 100 };
  assert.equal(unpack(pack(s)).tiles[idx(24, 24)].b.lvl, 2);
  // old saves (no 8th field) load with no war damage
  const old = unpack(pack(newGame(3)));
  assert.ok(old.tiles.every((x) => !x.b?.wd));
  assert.ok(analyze(back).costs.military > 0);
});

test("buying: needs the right building, room and money; a request sent twice buys once", () => {
  const W = makeWorld();
  const a = W.addTown(10, "الرافعية", { money: 5000, mil: [[22, 20, "dronebase"]] });
  assert.match(W.war.handle("buy", { req: "r0", kind: "drone", n: 1 }, a).error, /مركز القيادة/);
  W.resync(10, (s) => { s.tiles[idx(20, 20)].b = { id: "milhq", lvl: 0, res: 0, cond: 100 }; });
  assert.match(W.war.handle("buy", { req: "r1", kind: "missile", n: 1 }, a).error, /منصة/);
  const r = W.war.handle("buy", { req: "r2", kind: "drone", n: 2 }, a);
  assert.equal(r.ok, true);
  assert.equal(r.charge.amount, WEAPONS.drone.price * 2);
  const again = W.war.handle("buy", { req: "r2", kind: "drone", n: 2 }, a);
  assert.deepEqual(again, r);
  assert.equal(W.war.handle("state", {}, a).arsenal.drone, 2);
  // open war: the store has no limit for drones and missiles (the launchers set how many go at once)
  const caps = W.war.handle("state", {}, a).caps;
  assert.equal(caps.open, true); assert.equal(caps.drones, 150); assert.equal(caps.missiles, 0); // at most 150 (the owner, 28 Nov 2026)
  // money already charged but not yet taken off the synced budget counts
  W.resync(10, (s) => { s.money = 3000; s.tiles[idx(23, 20)].b = { id: "dronebase", lvl: 0, res: 0, cond: 100 }; }); // 3000 ≥ 1800, but 1800 is still owed
  assert.match(W.war.handle("buy", { req: "r4", kind: "drone", n: 2 }, a).error, /المال/);
  // the state gives the charges the game has not applied yet
  const st = W.war.handle("state", { seq: 0 }, a);
  assert.equal(st.charges.length, 1);
  assert.equal(W.war.handle("state", { seq: 1 }, a).charges.length, 0);
});

test("relations: war straight away (open war), a warning, then war; truce and peace by offer and answer", () => {
  const W = makeWorld();
  const a = W.addTown(10, "الرافعية", { mil: BASE }), b = W.addTown(30, "صفان", { mil: BASE });
  assert.equal(W.war.handle("rel", { req: "t", other: 30, act: "threat", text: 1 }, a).ok, true);
  assert.equal(W.war.handle("rel", { req: "w", other: 30, act: "war" }, a).ok, true);
  assert.match(W.war.handle("rel", { req: "w2", other: 30, act: "war" }, a).error, /حرب أصلاً/);
  assert.equal(W.war.handle("state", {}, b).rels[0].state, START);
  assert.ok(W.war.handle("state", {}, b).notes.some((n) => n.kind === "war"));
  W.tick(WAR.T.warning + MIN);
  assert.equal(W.war.handle("state", {}, b).rels[0].state, "war");
  // b offers a truce, a accepts
  assert.equal(W.war.handle("rel", { req: "o", other: 10, act: "truce" }, b).ok, true);
  assert.match(W.war.handle("rel", { req: "o2", other: 10, act: "accept" }, b).error, /ما فيه عرض/);
  assert.equal(W.war.handle("rel", { req: "acc", other: 30, act: "accept" }, a).ok, true);
  assert.equal(W.war.handle("state", {}, a).rels[0].state, "truce");
  W.tick(WAR.T.truce + MIN);
  assert.equal(W.war.handle("state", {}, a).rels[0].state, "hostile");
  assert.equal(W.war.handle("rel", { req: "p", other: 30, act: "peace" }, a).ok, true);
  assert.equal(W.war.handle("rel", { req: "pa", other: 10, act: "accept" }, b).ok, true);
  assert.equal(W.war.handle("state", {}, a).rels[0].state, "peace");
  // after peace: two weeks of al-Jouf before a new war
  assert.match(W.war.handle("rel", { req: "w3", other: 30, act: "war" }, a).error, /صلح|طالعين من حرب/);
  W.tick(Math.max(WAR.T.peaceCool, WAR.T.warCool) + MIN);
  assert.equal(W.war.handle("rel", { req: "w4", other: 30, act: "war" }, a).ok, true);
});

test("tribute: up to 15% of their budget; paid = a month of peace; refused or unanswered = war", () => {
  const W = makeWorld();
  const a = W.addTown(10, "الرافعية", { mil: BASE }), b = W.addTown(30, "صفان", { mil: BASE, money: 100000 }), c = W.addTown(40, "طبرجل", { mil: BASE, money: 100000 });
  assert.match(W.war.handle("rel", { req: "t0", other: 30, act: "tribute", amount: 20000 }, a).error, /١٥٪/);
  assert.equal(W.war.handle("rel", { req: "t1", other: 30, act: "tribute", amount: 15000 }, a).ok, true);
  assert.match(W.war.handle("rel", { req: "t2", other: 30, act: "war" }, a).error, /جزية/);
  assert.ok(W.war.handle("state", {}, b).notes.some((n) => n.kind === "tribute"));
  assert.equal(W.war.handle("rel", { req: "pay", other: 10, act: "pay" }, b).ok, true);
  assert.equal(W.war.handle("state", { seq: 0 }, b).charges.at(-1).amount, 15000);
  assert.equal(W.war.handle("state", { seq: 0 }, a).charges.at(-1).amount, -15000);
  assert.equal(W.war.handle("state", {}, a).rels[0].state, "peace");
  assert.match(W.war.handle("rel", { req: "t3", other: 30, act: "tribute", amount: 1000 }, a).error, /الجزية/);
  assert.match(W.war.handle("rel", { req: "t4", other: 30, act: "war" }, a).error, /الجزية/);
  // refused: war
  assert.equal(W.war.handle("rel", { req: "c1", other: 40, act: "tribute", amount: 5000 }, a).ok, true);
  assert.equal(W.war.handle("rel", { req: "no", other: 10, act: "refuse" }, c).ok, true);
  assert.equal(W.war.handle("state", {}, a).rels.find((r) => r.other === 40).state, START);
  // unanswered for a day of al-Jouf: war
  W.tick(WAR.T.tributePeace + MIN);
  assert.equal(W.war.handle("rel", { req: "t5", other: 30, act: "tribute", amount: 2000 }, a).ok, true);
  W.tick(WAR.T.tributeAnswer + WAR.T.warning + MIN);
  assert.equal(W.war.handle("state", {}, b).rels.find((r) => r.other === 10).state, "war");
  assert.ok(W.war.handle("state", {}, a).notes.some((n) => n.kind === "war" && /ما ردت/.test(n.text)));
});

test("threat talk: both write, a bad word is refused, ending it starts the war", () => {
  const W = makeWorld();
  const a = W.addTown(10, "الرافعية", { mil: BASE }), b = W.addTown(30, "صفان", { mil: BASE });
  W.war.world.badText = (t) => t.includes("كلمة_سيئة");
  assert.equal(W.war.handle("rel", { req: "s1", other: 30, act: "say", text: "سلّم وإلا ترى الحرب جاية" }, a).ok, true);
  assert.match(W.war.handle("rel", { req: "s1b", other: 30, act: "say", text: "ثاني" }, a).error, /شوي/); // one line every few seconds
  W.tick(5000);
  assert.match(W.war.handle("rel", { req: "s2", other: 30, act: "say", text: "كلمة_سيئة" }, a).error, /ما يصلح/);
  assert.equal(W.war.handle("rel", { req: "s3", other: 10, act: "say", text: "جرّب" }, b).ok, true);
  const rel = W.war.handle("state", {}, a).rels[0];
  assert.equal(rel.chat.length, 2); assert.equal(rel.chatOpen, true);
  assert.equal(W.war.handle("rel", { req: "end", other: 10, act: "endchat" }, b).ok, true);
  assert.equal(W.war.handle("state", {}, a).rels[0].state, START);
});

test("protections: villages, new players, sleeping towns and bullies are out of reach", () => {
  const W = makeWorld();
  const a = W.addTown(10, "الرافعية", { era: 3 }), v = W.addTown(11, "قرية", { era: 0 }), small = W.addTown(12, "بلدة", { era: 1 });
  assert.match(W.war.handle("rel", { req: "1", other: 11, act: "hostile" }, a).error, /القرى/);
  assert.match(W.war.handle("rel", { req: "2", other: 12, act: "hostile" }, a).error, /أكبر منها/);
  assert.match(W.war.handle("rel", { req: "2b", other: 10, act: "war" }, small).error, /أصغر منها/); // and the small one may not start on the big one either
  const fresh = W.addTown(13, "جديد", { era: 2 });
  W.world.player("جديد").created = W.now();
  assert.match(W.war.handle("rel", { req: "3", other: 13, act: "hostile" }, a).error, /جديد/);
  const sleepy = W.addTown(14, "نايمة", { era: 2 });
  W.towns.get(14).updated = W.now() - 8 * 24 * HOUR;
  assert.match(W.war.handle("rel", { req: "4", other: 14, act: "hostile" }, a).error, /نايمة/);
  void small; void fresh; void v; void sleepy;
});

test("a strike: checked, paid once, decided once at arrival, with the caps", () => {
  const W = makeWorld({ rolls: [] });
  const a = W.addTown(10, "الرافعية", { mil: BASE }), b = W.addTown(30, "صفان", { mil: [[20, 20, "milhq"], [30, 30, "generator"], [31, 30, "house", 2], [33, 30, "mosque"]] });
  W.war.handle("buy", { req: "b1", kind: "missile", n: 1 }, a);
  W.war.handle("buy", { req: "b2", kind: "drone", n: 2 }, a);
  assert.match(W.war.handle("launch", { op: "o0", to: 30, x: 30, y: 30, load: { missile: 1 } }, a).error, /ما فيه حرب/);
  atWar(W, a, b);
  assert.match(W.war.handle("launch", { op: "o1", to: 30, x: 33, y: 30, load: { missile: 1 } }, a).error, /المساجد/);
  assert.match(W.war.handle("launch", { op: "o1", to: 30, x: 5, y: 5, load: { missile: 1 } }, a).error, /بعيد/);
  assert.match(W.war.handle("launch", { op: "o1", to: 30, x: 30, y: 30, load: { missile: 3 } }, a).error, /ما عندك/);
  const r = W.war.handle("launch", { op: "o1", to: 30, x: 30, y: 30, load: { missile: 1 } }, a);
  assert.equal(r.ok, true);
  const again = W.war.handle("launch", { op: "o1", to: 30, x: 30, y: 30, load: { missile: 1 } }, a);
  assert.deepEqual(again, r); // the same operation sent twice (a lost connection) is one operation
  assert.equal(W.war.handle("state", {}, a).arsenal.missile, 0);
  assert.match(W.war.handle("launch", { op: "o2", to: 30, x: 30, y: 30, load: { drone: 1 } }, a).error, /عملية بالجو/); // a small command runs one at a time
  // not decided before it arrives
  assert.equal(W.war.handle("op", { op: "o1" }, a).op.result, null);
  W.tick(r.op.arriveAt - W.now() + 1);
  const done = W.war.handle("op", { op: "o1" }, b).op;
  assert.equal(done.status, "done");
  assert.ok(done.result.dmg > 0 && done.result.dmg <= WAR.caps.perOp);
  const dmg1 = W.war.publicDamage(30)[0].wd;
  W.war.settle(); W.war.handle("state", {}, b);
  assert.equal(W.war.publicDamage(30)[0].wd, dmg1); // decided once
  assert.ok(W.war.handle("state", {}, b).notes.some((n) => n.kind === "hit"));
  // the defender's old sync does not undo the damage (it is kept on the server)
  W.resync(30);
  assert.equal(W.war.publicDamage(30)[0].wd, dmg1);
});

test("air defence: radar, battery and interceptors decide the chance; each attempt uses an interceptor", () => {
  const W = makeWorld({ rolls: [0.01, 0.5] }); // first roll: intercepted
  const a = W.addTown(10, "الرافعية", { mil: BASE }), b = W.addTown(30, "صفان", { mil: [[20, 20, "milhq"], [26, 20, "radar"], [28, 20, "airdef"], [30, 30, "factory"]] });
  const p = milProfile(W.towns.get(30).snapshot);
  assert.ok(interceptChance(p, "drone") > interceptChance(p, "missile"));
  assert.ok(interceptChance(milProfile([]), "drone") === 0);
  W.war.handle("buy", { req: "i", kind: "intc", n: 2 }, b);
  W.war.handle("buy", { req: "d", kind: "drone", n: 1 }, a);
  atWar(W, a, b);
  const r = W.war.handle("launch", { op: "z1", to: 30, x: 30, y: 30, load: { drone: 1 } }, a);
  assert.ok(W.war.handle("state", {}, b).notes.some((n) => n.kind === "incoming")); // the radar saw it
  W.tick(r.op.arriveAt - W.now() + 1);
  const res = W.war.handle("op", { op: "z1" }, a).op.result;
  assert.equal(res.hits[0].intercepted, true);
  assert.equal(res.dmg, 0);
  assert.equal(res.intcUsed, 1);
  assert.equal(W.war.handle("state", {}, b).arsenal.intc >= 1, true);
  assert.equal(W.war.publicDamage(30).length, 0);
});

test("caps: one building twice in 6 hours; the bought shield stops strikes, once a month, and breaks when its town attacks", () => {
  const W = makeWorld();
  const a = W.addTown(10, "الرافعية", { mil: [[20, 20, "milhq", 2], [24, 20, "missilepad", 2], [25, 20, "missilepad", 2]] });
  const b = W.addTown(30, "صفان", { era: 3, mil: [[20, 20, "milhq"], [24, 20, "missilepad"], ...Array.from({ length: 8 }, (_, k) => [30 + k, 30, "factory"])] });
  W.war.handle("buy", { req: "m", kind: "missile", n: 6 }, a);
  W.war.handle("buy", { req: "bm", kind: "missile", n: 2 }, b);
  W.war.handle("settings", { repair: false, refill: false, budget: 0 }, b); // its deputy repairing would protect what it repairs
  atWar(W, a, b);
  const fire = (k, x) => { const r = W.war.handle("launch", { op: `f${k}`, to: 30, x, y: 30, load: { missile: 1 } }, a); if (r.ok) { W.tick(r.op.arriveAt - W.now() + 1); W.war.settle(); W.tick(5 * MIN); } return r; };
  assert.equal(fire(1, 30).ok, true);
  assert.equal(fire(2, 30).ok, true);
  assert.match(fire(3, 30).error, /محمي/);
  for (let k = 0; k < 2; k++) assert.equal(fire(10 + k, 31 + k).ok, true); // no shield from hits any more
  // b buys the shield (price by stage: a محافظة pays 35,000): the war ends there, no winner and no loser
  const sh = W.war.handle("shield", { req: "sh" }, b);
  assert.equal(sh.ok, true); assert.equal(sh.charge.amount, 35000);
  assert.equal(W.war.handle("state", {}, a).rels[0].state, "hostile");
  assert.ok(W.war.handle("state", {}, a).notes.some((n) => n.kind === "shield" && /بدون فوز ولا خسارة/.test(n.text)));
  assert.equal(W.war.handle("state", {}, a).notes.some((n) => n.kind === "victory" || n.kind === "defeat"), false);
  assert.match(fire(20, 36).error, /ما فيه حرب/);
  assert.match(W.war.handle("rel", { req: "re1", other: 30, act: "war" }, a).error, /درع/); // not while the shield is up
  assert.match(W.war.handle("shield", { req: "sh2" }, b).error, /شغال/);
  // b attacks someone else: its shield breaks, and a may declare again at once
  const c = W.addTown(40, "طبرجل", { era: 3, mil: [[20, 20, "milhq"]] });
  W.tick(30 * MIN);
  assert.equal(W.war.handle("rel", { req: "bc", other: 40, act: "war" }, b).ok, true);
  const back = W.war.handle("launch", { op: "b1", to: 40, x: 20, y: 20, load: { missile: 1 } }, b);
  assert.equal(back.ok, true); void c;
  assert.equal(W.war.handle("state", {}, b).shield, 0);
  assert.equal(W.war.handle("rel", { req: "re2", other: 30, act: "war" }, a).ok, true);
  assert.equal(fire(21, 36).ok, true);
  assert.match(W.war.handle("shield", { req: "sh3" }, b).error, /٤ أيام/);
});

test("repairs: paid on the server, damage comes off over time; the deputy repairs within its budget", () => {
  const W = makeWorld();
  const a = W.addTown(10, "الرافعية", { mil: BASE }), b = W.addTown(30, "صفان", { mil: [[20, 20, "milhq"], [30, 30, "generator"]] });
  W.war.handle("settings", { repair: false, refill: false, budget: 0 }, b);
  W.war.handle("buy", { req: "m", kind: "missile", n: 1 }, a);
  atWar(W, a, b);
  const r = W.war.handle("launch", { op: "q", to: 30, x: 30, y: 30, load: { missile: 1 } }, a);
  W.tick(r.op.arriveAt - W.now() + 1);
  const wd = W.war.handle("state", {}, b).damage[0].wd;
  assert.ok(wd > 0);
  const rp = W.war.handle("repair", { req: "rp", x: 30, y: 30 }, b);
  assert.equal(rp.ok, true);
  assert.match(W.war.handle("repair", { req: "rp2", x: 30, y: 30 }, b).error, /يتصلح/);
  W.tick(rp.ms / 2);
  const half = W.war.handle("state", {}, b).damage[0].wd;
  assert.ok(half < wd && half > 0);
  W.tick(rp.ms);
  assert.equal(W.war.handle("state", {}, b).damage.length, 0);
  // the deputy, with a budget, starts the repair by itself after a hit
  W.war.handle("settings", { repair: true, refill: false, budget: 50000 }, b);
  W.tick(5 * MIN);
  W.war.handle("buy", { req: "m9", kind: "missile", n: 1 }, a);
  const r2 = W.war.handle("launch", { op: "q2", to: 30, x: 30, y: 30, load: { missile: 1 } }, a);
  W.tick(r2.op.arriveAt - W.now() + 1);
  const st = W.war.handle("state", {}, b);
  assert.ok(st.damage[0].rep);
  assert.ok(st.notes.some((n) => n.kind === "repair"));
});

test("a truce stops strikes in the air; a spot left empty takes no damage", () => {
  const W = makeWorld();
  const a = W.addTown(10, "الرافعية", { mil: BASE }), b = W.addTown(30, "صفان", { mil: [[20, 20, "milhq"], [30, 30, "generator"]] });
  W.war.handle("buy", { req: "d", kind: "drone", n: 2 }, a);
  atWar(W, a, b);
  const r = W.war.handle("launch", { op: "g", to: 30, x: 30, y: 30, load: { drone: 1 } }, a);
  W.resync(30, (s) => { s.tiles[idx(30, 30)].b = null; }); // demolished before it arrived
  W.tick(r.op.arriveAt - W.now() + 1);
  assert.equal(W.war.handle("op", { op: "g" }, a).op.result.dmg, 0);
  assert.equal(relNow(null, 0).state, "peace");
});

test("the same rules on SQLite storage (as in the Durable Object)", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const dbs = new DatabaseSync(":memory:");
  const sql = { exec: (q, ...args) => { const st = dbs.prepare(q); if (/^\s*SELECT/i.test(q)) { const rows = st.all(...args); return { toArray: () => rows }; } st.run(...args); return { toArray: () => [] }; } };
  const W = makeWorld({ db: sqlWarDb(sql) });
  const a = W.addTown(10, "الرافعية", { mil: BASE }), b = W.addTown(30, "صفان", { mil: [[20, 20, "milhq"], [30, 30, "generator"]] });
  assert.equal(W.war.handle("buy", { req: "m", kind: "missile", n: 1 }, a).ok, true);
  atWar(W, a, b);
  const r = W.war.handle("launch", { op: "s1", to: 30, x: 30, y: 30, load: { missile: 1 } }, a);
  assert.equal(r.ok, true);
  W.tick(r.op.arriveAt - W.now() + 1);
  assert.ok(W.war.handle("op", { op: "s1" }, b).op.result.dmg > 0);
  assert.equal(W.war.publicDamage(30).length, 1);
});

test("a much-hit town keeps all its rubble, not only the newest 500 (both storages)", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const dbs = new DatabaseSync(":memory:");
  const sql = { exec: (q, ...args) => { const st = dbs.prepare(q); if (/^\s*SELECT/i.test(q)) { const rows = st.all(...args); return { toArray: () => rows }; } st.run(...args); return { toArray: () => [] }; } };
  sql.exec("CREATE TABLE IF NOT EXISTS war (tbl TEXT, id TEXT, k1 TEXT, k2 TEXT, at INTEGER, data TEXT, PRIMARY KEY (tbl, id))");
  for (const db of [memWarDb(), sqlWarDb(sql)]) {
    const W = makeWorld({ db });
    W.addTown(30, "هجرة", {});
    for (let i = 0; i < 700; i++) { const x = i % 100, y = Math.floor(i / 100); W.db.put("dmg", `30:${x}:${y}`, { x, y, bid: "house", wd: 100, flat: true, by: 10, at: W.now() + i }, { k1: "30", at: W.now() + i }); }
    assert.equal(W.war.damage(30).size, 700);
    assert.equal(W.war.damage(30).get("0:0").flat, true); // the oldest rubble is still rubble
    assert.equal(W.war.publicDamage(30).length, 700);
  }
});

test("SQLite storage keeps a town's damage in memory, and never hands back a stale or shared row", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const dbs = new DatabaseSync(":memory:");
  let reads = 0;
  const sql = { exec: (q, ...args) => { const st = dbs.prepare(q); if (/^\s*SELECT/i.test(q)) { if (/tbl = \? AND k1 = \?/.test(q)) reads++; const rows = st.all(...args); return { toArray: () => rows }; } st.run(...args); return { toArray: () => [] }; } };
  const db = sqlWarDb(sql), all = { k1: "30", limit: 10000 };
  db.put("dmg", "30:1:1", { x: 1, y: 1, wd: 40, rep: { start: 1, end: 2 } }, { k1: "30", at: 1 });
  db.put("dmg", "31:1:1", { x: 1, y: 1, wd: 90 }, { k1: "31", at: 1 });
  assert.equal(db.list("dmg", all).length, 1);
  const n = reads;
  const got = db.list("dmg", all); got[0].wd = 0; got[0].rep.end = 99; // a caller changing its copy
  assert.equal(reads, n); // read once
  assert.deepEqual(db.list("dmg", all)[0], { x: 1, y: 1, wd: 40, rep: { start: 1, end: 2 } });
  db.put("dmg", "30:2:2", { x: 2, y: 2, wd: 60 }, { k1: "30", at: 2 });
  assert.equal(db.list("dmg", all).length, 2); // a write is seen at once
  assert.equal(db.list("dmg", { k1: "30", limit: 1 })[0].x, 2); // newest first, as SQL gives it
  db.del("dmg", "30:1:1");
  assert.deepEqual(db.list("dmg", all).map((r) => r.x), [2]);
  db.list("dmg", { k1: "31", limit: 10000 });
  sql.exec("DELETE FROM war WHERE k1 = ?", "31"); db.forget(); // rows deleted outside the storage
  assert.equal(db.list("dmg", { k1: "31", limit: 10000 }).length, 0);
  db.delK1("dmg", "30");
  assert.equal(db.list("dmg", all).length, 0);
});

test("the compensation count: strikes aimed at a spot already rubble, at the attacker's prices", () => {
  const W = makeWorld();
  W.addTown(10, "الماوي", { era: 2 }); W.addTown(30, "شاهر", {});
  const t0 = W.now();
  const op = (id, at, x, y, load, area) => W.db.put("op", id, { id, from: 10, to: 30, x, y, bname: "بيت", load, status: "done", launchAt: at - 1000, arriveAt: at, result: { area } }, { k1: "10", k2: "30", at });
  op("a", t0, 5, 5, { quake: 1 }, [{ x: 5, y: 5, flat: true }, { x: 6, y: 5, flat: true }]);
  op("b", t0 + 1000, 5, 5, { missile: 2 }, [{ x: 5, y: 5 }, { x: 6, y: 5 }]); // aimed at rubble
  op("c", t0 + 2000, 9, 9, { missile: 1 }, [{ x: 9, y: 9 }]);                 // a whole building
  const r = W.war.compAudit(10, 30);
  assert.equal(r.strikes, 3);
  assert.equal(r.wasted, 1);
  assert.equal(r.cost, 2 * (weaponPrice("missile", 2) + weaponFee("missile", 2)));
  assert.equal(r.splash, 1);
  assert.deepEqual(r.weapons, { [WEAPONS.missile.name]: 2 });
});

test("war hurt counts every strike of the war (not only the newest 500), and rubble struck again adds nothing", () => {
  const W = makeWorld();
  W.addTown(10, "الماوي", {}); W.addTown(30, "شاهر", {});
  const total = W.war.townInfo(30).snap.list.filter((b) => !(b.build > 0)).reduce((n, b) => n + worthOf(b.id, b.lvl), 0);
  const t0 = W.now(), r = { a: 10, b: 30, warStart: t0 };
  const op = (id, at, area) => W.db.put("op", id, { id, from: 10, to: 30, x: area[0].x, y: area[0].y, status: "done", launchAt: at, arriveAt: at + 1000, result: { dmg: 1, area } }, { k1: "10", k2: "30", at });
  for (let i = 0; i < 600; i++) op(`o${i}`, t0 + i * 2000, [{ x: i % 100, y: 60 + Math.floor(i / 100), id: "house", lvl: 0, dmg: 10 }]);
  const want = 600 * worthOf("house", 0) * 0.1 / total;
  assert.ok(Math.abs(W.war.warHurt(r)[30] - Math.min(1, want)) < 1e-9);
  op("flat", t0 + 2e6, [{ x: 5, y: 90, id: "house", lvl: 0, dmg: 100, flat: true }]);
  const once = W.war.warHurt(r)[30];
  op("again", t0 + 3e6, [{ x: 5, y: 90, id: "house", lvl: 0, dmg: 100 }]); // old rubble that looked whole
  assert.equal(W.war.warHurt(r)[30], once);
});

test("the world: every town gets the same rain, dust, Ramadan and Eid at the same hour", async () => {
  const { worldEventsAt, step, SHARED_EVENTS } = await import("../js/sim.js");
  const a = newGame(101, { site: "world" }), b = newGame(202, { site: "world" });
  for (const s of [a, b]) { s.world = { plot: 1 }; s.day = 5000; }
  const seen = new Set();
  for (let h = 0; h < 600; h++) {
    step(a, Math.random); step(b, Math.random);
    const ea = a.events.filter((e) => SHARED_EVENTS.includes(e.id)).map((e) => e.id).sort().join(), eb = b.events.filter((e) => SHARED_EVENTS.includes(e.id)).map((e) => e.id).sort().join();
    assert.equal(ea, eb, `hour ${a.day}`);
    const want = worldEventsAt(a.day).map((e) => e.id).sort().join();
    assert.equal(ea, want);
    for (const e of a.events) seen.add(e.id);
  }
  assert.ok(seen.has("ramadan") && seen.has("eid") && seen.has("adha"), [...seen].join());
  assert.ok(["rain", "dust", "heat", "cold", "locust", "drought", "dates"].some((k) => seen.has(k)));
  // no rain in summer, ever
  for (let h = 0; h < 20000; h += 7) for (const e of worldEventsAt(h)) if (e.id === "rain") assert.notEqual(seasonOfTest(e.start), "summer");
});
function seasonOfTest(h) { const day = Math.floor(Math.max(0, h - 1) / 24); return ["spring", "summer", "autumn", "winter"][Math.floor(day / SEASON_DAYS_T) % 4]; }
const { SEASON_DAYS: SEASON_DAYS_T } = await import("../js/data.js");

test("a town that moves to other land takes its war with it", () => {
  const db = memWarDb(), war = new WarServer(db, { town: () => null, player: () => null }, { now: () => 1000 });
  war.saveAcct(5, { seq: 2, arsenal: { drone: 3 }, reload: {} });
  db.put("charge", "5:1", { seq: 1, amount: 10, at: 1 }, { k1: "5", at: 1 });
  db.put("dmg", "5:3:4", { x: 3, y: 4, by: 9, at: 1 }, { k1: "5", at: 1 });
  db.put("dmg", "9:1:1", { x: 1, y: 1, by: 5, at: 1 }, { k1: "9", at: 1 });
  war.note(5, "x", "hello", {}, false);
  war.saveRel(5, 9, { a: 5, b: 9, state: "war", hist: [{ by: 5 }], lastThreat: { 5: 7 } });
  db.put("op", "o1", { from: 5, to: 9, status: "done" }, { k1: "5", k2: "9", at: 1 });
  assert.equal(war.inFlight(5), false);
  war.moveTown(5, 20);
  assert.equal(war.acct(20).arsenal.drone, 3);
  assert.equal(db.list("charge", { k1: "20" }).length, 1);
  assert.equal(db.list("charge", { k1: "5" }).length, 0);
  assert.equal(db.get("dmg", "20:3:4").by, 9);
  assert.equal(db.get("dmg", "9:1:1").by, 20);
  assert.equal(db.list("note", { k1: "20" }).length, 1);
  const rel = war.rel(9, 20);
  assert.equal(rel.state, "war"); assert.equal(rel.a, 9); assert.equal(rel.b, 20); assert.equal(rel.hist[0].by, 20); assert.equal(rel.lastThreat[20], 7);
  assert.equal(war.rel(5, 9), null);
  assert.deepEqual([db.get("op", "o1").from, db.get("op", "o1").to], [20, 9]);
  db.put("op", "o2", { from: 9, to: 20, status: "flying" }, { k1: "9", k2: "20", at: 2 });
  assert.equal(war.inFlight(20), true);
});

test("a late alarm counts impacts due before the war deadline before awarding victory", () => {
  const W = makeWorld(), a = W.addTown(10, "أ", { mil: BASE }), b = W.addTown(30, "ب", { mil: BASE });
  oldWar(W, a, b);
  const relation = W.war.rel(a.plot, b.plot);
  const flight = (id, at) => {
    W.db.put("op", id, { id, from: a.plot, to: b.plot, x: 22, y: 20, bname: "قاعدة", load: { drone: 1 }, status: "flying", launchAt: W.now(), arriveAt: at }, { k1: "10", k2: "30", at: W.now() });
    W.db.put("fly", id, { id, at }, { at });
  };
  flight("before", relation.warEnd - 1000);
  flight("after", relation.warEnd + 1000);
  W.tick(relation.warEnd + MIN - W.now());
  W.war.settle();
  assert.ok(W.db.get("op", "before").result.dmg > 0);
  assert.equal(W.db.get("op", "after").result.blocked, "truce");
  assert.equal(W.war.rel(a.plot, b.plot).result.winner, a.plot);
});

test("near size only: two stages apart, neither starts a war; a war already going on (a town grew) is fought to its end", () => {
  const W = makeWorld();
  const big = W.addTown(1, "الكبيرة", { era: 4, mil: BASE }), small = W.addTown(2, "الصغيرة", { era: 2, mil: BASE });
  assert.match(W.war.handle("rel", { req: "b1", other: small.plot, act: "war" }, big).error, /أكبر منها/);
  assert.match(W.war.handle("rel", { req: "s1", other: big.plot, act: "war" }, small).error, /أصغر منها/);
  assert.match(W.war.handle("rel", { req: "s2", other: big.plot, act: "tribute", amount: 1000 }, small).error, /أصغر منها/);
  // a war that started when they were near in size goes on
  W.war.saveRel(1, 2, { a: 1, b: 2, state: "war", since: W.now(), warStart: W.now() - 1000, warEnd: W.now() + WAR.T.war, hist: [], lastThreat: {} });
  // now the big one can strike back
  const a = W.war.acct(big.plot); a.arsenal.drone = 3; W.war.saveAcct(big.plot, a);
  const t = W.towns.get(small.plot).s.tiles.findIndex((x) => x.b?.id === "dronebase");
  const r = W.war.handle("launch", { op: "r1", to: small.plot, x: t % 100, y: Math.floor(t / 100), load: { drone: 1 } }, big);
  assert.equal(r.error, undefined, r.error);
});

test("«دفعة»: several targets in one batch, checked as a whole, one operation in the air, a result for each", () => {
  const W = makeWorld();
  const a = W.addTown(1, "المهاجمة", { era: 3, mil: [[20, 20, "milhq", 2], [22, 20, "dronebase", 1], [24, 20, "missilepad", 1], [26, 20, "radar"], [28, 20, "airdef"]] });
  const b = W.addTown(2, "الهدف", { era: 3, mil: [[20, 20, "milhq"], [22, 20, "dronebase"], [24, 20, "missilepad"], [26, 20, "radar"], [28, 20, "airdef"], [30, 30, "generator"]] });
  atWar(W, a, b);
  const acct = W.war.acct(a.plot); acct.arsenal.drone = 4; acct.arsenal.missile = 2; W.war.saveAcct(a.plot, acct);
  // too much for the ready launchers: nothing is spent
  const tooMuch = W.war.handle("salvo", { op: "s0", to: b.plot, targets: [{ x: 22, y: 20, load: { drone: 4 } }, { x: 24, y: 20, load: { drone: 4 } }] }, a);
  assert.ok(tooMuch.error);
  assert.equal(W.war.acct(a.plot).arsenal.drone, 4);
  // a duplicate target is refused
  assert.match(W.war.handle("salvo", { op: "s1", to: b.plot, targets: [{ x: 22, y: 20, load: { drone: 1 } }, { x: 22, y: 20, load: { drone: 1 } }] }, a).error, /مكرر/);
  // three targets: drones on two, a missile on the third
  const r = W.war.handle("salvo", { op: "s2", to: b.plot, targets: [{ x: 22, y: 20, load: { drone: 1 } }, { x: 26, y: 20, load: { drone: 1 } }, { x: 30, y: 30, load: { missile: 1 } }] }, a);
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.ops.length, 3);
  assert.equal(W.war.acct(a.plot).arsenal.drone, 2);
  assert.equal(W.war.acct(a.plot).arsenal.missile, 1);
  assert.equal(W.war.flying({ k1: String(a.plot) }), 1); // one operation in the air
  // the same request again is answered the same, never launched twice
  assert.deepEqual(W.war.handle("salvo", { op: "s2", to: b.plot, targets: [] }, a).ops.map((o) => o.id), r.ops.map((o) => o.id));
  W.tick(30 * MIN); W.war.settle();
  const done = r.ops.map((o) => W.db.get("op", o.id));
  assert.ok(done.every((o) => o.status === "done" && o.result));
});

test("a strike falls on a spot: the buildings around it are hit too, mosques never, and people leave hit houses", () => {
  const W = makeWorld({ rolls: Array(40).fill(0.99) }); // no interception, full damage
  const a = W.addTown(1, "المهاجمة", { era: 3, mil: [[20, 20, "milhq", 2], [24, 20, "missilepad", 2], [26, 20, "radar"]] });
  const b = W.addTown(2, "الهدف", { era: 3, mil: [[20, 20, "milhq"], [40, 40, "house", 3], [41, 40, "house", 3], [42, 40, "generator"], [40, 41, "mosque"], [45, 45, "factory"]] });
  W.resync(2, (s) => { s.tiles[idx(40, 40)].b.res = 16; s.tiles[idx(41, 40)].b.res = 16; });
  atWar(W, a, b);
  const acct = W.war.acct(a.plot); acct.arsenal.missile2 = 2; W.war.saveAcct(a.plot, acct);
  const r = W.war.handle("launch", { op: "area", to: 2, x: 40, y: 40, load: { missile2: 1 } }, a);
  assert.equal(r.error, undefined, r.error);
  W.tick(30 * MIN); W.war.settle();
  const res = W.db.get("op", "area").result;
  const hit = new Set(res.area.map((h) => `${h.x}:${h.y}`));
  assert.ok(hit.has("40:40") && hit.has("41:40") && hit.has("42:40"), JSON.stringify(res.area));
  assert.ok(!hit.has("40:41"), "the mosque is never hit");
  assert.ok(!hit.has("45:45"), "too far");
  const centre = res.area.find((h) => h.x === 40 && h.y === 40), side = res.area.find((h) => h.x === 42 && h.y === 40);
  assert.ok(centre.dmg > side.dmg, "less damage further from the spot");
  assert.ok(res.displaced > 0);
  assert.equal(W.war.publicDamage(2).some((d) => d.x === 40 && d.y === 41), false);
});

test("watch: anyone can follow the strikes landing on a town at war (public fields only)", () => {
  const W = makeWorld();
  const a = W.addTown(10, "الرافعية", { mil: BASE }), b = W.addTown(30, "صفان", { mil: [[20, 20, "milhq"], [30, 30, "factory"]] }), c = W.addTown(40, "متفرج", { mil: [] });
  W.war.handle("buy", { req: "m", kind: "missile", n: 1 }, a);
  atWar(W, a, b);
  const r = W.war.handle("launch", { op: "watch1", to: 30, x: 30, y: 30, load: { missile: 1 } }, a);
  assert.equal(r.ok, true);
  let v = W.war.handle("watch", { plot: 30 }, c);
  assert.equal(v.war, true); assert.equal(v.ops[0].status, "flying"); assert.equal(v.ops[0].result, null);
  W.tick(r.op.arriveAt - W.now() + 1);
  v = W.war.handle("watch", { plot: 30 }, c);
  assert.equal(v.ops[0].status, "done"); assert.ok(Array.isArray(v.ops[0].result.hits));
  assert.equal(v.ops[0].fee, undefined); assert.equal(v.ops[0].value, undefined); assert.equal(v.ops[0].pads, undefined);
  assert.equal(W.war.handle("watch", { plot: 40 }, c).war, false);
});

test("fair play: two wars at most, launchers slow down once when fired often, no shield for an absent owner, casualties by the numbers", () => {
  const W = makeWorld();
  const a = W.addTown(10, "الرافعية", { mil: [[20, 20, "milhq", 2], [24, 20, "missilepad", 2], [22, 20, "dronebase"]] });
  const others = [30, 31, 32, 33].map((p, i) => W.addTown(p, `مدينة${i}`, { mil: [[20, 20, "milhq"], ...Array.from({ length: 6 }, (_, k) => [30 + k, 30, "factory"])] }));
  for (const o of others) W.war.handle("settings", { repair: false, refill: false, budget: 0 }, o); // a repair in progress would protect the spot
  for (const [i, o] of others.slice(0, WAR.maxWars).entries()) assert.equal(W.war.handle("rel", { req: `w${i}`, other: o.plot, act: "war" }, a).ok, true);
  assert.match(W.war.handle("rel", { req: "w3", other: 33, act: "war" }, a).error, /الحد/);
  assert.match(W.war.handle("rel", { req: "t3", other: 33, act: "tribute", amount: 1000 }, a).error, /الحد/);
  W.tick(WAR.T.warning + MIN);
  // the pad: 4 minutes, then 6, then 8 … within the hour
  W.war.handle("buy", { req: "m", kind: "missile", n: 6 }, a);
  const fire = (k, x) => W.war.handle("launch", { op: `h${k}`, to: 30, x, y: 30, load: { missile: 1 } }, a);
  const r1 = fire(1, 30); assert.equal(r1.ok, true);
  const gap1 = W.war.state({}, a).reload["p24:20"] - W.now();
  W.tick(gap1 + 1000);
  assert.equal(fire(2, 31).ok, true);
  const gap2 = W.war.state({}, a).reload["p24:20"] - W.now();
  assert.ok(gap2 > gap1 * 1.4, `${gap2} vs ${gap1}`);
  W.tick(gap2 + 1000);
  assert.equal(fire(3, 32).ok, true);
  const gap3 = W.war.state({}, a).reload["p24:20"] - W.now();
  assert.ok(Math.abs(gap3 - gap2) < 2000, `half again once only: ${gap3} vs ${gap2}`);
  // casualties come from the people there and the damage done
  W.tick(Math.max(0, r1.op.arriveAt - W.now()) + 60000); W.war.settle();
  const done = W.war.handle("op", { op: "h1" }, a).op;
  assert.equal(done.status, "done");
  assert.ok(done.result.dead >= 0 && done.result.hurt >= done.result.dead);
  assert.ok(done.result.hurt > 0, "a factory hit: its workers are reached");
  // the owner of 31 is away: no protection since 28 Nov 2026, the fourth hit lands too
  W.towns.get(31).updated = W.now() - 3 * HOUR;
  const war31 = (k, x) => { const ac0 = W.war.acct(10); ac0.reload = {}; W.war.saveAcct(10, ac0); const r = W.war.handle("launch", { op: `z${k}`, to: 31, x, y: 30, load: { missile: 1 } }, a); if (r.ok) { W.tick(r.op.arriveAt - W.now() + 1); W.war.settle(); const ac = W.war.acct(10); ac.reload = {}; W.war.saveAcct(10, ac); } return r; };
  W.war.handle("buy", { req: "m2", kind: "missile", n: 6 }, a);
  for (let k = 0; k < 3; k++) { const r = war31(k, 30 + k); assert.equal(r.ok, true, r.error); }
  assert.equal(war31(9, 34).ok, true);
});

test("zero hour: before it no war, tribute, threats, talk or strike; building is fine; after it, war opens", () => {
  const W = makeWorld();
  const a = W.addTown(10, "الرافعية", { mil: BASE }), b = W.addTown(30, "صفان", { mil: BASE });
  let open = W.now() + 100 * 20 * 60000;
  W.war.world.openAt = () => open;
  assert.match(W.war.handle("rel", { req: "z1", other: 30, act: "war" }, a).error, /ساعة الصفر/);
  assert.match(W.war.handle("rel", { req: "z2", other: 30, act: "tribute", amount: 1000 }, a).error, /ساعة الصفر/);
  assert.match(W.war.handle("rel", { req: "z3", other: 30, act: "say", text: "استعدوا" }, a).error, /ساعة الصفر/);
  assert.match(W.war.handle("rel", { req: "z3b", other: 30, act: "threat", text: 1 }, a).error, /ساعة الصفر/);
  assert.equal(W.war.handle("buy", { req: "z4", kind: "drone", n: 1 }, a).ok, true);
  assert.equal(W.war.handle("state", {}, a).openAt, open);
  open = W.now() - 1;
  assert.equal(W.war.handle("rel", { req: "z5", other: 30, act: "war" }, a).ok, true);
});

test("general truce (after a maintenance): no new war, tribute or strike; a running war keeps its clock and ends as it stands", () => {
  const W = makeWorld();
  const a = W.addTown(10, "الرافعية", { mil: [[20, 20, "milhq", 2], [24, 20, "missilepad", 2]] }), b = W.addTown(30, "صفان", { mil: BASE }), c = W.addTown(50, "طبرجل", { mil: BASE });
  W.war.handle("buy", { req: "m", kind: "missile", n: 6 }, a);
  atWar(W, a, b);
  let calm = W.now() + 24 * HOUR;
  W.war.world.calmUntil = () => calm;
  assert.match(W.war.handle("rel", { req: "c1", other: 50, act: "war" }, a).error, /هدنة عامة/);
  assert.match(W.war.handle("rel", { req: "c2", other: 50, act: "tribute", amount: 1000 }, a).error, /هدنة عامة/);
  assert.match(W.war.handle("launch", { op: "c3", to: 30, x: 30, y: 30, load: { missile: 1 } }, a).error, /هدنة عامة/);
  assert.equal(W.war.handle("state", {}, a).rels.find((r) => r.other === 30 || r.b === 30 || r.a === 30)?.state, "war", "the war is still there");
  calm = W.now() - 1;
  const r = W.war.handle("launch", { op: "c4", to: 30, x: 30, y: 30, load: { missile: 1 } }, a);
  assert.doesNotMatch(r.error || "", /هدنة عامة/, "the truce is over");
});

test("«هدنة عامة» until the owner lifts it: no new war or tribute; a running war goes on, strikes and all", () => {
  const W = makeWorld();
  const a = W.addTown(10, "الرافعية", { mil: [[20, 20, "milhq", 2], [24, 20, "missilepad", 2]] }), b = W.addTown(30, "صفان", { mil: BASE }), c = W.addTown(50, "طبرجل", { mil: BASE });
  W.war.handle("buy", { req: "m", kind: "missile", n: 6 }, a);
  atWar(W, a, b);
  let on = true; W.war.world.truceAll = () => on;
  for (const act of ["war", "tribute", "threat", "hostile"]) assert.match(W.war.handle("rel", { req: "t" + act, other: 50, act, amount: 1000 }, a).error || "", /هدنة عامة/, act);
  assert.equal(W.war.handle("state", {}, a).truceAll, true);
  const r = W.war.handle("launch", { op: "t1", to: 30, x: 30, y: 30, load: { missile: 1 } }, a);
  assert.doesNotMatch(r.error || "", /هدنة عامة/, "the running war still fights");
  on = false;
  assert.doesNotMatch(W.war.handle("rel", { req: "t2", other: 50, act: "war" }, a).error || "", /هدنة عامة/, "lifted");
});

test("rewards: spoils from economic buildings, medals for the leaders, an official victory when the war ends", () => {
  const W = makeWorld();
  const a = W.addTown(10, "الرافعية", { mil: [[20, 20, "milhq", 2], [24, 20, "missilepad", 2]] });
  const b = W.addTown(30, "صفان", { mil: [[20, 20, "milhq"], ...Array.from({ length: 6 }, (_, k) => [30 + k, 30, "factory"])] });
  W.war.handle("buy", { req: "m", kind: "missile", n: 6 }, a);
  W.war.handle("settings", { repair: false, refill: false, budget: 0 }, b);
  atWar(W, a, b);
  for (let k = 0; k < 3; k++) {
    const ac = W.war.acct(10); ac.reload = {}; W.war.saveAcct(10, ac);
    const r = W.war.handle("launch", { op: `rw${k}`, to: 30, x: 30 + k * 2, y: 30, load: { missile: 1 } }, a);
    assert.equal(r.ok, true, r.error);
    W.tick(r.op.arriveAt - W.now() + 1); W.war.settle();
  }
  const done = W.war.handle("op", { op: "rw0" }, a).op;
  assert.equal(done.result.spoils, 0, "no spoils per strike since 28 Nov 2026");
  assert.equal(W.war.handle("state", { seq: 0 }, a).charges.some((c) => /غنيمة/.test(c.why)), false);
  // during the war both see how hurt each is
  const live = W.war.handle("state", {}, a).rels[0].hurt;
  assert.ok(live.them > 0 && live.me === 0, JSON.stringify(live));
  // the war runs out: the town hurt more (for its size) loses and pays 20% of its budget to the winner
  W.tick(WAR.T.war + MIN); W.war.settle();
  const st = W.war.handle("state", { seq: 0 }, a);
  assert.ok(st.notes.some((n) => n.kind === "victory"));
  assert.ok(W.war.handle("state", {}, b).notes.some((n) => n.kind === "defeat"));
  { // «بطاقة الحرب»: both end notes carry the war's numbers for both sides
    const card = st.notes.find((n) => n.kind === "victory").card, mine = card.side[10], theirs = card.side[30];
    assert.equal(card.winner, 10); assert.equal(card.a.town === "الرافعية" || card.b.town === "الرافعية", true);
    assert.equal(mine.fired, 3); assert.equal(mine.weapons.missile, 3); assert.equal(mine.landed + mine.stopped, 3);
    assert.ok(mine.bhit > 0); assert.equal(theirs.fired, 0); assert.ok(theirs.hurtPct > 0); assert.equal(mine.hurtPct, 0);
    assert.equal(W.war.handle("state", {}, b).notes.find((n) => n.kind === "defeat").card.winner, 10);
  }
  const prize = -st.charges.find((c) => /جائزة النصر/.test(c.why)).amount;
  assert.equal(prize, 40000, "20% of صفان's 200,000");
  assert.equal(W.war.handle("state", { seq: 0 }, b).charges.find((c) => /خسارة الحرب/.test(c.why)).amount, prize);
  // the medals go to the champions when the cycle of three days ends (the state update, 29 Nov 2026)
  W.tick(72 * HOUR); W.war.settle();
  const med = W.war.handle("state", {}, a).medals;
  assert.ok(med[10].some((m) => m.name === "القائد الذكي"));
  assert.ok(med[10].some((m) => m.name === "بطل الجوف"));
  // judged once only
  W.war.handle("state", {}, a);
  assert.equal(W.war.handle("state", {}, a).notes.filter((n) => n.kind === "victory").length, 1);
});

test("military buildings: a count by stage, any mix (command centre and armory not counted)", async () => {
  const { B, MIL_SLOTS, milSlotsUsed, milSlotsMax } = await import("../js/data.js");
  assert.deepEqual(MIL_SLOTS, [0, 4, 6, 9, 12, 15]);
  for (const id of ["dronebase", "radar", "airdef", "missilepad"]) { assert.equal(B[id].slot, true); assert.equal(B[id].max, undefined); }
  assert.ok(!B.milhq.slot && !B.armory.slot);
  const s = { era: 1, tiles: [{ b: { id: "milhq" } }, { b: { id: "armory" } }, { b: { id: "airdef" } }, { b: { id: "airdef" } }, { b: { id: "radar" } }, {}] };
  assert.equal(milSlotsUsed(s), 3); assert.equal(milSlotsMax(s), 4);
  s.era = 5; assert.equal(milSlotsMax(s), 15);
});

test("military count: the extra buildings go once, from the kind most owned, lowest level first, worth ×1.5 back", async () => {
  const { milTrimPlan, milValue } = await import("../js/war.js");
  const list = [["airdef", 0], ["airdef", 1], ["airdef", 0], ["airdef", 2], ["radar", 0], ["radar", 1], ["dronebase", 0], ["dronebase", 0], ["milhq", 0]].map(([id, lvl], i) => ({ x: i, y: 0, id, lvl }));
  const p = milTrimPlan(list, 1); // a بلدة: 3
  assert.equal(p.remove.length, 5); assert.equal(p.max, 3);
  assert.ok(!p.remove.some((b) => b.id === "milhq"));
  assert.equal(p.refund, Math.round(p.remove.reduce((n, b) => n + milValue(b.id, b.lvl), 0) * 1.5));
  const kept = list.filter((b) => b.id !== "milhq" && !p.remove.some((r) => r.x === b.x));
  assert.equal(kept.length, 3); assert.ok(kept.some((b) => b.id === "airdef" && b.lvl === 2));
  assert.equal(milTrimPlan(list, 5).remove.length, 0);
});

test("destructive weapons: everything in reach falls to rubble (never a mosque), only the fortress stops them, rubble is cleared for money and time", { skip: !HEAVY_ON && "the destructive weapons are off (HEAVY_ON) until the owner releases them" }, () => {
  const W = makeWorld({ rolls: Array(80).fill(0.99) }); // the dice never intercept
  const a = W.addTown(1, "المهاجمة", { era: 4, mil: [[20, 20, "milhq", 2], [24, 20, "missilepad", 2], [26, 20, "radar"]] });
  const b = W.addTown(2, "الهدف", { era: 4, mil: [[20, 20, "milhq"], [28, 20, "airdef", 2], [30, 30, "radar", 2], [40, 40, "house", 3], [41, 40, "house", 3], [40, 41, "mosque"], [45, 45, "factory"]] });
  W.war.handle("settings", { repair: true, refill: false, budget: 900000 }, b);
  atWar(W, a, b);
  const acct = W.war.acct(a.plot); acct.arsenal.quake = 2; W.war.saveAcct(a.plot, acct);
  const da = W.war.acct(b.plot); da.arsenal.intc = 8; W.war.saveAcct(b.plot, da);
  // the air defence has no chance at all against it
  const pb = milProfile(W.towns.get(2).snapshot);
  assert.equal(interceptChance(pb, "quake"), 0);
  assert.ok(interceptChance(pb, "missile2") > 0);
  const r = W.war.handle("launch", { op: "hv", to: 2, x: 40, y: 40, load: { quake: 1 } }, a);
  assert.equal(r.error, undefined, r.error);
  W.tick(30 * MIN); W.war.settle();
  const res = W.db.get("op", "hv").result;
  assert.equal(res.intcUsed, 0, "no interceptor spent on a weapon it cannot reach");
  assert.ok(res.flat >= 2, JSON.stringify(res.area));
  assert.ok(res.area.every((h) => h.flat && h.after === 100));
  assert.ok(!res.area.some((h) => h.x === 40 && h.y === 41), "the mosque stands");
  let st = W.war.handle("state", {}, b);
  const rubble = st.damage.find((d) => d.x === 40 && d.y === 40);
  assert.ok(rubble.flat && rubble.wd === 100 && !rubble.rep, "rubble is never repaired, not even by the deputy");
  assert.match(W.war.handle("repair", { req: "rp", x: 40, y: 40 }, b).error, /ركام/);
  // clearing: paid now, done after a while; then the spot is empty and the town's game takes the building off
  const c = W.war.handle("clear", { req: "cl", x: 40, y: 40 }, b);
  assert.equal(c.ok, true, c.error);
  assert.ok(c.charge.amount > 0);
  assert.match(W.war.handle("clear", { req: "cl2", x: 40, y: 40 }, b).error, /يتشال/);
  W.tick(c.ms + 1);
  st = W.war.handle("state", {}, b);
  assert.ok(!st.damage.some((d) => d.x === 40 && d.y === 40));
  assert.ok(st.cleared.some((d) => d.x === 40 && d.y === 40 && d.bid === "house"));
  // the town's game took the building off: the row goes
  W.resync(2, (s) => { s.tiles[idx(40, 40)].b = null; });
  st = W.war.handle("state", {}, b);
  assert.ok(!st.cleared.some((d) => d.x === 40 && d.y === 40));
  // with «منظومة الحصن», each try takes two interceptors and can stop it
  W.resync(2, (s) => { s.tiles[idx(50, 50)].b = { id: "fortdef", lvl: 2, res: 0, cond: 100 }; });
  const p2 = milProfile(W.towns.get(2).snapshot);
  assert.ok(interceptChance(p2, "quake") > 0.5);
  assert.ok(interceptChance(p2, "storm") < interceptChance(p2, "quake"));
  // fair play: a town fires 6 a day at most, and 4 a day at most are fired at one town
  assert.equal(WAR.heavyOut, 6); assert.equal(WAR.heavyIn, 4); assert.equal(WAR.heavyDay, 24 * HOUR);
  W.war.cfg = { ...W.war.cfg, heavyDay: 60 * MIN, caps: { ...W.war.cfg.caps, inFlightTo: 99, rehitMax: 99 } }; // a shorter "day" here: the war lasts a week of al-Jouf
  const ac = W.war.acct(a.plot); ac.arsenal.quake = 20; W.war.saveAcct(a.plot, ac);
  const fire = (k) => { const r0 = W.war.acct(a.plot); r0.reload = {}; W.war.saveAcct(a.plot, r0); W.tick(MIN); return W.war.handle("launch", { op: `hvx${k}`, to: 2, x: 45 + (k % 3), y: 45, load: { quake: 1 } }, a); };
  W.tick(60 * MIN); W.war.settle();
  for (let k = 0; k < 4; k++) assert.equal(fire(k).ok, true, `strike ${k}`);
  assert.match(fire(9).error, /تحمّلت/, "four a day on one town");
  W.addTown(3, "ثالثة", { era: 4, mil: [[20, 20, "milhq"], [21, 20, "house", 2], [22, 20, "house", 2]] });
  W.war.handle("rel", { req: "w3", other: 3, act: "war" }, a); W.tick(WAR.T.warning + MIN); W.war.settle();
  const fire3 = (k) => { const r0 = W.war.acct(a.plot); r0.reload = {}; W.war.saveAcct(a.plot, r0); W.tick(MIN); return W.war.handle("launch", { op: `hvy${k}`, to: 3, x: 20 + k, y: 20, load: { quake: 1 } }, a); };
  W.war.cfg = { ...W.war.cfg, heavyDay: 120 * MIN }; // the six fired at both towns are all within it
  assert.equal(fire3(0).ok, true); assert.equal(fire3(1).ok, true);
  assert.match(fire3(2).error, /أطلقت/, "six a day from one town");
});

test("destructive weapons are for a حاضرة and above", { skip: !HEAVY_ON && "the destructive weapons are off (HEAVY_ON) until the owner releases them" }, () => {
  const W = makeWorld();
  const a = W.addTown(1, "محافظة", { era: 3, mil: [[20, 20, "milhq", 2], [24, 20, "missilepad", 2]] });
  const p = milProfile(W.towns.get(1).snapshot); p.era = 3;
  assert.match(weaponBlocker(p, "quake"), /حاضرة/);
  p.era = 4; assert.equal(weaponBlocker(p, "quake"), "");
  void a;
});

// ---------- the war of 28 Nov 2026 (the owner): a day long, who was hurt more pays, rubble, a stage lost and won back ----------

test("the new war: starts at once, a day long; before it the stakes; no strike on either side is a draw", () => {
  const W = makeWorld();
  const a = W.addTown(10, "الرافعية", { mil: BASE, money: 300000 }), b = W.addTown(30, "صفان", { mil: BASE, money: 100000 });
  const k = W.war.handle("stakes", { other: 30 }, a);
  assert.equal(k.win, 20000); assert.equal(k.lose, 60000); // 20% of theirs, 20% of mine
  assert.equal(k.money, undefined);
  assert.equal(W.war.handle("rel", { req: "w", other: 30, act: "war" }, a).ok, true);
  assert.equal(W.war.handle("state", {}, b).rels[0].state, "war"); // no wait
  assert.equal(WAR.T.war, 24 * HOUR);
  W.tick(WAR.T.war + MIN); W.war.settle();
  const na = W.war.handle("state", { seq: 0 }, a);
  assert.ok(na.notes.some((n) => n.kind === "draw"));
  assert.equal(na.charges.length, 0, "nobody pays a draw");
  // a day before the same two may fight again
  assert.match(W.war.handle("rel", { req: "w2", other: 30, act: "war" }, a).error, /طالعين من حرب/);
  W.tick(WAR.T.warCool + MIN);
  assert.equal(W.war.handle("rel", { req: "w3", other: 30, act: "war" }, a).ok, true);
});

test("a truce or peace agreed by both ends the war with no winner and nobody pays", () => {
  const W = makeWorld({ rolls: Array(40).fill(0.99) });
  const a = W.addTown(10, "الرافعية", { mil: [[20, 20, "milhq", 2], [24, 20, "missilepad", 2]] }), b = W.addTown(30, "صفان", { mil: [[20, 20, "milhq"], [30, 30, "factory"]] });
  W.war.handle("buy", { req: "m", kind: "missile", n: 2 }, a);
  atWar(W, a, b);
  const r = W.war.handle("launch", { op: "t1", to: 30, x: 30, y: 30, load: { missile: 1 } }, a);
  W.tick(r.op.arriveAt - W.now() + 1); W.war.settle();
  assert.equal(W.war.handle("rel", { req: "o", other: 10, act: "truce" }, b).ok, true);
  assert.equal(W.war.handle("rel", { req: "acc", other: 30, act: "accept" }, a).ok, true);
  assert.equal(W.war.handle("state", { seq: 0 }, b).charges.some((c) => /خسارة الحرب/.test(c.why)), false);
  assert.equal(W.war.handle("state", {}, a).notes.some((n) => n.kind === "victory"), false);
});

test("a building out of action that is hit again falls to rubble; rubble is cleared, then the land is empty", () => {
  const W = makeWorld({ rolls: Array(80).fill(0.99) }); // the dice never intercept, damage at its top
  const a = W.addTown(10, "الرافعية", { mil: [[20, 20, "milhq", 2], [24, 20, "missilepad", 2], [25, 20, "missilepad", 2]] });
  const b = W.addTown(30, "صفان", { mil: [[20, 20, "milhq"], [40, 40, "factory"]] });
  W.war.handle("buy", { req: "m", kind: "missile2", n: 9 }, a);
  W.war.handle("settings", { repair: false, refill: false, budget: 0 }, b);
  atWar(W, a, b);
  const hit = (k, x, y) => { const ac = W.war.acct(10); ac.reload = {}; W.war.saveAcct(10, ac); const r = W.war.handle("launch", { op: `fl${k}`, to: 30, x, y, load: { missile2: 1 } }, a); assert.equal(r.ok, true, r.error); W.tick(r.op.arriveAt - W.now() + 1); W.war.settle(); return W.db.get("op", `fl${k}`).result; };
  const r1 = hit(1, 40, 40); assert.ok(r1.after < 85 && r1.after > 0, `one strike: ${r1.after}`);
  const r2 = hit(2, 40, 40); assert.ok(r2.after >= 85, `two strikes: out of action ${r2.after}`);
  assert.equal(r2.flat, 0);
  W.tick(6 * HOUR + MIN); // the same spot: twice in 6 hours at most
  const r3 = hit(3, 40, 40); assert.equal(r3.flat, 1, "a third strike while out of action: rubble");
  const dmg = W.war.handle("state", {}, b).damage.find((d) => d.x === 40 && d.y === 40);
  assert.equal(dmg.flat, true);
  assert.match(W.war.handle("repair", { req: "rp", x: 40, y: 40 }, b).error, /ركام/);
  assert.equal(W.war.handle("clear", { req: "cl", x: 40, y: 40 }, b).ok, true);
  W.tick(WAR.rubble.ms + MIN);
  assert.ok(W.war.handle("state", {}, b).cleared.some((c) => c.x === 40 && c.y === 40), "cleared: the game takes the building off");
});

test("worth and ruin: houses by their levels, roads not counted; half out of action is a ruined town", () => {
  assert.equal(worthOf("road"), 0);
  assert.ok(worthOf("house", 3) > worthOf("house", 0));
  assert.ok(worthOf("factory", 1) > worthOf("factory", 0));
  const list = [{ x: 1, y: 1, id: "factory", lvl: 0 }, { x: 2, y: 1, id: "factory", lvl: 0 }, { x: 3, y: 1, id: "road", lvl: 0 }];
  assert.equal(ruinOf(list, new Map([["1:1", { bid: "factory", wd: 90 }]])).share, 0.5);
  assert.equal(ruinOf(list, new Map([["1:1", { bid: "factory", wd: 60 }]])).share, 0);
  assert.equal(ruinOf(list, new Map([["2:1", { bid: "factory", wd: 100, flat: true }]])).share, 0.5);
  assert.equal(warPrize(123456), 24600);
  assert.equal(warPrize(-500), 0);
});

test("a town half in ruins at its war's end drops a stage (even the greater city), and gets it back once all is repaired", () => {
  const W = makeWorld({ rolls: Array(200).fill(0.99) });
  const a = W.addTown(10, "الرافعية", { era: 5, mil: [[20, 20, "milhq", 2], [24, 20, "missilepad", 2], [25, 20, "missilepad", 2], [26, 20, "missilepad", 2]] });
  const b = W.addTown(30, "صفان", { era: 5, mil: [[20, 20, "milhq"], [40, 40, "factory"], [44, 44, "factory"]] });
  W.war.handle("buy", { req: "m", kind: "missile2", n: 12 }, a);
  W.war.handle("settings", { repair: false, refill: false, budget: 0 }, b);
  atWar(W, a, b);
  const hit = (k, x, y) => { const ac = W.war.acct(10); ac.reload = {}; W.war.saveAcct(10, ac); const r = W.war.handle("launch", { op: `dm${k}`, to: 30, x, y, load: { missile2: 1 } }, a); assert.equal(r.ok, true, r.error); W.tick(r.op.arriveAt - W.now() + 1); W.war.settle(); };
  for (let k = 0; k < 2; k++) { hit(`a${k}`, 40, 40); hit(`b${k}`, 44, 44); }
  const st0 = W.war.handle("state", {}, b);
  assert.ok(st0.ruin >= 0.5, `ruin ${st0.ruin}`);
  assert.equal(st0.demote, null);
  W.tick(WAR.T.war + MIN); W.war.settle();
  const st = W.war.handle("state", {}, b);
  assert.equal(st.demote?.era, 4, "الحاضرة الكبرى → حاضرة");
  assert.ok(st.notes.some((n) => n.kind === "demote"));
  assert.equal(W.war.handle("state", {}, a).demote, null, "the winner keeps its stage");
  // the game drops the town to it and does not let it rise past it
  // (js/main.js warApply sets s.war.eraCap; js/sim.js step stops there)
  // repairs: once nothing is out of action the stage comes back
  for (const d of st.damage) assert.equal(W.war.handle("repair", { req: `r${d.x}${d.y}`, x: d.x, y: d.y }, b).ok, true);
  W.tick(2 * HOUR);
  const back = W.war.handle("state", {}, b);
  assert.equal(back.demote, null);
  assert.ok(back.notes.some((n) => n.kind === "restore"));
});

test("the stage cap: a town held down by a war does not rise past it", () => {
  const s = newGame(7, { site: "world", name: "صفان" }); s.world = { plot: 7 }; s.era = 3; s.pop = 80000; s.war = { seq: 0, eraCap: 4 };
  riseStage(s);
  assert.equal(s.era, 4, "up to the cap");
  assert.equal(unpack(pack(s)).war.eraCap, 4, "the cap is kept in the save");
  delete s.war.eraCap; riseStage(s);
  assert.equal(s.era, 5, "the cap lifted: up again");
  step(s); // and a normal hour still runs
});

test("a war declared before the new rules ends as it began: a winner, but no prize and no stage lost", () => {
  const W = makeWorld({ rolls: Array(40).fill(0.99) });
  const a = W.addTown(10, "الرافعية", { mil: [[20, 20, "milhq", 2], [24, 20, "missilepad", 2]] }), b = W.addTown(30, "صفان", { mil: [[20, 20, "milhq"], [30, 30, "factory"]] });
  W.war.handle("buy", { req: "m", kind: "missile", n: 2 }, a);
  atWar(W, a, b);
  const r0 = W.db.get("rel", "10:30"); delete r0.rules; W.war.saveRel(10, 30, r0); // as stored before the update
  const r = W.war.handle("launch", { op: "old1", to: 30, x: 30, y: 30, load: { missile: 1 } }, a);
  W.tick(r.op.arriveAt - W.now() + 1); W.war.settle();
  W.tick(WAR.T.war + MIN); W.war.settle();
  assert.ok(W.war.handle("state", {}, a).notes.some((n) => n.kind === "victory"));
  assert.equal(W.war.handle("state", { seq: 0 }, b).charges.some((c) => /خسارة الحرب/.test(c.why)), false);
});

test("«سجل حروب الجوف»: anyone sees the strikes and wars between all towns, never budgets or launchers", () => {
  const W = makeWorld({ rolls: Array(40).fill(0.99) });
  const a = W.addTown(10, "الرافعية", { mil: [[20, 20, "milhq", 2], [24, 20, "missilepad", 2]] }), b = W.addTown(30, "صفان", { mil: [[20, 20, "milhq"], [30, 30, "factory"]] });
  const c = W.addTown(40, "طبرجل", { mil: BASE });
  W.war.handle("buy", { req: "m", kind: "missile", n: 2 }, a);
  atWar(W, a, b);
  const r = W.war.handle("launch", { op: "fd1", to: 30, x: 30, y: 30, load: { missile: 1 } }, a);
  W.tick(r.op.arriveAt - W.now() + 1); W.war.settle();
  W.tick(20000);
  const feed = W.war.handle("feed", {}, c); // a town that is in no war
  const op = feed.items.find((it) => it.kind === "op");
  assert.equal(op.fromTown, "الرافعية"); assert.equal(op.toTown, "صفان"); assert.ok(op.result.dmg > 0);
  assert.equal(op.fee, undefined); assert.equal(op.value, undefined); assert.equal(op.pads, undefined);
  assert.ok(feed.items.some((it) => it.kind === "war" && it.byTown === "الرافعية" && it.otherTown === "صفان"));
  assert.ok(feed.items[0].at >= feed.items.at(-1).at, "newest first");
  // «🎬 شوف الضربة»: anyone gets the strike's scene fields, never its fee or launchers
  const w = W.war.handle("opwatch", { op: "fd1" }, c);
  assert.equal(w.op.toTown, "صفان"); assert.ok(w.op.result.hits.length && w.op.result.area.length);
  assert.equal(w.op.fee, undefined); assert.equal(w.op.pads, undefined); assert.equal(w.op.side, "watch");
  assert.equal(w.ops.length, 1);
  assert.match(W.war.handle("opwatch", { op: "nope" }, c).error, /ما عادت/);
});

test("repairs cost half what they did; the deputy's default budget grows with the town's stage", () => {
  assert.equal(repairCostOf("factory", 85), Math.round(B.factory.cost * 0.006 * 85));
  assert.ok(repairCostOf("factory", 85) < B.factory.cost * 0.6, "out of action: about half its price");
  assert.equal(deputyBudget({ budget: 5000 }, 1), 5000);
  assert.equal(deputyBudget({ budget: 5000 }, 5), 150000, "the old default: by the stage");
  assert.equal(deputyBudget({ budget: 5000, set: true }, 5), 5000, "the mayor's own choice stays");
  assert.equal(deputyBudget({ budget: 30000 }, 5), 30000);
});

test("stock: 150 drones, 150 missiles (the destructive ones inside, never taken), 150 interceptors; what is over goes back for its price", async () => {
  const { stockTrimPlan, capacity, WEAPONS: W } = await import("../js/war.js");
  const plan = stockTrimPlan({ drone: 100, drone2: 120, missile: 90, missile2: 70, quake: 10, storm: 0, intc: 160 });
  assert.deepEqual(plan.take, { drone: 70, missile: 20, intc: 10 }, "cheapest first, destructive ones kept");
  assert.equal(plan.refund, 70 * W.drone.price + 20 * W.missile.price + 10 * WAR.interceptor.price);
  assert.equal(stockTrimPlan({ drone: 5, missile: 5, intc: 3 }).refund, 0);
  const c = capacity({ bases: [{ lvl: 0, wd: 0 }], pads: [{ lvl: 0, wd: 0 }], airdefs: [], forts: [], armory: null });
  assert.equal(c.drones, 150); assert.equal(c.missiles, 150);
});

test("wars declared before the new rules last a day from their start too (once)", () => {
  const W = makeWorld();
  const a = W.addTown(1, "أ", { mil: BASE }), b = W.addTown(2, "ب", { mil: BASE });
  const now = W.now(), start = now - 3 * HOUR;
  W.war.saveRel(1, 2, { a: 1, b: 2, state: "war", since: start, warStart: start, warEnd: start + 2 * HOUR, judged: start, hist: [] });
  assert.equal(relNow(W.war.db.get("rel", "1:2"), now, WAR).state, "hostile");
  assert.equal(W.war.extendOldWars(), 1);
  const r = W.war.db.get("rel", "1:2");
  assert.equal(relNow(r, now, WAR).state, "war");
  assert.equal(r.warEnd, start + WAR.T.war);
  assert.equal(W.war.extendOldWars(), 0, "already on the new rules");
  void a; void b;
});

test("an old war that ran out just before the day-long rule is a war again until a day from its start", () => {
  const W = makeWorld();
  const a = W.addTown(10, "الرافعية", { mil: BASE }), b = W.addTown(30, "الريحان", { mil: BASE });
  oldWar(W, a, b); // a war of the old rules had no «حرب بلا ضرب» look
  const r0 = W.db.get("rel", "10:30"); const start = r0.warStart;
  delete r0.rules; r0.warEnd = start + 2 * HOUR + 20 * MIN; W.war.saveRel(10, 30, r0); // as the old rules stored it
  W.tick(3 * HOUR); W.war.handle("state", {}, a); // ran out and judged under the old rules
  assert.equal(W.war.handle("state", {}, a).rels[0].state, "hostile");
  assert.equal(W.war.reopenOldWars(), 1);
  const st = W.war.handle("state", {}, a).rels[0];
  assert.equal(st.state, "war"); assert.equal(st.warEnd, start + WAR.T.war);
  assert.equal(W.war.reopenOldWars(), 0, "once");
});

test("a building under repair is protected: no strike chosen on it, and a blast nearby leaves it alone", () => {
  const W = makeWorld({ rolls: Array(60).fill(0.99) });
  const a = W.addTown(10, "الرافعية", { mil: [[20, 20, "milhq", 2], [24, 20, "missilepad", 2], [25, 20, "missilepad", 2]] });
  const b = W.addTown(30, "صفان", { mil: [[20, 20, "milhq"], [40, 40, "factory"], [41, 40, "factory"]] });
  W.war.handle("buy", { req: "m", kind: "missile2", n: 6 }, a);
  W.war.handle("settings", { repair: false, refill: false, budget: 0 }, b);
  atWar(W, a, b);
  const fire = (k, x, y) => { const ac = W.war.acct(10); ac.reload = {}; W.war.saveAcct(10, ac); const r = W.war.handle("launch", { op: `rp${k}`, to: 30, x, y, load: { missile2: 1 } }, a); if (r.ok) { W.tick(r.op.arriveAt - W.now() + 1); W.war.settle(); } return r; };
  assert.equal(fire(1, 40, 40).ok, true);
  assert.equal(W.war.handle("repair", { req: "fix", x: 40, y: 40 }, b).ok, true);
  assert.match(fire(2, 40, 40).error, /يتصلح الحين/);
  const before = W.war.handle("state", {}, b).damage.find((d) => d.x === 40 && d.y === 40).wd;
  assert.equal(fire(3, 41, 40).ok, true); // next door: the blast reaches 40:40, which is under repair
  const after = W.war.handle("state", {}, b).damage.find((d) => d.x === 40 && d.y === 40);
  assert.ok(after.rep && after.wd <= before, `left alone: ${before} → ${after.wd}`);
});

test("a salvo refused for one spot says which spot it was", () => {
  const W = makeWorld({ rolls: Array(60).fill(0.99) });
  const a = W.addTown(10, "الرافعية", { mil: [[20, 20, "milhq", 2], [24, 20, "missilepad", 2], [25, 20, "missilepad", 2]] });
  const b = W.addTown(30, "صفان", { mil: [[20, 20, "milhq"], [40, 40, "factory"], [44, 40, "factory"]] });
  W.war.handle("buy", { req: "m", kind: "missile2", n: 6 }, a);
  W.war.handle("settings", { repair: false, refill: false, budget: 0 }, b);
  atWar(W, a, b);
  const r1 = W.war.handle("launch", { op: "sp1", to: 30, x: 40, y: 40, load: { missile2: 1 } }, a);
  assert.equal(r1.ok, true); W.tick(r1.op.arriveAt - W.now() + 1000); W.war.handle("state", {}, a);
  assert.equal(W.war.handle("repair", { req: "fix", x: 40, y: 40 }, b).ok, true);
  const ac = W.war.acct(10); ac.reload = {}; W.war.saveAcct(10, ac);
  const r = W.war.handle("salvo", { op: "sp2", to: 30, targets: [{ x: 44, y: 40, load: { missile2: 1 } }, { x: 40, y: 40, load: { missile2: 1 } }] }, a);
  assert.equal(r.spot, 1);
  assert.match(r.error, /^المكان رقم ٢: .*يتصلح الحين/);
});

test("the 100 × 100 map: an old 72 × 72 town is laid out 14 tiles in, and its war moves with it", () => {
  // the save: a building at (20, 20) on the old map stands at (34, 34) on the new one, nothing lost
  const s = newGame(5, { site: "world" }); s.world = { plot: 3 };
  const N = Math.round(Math.sqrt(s.tiles.length));
  assert.equal(N, 100);
  const o = JSON.parse(pack(s)), old = [];
  for (let y = 0; y < 72; y++) for (let x = 0; x < 72; x++) old.push(o.tiles[(y + 14) * N + x + 14]);
  old[20 * 72 + 20] = ":milhq:1:0:0:100";
  const back = unpack(JSON.stringify({ ...o, tiles: old }));
  assert.equal(back.tiles.length, 10000);
  assert.equal(back.tiles[idx(34, 34)].b?.id, "milhq");
  assert.equal(back.tiles[idx(34, 34)].b.lvl, 1);
  // the server: damage, hits, the strikes on it and its launchers' reloads move 14 too
  const W = makeWorld();
  const a = W.addTown(10, "الرافعية", { mil: [[34, 34, "milhq", 2], [38, 34, "missilepad", 2]] }), b = W.addTown(30, "صفان", { mil: [[34, 34, "milhq"], [40, 40, "factory"]] });
  W.war.handle("buy", { req: "m", kind: "missile", n: 2 }, a);
  W.war.handle("settings", { repair: false, refill: false, budget: 0 }, b);
  atWar(W, a, b);
  const r = W.war.handle("launch", { op: "mv1", to: 30, x: 40, y: 40, load: { missile: 1 } }, a);
  W.tick(r.op.arriveAt - W.now() + 1); W.war.settle();
  assert.ok(W.db.get("dmg", "30:40:40"));
  W.war.shiftTown(30, 14); W.war.shiftTown(10, 14);
  assert.equal(W.db.get("dmg", "30:40:40"), null);
  assert.equal(W.db.get("dmg", "30:54:54").x, 54);
  const op = W.db.get("op", "mv1");
  assert.equal(op.x, 54); assert.ok(op.result.area.every((h) => h.x >= 50));
  assert.ok(Object.keys(W.war.acct(10).reload).every((k) => k === "p52:48"), JSON.stringify(W.war.acct(10).reload));
});

test("the military HQ: fixed at once for money, priced by its level and the town's stage (the owner, 2 Dec 2026)", () => {
  assert.equal(repairCostOf("milhq", 100, WAR, 5, 2), 700000); // a greater city's HQ, fully broken (its level does not count)
  assert.equal(repairCostOf("milhq", 50, WAR, 2, 1), 5000);     // a city's HQ, half broken
  assert.equal(repairCostOf("milhq", 100, WAR, 1, 0), 3000); // a town
  const W = makeWorld();
  const a = W.addTown(10, "الرافعية", { mil: BASE }), b = W.addTown(30, "صفان", { mil: [[20, 20, "milhq"], [30, 30, "generator"]] });
  W.war.handle("settings", { repair: false, refill: false, budget: 0 }, b);
  W.war.handle("buy", { req: "m", kind: "missile", n: 1 }, a);
  atWar(W, a, b);
  const r = W.war.handle("launch", { op: "h", to: 30, x: 20, y: 20, load: { missile: 1 } }, a);
  W.tick(r.op.arriveAt - W.now() + 1);
  const hq = W.war.handle("state", {}, b).damage.find((d) => d.x === 20 && d.y === 20);
  if (!hq) return; // intercepted this time: nothing to repair
  const rp = W.war.handle("repair", { req: "hq", x: 20, y: 20 }, b);
  assert.equal(rp.ok, true); assert.equal(rp.ms, 0); // at once
  W.tick(1000); W.war.settle();
  assert.equal(W.war.handle("state", {}, b).damage.some((d) => d.x === 20 && d.y === 20), false);
});


test("a repair starts the count of hits on a spot again (the owner, 8 Dec 2026: the HQ, fixed at once, stood «محمي»)", () => {
  const W = makeWorld({ rolls: [] });
  const a = W.addTown(10, "الرافعية", { mil: BASE, money: 1e7 }), b = W.addTown(30, "صفان", { mil: [[20, 20, "milhq"], [30, 30, "generator"]], money: 1e7 });
  W.war.handle("buy", { req: "b1", kind: "missile", n: 1 }, a);
  atWar(W, a, b);
  for (const id of ["h1", "h2"]) W.db.put("hit", id, { x: 30, y: 30, at: W.now() - MIN, from: 10, dmg: 10 }, { k1: "30", at: W.now() - MIN });
  W.db.put("dmg", "30:30:30", { x: 30, y: 30, bid: "generator", wd: 20, by: 10, at: W.now() - MIN }, { k1: "30", at: W.now() - MIN });
  assert.match(W.war.handle("launch", { op: "o1", to: 30, x: 30, y: 30, load: { missile: 1 } }, a).error, /كثير/);
  const r = W.war.handle("repair", { req: "r1", x: 30, y: 30 }, b);
  assert.equal(r.ok, true, r.error);
  W.tick(r.ms + 1);
  assert.equal(W.war.handle("launch", { op: "o2", to: 30, x: 30, y: 30, load: { missile: 1 } }, a).ok, true);
});

test("«📊 نتيجة الحرب»: the bulletin reads a war's harm, its missiles and what was stopped (the owner, 8 Dec 2026)", () => {
  const W = makeWorld({ rolls: [] });
  const a = W.addTown(10, "الرافعية", { mil: BASE, money: 1e7 }), b = W.addTown(30, "صفان", { mil: [[20, 20, "milhq"], [30, 30, "generator"]], money: 1e7 });
  assert.match(W.war.warScore(10, 30).error, /حرب/);
  W.war.handle("buy", { req: "b1", kind: "missile", n: 1 }, a);
  atWar(W, a, b);
  const r = W.war.handle("launch", { op: "o1", to: 30, x: 30, y: 30, load: { missile: 1 } }, a);
  assert.equal(r.ok, true, r.error);
  W.tick(r.op.arriveAt - W.now() + 1); W.war.settle();
  const s = W.war.warScore(30, 10);
  assert.equal(s.state, "war");
  assert.equal(s.side[10].fired, 1);
  assert.equal(s.side[10].landed + s.side[10].stopped, 1);
  assert.ok(s.side[30].hurtPct > 0 || s.side[10].stopped === 1);
  assert.equal(s.side[30].fired, 0);
  // «📈 مجرى الحرب» (10 Dec 2026): each side's harm hour by hour, from 0 at the start to its harm now
  for (const p of [10, 30]) { assert.ok(Array.isArray(s.line[p]) && s.line[p].length >= 2); assert.equal(s.line[p][0], 0); assert.equal(s.line[p].at(-1), s.side[p].hurtPct); }
  assert.equal(W.war.warScore(10, 10).error, "ما لقيت الحرب");
});

test("«💥 الضربة القاضية»: a town at 100% harm loses its war at once, and the war keeps its place till its day ends (the owner, 8 Dec 2026)", () => {
  const W = makeWorld({ rolls: [] });
  const a = W.addTown(10, "الرافعية", { mil: BASE, money: 1e7 }), b = W.addTown(30, "صفان", { mil: [[20, 20, "milhq"], [30, 30, "generator"]], money: 1e7 });
  W.war.handle("buy", { req: "b1", kind: "missile", n: 2 }, a);
  atWar(W, a, b);
  const r = W.war.handle("launch", { op: "o1", to: 30, x: 30, y: 30, load: { missile: 1 } }, a);
  assert.equal(r.ok, true, r.error);
  W.war.warHurt = () => ({ 10: 0, 30: 1 }); // as if all of «صفان» lay in ruins
  W.tick(r.op.arriveAt - W.now() + 1); W.war.settle();
  const s = W.war.warScore(10, 30);
  assert.equal(s.state, "over");
  assert.equal(s.how, "knockout");
  assert.equal(s.winner, 10);
  assert.equal(W.war.warsOf(10, W.now()), 1, "the war still counts among its two");
  assert.equal(W.war.warsOf(30, W.now()), 1);
  W.tick(25 * HOUR);
  assert.equal(W.war.warsOf(10, W.now()), 0, "its day over: the place is free");
});

test("🛠️ the owner's «أصلح المدينة»: damage and rubble off the server, a note to mend the wear; never in a war", () => {
  const W = makeWorld();
  const a = W.addTown(10, "الرافعية", { mil: BASE }), b = W.addTown(30, "صفان", { mil: BASE });
  W.db.put("dmg", "30:22:20", { x: 22, y: 20, bid: "dronebase", wd: 40, by: 10, at: W.now() }, { k1: "30", at: W.now() });
  W.db.put("dmg", "30:24:20", { x: 24, y: 20, bid: "missilepad", wd: 100, flat: true, by: 10, at: W.now() }, { k1: "30", at: W.now() });
  atWar(W, a, b);
  assert.deepEqual(W.war.adminFix(30, { wear: true, war: true, rubble: true }).atWar, ["الرافعية"], "at war: asked first");
  assert.equal(W.war.damage(30).size, 2, "nothing mended before the yes");
  W.tick(WAR.T.war + HOUR);
  assert.match(W.war.adminFix(30, {}).error, /اختر/);
  const r = W.war.adminFix(30, { wear: true, war: true, rubble: false }, "سامحنا");
  assert.equal(r.ok, true); assert.equal(r.hits, 1); assert.equal(r.piles, 0);
  assert.equal(W.war.damage(30).size, 1, "the rubble stays when not asked");
  assert.equal(W.war.adminFix(30, { rubble: true }).piles, 1);
  assert.equal(W.war.damage(30).size, 0);
  assert.deepEqual(W.war.cleared(30).map((c) => [c.x, c.y, c.bid]), [[24, 20, "missilepad"]], "the game razes it: empty land");
  const note = W.db.list("note", { k1: "30", limit: 60 }).find((n) => n.kind === "fixtown" && n.wear);
  assert.ok(note && note.text.includes("سامحنا"));
});

test("💥 a town that starts again mid-war, or sits at 100% with nothing left to strike, loses by a knockout now (the owner, 9 Dec 2026)", () => {
  const W = makeWorld({ rolls: [] });
  const a = W.addTown(10, "الاول", { mil: BASE }), b = W.addTown(30, "هجرة الرافعية", { mil: BASE }), c = W.addTown(40, "ثالثة", { mil: BASE });
  atWar(W, a, b);
  W.war.restartKO(30);
  let s = W.war.warScore(10, 30);
  assert.equal(s.how, "knockout"); assert.equal(s.winner, 10);
  assert.equal(s.restart, true, "the card says it started again, not «100%» (13 Dec 2026)");
  // 100% read from the bulletin's numbers, with no strike landing
  assert.equal(W.war.handle("rel", { req: "w2", other: c.plot, act: "war" }, a).ok, true);
  W.tick(WAR.T.warning + MIN);
  const real = W.war.warHurt.bind(W.war);
  W.war.warHurt = (r) => (r.b === 40 || r.a === 40 ? { 10: 0.1, 40: 1 } : real(r));
  W.war.hurtCache?.clear?.();
  s = W.war.warScore(10, 40);
  assert.equal(s.how, "knockout"); assert.equal(s.winner, 10);
  assert.equal(s.restart, false);
});

test("a war's result belongs to that war: a truce or a draw after it keeps no old winner; the victory keeps its prize in the log", async () => {
  const W = makeWorld(), a = W.addTown(10, "أ", { mil: BASE }), b = W.addTown(30, "ب", { mil: BASE });
  oldWar(W, a, b);
  const relation = W.war.rel(a.plot, b.plot);
  W.db.put("op", "hit", { id: "hit", from: a.plot, to: b.plot, x: 22, y: 20, bname: "قاعدة", load: { drone: 1 }, status: "flying", launchAt: W.now(), arriveAt: relation.warEnd - 1000 }, { k1: "10", k2: "30", at: W.now() });
  W.db.put("fly", "hit", { id: "hit", at: relation.warEnd - 1000 }, { at: relation.warEnd - 1000 });
  W.tick(relation.warEnd + MIN - W.now());
  W.war.settle();
  const won = W.war.rel(a.plot, b.plot);
  assert.equal(won.result.winner, a.plot);
  assert.equal(won.hist.find((h) => h.kind === "victory").prize, won.result.prize, "the log keeps the prize of its own victory");
  // a new war between them that ends in a truce: no winner, so the loser of the first gets no «نقاهة» from it
  const later = { ...won, state: "war", warStart: W.now(), warEnd: W.now() + WAR.T.war };
  const agreed = W.war.judge(later, W.now(), "agreed");
  assert.equal(agreed.result, null);
  assert.equal(agreed.judged, later.warStart);
  // the score card of a war judged a draw shows no old winner
  const drawn = W.war.judge({ ...later, ko: null, surrender: null }, W.now());
  assert.equal(drawn.result, null);
});

test("the developer's town: a town at war with it may still give up, answer and talk, never strike or declare", async () => {
  const { DEV_PLOT } = await import("../js/data.js");
  const { devShielded } = await import("../js/warserver.js");
  const other = { plot: 5, name: "x" };
  for (const act of ["surrender", "accept", "reject", "truce", "peace", "say", "endchat", "pay", "refuse"]) assert.ok(!devShielded("rel", { other: DEV_PLOT, act }, other), act);
  for (const act of ["war", "hostile", "threat", "tribute"]) assert.ok(devShielded("rel", { other: DEV_PLOT, act }, other), act);
  assert.ok(devShielded("salvo", { to: DEV_PLOT, targets: [{ x: 1, y: 1 }] }, other));
});

test("a layout the owner set reaches that town's game in its state, and no other", () => {
  const W = makeWorld();
  const a = W.addTown(10, "الرافعية", { money: 5000 }), b = W.addTown(30, "الشقيق", { money: 5000 });
  W.war.setLayout(10, "plan_v1", [[1, 1, 2, 2, "factory"]]);
  assert.deepEqual(W.war.handle("state", {}, a).layout, { key: "plan_v1", steps: [[1, 1, 2, 2, "factory"]] });
  assert.equal(W.war.handle("state", {}, b).layout, null);
});

test("the harm never goes down in a war: building more during it does not lower it, and a judged war keeps its numbers (the owner, 11 Dec 2026)", () => {
  const W = makeWorld(), a = W.addTown(10, "أ", { mil: BASE }), b = W.addTown(30, "ب", { mil: BASE });
  atWar(W, a, b);
  W.war.db.put("op", "hp1", { id: "hp1", from: 10, to: 30, status: "done", launchAt: W.now(), arriveAt: W.now(), result: { dmg: 80, area: [{ x: 22, y: 20, id: "dronebase", lvl: 0, dmg: 80 }] } }, { k1: "10", k2: "30", at: W.now() });
  const r = () => W.war.db.get("rel", "10:30");
  const first = W.war.warHurt(r())[30];
  assert.ok(first > 0);
  // «ب» builds a lot more during the war: its worth grows, the harm stays
  W.resync(30, (s) => { for (let i = 0; i < 12; i++) s.tiles[idx(40 + i, 40)].b = { id: "milhq", lvl: 0, res: 0, cond: 100 }; });
  W.war.townCache?.clear?.();
  const after = W.war.warHurt(r())[30];
  assert.equal(after, first);
  const line = {}; W.war.warHurt(r(), line);
  assert.ok(line[30].every((v, i, l) => i === 0 || v >= l[i - 1]));
  assert.equal(line[30].at(-1), Math.round(first * 1000) / 10);
  W.tick(WAR.T.war + MIN); W.war.settle();
  assert.equal(W.war.warHurt(r())[30], first);
  // «📈 مجرى الحرب» of a judged war ends on its result, not on the town's worth now (17 Dec 2026)
  const end = {}; W.war.warHurt(r(), end);
  assert.equal(end[30].at(-1), Math.round(first * 1000) / 10);
  assert.ok(end[30].every((v, i, l) => i === 0 || v >= l[i - 1]));
});

test("«🕵️ حروب مشكوك فيها»: a war with no strikes that fills the target's two wars shows its signs; a real war shows none", () => {
  const W = makeWorld(), a = W.addTown(10, "أ", { mil: BASE }), b = W.addTown(30, "ب", { mil: BASE }), c = W.addTown(50, "ج", { mil: BASE }), d = W.addTown(70, "د", { mil: BASE, money: 1e7 });
  // «أ» and «ج» declare on «ب» and never strike: its two wars are full
  assert.equal(W.war.handle("rel", { req: "s1", other: b.plot, act: "war" }, a).ok, true);
  assert.equal(W.war.handle("rel", { req: "s2", other: b.plot, act: "war" }, c).ok, true);
  // «د» declares on «أ» and strikes hard in the first hour
  assert.equal(W.war.handle("rel", { req: "s3", other: a.plot, act: "war" }, d).ok, true);
  const hits = [0, 1, 2].map(() => ({ w: "missile2", dmg: 60 }));
  W.war.db.put("op", "sw1", { id: "sw1", from: 70, to: 10, status: "done", launchAt: W.now(), arriveAt: W.now(), result: { dmg: 60, hits, area: [{ x: 20, y: 20, id: "milhq", lvl: 0, dmg: 60 }] } }, { k1: "70", k2: "10", at: W.now() });
  W.tick(4 * HOUR);
  const list = W.war.suspectWars(W.now(), 3);
  const fake = list.find((w) => w.a === 10 && w.b === 30);
  assert.ok(fake.flags.includes("المعلن ما أطلق ولا ضربة"));
  assert.ok(fake.flags.includes("الهدف داخل حربين الحين: ما أحد يقدر يعلن عليه"));
  assert.equal(fake.by, 10);
  const real = list.find((w) => w.a === 10 && w.b === 70);
  assert.equal(real.by, 70);
  assert.equal(real.sideB.fired, 3); assert.equal(real.sideB.spent, 33000);
  assert.ok(!real.flags.some((f) => /ما أطلق|صرف المعلن قليل|أول ٣ ساعات|الهدف داخل حربين/.test(f)));
  assert.ok(list.indexOf(fake) < list.indexOf(real)); // the most signs first
});


test("the war log tells every open game the moment it changes: a war, a launch, a landing (never only every 15 s)", () => {
  const W = makeWorld({ rolls: [] }), heard = [];
  W.world.feed = (plots) => heard.push(plots);
  const a = W.addTown(10, "الرافعية", { mil: BASE }), b = W.addTown(30, "صفان", { mil: [[20, 20, "milhq"], [30, 30, "generator"]] });
  W.war.handle("buy", { req: "b1", kind: "missile", n: 1 }, a);
  const before = W.war.handle("feed", {}, a).items.length;
  heard.length = 0;
  atWar(W, a, b);
  assert.ok(heard.some((p) => p.includes(10) && p.includes(30)), "a war declared");
  assert.ok(W.war.handle("feed", {}, a).items.length > before, "the log shows it at once (its cache is dropped)");
  heard.length = 0;
  const r = W.war.handle("launch", { op: "o1", to: 30, x: 30, y: 30, load: { missile: 1 } }, a);
  assert.equal(r.ok, true);
  assert.ok(heard.some((p) => p.includes(10) && p.includes(30)), "a launch");
  assert.ok(W.war.handle("feed", {}, a).items.some((it) => it.id === "o1" || it.id === r.op.id), "the launch is in the log at once");
  heard.length = 0;
  W.tick(r.op.arriveAt - W.now() + 1);
  W.war.settle();
  assert.ok(heard.some((p) => p.includes(30)), "a landing");
  assert.ok(W.war.handle("feed", {}, a).items.some((it) => it.kind === "op" && it.status === "done"), "the landing is in the log at once");
});

test("🔬 the owner's war audit: every operation of a war, what got through, what landed on nothing, read only", () => {
  const W = makeWorld({ rolls: [] });
  const a = W.addTown(10, "الرافعية", { mil: BASE, money: 1e7 }), b = W.addTown(30, "صفان", { mil: [[20, 20, "milhq"], [30, 30, "generator"]], money: 1e7 });
  W.war.handle("buy", { req: "b1", kind: "missile", n: 2 }, a);
  atWar(W, a, b);
  const r = W.war.handle("launch", { op: "o1", to: 30, x: 30, y: 30, load: { missile: 1 } }, a);
  assert.equal(r.ok, true, r.error);
  W.tick(r.op.arriveAt - W.now() + 1); W.war.settle();
  const audit = W.war.warAudit(10, 30);
  assert.equal(audit.side[30].ops, 1, "one operation reached «صفان»");
  assert.equal(audit.side[30].fired, 1);
  assert.equal(audit.side[30].landed + audit.side[30].stopped, 1);
  assert.equal(audit.side[10].ops, 0);
  assert.ok(audit.side[30].worth > 0);
  assert.match(W.war.warAudit(10, 10).error || "", /حرب/);
});

test("a building raised again on cleared rubble counts like a repaired one when it is struck (11 Dec 2026, «الارنبية ⚔️ اصفان»)", () => {
  const W = makeWorld();
  W.tick(Date.UTC(2026, 11, 9) - W.now()); // after the server read a town's damage whole
  W.addTown(10, "اصفان", {}); W.addTown(30, "الارنبية", {});
  W.resync(30, (s) => { s.tiles[idx(5, 90)].b = { id: "house", lvl: 0, res: 0, cond: 100 }; }); // the house standing there now
  const total = W.war.townInfo(30).snap.list.filter((b) => !(b.build > 0)).reduce((n, b) => n + worthOf(b.id, b.lvl), 0);
  const t0 = W.now(), r = { a: 10, b: 30, warStart: t0 };
  const op = (id, at, area) => W.db.put("op", id, { id, from: 10, to: 30, x: area[0].x, y: area[0].y, status: "done", launchAt: at, arriveAt: at + 1000, result: { dmg: 1, area } }, { k1: "10", k2: "30", at });
  op("flat", t0 + 1000, [{ x: 5, y: 90, id: "house", lvl: 0, dmg: 100, flat: true }]);
  const once = W.war.warHurt(r)[30];
  // its rubble cleared (the record deleted), a house built there again, and struck: the strike's area holds it
  op("again", t0 + 9e6, [{ x: 5, y: 90, id: "house", lvl: 0, dmg: 100, flat: true }]);
  const twice = W.war.warHurt(r)[30];
  assert.ok(twice > once * 1.9, `${once} → ${twice}`);
  assert.ok(Math.abs(twice - 2 * worthOf("house", 0) / total) < 1e-9, "the old house is not counted in the town's worth on top of the new one");
});

test("a struck HQ is repaired, never torn down or moved; its rubble clears in 7 minutes (the owner, 12 Dec 2026)", async () => {
  const { demolish, moveBuilding, idx: at, newGame: fresh } = await import("../js/sim.js");
  const { rubbleMsOf, WAR: rules } = await import("../js/war.js");
  const s = fresh(5, { site: "world" }); s.world = { plot: 5 }; s.money = 1e6;
  const x = 50, y = 50, spot = at(x, y);
  for (const i of [spot, at(x + 1, y)]) s.tiles[i] = { ...s.tiles[i], t: "sand", b: null };
  s.tiles[spot].b = { id: "milhq", lvl: 2, cond: 100, res: 0, wd: 40 };
  assert.match(demolish(s, x, y), /صلّحها/);
  assert.match(moveBuilding(s, x, y, x + 1, y), /صلّحها/);
  assert.equal(s.tiles[spot].b?.id, "milhq");
  s.tiles[spot].b.wd = 0;
  assert.equal(demolish(s, x, y), "", "a whole HQ is torn down as before");
  assert.equal(rubbleMsOf(rules, "milhq"), 7 * 60 * 1000 * (rules.rubble.ms / (15 * 60 * 1000)));
  assert.equal(rubbleMsOf(rules, "house"), rules.rubble.ms);
});

test("«حرب بلا ضرب»: 5 hours in with neither side hurt 5%, the war ends a draw, pays nothing and leaves the two-war count", () => {
  const W = makeWorld();
  const a = W.addTown(10, "الرافعية", { mil: BASE });
  const b = W.addTown(11, "صفان", { mil: BASE });
  const c = W.addTown(12, "الشمال", { mil: BASE });
  const d = W.addTown(13, "الجنوب", { mil: BASE });
  atWar(W, a, b);
  assert.equal(W.war.handle("rel", { req: "w2", other: c.plot, act: "war" }, a).ok, true);
  assert.match(W.war.handle("rel", { req: "w3", other: d.plot, act: "war" }, a).error, /الحد/);
  const money = W.war.acct(10).money;
  W.tick(WAR.calm.after - 2 * MIN); W.war.settle();
  assert.equal(relNow(W.war.rel(10, 11), W.now()).state, "war", "not yet at 5 hours");
  W.tick(5 * MIN); W.war.settle();
  const r = W.war.rel(10, 11);
  assert.equal(relNow(r, W.now()).state, "hostile");
  assert.equal(r.result, null);
  assert.equal(r.calm.warStart, r.warStart);
  assert.equal(W.war.acct(10).money, money, "nobody paid");
  assert.equal(W.war.warScore(10, 11).how, "calm");
  assert.ok(W.war.handle("rel", { req: "w4", other: d.plot, act: "war" }, a).ok, "the calm war no longer fills a place");
  assert.match(W.war.handle("rel", { req: "w5", other: b.plot, act: "war" }, a).error || "", /./, "the same two still wait their day");
  // the war declared on الشمال 2 minutes after: ended too at its own 5 hours
  assert.equal(relNow(W.war.rel(10, 12), W.now()).state, "hostile");
});

test("«حرب بلا ضرب»: a war with real harm (5% or more) goes on past 5 hours", () => {
  const W = makeWorld();
  const a = W.addTown(10, "الرافعية", { mil: [[20, 20, "milhq", 2], [24, 20, "missilepad", 2]] });
  const b = W.addTown(11, "صفان", { mil: [[20, 20, "milhq"], [30, 30, "factory"]] });
  W.war.handle("settings", { repair: false, refill: false, budget: 0 }, b);
  atWar(W, a, b);
  W.war.handle("buy", { req: "m", kind: "missile", n: 2 }, a);
  const r1 = W.war.handle("launch", { op: "h1", to: 11, x: 30, y: 30, load: { missile: 1 } }, a);
  assert.equal(r1.ok, true, r1.error);
  W.tick(r1.op.arriveAt - W.now() + 1000); W.war.settle();
  const hurt = W.war.warHurt(W.war.rel(10, 11))[11] || 0;
  assert.ok(hurt >= WAR.calm.below, `the strike hurt ${hurt}`);
  W.tick(WAR.calm.after); W.war.settle();
  assert.equal(relNow(W.war.rel(10, 11), W.now()).state, "war");
});

test("«وقت الهجوم»: an enemy aiming, or his strike on its way, holds the town's military buildings; peace or silence frees them", () => {
  const W = makeWorld();
  const a = W.addTown(10, "الرافعية", { mil: [[20, 20, "milhq", 2], [24, 20, "missilepad", 2]] });
  const b = W.addTown(11, "صفان", { mil: [[20, 20, "milhq"], [30, 30, "factory"]] });
  const c = W.addTown(12, "طبرجل", { mil: [[20, 20, "milhq"]] });
  assert.equal(W.war.handle("aim", { to: 11 }, a).ok, false); // no war: nothing held
  assert.equal(W.war.handle("state", {}, b).attacked, 0);
  atWar(W, a, b);
  assert.equal(W.war.handle("aim", { to: 11 }, a).ok, true);
  const st = W.war.handle("state", {}, b);
  assert.ok(st.attacked > st.now, "held while he aims");
  assert.equal(W.war.handle("state", {}, c).attacked, 0, "another town is not");
  assert.equal(W.war.handle("state", {}, a).attacked, 0, "nor the one aiming");
  W.tick(WAR.aimHold + 1000);
  assert.equal(W.war.handle("state", {}, b).attacked, 0, "he stopped aiming: free again");
  W.war.handle("buy", { req: "m", kind: "missile", n: 1 }, a);
  const r1 = W.war.handle("launch", { op: "h1", to: 11, x: 30, y: 30, load: { missile: 1 } }, a);
  assert.equal(r1.ok, true, r1.error);
  assert.equal(W.war.handle("state", {}, b).attacked, r1.op.arriveAt, "held while the strike flies");
  W.tick(r1.op.arriveAt - W.now() + 1000); W.war.settle();
  assert.equal(W.war.handle("state", {}, b).attacked, 0);
});

test("«وقت الهجوم» in the game: military buildings can't be moved or torn down while held", () => {
  const s = newGame(5, { site: "world", name: "x" });
  s.owned = new Proxy({}, { get: () => true }); // all the land is his
  s.tiles[idx(20, 20)].b = { id: "milhq", lvl: 0, res: 0, cond: 100 };
  s.tiles[idx(22, 20)].b = { id: "radar", lvl: 0, res: 0, cond: 100 };
  WAR_LOCK.until = Date.now() + 60000;
  try {
    assert.equal(demolish(s, 22, 20), UNDER_ATTACK);
    assert.equal(moveBlocker(s, 20, 20, 30, 30), UNDER_ATTACK);
    assert.equal(warLocked({ id: "house" }), "");
  } finally { WAR_LOCK.until = 0; }
  assert.equal(warLocked(s.tiles[idx(20, 20)].b), "");
});

test("the harm is over what still stood for this war: another war's rubble is left out, so all that is left destroyed is 100%; old damage repaired comes back in (the owner, 18 Dec 2026)", () => {
  const W = makeWorld(), a = W.addTown(10, "حارة الماوي", { mil: BASE }), b = W.addTown(30, "الجحيم", { mil: [...BASE, [30, 20, "mosque"]] });
  atWar(W, a, b);
  const r = () => W.war.db.get("rel", "10:30"), now = W.now();
  const list = W.war.townInfo(30).snap.list.filter((x) => !(x.build > 0) && worthOf(x.id, x.lvl) > 0 && x.id !== "mosque");
  assert.ok(list.length >= 4);
  const [X, Y, ...rest] = list, v = (x) => worthOf(x.id, x.lvl), row = (x, extra) => W.war.db.put("dmg", `30:${x.x}:${x.y}`, { x: x.x, y: x.y, bid: x.id, by: 40, at: now - HOUR, ...extra }, { k1: "30", at: now - HOUR });
  row(X, { wd: 100, flat: true, lvl: X.lvl }); // rubble from another town's war
  row(Y, { wd: 50 });                          // damaged in it, not repaired
  W.war.db.put("op", "k1", { id: "k1", from: 10, to: 30, status: "done", launchAt: now, arriveAt: now, result: { dmg: 100, area: rest.map((x) => ({ x: x.x, y: x.y, id: x.id, lvl: x.lvl, dmg: 100, flat: true })) } }, { k1: "10", k2: "30", at: now });
  for (const x of rest) W.war.db.put("dmg", `30:${x.x}:${x.y}`, { x: x.x, y: x.y, bid: x.id, wd: 100, flat: true, lvl: x.lvl, by: 10, at: now }, { k1: "30", at: now });
  const hit = rest.reduce((n, x) => n + v(x), 0);
  const first = W.war.warHurt(r())[30];
  assert.ok(Math.abs(first - hit / (hit + v(Y) * 0.5)) < 1e-9, `${first}`);
  // Y repaired: it is whole again and back in the worth, so the share goes down
  W.war.db.del("dmg", `30:${Y.x}:${Y.y}`);
  const after = W.war.warHurt(r())[30];
  assert.ok(Math.abs(after - hit / (hit + v(Y))) < 1e-9, `${after}`);
  assert.ok(after < first);
  // the old rubble alone left: destroying Y too is the whole of what stood, 100%
  W.war.db.put("op", "k2", { id: "k2", from: 10, to: 30, status: "done", launchAt: now + 1, arriveAt: now + 1, result: { dmg: 100, area: [{ x: Y.x, y: Y.y, id: Y.id, lvl: Y.lvl, dmg: 100, flat: true }] } }, { k1: "10", k2: "30", at: now + 1 });
  assert.equal(W.war.warHurt(r())[30], 1);
});
