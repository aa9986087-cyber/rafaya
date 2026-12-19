// «دوري أبطال الجوف» in the game's war (the owner, 18 Dec 2026): a match strikes the real towns with the war server, with no
// war declared; the cup protects its towns from every other fight; at the end the towns are put back as they were, what was
// spent stays spent, and each town of the winner gets 3 dinars.
import test from "node:test";
import assert from "node:assert/strict";
import { newGame, pack, idx } from "../js/sim.js";
import { WarServer, memWarDb } from "../js/warserver.js";
import { CUP_DINARS } from "../js/cup-war.js";
import { createCore } from "../src/cup/core.mjs";

const HOUR = 3600000;
test("a cup match: strikes with no war, protection, the repair at its end and the winner's dinars", async () => {
  let now = Date.UTC(2026, 11, 20);
  const towns = new Map(), players = new Map();
  const core = createCore({ initial: { real: true, name: "الموسم الأول" } });
  const world = {
    town: (p) => towns.get(p) || null, player: (n) => players.get(n) || null,
    cupGate: (a, b) => core.cupGate(a, b), cupMatches: () => core.realMatches(), cupScored: () => {}
  };
  const war = new WarServer(memWarDb(), world, { now: () => now, rand: () => 0.5 });
  const sweep = () => {
    for (const m of core.realMatches()) if (m.status === "live") { const sc = war.cupScore(m); core.setLoss(m.id, sc.loss, sc.stops, sc.towns, sc.shots); }
    for (const m of core.realMatches()) if (m.status === "finished") core.markRepaired(m.id, war.cupEnd(m));
  };
  const add = (plot, name, mil) => {
    const s = newGame(plot + 1, { site: "world", name }); s.era = 2; s.money = 300000; s.war = { seq: 0 };
    for (const [x, y, id, lvl = 0] of mil) s.tiles[idx(x, y)].b = { id, lvl, res: 0, cond: 100 };
    players.set(name, { name, plot, created: now - 9 * 24 * HOUR });
    towns.set(plot, { plot, owner: name, town: name, era: 2, pop: 2000, updated: now, snapshot: pack(s), s });
    core.upsertPlayer({ id: "u" + plot, name, city: name, plot, era: 2, pop: 2000, money: 3e5, income: 0, buildings: mil.map(([x, y, id, lvl = 0]) => ({ x, y, id, lvl })),
      arsenal: {}, planes: {}, navy: {}, fortUp: 0, victories: 0, defeats: 0 });
    return { name, plot, created: now - 9 * 24 * HOUR };
  };
  const BASE = [[20, 20, "milhq"], [24, 20, "missilepad"], [30, 30, "factory"], [31, 30, "house", 2]];
  const a = add(10, "الرافعية", BASE), b = add(30, "صفان", BASE), c = add(50, "بعيدة", BASE);
  const get = (who) => core.handleAs(who, { method: "GET", path: "/api/state", query: new URLSearchParams(), type: "", text: "" })[1].state;
  const act = (who, action, body = {}) => { const s = get(who); return core.handleAs(who, { method: "POST", path: "/api/action", query: new URLSearchParams(), type: "application/json",
    text: JSON.stringify({ action, body, epoch: s.epoch, requestId: crypto.randomUUID() }) }); };
  const panel = { admin: true, room: true };
  for (const [plot, club] of [[10, "صقور الجوف"], [30, "نمور الشمال"]]) {
    assert.equal(act(panel, "teamPaid", { player: "u" + plot, paid: true })[0], 200);
    assert.equal(act({ player: "u" + plot, play: true }, "teamCreate", { name: club, color: "#2f7d5a", crest: 1, flag: { pat: "halves", em: "horse", c1: "#0f6b3a", c2: "#ffffff" } })[0], 200);
  }
  war.handle("buy", { req: "m", kind: "missile", n: 2 }, a);
  // before the cup closes its list: no war, no strike
  assert.match(war.handle("launch", { op: "o0", to: 30, x: 30, y: 30, load: { missile: 1 } }, a).error, /ما فيه حرب/);
  assert.equal(act(panel, "registerClose")[0], 200);
  // registered and not in a match: out of every fight
  assert.match(war.handle("launch", { op: "o0", to: 30, x: 30, y: 30, load: { missile: 1 } }, a).error, /دوري أبطال الجوف/);
  assert.match(war.handle("rel", { req: "w", other: 50, act: "war" }, a).error, /دوري أبطال الجوف/);
  assert.match(war.handle("rel", { req: "w2", other: 30, act: "war" }, c).error, /دوري أبطال الجوف/);
  assert.equal(act(panel, "startDraw")[0], 200);
  let s = get(panel);
  for (let n = 0; n < 2; n++) assert.equal(act(panel, "draw", { round: s.rounds[0].id, count: n })[0], 200);
  s = get(panel);
  const m = s.matches[0];
  assert.equal(act(panel, "startMatch", { match: m.id })[0], 200);
  assert.equal(get(panel).matches[0].status, "live");
  // the match: the war room shows the other town as a war, the strike flies with no war declared
  assert.ok(war.handle("state", {}, a).rels.some((r) => r.other === 30 && r.state === "war" && r.cup === m.id));
  const r = war.handle("launch", { op: "o1", to: 30, x: 30, y: 30, load: { missile: 1 } }, a);
  assert.equal(r.ok, true, JSON.stringify(r));
  now = r.op.arriveAt + 1; war.settle();
  const done = war.handle("op", { op: "o1" }, a).op;
  assert.equal(done.cup, m.id); assert.ok(done.result.dmg > 0, JSON.stringify(done.result));
  assert.ok(war.publicDamage(30).length > 0);
  sweep();
  s = get(panel);
  const side = s.matches[0].a === get({ player: "u10", play: true }).teams.find((t) => t.members.includes("u10")).id ? 1 : 0; // صفان's side
  assert.ok(s.matches[0].loss[side] > 0 && s.matches[0].loss[1 - side] === 0, JSON.stringify(s.matches[0].loss));
  assert.ok(s.matches[0].towns["30"].hurt > 0 && s.matches[0].towns["10"].hurt === 0); // each town's harm for the match's page
  // the match's map: the strike, from whom to whom, how many fired and how many buildings it hit
  assert.deepEqual(s.matches[0].shots.map((x) => [x.id, x.from, x.to, x.n]), [["o1", 10, 30, 1]]);
  assert.equal(s.matches[0].shots[0].hit, done.result.area.length);
  // where it came down, for the map (never where it was fired from)
  const sh = s.matches[0].shots[0], area = done.result.area;
  assert.deepEqual([sh.x, sh.y], [Math.round(area.reduce((a, q) => a + q.x, 0) / area.length), Math.round(area.reduce((a, q) => a + q.y, 0) / area.length)]);
  const rb = war.handle("state", {}, b).rels.find((x) => x.cup === m.id);
  assert.ok(rb.cupLoss.me > 0 && rb.cupLoss.them === 0 && rb.warEnd > now, JSON.stringify(rb)); // صفان's war room: its alliance's loss and the clock
  // the score is counted as in an ordinary war (the owner: «ابي نفس قوانين الحرب العاديه»)
  const pct = () => { sweep(); return get(panel).matches[0].towns["30"].hurt; };
  const hit = pct(), t30 = towns.get(30), redo = () => { t30.snapshot = pack(t30.s); };
  // building during the match never lowers it
  for (let x = 2; x < 14; x++) t30.s.tiles[idx(x, 4)].b = { id: "house", lvl: 2, res: 0, cond: 100 };
  redo();
  assert.equal(pct(), hit);
  // clearing the match's rubble does not raise it (the building still counts in what the town was)
  const stored = war.db.dump().op[done.id].row; // (one missile seldom flattens: make its first building rubble, as a heavier strike would)
  stored.result.area[0].flat = true; stored.result.area[0].dmg = 100;
  const flat = stored.result.area.filter((x) => x.flat), hit2 = pct();
  assert.ok(flat.length > 0 && hit2 >= hit);
  for (const f of flat) t30.s.tiles[idx(f.x, f.y)].b = null;
  redo();
  assert.equal(pct(), hit2, JSON.stringify(flat));
  // and a building raised on the spot is not counted on top of it
  for (const f of flat) t30.s.tiles[idx(f.x, f.y)].b = { id: f.id, lvl: f.lvl || 0, res: 0, cond: 100 };
  redo();
  assert.equal(pct(), hit2);
  // the sea is part of the match too (صفان has no port here: the port's own answer, not the cup's)
  assert.equal(war.handle("launch", { op: "o2", to: 30, sea: "port", load: { missile: 1 } }, a).error, "ما عنده ميناء");
  // a third town still can't step in
  war.handle("buy", { req: "mc", kind: "missile", n: 1 }, c);
  assert.match(war.handle("launch", { op: "o9", to: 30, x: 30, y: 30, load: { missile: 1 } }, c).error, /دوري أبطال الجوف/);
  // the end: the developer ends it now; the less hurt side wins
  // rubble صفان started clearing in the match stays cleared (his choice); the rest comes back whole
  war.db.put("dmg", "30:40:40", { x: 40, y: 40, bid: "house", wd: 100, flat: true, cup: m.id, at: now, clr: { start: now, end: now + 60000 } }, { k1: "30", at: now });
  const dinars = war.acct(10).dinar || 0;
  assert.equal(act(panel, "finishMatch", { match: m.id })[0], 200);
  sweep();
  assert.deepEqual(war.db.list("dmg", { k1: "30" }).map((d) => `${d.x}:${d.y}`), ["40:40"]); // صفان is whole again, but for the rubble it chose to clear
  assert.equal(war.acct(10).dinar, dinars + CUP_DINARS); // the winner's dinars
  assert.equal(war.acct(10).arsenal.missile, 1); // the missile used stays used
  const back = war.handle("state", {}, b).cupBack; // the people the match's strikes took come back (the phone adds them once)
  assert.deepEqual(back, done.result.dead || done.result.hurt ? [{ id: m.id, pop: (done.result.dead || 0) + Math.round((done.result.hurt || 0) / 2) }] : []);
  s = get(panel);
  assert.ok(s.matches[0].restoredAt > 0);
  assert.deepEqual(s.matches[0].prize, { dinars: CUP_DINARS, towns: [10] });
  assert.equal(s.champion, s.matches[0].winner);
  assert.equal(core.realMatches().length, 0); // nothing left to look after
});

