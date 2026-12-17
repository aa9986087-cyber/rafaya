// The state update (docs/STATE_PLAN.md): dinars, the medal cycle, the alliance, the state, the mine, the council.
import test from "node:test";
import assert from "node:assert/strict";
import { newGame, pack, idx, cantBuild, analyze, plotPriceOf, buyPlot } from "../js/sim.js";
import { WAR, WEAPONS } from "../js/war.js";
import { B, PLOTS } from "../js/data.js";
import { JOUF, FACTORY, allyFee, statePlotPrice, sovCost, flagSvg, joufMult } from "../js/jouf.js";
// alliances are off in the game for now (the owner, 6 Dec 2026); their rules stay tested for the day they come back
JOUF.allyOff = false;
import { WarServer, memWarDb } from "../js/warserver.js";

const HOUR = 3600000, MIN = 60000;
function makeWorld() {
  let now = Date.UTC(2026, 11, 1);
  const towns = new Map(), players = new Map();
  const world = { town: (p) => towns.get(p) || null, player: (n) => players.get(n) || null };
  const war = new WarServer(memWarDb(), world, { now: () => now, rand: () => 0.5, cfg: { ...WAR, calm: null } }); // «حرب بلا ضرب» off here: these wars strike late on purpose (its own tests are in war.test.mjs)
  const addTown = (plot, name, { era = 2, money = 20000000, mil = [] } = {}) => {
    const s = newGame(plot + 1, { site: "world", name });
    s.era = era; s.money = money; s.war = { seq: 0 };
    for (const [x, y, id, lvl = 0] of mil) s.tiles[idx(x, y)].b = { id, lvl, res: 0, cond: 100 };
    players.set(name, { name, plot, created: now - 3 * 24 * HOUR });
    towns.set(plot, { plot, owner: name, town: name, era, pop: 2000, updated: now, snapshot: pack(s), s });
    return { name, plot, created: now - 3 * 24 * HOUR };
  };
  const resync = (plot, f) => { const t = towns.get(plot); f?.(t.s); t.snapshot = pack(t.s); t.updated = now; };
  const moveTown = (from, to) => {
    const town = towns.get(from);
    towns.delete(from);
    town.plot = to;
    players.get(town.owner).plot = to;
    towns.set(to, town);
    war.moveTown(from, to);
  };
  // wars declared before the 15% dinar rule (the owner, 11 Dec 2026) keep the old dinars
  const oldRule = () => war.db.put("jmeta", "dinar15", { at: 9e15 }, { at: 9e15 });
  return { war, addTown, resync, moveTown, oldRule, tick: (ms) => { now += ms; }, now: () => now };
}
const BASE = [[34, 34, "milhq"], [36, 34, "dronebase"], [38, 34, "missilepad"], [40, 34, "radar"], [42, 34, "airdef"]];
let reqN = 0;
const req = () => `t${++reqN}`;

test("two wars at most, and a town two towns declared on stands its ground «صامد» (the owner, 7 Dec 2026)", () => {
  const W = makeWorld(), a = W.addTown(1, "أ", { mil: BASE }), b = W.addTown(2, "ب", { mil: BASE }), c = W.addTown(3, "ج", { mil: BASE }), d = W.addTown(4, "د", { mil: BASE });
  assert.equal(JOUF.winDinar, 3); assert.equal(WAR.maxWars, 2);
  assert.equal(W.war.handle("rel", { req: req(), other: a.plot, act: "war" }, b).ok, true);
  assert.equal(W.war.besieged(a.plot, W.now()), false);
  assert.equal(W.war.handle("rel", { req: req(), other: a.plot, act: "war" }, c).ok, true);
  assert.equal(W.war.besieged(a.plot, W.now()), true);
  assert.equal(W.war.besieged(b.plot, W.now()), false); // it started its own war
  assert.ok(W.war.db.list("note", { k1: String(a.plot) }).some((n) => /صامد/.test(n.text)));
  assert.match(W.war.handle("rel", { req: req(), other: a.plot, act: "war" }, d).error, /داخلة ٢ حروب/);
  const st = W.war.handle("state", { req: req() }, a);
  assert.equal(st.besieged, true);
  W.tick(WAR.T.war + MIN); W.war.settle();
  assert.equal(W.war.besieged(a.plot, W.now()), false); // the wars are over
});

test("the dinar: a war won with strikes gives 3 dinars, not again from the same town within 3 days", () => {
  const W = makeWorld(), a = W.addTown(1, "أ", { mil: BASE }), b = W.addTown(2, "ب", { mil: BASE });
  W.oldRule();
  const win = () => {
    assert.equal(W.war.handle("rel", { req: req(), other: b.plot, act: "war" }, a).ok, true);
    W.war.db.put("dmg", `2:36:34`, { x: 36, y: 34, bid: "dronebase", wd: 40, by: 1, at: W.now() }, { k1: "2", at: W.now() });
    W.war.db.put("op", `o${reqN}`, { id: `o${reqN}`, from: 1, to: 2, status: "done", launchAt: W.now(), result: { dmg: 40, area: [{ x: 36, y: 34, id: "dronebase", lvl: 0, dmg: 40 }] } }, { k1: "1", k2: "2", at: W.now() });
    W.tick(WAR.T.war + MIN); W.war.settle();
  };
  win();
  assert.equal(W.war.dinarOf(a.plot), JOUF.winDinar);
  // peace again, and another war won against the same town the next day: no more dinars from it
  W.war.saveRel(1, 2, { a: 1, b: 2, state: "peace", since: W.now(), hist: [], lastThreat: {} });
  W.tick(WAR.warCool || 0);
  win();
  assert.equal(W.war.dinarOf(a.plot), JOUF.winDinar);
  // …and the victory note says why (the owner, 9 Dec 2026)
  const notes = W.war.db.list("note", { k1: "1", limit: 60 }).filter((n) => n.kind === "victory");
  assert.equal(notes.filter((n) => /ما انحسبت لك دنانير هالمرة/.test(n.text)).length, 1);
});

test("the medal cycle: three days, a champion a medal gets 3 dinars, then the race starts again", () => {
  const W = makeWorld(), a = W.addTown(1, "أ"), b = W.addTown(2, "ب");
  const c0 = W.war.cycleNow();
  assert.equal(c0.end - c0.start, 72 * HOUR);
  const aa = W.war.acct(a.plot); W.war.stat(aa, "hits", 5); W.war.saveAcct(a.plot, aa);
  const ba = W.war.acct(b.plot); W.war.stat(ba, "hits", 2); W.war.stat(ba, "intc", 4); W.war.saveAcct(b.plot, ba);
  W.tick(72 * HOUR + MIN); W.war.settle();
  assert.equal(W.war.dinarOf(a.plot), JOUF.medalDinar); // 🎯 the most strikes
  assert.equal(W.war.dinarOf(b.plot), JOUF.medalDinar); // 🛡️ the most interceptions
  assert.equal(W.war.cycleNow().id, 2);
  assert.deepEqual(W.war.raceOf(W.war.cycleNow()).hits, []); // the race is new for everyone
  assert.equal(W.war.medals()[a.plot][0].id, "hits"); // the champions wear the medals
  // «سجل الأوسمة»: the last cycle's champions, and who holds each medal in the new race
  const ca = W.war.acct(a.plot); W.war.stat(ca, "intc", 1); W.war.saveAcct(a.plot, ca);
  const board = W.war.medalBoard();
  assert.equal(board.id, 2); assert.equal(board.past[0].id, 1);
  assert.equal(board.past[0].champs.hits.town, "أ"); assert.equal(board.past[0].champs.intc.town, "ب");
  assert.equal(board.now.intc[0].plot, a.plot); assert.deepEqual(board.now.hits, []);
  assert.equal(W.war.medalBoard(new Set([a.plot])).now.intc.length, 0); // a hidden town is left out
  assert.equal(W.war.handle("state", {}, a).cycleDone.id, 1); // each phone shows the champions once
});

test("an interception medal follows the winning town and is not inherited by the next town on its land", () => {
  const W = makeWorld(), viewer = W.addTown(1, "مدينة المتابع");
  const winner = W.addTown(2, "الرافعية");
  const account = W.war.acct(winner.plot);
  W.war.stat(account, "intc", 4);
  W.war.saveAcct(winner.plot, account);
  W.tick(JOUF.cycleMs + MIN);
  W.war.settle();
  const cycle = () => W.war.joufState(viewer, W.now()).cycle;
  assert.equal(cycle().champs.intc.town, "الرافعية");
  assert.equal(W.war.medals()[2][0].name, "حامي الجوف");

  W.moveTown(2, 12);
  W.addTown(2, "مدينة جديدة");
  assert.equal(cycle().champs.intc.plot, 12);
  assert.equal(cycle().champs.intc.town, "الرافعية");
  assert.equal(W.war.medals()[2], undefined);
  assert.equal(W.war.medals()[12][0].id, "intc");

  W.war.updateMedalPlot(12);
  assert.equal(cycle().champs.intc, undefined);
  assert.equal(W.war.medals()[12], undefined);
});

