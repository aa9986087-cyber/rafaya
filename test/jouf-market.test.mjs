import test from "node:test";
import assert from "node:assert/strict";
import { newGame, pack, idx, analyze, cantBuild, step } from "../js/sim.js";
import { B, GREATER_CITY_STAGE, MAP_SIZE, worldPlot } from "../js/data.js";
import { FOOD, foodEffects, foodDaily, foodDayGap, foodRates } from "../js/jouf-market.js";
import { WarServer, memWarDb } from "../js/warserver.js";

function marketWorld() {
  let now = Date.UTC(2026, 11, 6);
  const rows = new Map(), players = new Map(), db = memWarDb();
  const war = new WarServer(db, { town: p => rows.get(p), player: p => players.get(p) }, { now: () => now });
  const add = (plot, pop, farms = [], era = 3) => {
    const name = "مدينة التجربة " + plot;
    const s = newGame(plot, { name, site: "world" });
    s.world = { plot }; s.era = era; s.money = 200000; s.pop = pop;
    [["milhq", 0], ["missilepad", 2], ...farms].forEach(([id, lvl, build], n) => { s.tiles[idx(30 + n, 30)].b = { id, lvl, build, cond: 100 }; });
    const player = { name, plot, created: now - 86400000 * 4 };
    players.set(name, player);
    rows.set(plot, { plot, owner: name, town: name, pop, era: s.era, snapshot: pack(s) });
    return [player, s];
  };
  const trade = (me, act, data = {}, hidden) => war.tradeMarket({ act, ...data }, me, hidden);
  return { rows, war, db, add, trade, tick: hours => { now += hours * 50000; } };
}

test("unattended food settles once; the first 300 residents are supplied, larger towns feel shortages", () => {
  const { war, trade, add, tick } = marketWorld();
  const [large, town] = add(10, 1200), [small] = add(20, 200), [grower] = add(30, 1200, [["pivot", 0], ["pen", 0], ["veg", 0]]);
  assert.equal(trade(large, "view").food.total, 1152);
  trade(small, "view"); trade(grower, "view");
  tick(48);
  assert.equal(trade(small, "view").food.coverage, 100);
  const food = trade(large, "view").food;
  assert.equal(food.coverage, 25);
  assert.deepEqual(trade(large, "view").food, food);
  assert.equal(trade(grower, "view").food.coverage, 100);
  town.war = { foodCoverage: food.coverage };
  assert.ok(analyze(town).happyParts.find(p => p.id === "food").v < 0);
});

test("running out of food lowers happiness and local sales gradually, and feeding people reverses it", () => {
  const { trade, add, tick } = marketWorld();
  const [buyer, town] = add(10, 1200), [seller] = add(20, 5000);
  const road = town.tiles.findIndex(t => t.b?.id === "road");
  town.tiles[road - MAP_SIZE].b = { id: "grocery", lvl: 0, cond: 100 };
  town.happy = 80;
  const legacy = analyze(town);
  assert.ok(legacy.shopIncome > 0);
  assert.equal(legacy.shopMoodLoss, 0);
  town.war = { foodCoverage: trade(buyer, "view").food.coverage };
  const fed = analyze(town);
  assert.ok(fed.shopMoodLoss > 0);
  tick(48);
  town.war.foodCoverage = trade(buyer, "view").food.coverage;
  const hungry = analyze(town);
  assert.equal(hungry.happyTarget, fed.happyTarget - 11);
  assert.equal(hungry.shopIncome, fed.shopIncome);
  const normal = structuredClone(town);
  normal.war.foodCoverage = 100;
  step(normal, () => .99); step(town, () => .99);
  const normalHour = analyze(normal), hungryHour = analyze(town);
  assert.ok(town.happy < normal.happy);
  assert.ok(hungryHour.shopIncome < normalHour.shopIncome);
  assert.equal(hungryHour.tax, normalHour.tax);
  assert.equal(hungryHour.industryIncome, normalHour.industryIncome);
  assert.equal(hungryHour.visitorIncome, normalHour.visitorIncome);
  assert.ok(trade(seller, "list", { item: "wheat", n: 96, price: 2, req: "refeed-list" }).ok);
  const [offer] = trade(buyer, "view").list;
  assert.ok(trade(buyer, "buy", { item: "wheat", n: 96, price: 2, from: seller.plot, rev: offer.rev, req: "refeed-buy" }).ok);
  tick(1);
  assert.equal(trade(buyer, "view").food.coverage, 100);
});

