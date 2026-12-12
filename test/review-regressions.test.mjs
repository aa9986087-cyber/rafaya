import test from "node:test";
import assert from "node:assert/strict";
import { B, MAP_SIZE as N, SEASONS, bizLevel } from "../js/data.js";
import { SOV, sovMax } from "../js/jouf.js";
import { analyze, constructionQuote, townTax, idx, newGame, pack, rng, step, unpack, upgradeEffect, WORLD_INCOME } from "../js/sim.js";
import { needs, supplyFix, townFacts, writePosts } from "../js/news.js";
import { advise } from "../js/advisor.js";
import { devTown } from "../js/devtown.js";

function village() {
  const s = newGame(51, { site: "world" });
  s.world = { plot: 111 };
  s.war = { foodCoverage: 100 };
  return s;
}

test("same wear and repair cost after a day regardless of reload frequency", () => {
  function run(period) {
    let s = village();
    const r = rng(100);
    for (let h = 1; h <= 24; h++) {
      step(s, r);
      if (period && h % period === 0) s = unpack(pack(s));
    }
    return [s.money, s.pop, analyze(s).repairBill, s.tiles.find(t => t.b?.id === "well").b.cond];
  }
  const continuous = run(0);
  assert.ok(continuous[2] > 0 && continuous[3] < 100);
  for (const period of [1, 2, 3, 6, 24]) assert.deepEqual(run(period), continuous, "reload every " + period);
});

test("legacy integer and missing condition still load and fractional wear stays below the repair threshold", () => {
  const raw = JSON.parse(pack(village()));
  const well = raw.tiles.findIndex(t => t.includes(":well:"));
  for (const [data, value] of [["", 100], [":0", 0], [":57", 57], [":39.97", 39.97]]) {
    raw.tiles[well] = ":well:0:0:0" + data;
    const s = unpack(JSON.stringify(raw));
    assert.equal(unpack(pack(s)).tiles[well].b.cond, value);
  }
});

test("every sovereign building keeps each saved level, bounded by its own cap", () => {
  const s = devTown(village());
  s.state = true;
  const anchors = Object.keys(SOV).map(id => [id, s.tiles.findIndex(t => t.b?.id === id)]);
  assert.ok(anchors.every(([, i]) => i >= 0));
  for (const lvl of [0, 1, 2, 3, 99]) {
    for (const [, i] of anchors) s.tiles[i].b.lvl = lvl;
    const loaded = unpack(pack(s));
    for (const [id, i] of anchors) assert.equal(loaded.tiles[i].b.lvl, Math.min(lvl, sovMax(id) - 1), id);
  }
});

test("upgrade quotes use the world's income rate, preserving local quotes and operating costs", () => {
  const world = village(), local = newGame(51);
  const b = { id: "souq", lvl: 0 };
  const w = upgradeEffect(world, b), l = upgradeEffect(local, b);
  assert.equal(l.incomeNow, B.souq.income);
  assert.equal(w.incomeNow, 39);
  assert.equal(w.incomeNext, B.souq.income * bizLevel({ ...b, lvl: 1 }).income * WORLD_INCOME);
  assert.equal(w.upkeepNext, l.upkeepNext);
  const home = { id: "house", lvl: 0 };
  assert.ok(Math.abs(upgradeEffect(world, home).taxGain - upgradeEffect(local, home).taxGain * WORLD_INCOME) < 1e-8);
});

test("tax advice and lost sales agree with actual revenue changes", () => {
  const s = village();
  s.pop = 1000; s.era = 1; s.happy = 50;
  s.tiles[idx(N / 2 - 1, N / 2 + 2)].b = { id: "souq", lvl: 0 };
  const a = analyze(s);
  const report = advise(s, { ...a, net: -10 });
  s.tax = 12;
  const gain = analyze(s).tax - a.tax;
  assert.equal(Math.round(gain), 34);
  assert.ok(report.findings.some(f => f.steps.some(line => line.includes("٣٤ بالساعة"))));
  s.tax = 10; s.happy = 100;
  assert.ok(a.shopMoodLoss > 0);
  assert.ok(Math.abs(a.shopMoodLoss - (analyze(s).shopIncome - a.shopIncome)) < 1e-8);
});