test("a season prize lands in the town once: riyals (a gift card), dinars and pearls", () => {
  const now = Date.UTC(2026, 11, 20), towns = new Map([[10, { plot: 10, owner: "x", town: "الرافعية", snapshot: "" }]]);
  const war = new WarServer(memWarDb(), { town: (p) => towns.get(p) || null, player: () => null }, { now: () => now });
  const o = { key: "s1:u10", plot: 10, money: 500000, dinar: 10, pearl: 40, title: "بطل الجوف", season: "الموسم الأول" };
  assert.deepEqual(war.cupPrize(o), { done: true, money: 500000 });
  const a = war.acct(10);
  assert.equal(a.dinar, 10); assert.equal(a.pearl, 40);
  const gift = war.db.list("charge", { k1: "10" }).find((c) => c.why === "gift");
  assert.equal(gift.amount, -500000); // the town's game adds it (a charge below zero is a gift)
  assert.ok(war.db.list("note", { k1: "10" }).some((n) => n.kind === "gift" && n.amount === 500000));
  assert.deepEqual(war.cupPrize(o), { done: true, money: 0 }); // never twice
  assert.equal(war.acct(10).dinar, 10);
});

test("a cup prize's title shows by the town's name (the chat's and the map's tags), the best first", () => {
  const now = Date.UTC(2026, 11, 20), towns = new Map([[10, { plot: 10, owner: "x", town: "الرافعية", snapshot: "" }], [11, { plot: 11, owner: "y", town: "طبرجل", snapshot: "" }]]);
  const war = new WarServer(memWarDb(), { town: (p) => towns.get(p) || null, player: () => null }, { now: () => now });
  war.cupPrize({ key: "s1:u10", plot: 10, money: 0, dinar: 0, pearl: 0, title: "بطل الجوف", rank: 0, tag: "بطل الجوف S1" });
  war.cupPrize({ key: "s2:u10", plot: 10, money: 0, dinar: 0, pearl: 0, title: "وصيف الجوف", rank: 1, tag: "وصيف <b>الجوف</b> ٢" });
  war.cupPrize({ key: "s1:u11", plot: 11, money: 0, dinar: 0, pearl: 0, rank: 2, tag: "" });
  const tags = war.mapTags();
  assert.deepEqual(tags[10].cup, [{ t: "بطل الجوف S1", tier: 0 }, { t: "وصيف bالجوف/b ٢", tier: 1 }]);
  assert.equal(tags[11]?.cup, undefined); // no title words: nothing shown
});