test("the alliance: offered, paid on acceptance by stage, shares a radar, ends with a day's cooling", () => {
  const W = makeWorld(), a = W.addTown(1, "أ", { era: 2, mil: BASE }), b = W.addTown(2, "ب", { era: 3 }), c = W.addTown(3, "ج", { era: 2 });
  assert.equal(W.war.handle("ally", { req: req(), act: "offer", to: b.plot, allyName: "درع الشمال", color: "#2f5f9e", badge: "🛡️" }, a).ok, true);
  assert.match(W.war.handle("ally", { req: req(), act: "offer", to: c.plot, allyName: "x" }, a).error, /اسم|.+/);
  assert.equal(W.war.handle("ally", { req: req(), act: "accept", from: a.plot }, b).ok, true);
  const charged = (p) => W.war.db.list("charge", { k1: String(p) }).reduce((n, x) => n + x.amount, 0);
  assert.equal(charged(a.plot), allyFee(2).money);
  assert.equal(charged(b.plot), allyFee(3).money);
  assert.equal(W.war.allyOf(b.plot).other, a.plot);
  assert.equal(W.war.allyRadarBonus(b.plot), JOUF.radarBonus); // a's radar works for b
  assert.match(W.war.handle("rel", { req: req(), other: b.plot, act: "war" }, a).error, /حليفك/);
  assert.equal(W.war.allyBoard().length, 0); // no war yet: nobody on «أقوى تحالف»
  W.war.stat(W.war.acct(a.plot), "hits"); W.war.stat(Object.assign(W.war.acct(b.plot), { plot: b.plot }), "wins");
  { const top = W.war.allyBoard(); assert.equal(top.length, 1); assert.equal(top[0].name, "درع الشمال"); assert.equal(top[0].wins, 1); }
  assert.equal(W.war.handle("ally", { req: req(), act: "say", text: "نهجم بكرة" }, b).ok, true);
  { const g = W.war.adminAllyChat().allies[0]; assert.equal(g.live, true); assert.equal(g.lines.at(-1).text, "نهجم بكرة"); assert.equal(g.lines.at(-1).plot, b.plot); }
  assert.equal(W.war.handle("ally", { req: req(), act: "leave" }, a).ok, true);
  { const g = W.war.adminAllyChat().allies.find((x) => x.name === "درع الشمال"); assert.equal(g.live, false); assert.equal(g.lines.length, 1); } // the owner still reads it after the alliance ends
  assert.match(W.war.handle("rel", { req: req(), other: b.plot, act: "war" }, a).error, /حلفاء/);
  assert.match(W.war.handle("ally", { req: req(), act: "offer", to: c.plot, allyName: "ثاني" }, a).error, /تحالف/);
  W.tick(JOUF.allyCool + MIN);
  assert.equal(W.war.handle("ally", { req: req(), act: "offer", to: c.plot, allyName: "ثاني" }, a).ok, true);
});

test("الفزعة: the ally enters the war; «حق الفزعة» lets a state strike a smaller attacker at half damage", () => {
  const W = makeWorld(), st = W.addTown(1, "الدولة", { era: 5, mil: BASE }), ally = W.addTown(2, "الحليف", { era: 2 }), foe = W.addTown(3, "المعتدي", { era: 2, mil: BASE });
  W.war.db.put("ally", "1:2", { a: 1, b: 2, name: "حلف", color: "#2f5f9e", badge: "🤝", since: W.now(), chat: [] }, { k1: "1", k2: "2", at: W.now() });
  assert.equal(W.war.handle("rel", { req: req(), other: ally.plot, act: "war" }, foe).ok, true); // the foe attacks the ally first
  // a bigger ally, a state or not (the owner, 29 Nov 2026): «حق الفزعة» at half the damage
  const r = W.war.handle("ally", { req: req(), act: "fazaa", enemy: foe.plot }, st);
  assert.equal(r.ok, true); assert.equal(r.half, true);
  assert.equal(W.war.strikeFactor(st.plot, foe.plot), JOUF.fazaaHalf);
  assert.equal(W.war.strikeFactor(foe.plot, st.plot), 1); // only the state's strikes are halved
  const sa = W.war.acct(st.plot); sa.state = { flag: { c1: "#0f6b3a" }, title: "أمير", at: W.now() }; W.war.saveAcct(st.plot, sa);
  // a state never fights a smaller town by its own choice
  const d = W.addTown(4, "مدينة", { era: 2 });
  assert.ok(W.war.handle("rel", { req: req(), other: d.plot, act: "war" }, st).error);
});

test("the state: declared from الحاضرة الكبرى for 4,000,000 and 10 dinars; it never drops a stage", () => {
  const W = makeWorld(), a = W.addTown(1, "أ", { era: 4 }), b = W.addTown(2, "ب", { era: 5 });
  assert.match(W.war.handle("jstate", { req: req(), act: "declare" }, a).error, /الحاضرة الكبرى/);
  assert.match(W.war.handle("jstate", { req: req(), act: "declare" }, b).error, /دينار/);
  W.war.addDinar(b.plot, 12, "test");
  assert.equal(W.war.handle("jstate", { req: req(), act: "declare", flag: { c1: "#b3132b", c2: "#ffffff", pat: "stripes", em: "palm" }, title: "سلطان", motto: "بالعز نبني" }, b).ok, true);
  assert.equal(W.war.dinarOf(b.plot), 2);
  assert.equal(W.war.isState(b.plot), true);
  assert.equal(W.war.mapTags()[b.plot].title, "سلطان");
  assert.match(flagSvg(W.war.acct(b.plot).state.flag, 30), /<svg/);
  W.war.demoteIfRuined(b.plot, W.now(), "x"); // even fully ruined
  assert.equal(W.war.acct(b.plot).demote, undefined);
});

test("sovereign buildings and the state's land: state only, dinars paid once on the server", () => {
  const s = newGame(9, { site: "world" }); s.world = { plot: 1 }; s.era = 5; s.money = 9e6;
  const x = 46, y = 46;
  assert.match(cantBuild(s, x, y, "palace"), /للدول/);
  s.state = true;
  assert.equal(cantBuild(s, x, y, "palace"), "");
  assert.equal(B.palace.cost, sovCost("palace", 0).money);
  const sp = PLOTS.find((p) => p.state);
  for (const p of PLOTS) if (!p.state) s.owned[p.id] = true; // the town's own land, all bought
  if (sp.needs) s.owned[sp.needs] = true;
  assert.equal(plotPriceOf(s, sp.id), statePlotPrice(0).money);
  assert.equal(buyPlot(s, sp.id), "");
  assert.equal(plotPriceOf(s, PLOTS.filter((p) => p.state)[1].id), statePlotPrice(1).money);
  const W = makeWorld(), a = W.addTown(1, "أ", { era: 5 });
  assert.match(W.war.handle("spend", { req: req(), kind: "build", id: "palace", lvl: 0 }, a).error, /للدول/);
  const aa = W.war.acct(a.plot); aa.state = { flag: {}, title: "أمير" }; aa.dinar = 10; W.war.saveAcct(a.plot, aa);
  assert.equal(W.war.handle("spend", { req: req(), kind: "build", id: "palace", lvl: 0 }, a).paid, 8);
  assert.equal(W.war.handle("spend", { req: req(), kind: "build", id: "palace", lvl: 0 }, a).paid, 0); // paid once
  assert.match(W.war.handle("spend", { req: req(), kind: "build", id: "palace", lvl: 1 }, a).error, /دينار/);
});

test("the dinar mine: one a day at its first level, stops when its store is full or it is damaged", () => {
  const W = makeWorld(), a = W.addTown(1, "أ", { era: 5, mil: [[50, 50, "dinarmine", 0]] });
  const aa = W.war.acct(a.plot); aa.state = { flag: {}, title: "أمير" }; W.war.saveAcct(a.plot, aa);
  W.war.handle("state", {}, a);
  W.tick(24 * HOUR + MIN); W.war.handle("state", {}, a);
  W.tick(24 * HOUR + MIN); W.war.handle("state", {}, a);
  W.tick(48 * HOUR); W.war.handle("state", {}, a);
  assert.equal(W.war.acct(a.plot).mine.store, 2); // its store holds 2
  assert.equal(W.war.handle("mine", { req: req() }, a).n, 2);
  assert.equal(W.war.dinarOf(a.plot), 2);
  W.war.db.put("dmg", "1:50:50", { x: 50, y: 50, bid: "dinarmine", wd: 30, by: 2, at: W.now() }, { k1: "1", at: W.now() });
  W.tick(30 * HOUR); W.war.handle("state", {}, a);
  assert.equal(W.war.acct(a.plot).mine.store, 0); // damaged: no mining
});