test("larger farms open by stage, produce only when complete, and farms can sell surplus", () => {
  const { trade, add, tick, rows } = marketWorld();
  const [province, town] = add(10, 7100, [["grainfarm", 0]]);
  const [metro, bigTown] = add(20, 23000, [["grainestate", 0], ["grainestate", 0, 2]], GREATER_CITY_STAGE);
  const [grower] = add(30, 1200, [["grainfarm", 0]]);
  assert.equal(trade(province, "view").food.production.wheat, 144);
  assert.match(cantBuild(town, 35, 35, "grainestate"), /الحاضرة الكبرى/);
  assert.equal(trade(metro, "view").food.production.wheat, 480);
  bigTown.era = 4;
  rows.get(metro.plot).snapshot = pack(bigTown);
  assert.equal(trade(metro, "view").food.production.wheat, 480);
  const initial = trade(grower, "view");
  assert.equal(initial.items.wheat.sellable, initial.food.stock.wheat);
  assert.ok(trade(grower, "list", { item: "wheat", n: initial.items.wheat.sellable, price: 2, req: "farm-stock" }).ok);
  tick(24);
  assert.equal(trade(grower, "view").food.coverage, 100);
  assert.equal(B.grainestate.span, 2);
});

test("offers reserve stock, enforce price, protect provisions and transfer buyer and seller balances once", () => {
  const { db, war, trade, add, tick } = marketWorld();
  const [seller] = add(10, 500), [buyer] = add(20, 400), [other] = add(30, 400);
  const list = (n, price) => trade(seller, "list", { item: "wheat", req: "list-" + n + "-" + price, n, price });
  assert.ok(list(10, 100).error);
  assert.ok(list(385, 3).error);
  assert.ok(list(15, 4).error);
  assert.equal(list(30, 3).ok, true);
  assert.equal(trade(seller, "view").food.stock.wheat, 450);
  assert.equal(trade(buyer, "view", {}, new Set([10])).list.length, 0);
  const [offer] = trade(buyer, "view").list;
  const payload = { item: "wheat", from: 10, n: 20, price: 3, rev: offer.rev, req: "buy-first" };
  assert.equal(trade(buyer, "buy", payload).cost, 60);
  assert.equal(trade(buyer, "buy", payload).cost, 60);
  assert.ok(trade(other, "buy", { ...payload, req: "old-quote", n: 1 }).error);
  assert.equal(trade(buyer, "view").food.stock.wheat, 404);
  assert.deepEqual(db.list("charge", { k1: "20" }).map(r => r.amount), [60]);
  assert.deepEqual(db.list("charge", { k1: "10" }).map(r => r.amount), [-60]);
  const [remaining] = trade(seller, "view").own;
  assert.equal(remaining.n, 10);
  assert.equal(trade(seller, "cancel", { item: "wheat", rev: remaining.rev, req: "cancel" }).ok, true);
  assert.equal(trade(seller, "view").food.stock.wheat, 460);
  assert.equal(war.acct(10).seq, 1);
  assert.deepEqual(trade(seller, "view").foodStats, { need: 480, production: 0, stock: 460, gap: 0, sales: 60 });
  assert.equal(war.state({}, seller).foodStats.sales, 60);
  tick(24);
  assert.equal(trade(seller, "view").foodStats.sales, 0);
});

test("ordinary missiles transfer from arsenal while state missiles stay in the existing factory market", () => {
  const { add, trade, war } = marketWorld();
  const [seller] = add(10, 500), [buyer] = add(20, 400);
  const a = war.acct(10); a.arsenal.missile = 5; a.arsenal.meteor = 1; war.saveAcct(10, a);
  assert.ok(trade(seller, "list", { item: "meteor", n: 1, price: 8000000, req: "rare" }).error);
  assert.ok(trade(seller, "list", { item: "missile", n: 3, price: 4500, req: "missile-x" }).ok);
  assert.equal(war.acct(10).arsenal.missile, 2);
  const [offer] = trade(buyer, "view", { item: "arms" }).list;
  assert.ok(trade(buyer, "buy", { item: "missile", from: 10, price: 4500, n: 2, req: "weapons-x", rev: offer.rev }).ok);
  assert.equal(war.acct(20).arsenal.missile, 2);
  assert.equal(trade(seller, "view").foodStats.sales, 0);
});

test("the port can transfer edible fish once including a retried request", () => {
  const { add, trade, war } = marketWorld();
  const [town] = add(10, 600);
  let hold = 30;
  const withdraw = n => { if (hold < n) return false; hold -= n; return true; };
  assert.equal(war.importMarketFish(10, 5000, "huge", withdraw).error, "مخزون السمك ما فيه مساحة كافية");
  assert.equal(hold, 30);
  assert.equal(war.importMarketFish(10, 25, "catch-1", withdraw).fish, 25);
  assert.equal(war.importMarketFish(10, 25, "catch-1", withdraw).fish, 25);
  assert.equal(hold, 5);
  assert.equal(trade(town, "view").food.stock.fish, 25);
});

test("specialty crops follow the actual world plot, with staple wheat open anywhere", () => {
  const { trade, add, tick } = marketWorld();
  const [sakaka, s] = add(worldPlot(28, 12), 1800, [["palms", 0], ["potatofield", 0], ["wheatfield", 0]]);
  const [qurayyat, q] = add(worldPlot(17, 8), 1800, [["potatofield", 0], ["palms", 0], ["wheatfield", 0]]);
  assert.match(cantBuild(s, 35, 35, "potatofield"), /القريات/);
  assert.doesNotMatch(cantBuild(q, 35, 35, "potatofield"), /القريات/);
  assert.equal(B.wheatfield.cost, 180);
  assert.equal(trade(sakaka, "view").food.production.dates, 24);
  assert.equal(trade(sakaka, "view").food.production.potatoes, 0);
  assert.equal(trade(qurayyat, "view").food.production.potatoes, 10);
  assert.equal(trade(qurayyat, "view").food.production.wheat, 8);
  tick(96);
  assert.notEqual(trade(sakaka, "view").request.item, "dates");
});

