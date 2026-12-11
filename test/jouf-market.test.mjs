import test from "node:test";
import assert from "node:assert/strict";
import { newGame, pack, idx, analyze, cantBuild, step, worldVirtualTime } from "../js/sim.js";
import { B, GREATER_CITY_STAGE, MAP_SIZE, worldPlot } from "../js/data.js";
import { FOOD, FOOD_IDS, foodEffects, foodDaily, foodDayGap, foodNeed, FOOD_BALANCE_VERSION, FOOD_STARTER_MS } from "../js/jouf-market.js";
import { WarServer, memWarDb } from "../js/warserver.js";

function marketWorld() {
  let now = Date.UTC(2026, 11, 6);
  const rows = new Map(), players = new Map(), db = memWarDb();
  const clock = { pauses: [], frozenAt: 0 };
  const virtualAt = at => worldVirtualTime(at, clock.pauses, clock.frozenAt);
  const war = new WarServer(db, {
    town: p => rows.get(p), player: p => players.get(p),
    foodWallNow: () => now, foodWallHour: at => virtualAt(at) / 50000,
    foodStarterUntil: (name, until) => {
      const player = players.get(name);
      if (player && until && !player.foodStarterUntil) player.foodStarterUntil = until;
      return player?.foodStarterUntil || 0;
    }
  }, { now: () => virtualAt(now) });
  const add = (plot, pop, farms = [], era = 3, stock = foodNeed(pop) * 24) => {
    const name = "مدينة التجربة " + plot;
    const s = newGame(plot, { name, site: "world" });
    s.world = { plot }; s.era = era; s.money = 200000; s.pop = pop;
    [["milhq", 0], ["missilepad", 2], ...farms].forEach(([id, lvl, build], n) => { s.tiles[idx(30 + n, 30)].b = { id, lvl, build, cond: 100 }; });
    const player = { name, plot, created: now - 86400000 * 4 };
    players.set(name, player);
    rows.set(plot, { plot, owner: name, town: name, pop, era: s.era, snapshot: pack(s) });
    if (stock) war.saveMarketFood({ plot, hour: war.marketHour(), stock: { wheat: stock }, coverage: 100, version: FOOD_BALANCE_VERSION });
    return [player, s];
  };
  const trade = (me, act, data = {}, hidden) => war.tradeMarket({ act, ...data }, me, hidden);
  return { rows, war, db, add, trade, clock, advance: ms => { now += ms; }, tick: hours => { now += hours * 50000; } };
}

test("unattended food settles once; cities that have farms can feed themselves", () => {
  const { war, trade, add, tick } = marketWorld();
  const [large, town] = add(10, 1200), [small] = add(20, 200, [["wheatfield", 0]]), [grower] = add(30, 1200, [["pivot", 0], ["pen", 0], ["veg", 0]]);
  assert.equal(trade(large, "view").food.total, 1152);
  trade(small, "view"); trade(grower, "view");
  tick(48);
  assert.equal(trade(small, "view").food.coverage, 100);
  const food = trade(large, "view").food;
  assert.equal(food.coverage, 0);
  assert.deepEqual(trade(large, "view").food, food);
  assert.equal(trade(grower, "view").food.coverage, 100);
  town.war = { foodCoverage: food.coverage };
  assert.ok(analyze(town).happyParts.find(p => p.id === "food").v < 0);
});

test("running out of food lowers happiness and local sales gradually, and feeding people reverses it", () => {
  const { trade, add, tick } = marketWorld();
  const [buyer, town] = add(10, 1200), [seller] = add(20, 5000, [["grainfarm", 0], ["grainfarm", 0]]);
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
  assert.equal(hungry.happyTarget, fed.happyTarget - 15);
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
  assert.equal(trade(province, "view").food.production.wheat, 72);
  assert.match(cantBuild(town, 35, 35, "grainestate"), /الحاضرة الكبرى/);
  assert.equal(trade(metro, "view").food.production.wheat, 240);
  bigTown.era = 4;
  rows.get(metro.plot).snapshot = pack(bigTown);
  assert.equal(trade(metro, "view").food.production.wheat, 240);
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
  assert.ok(list(10, 0).error);         // under the least price
  assert.ok(list(10, 2e9).error);       // past the ceiling
  assert.ok(list(385, 3).error);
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
  assert.deepEqual(trade(seller, "view").foodStats, { need: 480, production: 0, stock: 460, gap: 20, sales: 60, starterMs: 0, cap: 1000000, full: false });
  assert.equal(war.state({}, seller).foodStats.sales, 60);
  tick(24);
  assert.equal(trade(seller, "view").foodStats.sales, 0);
});