test("the council: states propose, cities vote, a decision passes and works; the truce stops new wars", () => {
  const W = makeWorld(), s1 = W.addTown(1, "دولة", { era: 5 }), c1 = W.addTown(2, "مدينة", { era: 2 }), c2 = W.addTown(3, "مدينة٢", { era: 3 }), v = W.addTown(4, "قرية", { era: 1 });
  const sa = W.war.acct(s1.plot); sa.state = { flag: {}, title: "ملك" }; sa.dinar = 5; W.war.saveAcct(s1.plot, sa);
  assert.match(W.war.handle("council", { req: req(), act: "propose", kind: "truce" }, c1).error, /للدول/);
  assert.equal(W.war.handle("council", { req: req(), act: "propose", kind: "truce" }, s1).ok, true);
  assert.equal(W.war.dinarOf(s1.plot), 5 - JOUF.proposeFee);
  const id = W.war.db.list("cprop", {})[0].id;
  assert.match(W.war.handle("council", { req: req(), act: "vote", id, yes: true }, v).error, /مدينة/); // a بلدة cannot vote
  assert.equal(W.war.handle("council", { req: req(), act: "vote", id, yes: true }, c1).ok, true);
  assert.equal(W.war.handle("council", { req: req(), act: "vote", id, yes: false }, c2).ok, true);
  assert.equal(W.war.handle("council", { req: req(), act: "say", text: "هلا" }, c1).ok, true);
  assert.match(W.war.handle("council", { req: req(), act: "say", text: "هلا" }, v).error, /التصويت/);
  W.tick(JOUF.voteMs + MIN); W.war.settle();
  assert.equal(W.war.councilOn("truce"), true); // 2 yes (with the state's own) to 1 no
  assert.match(W.war.handle("rel", { req: req(), other: c2.plot, act: "war" }, c1).error, /هدنة الجوف/);
});

test("joufMult: the trade line, the research and the council change a town's numbers", () => {
  const s = newGame(5, { site: "world" }); s.world = { plot: 1 };
  assert.equal(joufMult(s).trade, 1);
  s.war = { jouf: { ally: true, fm: 0, research: { trade: 1, upkeep: 1 }, council: { boom: 1 } } };
  const m = joufMult(s);
  assert.ok(Math.abs(m.trade - (1 + 0.1 + 0.12 + 0.15)) < 1e-9);
  assert.ok(Math.abs(m.upkeep - 0.85) < 1e-9);
  assert.ok(analyze(s)); // the town's numbers still add up
});

test("«حق الفزعة» halves only the fazaa war; a later war between the same two is a normal one", () => {
  const W = makeWorld(), st = W.addTown(1, "الدولة", { era: 5, mil: BASE }), ally = W.addTown(2, "الحليف", { era: 2 }), foe = W.addTown(3, "المعتدي", { era: 2, mil: BASE });
  W.war.db.put("ally", "1:2", { a: 1, b: 2, name: "حلف", color: "#2f5f9e", badge: "🤝", since: W.now(), chat: [] }, { k1: "1", k2: "2", at: W.now() });
  const sa = W.war.acct(st.plot); sa.state = { flag: {}, title: "أمير", at: W.now() }; W.war.saveAcct(st.plot, sa);
  assert.equal(W.war.handle("rel", { req: req(), other: ally.plot, act: "war" }, foe).ok, true);
  assert.equal(W.war.handle("ally", { req: req(), act: "fazaa", enemy: foe.plot }, st).half, true);
  assert.equal(W.war.strikeFactor(st.plot, foe.plot), JOUF.fazaaHalf);
  // the war ends; a new war between the two later (stored on the same row): no half any more
  const r = W.war.db.get("rel", "1:3");
  W.war.saveRel(1, 3, { ...r, state: "war", warStart: W.now() + 5 * HOUR, warEnd: W.now() + 29 * HOUR });
  assert.equal(W.war.strikeFactor(st.plot, foe.plot), 1);
});

test("الفزعة respects a truce with the enemy", () => {
  const W = makeWorld(), a = W.addTown(1, "أ", { era: 2, mil: BASE }), ally = W.addTown(2, "ب", { era: 2 }), foe = W.addTown(3, "ج", { era: 2, mil: BASE });
  W.war.db.put("ally", "1:2", { a: 1, b: 2, name: "حلف", color: "#2f5f9e", badge: "🤝", since: W.now(), chat: [] }, { k1: "1", k2: "2", at: W.now() });
  assert.equal(W.war.handle("rel", { req: req(), other: ally.plot, act: "war" }, foe).ok, true);
  W.war.saveRel(1, 3, { a: 1, b: 3, state: "truce", since: W.now(), truceEnd: W.now() + 10 * HOUR, hist: [], lastThreat: {} });
  assert.match(W.war.handle("ally", { req: req(), act: "fazaa", enemy: foe.plot }, a).error, /هدنة/);
});

test("«حق الفزعة» needs the helper bigger than the attacker, and the attacker to have started", () => {
  const W = makeWorld(), small = W.addTown(1, "صغير", { era: 1, mil: BASE }), ally = W.addTown(2, "الحليف", { era: 4 }), foe = W.addTown(3, "المعتدي", { era: 4, mil: BASE });
  W.war.db.put("ally", "1:2", { a: 1, b: 2, name: "حلف", color: "#2f5f9e", badge: "🤝", since: W.now(), chat: [] }, { k1: "1", k2: "2", at: W.now() });
  assert.equal(W.war.handle("rel", { req: req(), other: ally.plot, act: "war" }, foe).ok, true);
  assert.ok(W.war.handle("ally", { req: req(), act: "fazaa", enemy: foe.plot }, small).error); // a بلدة never takes on a حاضرة
});

test("an alliance of three: a member invites a third town, it pays its own fee, and all are allies", () => {
  const W = makeWorld(), a = W.addTown(1, "أ", { era: 2, mil: BASE }), b = W.addTown(2, "ب", { era: 2 }), c = W.addTown(3, "ج", { era: 3 }), d = W.addTown(4, "د", { era: 2 });
  assert.equal(W.war.handle("ally", { req: req(), act: "offer", to: b.plot, allyName: "الثلاثي", color: "#2f5f9e", badge: "🛡️" }, a).ok, true);
  assert.equal(W.war.handle("ally", { req: req(), act: "accept", from: a.plot }, b).ok, true);
  assert.equal(W.war.handle("ally", { req: req(), act: "offer", to: c.plot }, b).ok, true); // b invites the third
  const before = W.war.db.list("charge", { k1: "1" }).length;
  assert.equal(W.war.handle("ally", { req: req(), act: "accept", from: b.plot }, c).ok, true);
  assert.equal(W.war.db.list("charge", { k1: "1" }).length, before); // the founders pay nothing more
  assert.deepEqual(W.war.allyOf(c.plot).members.sort(), [1, 2, 3]);
  assert.equal(W.war.allyOf(a.plot).name, "الثلاثي");
  assert.match(W.war.handle("ally", { req: req(), act: "offer", to: d.plot }, a).error, /كامل/); // three at most
  assert.match(W.war.handle("rel", { req: req(), other: c.plot, act: "war" }, a).error, /حليفك/);
  // one leaves: the other two stay allies
  assert.equal(W.war.handle("ally", { req: req(), act: "leave" }, c).ok, true);
  assert.deepEqual(W.war.allyOf(a.plot).members.sort(), [1, 2]);
  assert.equal(W.war.allyOf(c.plot), null);
});

test("the Telegram channel: 2 dinars once, a quarter of an hour after the link is opened", () => {
  const W = makeWorld(), a = W.addTown(1, "أ", { era: 2 });
  const dinar = () => W.war.acct(a.plot).dinar || 0;
  assert.equal(W.war.handle("tg", { req: req() }, a).ok, true);
  W.war.joufState(a, W.now()); assert.equal(dinar(), 0); // not yet: "we are checking"
  W.tick(JOUF.tgWait + MIN); W.war.joufState(a, W.now()); assert.equal(dinar(), JOUF.tgDinar);
  assert.equal(W.war.handle("tg", { req: req() }, a).ok, true); W.tick(JOUF.tgWait + MIN); W.war.joufState(a, W.now());
  assert.equal(dinar(), JOUF.tgDinar); // once only
});

