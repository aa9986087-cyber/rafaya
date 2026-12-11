// «🛸 مسيّرة تجسس» (js/spy-server.js): two a day, the same town once a day, 5 minutes over it, then a report;
// shot down by the town under it: no report, the bulletin names the sender, and its drones stay home a day.
import test from "node:test";
import assert from "node:assert/strict";
import { newGame, pack, idx } from "../js/sim.js";
import { WarServer, memWarDb } from "../js/warserver.js";
import { visitorSnapshot } from "../js/war.js";
import { SPY } from "../js/spy-server.js";

const MIN = 60000, HOUR = 3600000;
function spyWorld() {
  let now = Date.UTC(2026, 11, 11);
  const towns = new Map(), players = new Map(), news = [];
  const world = { town: (p) => towns.get(p) || null, player: (n) => players.get(n) || null, news: (kind, text, plot) => news.push({ kind, text, plot }) };
  const war = new WarServer(memWarDb(), world, { now: () => now, rand: () => 0.5 });
  const add = (plot, name, { intel = false, money = 1e6 } = {}) => {
    const s = newGame(plot + 1, { site: "world", name });
    s.era = 5; s.money = money; s.war = { seq: 0 };
    s.tiles[idx(20, 20)].b = { id: "milhq", lvl: 0, res: 0, cond: 100 };
    s.tiles[idx(24, 20)].b = { id: "airdef", lvl: 0, res: 0, cond: 100 };
    s.tiles[idx(26, 20)].b = { id: "airdef", lvl: 1, res: 0, cond: 100 };
    if (intel) s.tiles[idx(30, 30)].b = { id: "intel", lvl: 0, res: 0, cond: 100 };
    players.set(name, { name, plot, created: now - 3 * 24 * HOUR });
    towns.set(plot, { plot, owner: name, town: name, era: 5, pop: 31000, updated: now, snapshot: pack(s) });
    return { name, plot, created: now - 3 * 24 * HOUR };
  };
  return { war, news, add, tick: (ms) => { now += ms; } };
}

test("a spy drone: needs the intelligence centre, costs 250,000, circles 5 minutes and brings back the numbers", () => {
  const W = spyWorld(), me = W.add(1, "العين", { intel: true }), them = W.add(2, "الهدف"), none = W.add(3, "بلا مركز");
  const ta = W.war.acct(2); ta.dinar = 7; ta.arsenal.missile = 12; ta.arsenal.intc = 30;
  W.war.saveAcct(2, ta);
  assert.match(W.war.handle("spy", { req: "n1", kind: "send", to: 2 }, none).error, /مركز الاستخبارات/);
  const r = W.war.handle("spy", { req: "s1", kind: "send", to: 2 }, me);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.charge.amount, SPY.price);
  // the town under it is not told, but its state carries the drone (never who sent it)
  const over = W.war.handle("state", {}, them).spy.over;
  assert.equal(over.length, 1); assert.equal(over[0].from, undefined);
  assert.equal(W.war.handle("state", {}, them).notes.filter((n) => n.kind === "spy").length, 0);
  W.tick(SPY.hover + 1000);
  const out = W.war.handle("state", {}, me).spy.out[0];
  assert.equal(out.status, "done");
  assert.equal(out.report.dinar, 7); assert.equal(out.report.pop, 31000);
  assert.equal(out.report.defence.airdefs, 2); assert.equal(out.report.defence.intc, 30);
  assert.equal(out.report.attack.weapons.find((w) => w.n === 12).n, 12);
  assert.deepEqual(out.report.shield, { can: true });
  assert.equal(typeof out.report.income, "number");
  assert.equal(out.report.defence.x, undefined); // numbers only, never where
  assert.equal(W.war.handle("state", {}, them).notes.filter((n) => n.kind === "spy").length, 0, "a drone that got away is never known");
  assert.equal(W.news.length, 0);
});

test("two drones a day, the same town once a day; a drone shot down stops both for a day and is in the bulletin", () => {
  const W = spyWorld(), me = W.add(1, "العين", { intel: true }), a = W.add(2, "الأولى"), b = W.add(3, "الثانية"), c = W.add(4, "الثالثة");
  assert.equal(W.war.handle("spy", { req: "1", kind: "send", to: 2 }, me).ok, true);
  assert.match(W.war.handle("spy", { req: "2", kind: "send", to: 2 }, me).error, /اليوم/);
  const id = W.war.handle("state", {}, b).spy.over.length ? null : W.war.handle("spy", { req: "3", kind: "send", to: 3 }, me).spy.out[0].id;
  assert.ok(id);
  assert.match(W.war.handle("spy", { req: "4", kind: "send", to: 4 }, me).error, /مسيّرتين/);
  // «الثانية» sees it over the town and shoots it down
  const [over] = W.war.handle("state", {}, b).spy.over;
  assert.match(W.war.handle("spy", { req: "d0", kind: "down", id: over.id }, a).error, /ما لقيت/);
  const down = W.war.handle("spy", { req: "d1", kind: "down", id: over.id }, b);
  assert.equal(down.ok, true); assert.equal(down.from, "العين");
  assert.match(W.news[0].text, /«الثانية» لقت استخبارات «العين» بديرتها/);
  W.tick(SPY.hover + 1000);
  assert.equal(W.war.handle("state", {}, me).spy.out.find((o) => o.to === 3).report, null);
  W.tick(20 * HOUR); // the day of the first two has passed, but the lock counts from the shooting
  assert.match(W.war.handle("spy", { req: "5", kind: "send", to: 4 }, me).error, /انكشفت/);
  W.tick(4 * HOUR);
  assert.equal(W.war.handle("spy", { req: "6", kind: "send", to: 4 }, me).ok, true);
  void c;
});

test("too late to shoot: after five minutes the drone is gone and the report stands", () => {
  const W = spyWorld(), me = W.add(1, "العين", { intel: true }), them = W.add(2, "الهدف");
  W.war.handle("spy", { req: "1", kind: "send", to: 2 }, me);
  const [over] = W.war.handle("state", {}, them).spy.over;
  W.tick(SPY.hover + MIN);
  assert.ok(W.war.handle("spy", { req: "d", kind: "down", id: over.id }, them).error);
  assert.ok(W.war.handle("state", {}, me).spy.out[0].report);
});

test("a visitor gets the town without its money, money record, loans or daily history", () => {
  const s = newGame(5, { site: "world", name: "س" }); s.money = 123456; s.moneyLog = [{ t: 1, a: 5 }]; s.loans = [{ a: 1 }];
  s.history = [{ d: 1, m: 9 }];
  const v = JSON.parse(visitorSnapshot(pack(s)));
  assert.equal(v.money, 0); assert.equal(v.moneyLog, undefined); assert.equal(v.loans, undefined); assert.deepEqual(v.history, []);
  assert.equal(v.tiles.length, JSON.parse(pack(s)).tiles.length);
});