test("no highest price: the seller asks what he likes, above the least price", () => {
  const { trade, add } = marketWorld();
  const [seller] = add(10, 500), [buyer] = add(20, 400);
  const r = trade(seller, "list", { item: "wheat", n: 5, price: 40, req: "dear" });
  assert.equal(r.ok, true, r.error);
  assert.equal(trade(buyer, "view").list[0].price, 40);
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
  assert.match(war.importMarketFish(10, 2000000, "huge", withdraw).error, /مخزن أكلك ما فيه مكان للسمك/);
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
  for (const r of request.items) food.stock[r.item] = r.quantity + 3;
  food.stock[FOOD_IDS.find(id => !request.items.some(r => r.item === id))] = 100000; // half a day's food stays in store
  war.saveMarketFood(food);
  const body = { item: request.item, round: request.round, req: "requested-food" };
  assert.ok(trade(town, "supply", body).ok);
  assert.ok(trade(town, "supply", body).ok);
  assert.ok(trade(town, "supply", { ...body, req: "another-time" }).error);
  assert.equal(trade(town, "view").food.stock[request.item], 3);
  assert.equal(war.marketFoodBonus(town.plot), request.points);
  tick(24);
  assert.equal(war.marketFoodBonus(town.plot), 0);
  assert.deepEqual(foodEffects(0), { mood: 15, growth: 30 });
  assert.equal(FOOD.wheat.price, 2);
});

test("a big town's request is sized to its day of food, in several kinds, with a bigger bonus", () => {
  const { trade, db, war, add } = marketWorld();
  const [town] = add(worldPlot(26, 14), 300000);
  const info = war.townInfo(town.plot);
  info.era = 5;
  const food = db.get("food", String(town.plot)) || (trade(town, "view"), db.get("food", String(town.plot)));
  const request = war.marketFoodRequest(info, food);
  assert.equal(request.items.length, 3);
  assert.equal(new Set(request.items.map(r => r.item)).size, 3);
  assert.equal(request.items[0].quantity, 14000); // 300,000 eat 288,000 a day: 15% over three kinds
  assert.equal(request.points, 6);
});

test("daily dashboard uses one game day and includes only the remaining hours of temporary support", () => {
  assert.deepEqual(foodDaily({ need: foodNeed(1200), production: { wheat: 32, vegetables: 10 }, starterHours: 3 }),
    { need: 1152, production: 1008, support: 18, balance: -126 });
  assert.equal(foodDaily({ need: foodNeed(95284), production: { wheat: 48 } }).balance, -90336);
});