test("the state's missile factory: opens the new missiles in the shop at their price, ready at once; sells in limits", () => {
  const PADS = [[34, 34, "milhq"], [38, 34, "missilepad", 2], [40, 34, "radar", 1], [42, 34, "airdef", 1]];
  const W = makeWorld(), s = W.addTown(1, "الدولة", { era: 5, mil: [[50, 50, "missilefac", 0], ...PADS] }), b = W.addTown(2, "المشتري", { era: 3, mil: PADS });
  const dinar = (t) => W.war.dinarOf(t.plot);
  // not a state: not in the shop
  W.war.addDinar(b.plot, 20, "test");
  assert.match(W.war.handle("buy", { req: req(), kind: "cruise", n: 1 }, b).error, /للدول/);
  const sa = W.war.acct(s.plot); sa.state = { flag: {}, title: "أمير" }; W.war.saveAcct(s.plot, sa);
  W.war.handle("state", {}, s); W.war.addDinar(s.plot, 20, "test");
  // a state with its factory: in the shop at its price and dinars, ready at once; the level opens the stronger ones
  const r0 = W.war.handle("buy", { req: req(), kind: "cruise", n: 1 }, s);
  assert.equal(r0.ok, true, r0.error); assert.equal(W.war.acct(s.plot).arsenal.cruise, 1); assert.equal(dinar(s), 20 - WEAPONS.cruise.dinar);
  assert.match(W.war.handle("buy", { req: req(), kind: "hyper", n: 1 }, s).error, /طوّر/);
  // the sale store: filled the same way, nothing made over time
  assert.equal(W.war.handle("fac", { req: req(), sub: "stock", w: "thunder", n: 2 }, s).ok, true);
  assert.equal(W.war.acct(s.plot).fac.store.thunder, 2); assert.equal(dinar(s), 20 - WEAPONS.cruise.dinar - 2 * WEAPONS.thunder.dinar);
  W.tick(24 * HOUR); W.war.handle("state", {}, s); assert.equal(W.war.acct(s.plot).fac.store.thunder, 2, "no making over time");
  // the price and the dinars: within limits, one dinar at least
  assert.match(W.war.handle("fac", { req: req(), sub: "set", price: { thunder: 1 } }, s).error, /بين/);
  assert.match(W.war.handle("fac", { req: req(), sub: "set", dprice: { thunder: 0 } }, s).error, /بين/);
  assert.match(W.war.handle("fac", { req: req(), sub: "set", dprice: { thunder: 99 } }, s).error, /بين/);
  assert.equal(W.war.handle("fac", { req: req(), sub: "set", price: { thunder: 400000 }, dprice: { thunder: 1 }, sell: { thunder: true } }, s).ok, true);
  // anyone buys at the state's price and dinars; the state is paid
  const m = W.war.handle("market", {}, b).market;
  assert.equal(m[0].plot, s.plot); assert.equal(m[0].items[0].price, 400000); assert.equal(m[0].items[0].dinar, 1);
  const sd = dinar(s), r = W.war.handle("mbuy", { req: req(), from: s.plot, w: "thunder", n: 1, price: 400000 }, b);
  assert.equal(r.ok, true, r.error);
  assert.equal(dinar(b), 19); assert.equal(dinar(s), sd + 1, "the dinars go to the state");
  assert.equal(W.war.acct(b.plot).arsenal.thunder, 1); assert.equal(W.war.acct(s.plot).fac.store.thunder, 1);
  assert.equal(W.war.db.list("charge", { k1: "1" }).some((c) => c.amount === -400000), true, "the state is paid");
  // no cheating: the seller can't buy its own; what a buyer holds never goes back on sale
  assert.match(W.war.handle("mbuy", { req: req(), from: s.plot, w: "thunder", n: 1, price: 400000 }, s).error, /مصنعك/);
  const ba = W.war.acct(b.plot); ba.state = { flag: {}, title: "أمير" }; W.war.saveAcct(b.plot, ba);
  assert.equal(W.war.handle("market", {}, s).market.some((x) => x.plot === b.plot), false);
  assert.ok(W.war.handle("fac", { req: req(), sub: "take", w: "thunder", n: 1 }, b).error, "a buyer has no sale store");
  // the state takes the other one for itself (one way)
  assert.equal(W.war.handle("fac", { req: req(), sub: "take", w: "thunder", n: 1 }, s).ok, true);
  assert.equal(W.war.acct(s.plot).arsenal.thunder, 1); assert.equal(W.war.acct(s.plot).fac.store.thunder, 0);
});

test("the factory sells to everyone, or only to the towns the ruler picks", () => {
  const PADS = [[34, 34, "milhq"], [38, 34, "missilepad", 2], [40, 34, "radar", 1], [42, 34, "airdef", 1]];
  const W = makeWorld(), s = W.addTown(1, "الدولة", { era: 5, mil: [[50, 50, "missilefac", 0], ...PADS] });
  const b = W.addTown(2, "المختارة", { era: 3, mil: PADS }), c = W.addTown(3, "الثانية", { era: 3, mil: PADS });
  const sa = W.war.acct(s.plot); sa.state = { flag: {}, title: "أمير" }; W.war.saveAcct(s.plot, sa);
  W.war.handle("state", {}, s);
  W.war.addDinar(s.plot, 10, "test");
  assert.equal(W.war.handle("fac", { req: req(), sub: "stock", w: "thunder", n: 2 }, s).ok, true);
  assert.equal(W.war.handle("fac", { req: req(), sub: "set", price: { thunder: 400000 }, sell: { thunder: true } }, s).ok, true);
  assert.equal(W.war.handle("fac", { req: req() }, s).fac.to.mode, "all", "everyone by default");
  assert.equal(W.war.handle("market", {}, c).market.length, 1);
  // only «المختارة»: the other town no longer sees it nor can buy; the picked one can
  const r = W.war.handle("fac", { req: req(), sub: "set", to: { mode: "pick", plots: [b.plot, s.plot, b.plot] } }, s);
  assert.equal(r.ok, true, r.error); assert.deepEqual(r.fac.to, { mode: "pick", plots: [{ plot: b.plot, town: "المختارة" }] });
  assert.match(W.war.handle("fac", { req: req(), sub: "set", to: { mode: "pick", plots: [99] } }, s).error, /موجودة/);
  assert.equal(W.war.handle("market", {}, c).market.length, 0);
  assert.equal(W.war.handle("market", {}, b).market[0].only, true);
  assert.equal(W.war.handle("market", {}, s).market.length, 1, "the ruler still sees its own");
  W.war.addDinar(b.plot, 5, "test"); W.war.addDinar(c.plot, 5, "test");
  assert.match(W.war.handle("mbuy", { req: req(), from: s.plot, w: "thunder", n: 1, price: 400000 }, c).error, /معينة/);
  assert.equal(W.war.handle("mbuy", { req: req(), from: s.plot, w: "thunder", n: 1, price: 400000 }, b).ok, true);
  // back to everyone
  W.war.handle("fac", { req: req(), sub: "set", to: { mode: "all" } }, s);
  assert.equal(W.war.handle("market", {}, c).market.length, 1);
});

test("«الطوفان» and «النيزك»: the strongest is never sold; the fort can't touch them without its upgrade", async () => {
  const { interceptChance, milProfile, FORT_UP } = await import("../js/war.js");
  const PADS = [[34, 34, "milhq"], [38, 34, "missilepad", 2], [40, 34, "radar", 2], [42, 34, "fortdef", 2]];
  const W = makeWorld(), s = W.addTown(1, "الدولة", { era: 5, mil: [[50, 50, "missilefac", 2], ...PADS] }), b = W.addTown(2, "المشتري", { era: 5, mil: PADS });
  const sa = W.war.acct(s.plot); sa.state = { flag: {}, title: "أمير" }; W.war.saveAcct(s.plot, sa);
  W.war.handle("state", {}, s);
  // «النيزك» can't be put up for sale
  assert.equal(W.war.handle("fac", { req: req(), sub: "set", sell: { meteor: true } }, s).ok, true);
  assert.equal(W.war.acct(s.plot).fac.sell.meteor, false);
  assert.match(W.war.handle("fac", { req: req(), sub: "stock", w: "meteor", n: 1 }, s).error, /ما ينباع/);
  // the fort: nothing against them until upgraded, then something; the upgrades cost money and dinars, in order
  const p = W.war.profileOf(W.war.townInfo(b.plot));
  assert.equal(interceptChance(p, "flood"), 0); assert.equal(interceptChance(p, "meteor"), 0); assert.ok(interceptChance(p, "storm") > 0);
  assert.match(W.war.handle("fortup", { req: req(), lvl: 2 }, b).error, /قبله/);
  assert.match(W.war.handle("fortup", { req: req(), lvl: 1 }, b).error, /دينار/);
  W.war.addDinar(b.plot, 40, "test");
  assert.equal(W.war.handle("fortup", { req: req(), lvl: 1 }, b).ok, true);
  assert.equal(W.war.dinarOf(b.plot), 40 - FORT_UP[0].dinar);
  const p1 = W.war.profileOf(W.war.townInfo(b.plot));
  assert.ok(interceptChance(p1, "flood") > 0); assert.equal(interceptChance(p1, "meteor"), 0);
  assert.equal(W.war.handle("fortup", { req: req(), lvl: 2 }, b).ok, true);
  assert.ok(interceptChance(W.war.profileOf(W.war.townInfo(b.plot)), "meteor") > 0);
  assert.ok(interceptChance(W.war.profileOf(W.war.townInfo(b.plot)), "meteor") <= 0.2); // the owner: 20% at most (1% until 12 Dec 2026)
  assert.ok(interceptChance(W.war.profileOf(W.war.townInfo(b.plot)), "flood") > 0.01);
  void milProfile;
});