// «عملة التحالف» (the owner, 19 Dec 2026): the striker's alliance attack adds, the struck one's defence takes off, in a match only
test("alliance upgrades: attack and defence change a match strike's damage", () => {
  const hit = (gate) => {
    const now = Date.UTC(2026, 11, 20), towns = new Map(), players = new Map();
    const world = { town: (p) => towns.get(p) || null, player: (n) => players.get(n) || null,
      cupGate: (f, t) => gate && { match: "m1", a: [10], b: [30], teams: ["t1", "t2"], ...gate, ...(f === 10 ? {} : { atk: 0, def: 0 }) }, cupMatches: () => [], cupScored: () => {} };
    const war = new WarServer(memWarDb(), world, { now: () => now, rand: () => 0.5 });
    for (const [plot, name] of [[10, "الرافعية"], [30, "صفان"]]) {
      const s = newGame(plot + 1, { site: "world", name }); s.era = 2; s.money = 300000; s.war = { seq: 0 };
      for (const [x, y, id, lvl = 0] of [[20, 20, "milhq"], [24, 20, "missilepad"], [30, 30, "factory"]]) s.tiles[idx(x, y)].b = { id, lvl, res: 0, cond: 100 };
      players.set(name, { name, plot, created: now - 9 * 24 * HOUR });
      towns.set(plot, { plot, owner: name, town: name, era: 2, pop: 2000, updated: now, snapshot: pack(s), s });
    }
    const me = { name: "الرافعية", plot: 10, created: now - 9 * 24 * HOUR };
    war.handle("buy", { req: "m", kind: "missile", n: 1 }, me);
    const r = war.handle("launch", { op: "o1", to: 30, x: 30, y: 30, load: { missile: 1 } }, me);
    assert.equal(r.ok, true, JSON.stringify(r));
    war.cfg.now = () => r.op.arriveAt + 1; war.now = () => r.op.arriveAt + 1; war.settle();
    return war.handle("op", { op: "o1" }, me).op.result.hits[0].dmg;
  };
  const base = hit({ atk: 0, def: 0 }), atk = hit({ atk: 10, def: 0 }), both = hit({ atk: 10, def: 10 });
  assert.ok(base > 0);
  assert.ok(atk > base, `${atk} > ${base}`);
  assert.ok(both < atk && both <= base + 1, `${both}`); // +10% then −10%: a little under the plain strike
});