test("repeated purchases of a food reduce the displayed gap until one day is covered", () => {
  const { add, trade, war } = marketWorld();
  const [seller] = add(10, 5000), [buyer] = add(20, 1200);
  const { food } = trade(buyer, "view");
  food.stock.wheat = 0;
  war.saveMarketFood(food);
  assert.ok(trade(seller, "list", { item: "wheat", n: 1500, price: 2, req: "daily-inventory" }).ok);
  for (const [i, n, gap, stock] of [[0, 100, 1052, 100], [1, 100, 952, 200], [2, 952, 0, 1152], [3, 1, 0, 1153]]) {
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
  const need = foodNeed(88800);
  const quantity = need * 24;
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
  assert.equal(trade(town, "view").food.stock.wheat, 102);
});

test("the 24-hour real-time food supply starts on first entry and stays with the account", () => {
  const { add, trade, war, advance, tick } = marketWorld();
  const [mayor] = add(10, 1200, [], 3, 0);
  const initial = trade(mayor, "view").food;
  assert.equal(initial.starterMs, 0);
  tick(72);
  assert.equal(war.state({}, mayor).foodCoverage, 0);
  const initialState = war.state({ foodStarter: true }, mayor);
  assert.equal(initialState.foodCoverage, 100);
  assert.equal(initialState.foodStats.gap, 0);
  const intro = trade(mayor, "view", { foodStarter: true });
  assert.equal(intro.food.starterMs, FOOD_STARTER_MS);
  assert.equal(intro.items.wheat.sellable, 0);
  assert.equal(intro.food.total, 0);
  advance(FOOD_STARTER_MS - 60000);
  assert.equal(trade(mayor, "view", { foodStarter: true }).food.starterMs, 60000);
  war.resetTown(mayor.plot);
  advance(120000);
  assert.equal(trade(mayor, "view", { foodStarter: true }).food.starterMs, 0);
  tick(1);
  assert.equal(trade(mayor, "view").food.coverage, 0);
});

test("the food grace period ends in real time during a maintenance pause", () => {
  const { add, trade, war, clock, advance, tick } = marketWorld();
  const [mayor] = add(10, 200, [], 0, 48);
  assert.equal(trade(mayor, "view", { foodStarter: true }).food.starterMs, FOOD_STARTER_MS);
  advance(FOOD_STARTER_MS - 200000);
  const beforePause = war.now(), duration = 500000;
  clock.frozenAt = beforePause;
  advance(duration);
  const paused = trade(mayor, "view").food;
  assert.equal(paused.starterMs, 0);
  assert.equal(paused.total, 48);
  clock.pauses.push([beforePause, duration]);
  clock.frozenAt = 0;
  tick(1);
  assert.equal(trade(mayor, "view").food.total, 40);
  tick(6);
  assert.equal(trade(mayor, "view").food.coverage, 0);
});

test("food farms upgrade, and each level costs more than the last", async () => {
  const { upgradeCost } = await import("../js/sim.js");
  const { bizLevel, B } = await import("../js/data.js");
  for (const id of ["wheatfield", "potatofield", "pivot", "grainfarm", "grainestate"]) {
    const c = [0, 1, 2].map((lvl) => upgradeCost({ id, lvl }));
    assert.ok(c[0] > 0 && c[1] > c[0] * 2 && c[2] > c[1] * 1.9, id + " " + c);
    assert.ok(bizLevel({ id, lvl: 3 }).income > 3, id);
  }
  assert.equal(upgradeCost({ id: "veg", lvl: 0 }), Math.round(B.veg.cost * 0.7)); // other farms keep their prices
});

test("the pantry: one store for all food; working silos make it bigger; what is kept is never taken", () => {
  const { war, trade, add, tick } = marketWorld();
  const [plain] = add(40, 1200), [silo] = add(50, 1200, [["mill", 3]]), [building] = add(60, 1200, [["mill", 3, 5]]);
  const a = trade(plain, "view"), b = trade(silo, "view"), c = trade(building, "view");
  assert.equal(a.food.cap, 1000000); assert.equal(a.foodStats.cap, 1000000);
  assert.equal(b.food.cap, 3000000); assert.deepEqual(b.food.silos, [4]);
  assert.equal(c.food.cap, 1000000); // a silo still being built adds nothing yet
  // a store over the top keeps its food: the harvest only stops growing it
  const [grower] = add(70, 25, [["pivot", 3], ["veg", 3]], 3, 0);
  war.saveMarketFood({ plot: 70, hour: war.marketHour(), stock: { wheat: 1200000 }, coverage: 100, version: FOOD_BALANCE_VERSION });
  tick(5);
  const d = trade(grower, "view").food;
  assert.ok(d.total >= 1199990 && d.total <= 1200000, String(d.total)); assert.equal(trade(grower, "view").foodStats.full, true);
});

test("a full pantry refuses the port's fish until the player throws some food away", () => {
  const { add, trade, war } = marketWorld();
  const [town] = add(10, 600);
  const food = war.foodTown(war.townInfo(10));
  food.stock.wheat = food.cap; war.saveMarketFood(food); // full to the top
  let hold = 500;
  const take = (n) => { if (hold < n) return false; hold -= n; return true; };
  assert.match(war.importMarketFish(10, 400, "full-1", take).error, /تخلّص من أكل/);
  assert.equal(hold, 500);
  assert.match(trade(town, "discard", { item: "wheat", n: food.cap + 1, req: "d0" }).error, /ما عندك/);
  assert.match(trade(town, "discard", { item: "rocks", n: 5, req: "d1" }).error, /اختر الصنف/);
  assert.match(trade(town, "discard", { item: "wheat", n: food.cap, req: "d2" }).error, /نص يوم/); // half a day always stays
  const r = trade(town, "discard", { item: "wheat", n: 1000, req: "d3" });
  assert.equal(r.ok, true); assert.equal(r.left, food.cap - 1000);
  assert.equal(trade(town, "discard", { item: "wheat", n: 1000, req: "d3" }).left, food.cap - 1000); // a retried request: once
  assert.equal(trade(town, "view").food.stock.wheat, food.cap - 1000);
  assert.equal(war.importMarketFish(10, 400, "full-2", take).fish, 400);
  assert.equal(hold, 100);
});

test("dear buying: above three times the price one buyer pays one seller 100,000 a day at most; the fair price has no limit", () => {
  const { trade, add, advance } = marketWorld();
  const [seller] = add(10, 500, [], 3, 200000), [buyer] = add(20, 400);
  const fair = FOOD.wheat.price * 3;
  assert.equal(trade(seller, "list", { item: "wheat", n: 300, price: 1000, req: "dear" }).ok, true);
  const buy = (n, req) => { const [offer] = trade(buyer, "view").list; return trade(buyer, "buy", { item: "wheat", from: 10, n, price: offer.price, rev: offer.rev, req }); };
  assert.equal(buy(60, "d1").cost, 60000);
  assert.equal(trade(buyer, "view").dear.used[10], 60000);
  assert.match(buy(50, "d2").error, /باقي لك ٤٠/);
  assert.equal(buy(40, "d3").cost, 40000);
  assert.match(buy(1, "d4").error, /وصلت حد الشراء الغالي/);
  assert.equal(trade(seller, "list", { item: "wheat", n: 300, price: fair, rev: trade(seller, "view").own[0].rev, req: "fair" }).ok, true);
  assert.ok(buy(200, "f1").cost > 0, "the fair price is free of the limit");
  advance(86400000);
  assert.deepEqual(trade(buyer, "view").dear.used, {});
});