test("the state missiles: the hypersonic flies in a quarter of the time; the ghost is not seen coming", async () => {
  const { flightMs, interceptChance, milProfile } = await import("../js/war.js");
  assert.equal(Math.round(flightMs(1, 40, "hyper") / flightMs(1, 40, "missile") * 100), 25);
  const p = { era: 3, hq: null, bases: [], pads: [], radars: [{ lvl: 2, wd: 0 }], airdefs: [{ lvl: 2, wd: 0 }], forts: [] };
  assert.ok(interceptChance(p, "ghost") < interceptChance(p, "missile2"), "no radar help against the ghost");
  assert.ok(interceptChance(p, "hyper") < interceptChance(p, "missile2") / 1.5, "the hypersonic is hard to stop");
  void milProfile;
});

test("«صيد الرؤوس»: secret, added to, never claimed by its owners, the town or its allies; refunded or ransomed", async () => {
  const { BOUNTY } = await import("../js/jouf.js");
  const W = makeWorld(), a = W.addTown(1, "أ"), b = W.addTown(2, "ب"), c = W.addTown(3, "ج"), d = W.addTown(4, "د"), v = W.addTown(5, "قرية", { era: 0 });
  for (const t of [a, b, c, d]) W.war.addDinar(t.plot, 400, "test");
  const put = (who, to, n) => W.war.handle("bounty", { req: req(), sub: "put", to, n }, who);
  assert.match(put(a, a.plot, 10).error, /راسك/);
  assert.match(put(a, v.plot, 10).error, /القرى/);
  assert.match(put(a, b.plot, BOUNTY.min - 1).error, /المكافأة/);
  assert.match(put(a, b.plot, 401).error, /المكافأة|دنانيرك/);
  assert.equal(put(a, b.plot, 30).ok, true);
  assert.equal(put(c, b.plot, 20).ok, true);
  const board = W.war.wantedBoard();
  assert.equal(board.length, 1); assert.equal(board[0].pot, 50); assert.equal(board[0].hunters, 2);
  // secret: neither the board nor the wanted town's view names who put it
  const seen = JSON.stringify([board, W.war.bountyView(b.plot), W.war.mapTags()]);
  assert.ok(!seen.includes('"أ"') && !seen.includes('"ج"'));
  assert.equal(W.war.bountyView(b.plot).onMe.pot, 50);
  assert.deepEqual(W.war.bountyView(a.plot).mine.map((x) => [x.to, x.n, x.pot]), [[b.plot, 30, 50]]);
  // never claimed by who put it, the town itself, or its ally
  W.war.allyCreate([b.plot, d.plot], "حلف");
  for (const from of [a.plot, c.plot, b.plot, d.plot]) assert.equal(W.war.bountyClaim({ from, to: b.plot }, W.now()), null);
  // after its time: every stake back
  W.tick(BOUNTY.ms + 1000); W.war.settle(); W.war.joufSettle(W.now());
  assert.equal(W.war.dinarOf(a.plot), 400); assert.equal(W.war.dinarOf(c.plot), 400);
  assert.equal(W.war.wantedBoard().length, 0);
  // the ransom: twice the pot, the stakes back to their owners
  assert.equal(put(a, c.plot, 40).ok, true);
  assert.match(W.war.handle("bounty", { req: req(), sub: "ransom" }, a).error, /راسك/);
  assert.equal(W.war.handle("bounty", { req: req(), sub: "ransom" }, c).ok, true);
  assert.equal(W.war.dinarOf(c.plot), 400 - 80);
  assert.equal(W.war.dinarOf(a.plot), 400);
  // a stranger claims: the whole pot
  assert.equal(put(a, b.plot, 60).ok, true);
  W.war.allyCreate([c.plot, a.plot], "x"); // a's own ally may claim (only the wanted town's allies may not)
  assert.equal(W.war.bountyClaim({ from: c.plot, to: b.plot }, W.now()), 60);
  assert.equal(W.war.dinarOf(c.plot), 400 - 80 + 60);
  assert.equal(W.war.bountyClaim({ from: c.plot, to: b.plot }, W.now()), null); // once
});

test("the 15% rule: a new war won with little harm gives no dinars, and the note says why; an old war still does", () => {
  const W = makeWorld(), a = W.addTown(1, "أ", { mil: BASE }), b = W.addTown(2, "ب", { mil: BASE });
  assert.equal(JOUF.winMinHurt, 0.15);
  W.war.db.put("jmeta", "dinar15", { at: W.now() }, { at: W.now() });
  assert.equal(W.war.handle("rel", { req: req(), other: b.plot, act: "war" }, a).ok, true);
  W.war.db.put("dmg", `2:36:34`, { x: 36, y: 34, bid: "dronebase", wd: 40, by: 1, at: W.now() }, { k1: "2", at: W.now() });
  W.war.db.put("op", "olow", { id: "olow", from: 1, to: 2, status: "done", launchAt: W.now(), result: { dmg: 40, area: [{ x: 36, y: 34, id: "dronebase", lvl: 0, dmg: 40 }] } }, { k1: "1", k2: "2", at: W.now() });
  W.tick(WAR.T.war + MIN); W.war.settle();
  assert.equal(W.war.dinarOf(a.plot), 0);
  const notes = W.war.db.list("note", { k1: "1", limit: 60 }).filter((n) => n.kind === "victory");
  assert.ok(notes.some((n) => /فوق ١٥٪/.test(n.text)));
});
test("«صيد الرؤوس»: only winning the war takes the bounty, on top of the war's prize; no ransom mid-war; it waits for the war", async () => {
  const { BOUNTY } = await import("../js/jouf.js");
  const W = makeWorld(), a = W.addTown(1, "أ", { mil: BASE }), b = W.addTown(2, "ب", { mil: BASE }), c = W.addTown(3, "الحاقد");
  W.oldRule();
  W.war.addDinar(c.plot, 100, "test"); W.war.addDinar(b.plot, 500, "test");
  assert.equal(W.war.handle("bounty", { req: req(), sub: "put", to: b.plot, n: 70 }, c).ok, true);
  W.tick(BOUNTY.ms - 3600e3); // the war starts an hour before the bounty's time ends
  assert.equal(W.war.handle("rel", { req: req(), other: b.plot, act: "war" }, a).ok, true);
  // a strike that lands is not enough
  W.war.db.put("dmg", `2:36:34`, { x: 36, y: 34, bid: "dronebase", wd: 40, by: 1, at: W.now() }, { k1: "2", at: W.now() });
  W.war.db.put("op", "ob1", { id: "ob1", from: 1, to: 2, status: "done", launchAt: W.now(), result: { dmg: 40, area: [{ x: 36, y: 34, id: "dronebase", lvl: 0, dmg: 40 }] } }, { k1: "1", k2: "2", at: W.now() });
  assert.equal(W.war.dinarOf(a.plot), 0);
  // mid-war: no ransom
  assert.match(W.war.handle("bounty", { req: req(), sub: "ransom" }, b).error, /بحرب/);
  // the bounty's time passes while the war runs: it waits
  W.tick(2 * 3600e3); W.war.settle(); W.war.joufSettle(W.now());
  assert.equal(W.war.wantedBoard()[0].waiting, true);
  assert.equal(W.war.bountyView(b.plot).onMe.ransomOpen, false);
  assert.match(W.war.handle("bounty", { req: req(), sub: "put", to: b.plot, n: 10 }, c).error, /تنتظر نهاية الحرب/);
  assert.equal(W.war.bountyView(c.plot).mine[0].n, 70);
  assert.equal(W.war.dinarOf(c.plot), 30);
  // the war ends, «أ» wins: the war's dinars and the bounty
  W.tick(WAR.T.war); W.war.settle(); W.war.joufSettle(W.now());
  assert.equal(W.war.dinarOf(a.plot), JOUF.winDinar + 70);
  assert.equal(W.war.dinarOf(c.plot), 30); // spent, not refunded
  assert.equal(W.war.wantedBoard().length, 0);
});