test("a sovereign mosque or court counts in both service coverage and public requests", () => {
  for (const [id, service, topic] of [["grandmosque","mosque","mosque"], ["court","safety","safety"]]) {
    const s = village();
    s.era = 5; s.pop = 260; s.state = true;
    s.tiles[idx(N / 2 - 1, N / 2 + 2)].b = { id, lvl: 0 };
    const a = analyze(s), facts = townFacts(s, a, SEASONS[0]);
    assert.ok(a.services[idx(N / 2, N / 2 + 2)].has(service));
    if (service === "mosque") {
      assert.equal(facts.mosques, 1);
      assert.doesNotMatch(needs(s, { ...a, net: 1 }).saveFor || "", /مسجد/);
    }
    for (s.day = 10; s.day < 25; s.day++)
      assert.ok(!writePosts(s, a, SEASONS[0], 8).some(p => p.topic === topic), id);
  }
});

test("power advice respects stage and research, and explains the clean alternative", () => {
  const s = village(); s.era = 2; s.tech.wind = true;
  const gap = { powerGap: 500 };
  const choice = supplyFix(s, gap).power;
  assert.equal(choice.name, B.powerplant.name);
  assert.equal(choice.k, 1);
  const a = { ...analyze(s), grid: true, powerUse: 500, powerSupply: 0 };
  const steps = () => advise(s, a).findings.find(f => f.icon === "⚡").steps.join(" ");
  assert.match(steps(), /١٥,٠٠٠/);
  assert.match(steps(), /٤٢,٠٠٠/);
  delete s.tech.wind;
  assert.doesNotMatch(steps(), /رياح/);
  s.era = 1;
  assert.equal(supplyFix(s, gap).power.name, B.generator.name);
  s.era = 0;
  assert.equal(supplyFix(s, gap).power, undefined);
});

test("construction quotes use the selected home level without changing live data, even a frozen town", () => {
  const s = village(), before = analyze(s);
  const spots = [{ x: N / 2 + 1, y: N / 2 + 2 }];
  const at = idx(spots[0].x, spots[0].y);
  assert.ok(!s.tiles[at].b);
  const original = pack(s);
  for (const t of s.tiles) { if (t.b) Object.freeze(t.b); Object.freeze(t); }
  Object.freeze(s.tiles);
  const quote = constructionQuote(s, before, "house", spots, 3);
  const actual = unpack(original);
  actual.tiles[at].b = { id: "house", lvl: 3, cond: 100, res: 0 };
  const after = analyze(actual);
  assert.equal(after.cap - before.cap, B.house.levels[3].cap);
  const gain = townTax(s, s.pop + after.cap - before.cap) - before.tax;
  assert.ok(Math.abs(quote.net - (after.income + after.farmIncome - after.upkeep - before.income - before.farmIncome + before.upkeep + gain)) < 1e-7);
  assert.equal(pack(s), original);
  assert.equal(constructionQuote(s, before, "road", spots), null);
});

test("service coverage distinguishes an isolated provider from one beyond reach", () => {
  const s = village();
  const at = idx(N/2, N/2 - 1);
  s.tiles[at].b = { id: "mosque", lvl: 0 };
  const roadNeed = () => needs(s, analyze(s)).noRoad.find(x => x.svc === "mosque");
  assert.ok(roadNeed());
  s.tiles[at].b.build = 2;
  assert.ok(!roadNeed());
  s.tiles[at].b = null;
  s.tiles[idx(10, 10)].b = { id: "grandmosque", lvl: 0 };
  s.tiles[idx(N/2 + 1,N/2 + 2)].b = { id: "house", lvl: 0 };
  assert.ok(needs(s, analyze(s)).uncovered.some(x => x.svc === "mosque"));
});