test("a local request is optional, uses stock only once and gives a temporary satisfaction bonus", () => {
  const { trade, tick, db, war, add } = marketWorld();
  const [town] = add(worldPlot(25, 14), 1800);
  const { request } = trade(town, "view");
  const food = db.get("food", String(town.plot));
  food.stock[request.item] = request.quantity + 3;
  war.saveMarketFood(food);
  const body = { item: request.item, round: request.round, req: "requested-food" };
  assert.ok(trade(town, "supply", body).ok);
  assert.ok(trade(town, "supply", body).ok);
  assert.ok(trade(town, "supply", { ...body, req: "another-time" }).error);
  assert.equal(trade(town, "view").food.stock[request.item], 3);
  assert.equal(war.marketFoodBonus(town.plot), 3);
  tick(24);
  assert.equal(war.marketFoodBonus(town.plot), 0);
  assert.deepEqual(foodEffects(0), { mood: 15, growth: 30 });
  assert.equal(FOOD.wheat.price, 2);
});

test("daily dashboard uses one game day and accounts for free support in the balance", () => {
  assert.deepEqual(foodDaily({ ...foodRates(1200), production: { wheat: 32, vegetables: 10 } }),
    { need: 1152, production: 1008, support: 288, balance: 144 });
  assert.equal(foodDaily({ ...foodRates(95284), production: { wheat: 48 } }).balance, -90048);
});

test("repeated purchases of a food reduce the displayed gap until one day is covered", () => {
  const { add, trade, war } = marketWorld();
  const [seller] = add(10, 5000), [buyer] = add(20, 1200);
  const { food } = trade(buyer, "view");
  food.stock.wheat = 0;
  war.saveMarketFood(food);
  assert.ok(trade(seller, "list", { item: "wheat", n: 1000, price: 2, req: "daily-inventory" }).ok);
  for (const [i, n, gap, stock] of [[0, 100, 764, 100], [1, 100, 664, 200], [2, 664, 0, 864], [3, 1, 0, 865]]) {
    const view = trade(buyer, "view"), [offer] = view.list;
    const payload = { item: "wheat", from: seller.plot, n, price: 2, rev: offer.rev, req: "restock-" + i };
    assert.equal(trade(buyer, "buy", payload).foodGap, gap);
    assert.equal(trade(buyer, "buy", payload).foodGap, gap);
    const { food: updated, foodStats } = trade(buyer, "view");
    assert.equal(updated.stock.wheat, stock);
    assert.equal(foodStats.stock, stock);
    assert.equal(foodDayGap(foodDaily(updated), updated.total), gap);
    assert.equal(foodStats.gap, gap);
  }
});

test("large towns can trade a full day of food without splitting it into 2000-item orders", () => {
  const { add, trade } = marketWorld();
  const [seller] = add(10, 197000), [buyer] = add(20, 88800);
  const { need, support } = foodRates(88800);
  const quantity = (need - support) * 24;
  assert.ok(trade(seller, "list", { item: "wheat", n: quantity, price: 2, req: "daily-sell" }).ok);
  const [offer] = trade(buyer, "view").list;
  assert.ok(trade(buyer, "buy", { item: "wheat", from: 10, n: quantity, price: 2, rev: offer.rev, req: "daily-buy" }).ok);
  assert.equal(trade(buyer, "view").food.stock.wheat, need * 24 + quantity);
});

test("a pantry carried into the harder food balance keeps its stock and settles only the hours that follow", () => {
  const { trade, add, tick, war } = marketWorld();
  const [town] = add(10, 1200);
  war.saveMarketFood({ plot: 10, stock: { wheat: 150 }, hour: war.marketHour() - 72, coverage: 100 });
  assert.equal(war.settleMarketFood(10), 100);
  assert.equal(trade(town, "view").food.stock.wheat, 150);
  tick(1);
  assert.equal(trade(town, "view").food.stock.wheat, 114);
});

test("the reference price makes a full import noticeable without making starter food unaffordable", () => {
  for (const pop of [12, 290, 300]) {
    const { need, support } = foodRates(pop);
    assert.equal(need, support);
  }
  for (const [pop, low, high] of [[1200, 22, 26], [2348, 30, 37], [12024, 40, 46], [95284, 42, 46]]) {
    const town = newGame(17);
    town.pop = pop;
    const { need, support } = foodRates(pop);
    const ratio = 100 * (need - support) * FOOD.wheat.price / analyze(town).tax;
    assert.ok(ratio >= low && ratio <= high, `${pop} residents: ${ratio}% of default tax`);
  }
});