test("moving land preserves bounty stakes, waiting wars and the rightful winner", () => {
  const W = makeWorld(), hunter = W.addTown(1, "أ"), wanted = W.addTown(2, "ب"), sponsor = W.addTown(3, "ج"), rival = W.addTown(4, "د");
  const start = W.now(), end = start + HOUR;
  W.war.addDinar(sponsor.plot, 50, "test");
  assert.ok(W.war.handle("bounty", { req: req(), sub: "put", to: wanted.plot, n: 20 }, sponsor).ok);
  W.war.saveRel(2, 4, { a: 2, b: 4, state: "war", warStart: start, warEnd: end });
  assert.equal(W.war.bountyClaim({ from: hunter.plot, to: wanted.plot, dmg: 0.5 }, start), null);
  W.moveTown(1, 11); W.moveTown(3, 13); W.moveTown(4, 14); W.moveTown(2, 12);
  const bounty = W.war.db.get("bounty", "12");
  assert.deepEqual(bounty.by, { 13: 20 });
  assert.deepEqual(bounty.wins, { 11: 0.5 });
  assert.deepEqual(bounty.wait, [14]);
  assert.equal(W.war.db.get("due", "end:12:14")?.at, end);
  W.tick(HOUR + 1);
  W.war.settle();
  assert.equal(W.war.dinarOf(11), 20);
  assert.equal(W.war.dinarOf(1), 0);
  assert.equal(W.war.wantedBoard().length, 0);
});

test("«صيد الرؤوس»: the owner's panel names who put each bounty, live and past; players never see it", async () => {
  const W = makeWorld(), a = W.addTown(1, "أ", { mil: BASE }), b = W.addTown(2, "ب", { mil: BASE }), c = W.addTown(3, "الحاقد");
  W.war.addDinar(c.plot, 100, "test"); W.war.addDinar(b.plot, 500, "test");
  assert.equal(W.war.handle("bounty", { req: req(), sub: "put", to: b.plot, n: 40 }, c).ok, true);
  let v = W.war.adminView().bounties;
  assert.equal(v.live[0].town, "ب"); assert.deepEqual(v.live[0].by.map((x) => [x.town, x.n]), [["الحاقد", 40]]);
  assert.equal(W.war.handle("rel", { req: req(), other: b.plot, act: "war" }, a).ok, true);
  W.war.db.put("dmg", `2:36:34`, { x: 36, y: 34, bid: "dronebase", wd: 40, by: 1, at: W.now() }, { k1: "2", at: W.now() });
  W.war.db.put("op", "ob2", { id: "ob2", from: 1, to: 2, status: "done", launchAt: W.now(), result: { dmg: 40, area: [{ x: 36, y: 34, id: "dronebase", lvl: 0, dmg: 40 }] } }, { k1: "1", k2: "2", at: W.now() });
  W.tick(WAR.T.war + MIN); W.war.settle();
  v = W.war.adminView().bounties;
  assert.equal(v.live.length, 0); assert.equal(v.past[0].how, "claim"); assert.equal(v.past[0].hunter, "أ"); assert.equal(v.past[0].by[0].town, "الحاقد");
  assert.doesNotMatch(JSON.stringify([W.war.wantedBoard(), W.war.bountyView(b.plot), W.war.bountyView(a.plot), W.war.mapTags()]), /الحاقد/);
});

test("«صيد الرؤوس»: a wanted town struck in a war and not beaten takes its own bounty at the end; never struck, it goes back", async () => {
  const { BOUNTY } = await import("../js/jouf.js");
  const W = makeWorld(), a = W.addTown(1, "أ", { mil: BASE }), b = W.addTown(2, "ب", { mil: BASE }), c = W.addTown(3, "الحاقد"), d = W.addTown(4, "د");
  W.war.addDinar(c.plot, 100, "test");
  assert.equal(W.war.handle("bounty", { req: req(), sub: "put", to: b.plot, n: 60 }, c).ok, true);
  assert.equal(W.war.handle("bounty", { req: req(), sub: "put", to: d.plot, n: 20 }, c).ok, true);
  assert.equal(W.war.handle("rel", { req: req(), other: b.plot, act: "war" }, a).ok, true);
  // «أ» strikes «ب» but takes more harm itself: «ب» wins the war, so it held
  W.war.db.put("op", "oh1", { id: "oh1", from: 1, to: 2, status: "done", launchAt: W.now(), result: { dmg: 10, area: [{ x: 36, y: 34, id: "dronebase", lvl: 0, dmg: 10 }] } }, { k1: "1", k2: "2", at: W.now() });
  W.war.db.put("op", "oh2", { id: "oh2", from: 2, to: 1, status: "done", launchAt: W.now(), result: { dmg: 90, area: [{ x: 36, y: 34, id: "dronebase", lvl: 0, dmg: 90 }] } }, { k1: "2", k2: "1", at: W.now() });
  W.tick(WAR.T.war + MIN); W.war.settle(); W.war.joufSettle(W.now());
  assert.equal(W.war.bountyView(b.plot).onMe.held, true);
  const before = W.war.dinarOf(b.plot);
  W.tick(BOUNTY.ms); W.war.settle(); W.war.joufSettle(W.now());
  assert.ok(W.war.dinarOf(b.plot) >= before + 60); // its bounty (and any other dinars of those days)
  assert.ok(W.war.acct(b.plot).dlog.some((l) => l.n === 60 && /صمدت ونجيت/.test(l.why)));
  const back = W.war.acct(c.plot).dlog.filter((l) => /رجعت لك/.test(l.why)).map((l) => l.n);
  assert.deepEqual(back, [20]); // «ب»'s 60 lost, «د»'s 20 back (never fought)
  assert.equal(W.war.adminView().bounties.past.find((x) => x.town === "ب").how, "held");
});

test("«صيد الرؤوس»: one try per head: a town that fought the wanted town and did not win can not declare on it again while the bounty stands", async () => {
  const { BOUNTY } = await import("../js/jouf.js");
  const W = makeWorld(), a = W.addTown(1, "أ", { mil: BASE }), b = W.addTown(2, "ب", { mil: BASE }), c = W.addTown(3, "الحاقد");
  W.war.addDinar(c.plot, 100, "test");
  assert.equal(W.war.handle("bounty", { req: req(), sub: "put", to: b.plot, n: 30 }, c).ok, true);
  assert.equal(W.war.handle("rel", { req: req(), other: b.plot, act: "war" }, a).ok, true);
  W.tick(WAR.T.war + MIN); W.war.settle(); // a draw: nobody struck
  W.tick(25 * HOUR);
  assert.match(W.war.handle("rel", { req: req(), other: b.plot, act: "war" }, a).error || "", /جربت حظك/);
  W.tick(BOUNTY.ms); W.war.settle(); W.war.joufSettle(W.now()); W.tick(WAR.T.hostileToWar + MIN);
  assert.equal(W.war.handle("rel", { req: req(), other: b.plot, act: "war" }, a).ok, true); // the bounty is over: free again
});

test("«صيد الرؤوس»: wars ending together against the wanted town: the biggest harm takes the bounty, not the fastest; equal harm shares it", async () => {
  const W = makeWorld(), a = W.addTown(1, "أ", { mil: BASE }), b = W.addTown(2, "وليد", { mil: BASE }), c = W.addTown(3, "الحاقد"), d = W.addTown(4, "د", { mil: BASE });
  W.war.addDinar(c.plot, 100, "test");
  assert.equal(W.war.handle("bounty", { req: req(), sub: "put", to: b.plot, n: 41 }, c).ok, true);
  assert.equal(W.war.handle("rel", { req: req(), other: b.plot, act: "war" }, a).ok, true);
  W.tick(HOUR);
  assert.equal(W.war.handle("rel", { req: req(), other: b.plot, act: "war" }, d).ok, true);
  const hit = (id, from, to, dmg) => W.war.db.put("op", id, { id, from, to, status: "done", launchAt: W.now(), result: { dmg, area: [{ x: 36, y: 34, id: "dronebase", lvl: 0, dmg }] } }, { k1: String(from), k2: String(to), at: W.now() });
  hit("w1", 1, 2, 30); hit("w2", 4, 2, 80); // «د» harms «وليد» more, «أ» declared first
  const dinar = (t) => W.war.acct(t.plot).dlog?.filter((l) => /صدت راس/.test(l.why)).reduce((n, l) => n + l.n, 0) || 0;
  W.tick(WAR.T.war - HOUR + MIN); W.war.settle(); W.war.joufSettle(W.now()); // «أ»'s war ends first: it waits for «د»'s
  assert.equal(dinar(a), 0); assert.equal(W.war.wantedBoard().length, 1);
  assert.match(W.war.handle("bounty", { req: req(), sub: "ransom" }, b).error, /انصاد/);
  W.tick(HOUR); W.war.settle(); W.war.joufSettle(W.now());
  assert.equal(dinar(d), 41); assert.equal(dinar(a), 0);
  // equal harm: shared
  const W2 = makeWorld(), x = W2.addTown(1, "س", { mil: BASE }), y = W2.addTown(2, "ص", { mil: BASE }), z = W2.addTown(3, "ح"), q = W2.addTown(4, "ق", { mil: BASE });
  W2.war.addDinar(z.plot, 100, "test");
  W2.war.handle("bounty", { req: req(), sub: "put", to: y.plot, n: 41 }, z);
  W2.war.handle("rel", { req: req(), other: y.plot, act: "war" }, x); W2.war.handle("rel", { req: req(), other: y.plot, act: "war" }, q);
  for (const [id, f] of [["e1", 1], ["e2", 4]]) W2.war.db.put("op", id, { id, from: f, to: 2, status: "done", launchAt: W2.now(), result: { dmg: 50, area: [{ x: 36, y: 34, id: "dronebase", lvl: 0, dmg: 50 }] } }, { k1: String(f), k2: "2", at: W2.now() });
  W2.tick(WAR.T.war + MIN); W2.war.settle(); W2.war.joufSettle(W2.now());
  const got = (t) => W2.war.acct(t.plot).dlog?.filter((l) => /صدت راس/.test(l.why)).reduce((n, l) => n + l.n, 0) || 0;
  assert.equal(got(x) + got(q), 41); assert.ok(Math.abs(got(x) - got(q)) <= 1);
});

test("a state buys its state land (the plot ids are names like «n4a»)", async () => {
  const { PLOTS } = await import("../js/data.js");
  const W = makeWorld(), a = W.addTown(1, "الماوي");
  const aa = W.war.acct(a.plot); aa.state = { flag: {}, title: "أمير" }; aa.dinar = 50; W.war.saveAcct(a.plot, aa);
  const sp = PLOTS.find((p) => p.state), plain = PLOTS.find((p) => !p.state);
  const r = W.war.handle("spend", { req: req(), kind: "plot", id: sp.id }, a);
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(W.war.acct(a.plot).plots, [sp.id]);
  assert.match(W.war.handle("spend", { req: req(), kind: "plot", id: plain.id }, a).error, /مو من أراضي الدولة/);
});

test("a state plot whose state plot before it is not yet bought: no dinars taken, and dinars paid that way come back (الصالحية, 7 Dec 2026)", async () => {
  const { PLOTS } = await import("../js/data.js"), { statePlotPrice } = await import("../js/jouf.js");
  const W = makeWorld(), a = W.addTown(1, "الصالحية");
  const aa = W.war.acct(a.plot); aa.state = { flag: {}, title: "أمير" }; aa.dinar = 2; W.war.saveAcct(a.plot, aa);
  const outer = PLOTS.find((p) => p.state && PLOTS.find((x) => x.id === p.needs)?.state), inner = PLOTS.find((x) => x.id === outer.needs);
  assert.match(W.war.handle("spend", { req: req(), kind: "plot", id: outer.id }, a).error, new RegExp(inner.name));
  assert.equal(W.war.acct(a.plot).dinar, 2);
  // paid the old way: the dinars sit on a plot the town could not take
  const bb = W.war.acct(a.plot); bb.plots = [outer.id]; bb.dinar = 0; W.war.saveAcct(a.plot, bb);
  W.war.joufState(a, W.now());
  assert.deepEqual(W.war.acct(a.plot).plots, []); assert.equal(W.war.acct(a.plot).dinar, statePlotPrice(0).dinar);
  W.war.joufState(a, W.now()); assert.equal(W.war.acct(a.plot).dinar, statePlotPrice(0).dinar); // once
  // the plot before it bought first: the outer one is fine
  assert.equal(W.war.handle("spend", { req: req(), kind: "plot", id: inner.id }, a).ok, true);
});

test("«صيد الرؤوس»: one dinar is enough; the owner can take a bounty off and every stake goes back", async () => {
  const W = makeWorld(), a = W.addTown(1, "أ"), b = W.addTown(2, "الساطي"), c = W.addTown(3, "ج");
  W.war.addDinar(a.plot, 3, "test"); W.war.addDinar(c.plot, 10, "test");
  assert.equal(W.war.handle("bounty", { req: req(), sub: "put", to: b.plot, n: 1 }, a).ok, true);
  assert.equal(W.war.handle("bounty", { req: req(), sub: "put", to: b.plot, n: 4 }, c).ok, true);
  assert.equal(W.war.adminBountyCancel(b.plot).ok, true);
  assert.equal(W.war.dinarOf(a.plot), 3); assert.equal(W.war.dinarOf(c.plot), 10);
  assert.equal(W.war.wantedBoard().length, 0);
  assert.equal(W.war.adminView().bounties.past[0].how, "admin");
  assert.match(W.war.adminBountyCancel(b.plot).error, /ما على راسه/);
});

test("«🏳️ استسلم»: open from 30% harm only; the war ends now with the enemy's win (prize, bounty), no more strikes", async () => {
  const { SURRENDER_AT } = await import("../js/war.js");
  const W = makeWorld(), a = W.addTown(1, "أ", { mil: BASE }), b = W.addTown(2, "ب", { mil: BASE }), c = W.addTown(3, "ح");
  W.war.addDinar(c.plot, 10, "test");
  assert.equal(W.war.handle("bounty", { req: req(), sub: "put", to: b.plot, n: 7 }, c).ok, true);
  assert.equal(W.war.handle("rel", { req: req(), other: b.plot, act: "war" }, a).ok, true);
  const hit = (id, from, to, dmg) => W.war.db.put("op", id, { id, from, to, status: "done", launchAt: W.now(), result: { dmg, area: [{ x: 36, y: 34, id: "dronebase", lvl: 0, dmg }] } }, { k1: String(from), k2: String(to), at: W.now() });
  hit("s1", 1, 2, 5);
  const hurtB = () => W.war.warHurt(W.war.rel(1, 2))[2] || 0;
  if (hurtB() < SURRENDER_AT) assert.match(W.war.handle("rel", { req: req(), other: a.plot, act: "surrender" }, b).error, /الاستسلام ينفتح/);
  for (let k = 0; k < 40 && hurtB() < SURRENDER_AT; k++) hit(`s${k + 2}`, 1, 2, 100);
  assert.ok(hurtB() >= SURRENDER_AT, "the test town can be hurt past 30%");
  assert.match(W.war.handle("rel", { req: req(), other: b.plot, act: "surrender" }, a).error || "", /الاستسلام ينفتح/); // the winner side is not hurt
  assert.equal(W.war.handle("rel", { req: req(), other: a.plot, act: "surrender" }, b).ok, true);
  const r = W.war.rel(1, 2);
  assert.equal(r.result.winner, 1);
  assert.notEqual(relNowState(W, r), "war");
  assert.ok(W.war.acct(a.plot).dlog.some((l) => /صدت راس/.test(l.why) && l.n === 7));
  // the given-up war still counts among the winner's wars until its own end
  assert.equal(W.war.warsOf(a.plot, W.now()), 1);
  W.tick(WAR.T.war + MIN);
  assert.equal(W.war.warsOf(a.plot, W.now()), 0);
});
function relNowState(W, r) { return W.war.relView?.(r)?.state ?? (W.now() < r.warEnd ? "war" : "over"); }

test("alliances off (the owner, 6 Dec 2026): no new one; one at war keeps its benefits until its wars end, then ends", () => {
  const W = makeWorld(), a = W.addTown(1, "أ", { era: 2, mil: BASE }), b = W.addTown(2, "ب", { era: 3 }), c = W.addTown(3, "ج", { era: 2, mil: BASE }), d = W.addTown(4, "د", { era: 2 }), e = W.addTown(5, "هـ", { era: 2, mil: BASE });
  assert.equal(W.war.handle("ally", { req: req(), act: "offer", to: b.plot, allyName: "درع" }, a).ok, true);
  assert.equal(W.war.handle("ally", { req: req(), act: "accept", from: a.plot }, b).ok, true);
  assert.equal(W.war.handle("ally", { req: req(), act: "offer", to: d.plot, allyName: "سلام" }, c).ok, true);
  assert.equal(W.war.handle("ally", { req: req(), act: "accept", from: c.plot }, d).ok, true);
  assert.equal(W.war.handle("rel", { req: req(), other: a.plot, act: "war" }, e).error, undefined); // «درع» at war, «سلام» at peace
  JOUF.allyOff = true;
  try {
    W.war.allySweep(true);
    assert.ok(W.war.allyOf(a.plot), "at war: the alliance stays");
    assert.equal(W.war.allyOf(d.plot), null, "at peace: it ended");
    assert.ok(W.war.db.list("note", { k1: String(d.plot) }).some((n) => /أوقفت التحالفات/.test(n.text)));
    assert.match(W.war.handle("ally", { req: req(), act: "offer", to: d.plot, allyName: "ثاني" }, b).error, /موقوفة/);
    W.tick(WAR.T.war + 2 * WAR.T.warning + 60 * MIN); W.war.settle(); W.war.allySweep(true);
    assert.equal(W.war.allyOf(a.plot), null, "its war over: the alliance ended");
  } finally { JOUF.allyOff = false; }
});

test("before a war on a town beaten less than 3 days ago, the stakes say when its dinars come back", async () => {
  const { WarServer } = await import("../js/warserver.js");
  const { JOUF } = await import("../js/jouf.js");
  const srv = Object.create(WarServer.prototype);
  let now = 1e12; const accts = { 1: { dwin: { 2: now - 3600e3 } }, 2: {} };
  srv.now = () => now; srv.acct = (p) => accts[p] || {};
  assert.equal(srv.dinarWait(1, 2), JOUF.winAgainMs - 3600e3);
  assert.equal(srv.dinarWait(2, 1), 0);
  now += JOUF.winAgainMs; assert.equal(srv.dinarWait(1, 2), 0);
});

test("the central bank upgrades from its card, and each level adds its vault room (the owner, 9 Dec 2026)", async () => {
  const { upgradeAt, upgradable, moneyCap } = await import("../js/sim.js");
  const { SOV } = await import("../js/jouf.js");
  const s = newGame(9, { site: "world" }); s.world = { plot: 1 }; s.era = 5; s.money = 9e7; s.state = true;
  const x = 46, y = 46;
  s.tiles[idx(x, y)].b = { id: "cbank", lvl: 0, cond: 100 };
  const cap0 = moneyCap(s);
  assert.ok(upgradable(s.tiles[idx(x, y)].b));
  assert.equal(SOV.cbank.levels.length, 3);
  assert.equal(upgradeAt(s, x, y), "");
  assert.equal(s.tiles[idx(x, y)].b.lvl, 1);
  assert.equal(moneyCap(s) - cap0, SOV.cbank.vault[1] - SOV.cbank.vault[0]);
});

test("«عقوبة الحزم والاول»: no war of their own for two days; anyone may declare on them; their win pays nothing; beating them pays dinars only above 45%", async () => {
  const { PENALTY } = await import("../js/warserver.js");
  const W = makeWorld(), P = PENALTY.plots[1];
  const bad = W.addTown(P, "الاول", { mil: BASE }), a = W.addTown(1, "أ", { mil: BASE }), c = W.addTown(3, "ج", { mil: BASE });
  const was = PENALTY.from; PENALTY.from = W.now() - 1;
  try {
    assert.match(W.war.handle("rel", { req: req(), other: a.plot, act: "war" }, bad).error, /عقوبة/);
    // a declares on the punished town and loses: the punished town takes nothing
    assert.equal(W.war.handle("rel", { req: req(), other: P, act: "war" }, a).ok, true);
    const money0 = W.war.acct(P).spent?.amt; void money0;
    W.war.warHurt = (r) => ({ [r.a]: r.a === P ? 0.01 : 0.3, [r.b]: r.b === P ? 0.01 : 0.3 });
    W.tick(WAR.T.war + MIN); W.war.settle();
    assert.equal(W.war.dinarOf(P), 0);
    assert.ok(W.war.db.list("note", { k1: String(P), limit: 60 }).some((n) => n.kind === "victory" && /عقوبة/.test(n.text)));
    assert.ok(!W.war.db.list("charge", { k1: String(P), limit: 60 }).some((ch) => /جائزة النصر/.test(ch.why || ch.text || JSON.stringify(ch))));
    // c beats it with 30% harm: no dinars; then (another war) above 45%: dinars
    assert.equal(W.war.handle("rel", { req: req(), other: P, act: "war" }, c).ok, true);
    W.war.warHurt = (r) => ({ [P]: 0.3, [r.a === P ? r.b : r.a]: 0.01 });
    W.tick(WAR.T.war + MIN); W.war.settle();
    assert.equal(W.war.dinarOf(c.plot), 0);
    assert.ok(W.war.db.list("note", { k1: String(c.plot), limit: 60 }).some((n) => n.kind === "victory" && /٤٥٪/.test(n.text)));
    const b = W.addTown(4, "د", { mil: BASE });
    assert.equal(W.war.handle("rel", { req: req(), other: P, act: "war" }, b).ok, true);
    W.war.warHurt = (r) => ({ [P]: 0.5, [r.a === P ? r.b : r.a]: 0.01 });
    W.tick(WAR.T.war + MIN); W.war.settle();
    assert.equal(W.war.dinarOf(b.plot), JOUF.winDinar);
    // after the two days the punished town declares again
    W.tick(PENALTY.ms);
    assert.equal(W.war.penaltyBlock(P), "");
  } finally { PENALTY.from = was; }
});

test("«عقوبة الجحيم وخوعا» (16 Dec 2026): starts when the server first looks; no war, no shield, an old shield protects nothing; two days", async () => {
  const { PENALTIES } = await import("../js/warserver.js");
  const P = PENALTIES[1], W = makeWorld();
  const bad = W.addTown(P.plots[0], "الجحيم", { mil: BASE }), mate = W.addTown(P.plots[1], "خوعا", { mil: BASE }), a = W.addTown(1, "أ", { mil: BASE });
  W.war.acct(mate.plot).shield = { at: W.now() - 1000, until: W.now() + 3 * 24 * 3600e3 }; // a shield raised before
  assert.match(W.war.handle("rel", { req: req(), other: a.plot, act: "war" }, bad).error, /التحالف/);
  assert.match(W.war.handle("shield", { req: req() }, bad).error, /درع/);
  assert.equal(W.war.shieldUntil(W.war.townInfo(mate.plot)), 0); // its old shield does not protect it
  assert.equal(W.war.handle("rel", { req: req(), other: mate.plot, act: "war" }, a).ok, true); // anyone declares on them
  W.tick(P.ms + 60000);
  assert.equal(W.war.penaltyBlock(bad.plot), "");
  assert.equal(W.war.penaltyBlock(PENALTIES[0].plots[0]), ""); // the old penalty is long over
});

test("«عقوبة الرافعيه٢» (16 Dec 2026): its own two days, the same terms", async () => {
  const { PENALTIES } = await import("../js/warserver.js");
  const P = PENALTIES.find((p) => p.id === "penalty_1216b"), W = makeWorld();
  const bad = W.addTown(72, "الرافعيه٢", { mil: BASE }), a = W.addTown(1, "أ", { mil: BASE });
  assert.match(W.war.handle("rel", { req: req(), other: a.plot, act: "war" }, bad).error, /التحالف/);
  assert.match(W.war.handle("shield", { req: req() }, bad).error, /درع/);
  assert.equal(W.war.handle("rel", { req: req(), other: bad.plot, act: "war" }, a).ok, true);
  W.tick(P.ms + 60000);
  assert.equal(W.war.penaltyBlock(bad.plot), "");
});
test("«عقوبة الساطي» (17 Dec 2026): four days, the same terms", async () => {
  const { PENALTIES } = await import("../js/warserver.js");
  const P = PENALTIES.find((p) => p.id === "penalty_1217"), W = makeWorld();
  assert.equal(P.ms, 96 * 3600e3);
  const bad = W.addTown(27, "الساطي", { mil: BASE }), a = W.addTown(1, "أ", { mil: BASE });
  assert.match(W.war.handle("rel", { req: req(), other: a.plot, act: "war" }, bad).error, /الفتنة/);
  assert.match(W.war.handle("shield", { req: req() }, bad).error, /درع/);
  assert.equal(W.war.handle("rel", { req: req(), other: bad.plot, act: "war" }, a).ok, true);
  // a punished town can't give up until its harm is beyond 45% (the owner, 17 Dec 2026)
  const real = W.war.warHurt.bind(W.war);
  W.war.warHurt = () => ({ [bad.plot]: 0.4, [a.plot]: 0 });
  assert.match(W.war.handle("rel", { req: req(), other: a.plot, act: "surrender" }, bad).error || "", /٤٥|45/);
  W.war.warHurt = () => ({ [bad.plot]: 0.5, [a.plot]: 0 });
  assert.equal(W.war.handle("rel", { req: req(), other: a.plot, act: "surrender" }, bad).ok, true);
  W.war.warHurt = real;
  W.tick(72 * 3600e3);
  assert.match(W.war.penaltyBlock(bad.plot), /الفتنة/);
  W.tick(24 * 3600e3 + 60000);
  assert.equal(W.war.penaltyBlock(bad.plot), "");
});
