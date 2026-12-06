import test from "node:test";
import assert from "node:assert/strict";
import { newGame, pack, idx, analyze, cantBuild } from "../js/sim.js";
import { B, worldPlot } from "../js/data.js";
import { FOOD, foodEffects, foodDaily } from "../js/jouf-market.js";
import { WarServer, memWarDb } from "../js/warserver.js";

function marketWorld() {
  let now = Date.UTC(2026, 11, 6);
  const rows = new Map(), players = new Map(), db = memWarDb();
  const war = new WarServer(db, { town: p => rows.get(p), player: p => players.get(p) }, { now: () => now });
  const add = (plot, pop, farms = []) => {
    const name = "مدينة التجربة " + plot;
    const s = newGame(plot, { name, site: "world" });
    s.world = { plot }; s.era = 3; s.money = 200000; s.pop = pop;
    [["milhq", 0], ["missilepad", 2], ...farms].forEach(([id, lvl], n) => { s.tiles[idx(30 + n, 30)].b = { id, lvl, cond: 100 }; });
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
  assert.equal(trade(large, "view").food.total, 288);
  trade(small, "view"); trade(grower, "view");
  tick(48);
  assert.equal(trade(small, "view").food.coverage, 100);
  const food = trade(large, "view").food;
  assert.ok(food.coverage < 100);
  assert.deepEqual(trade(large, "view").food, food);
  assert.equal(trade(grower, "view").food.coverage, 100);
  town.war = { foodCoverage: food.coverage };
  assert.ok(analyze(town).happyParts.find(p => p.id === "food").v < 0);
});

test("offers reserve stock, enforce price, protect provisions and transfer buyer and seller balances once", () => {
  const { db, war, trade, add } = marketWorld();
  const [seller] = add(10, 500), [buyer] = add(20, 400), [other] = add(30, 400);
  const list = (n, price) => trade(seller, "list", { item: "wheat", req: "list-" + n + "-" + price, n, price });
  assert.ok(list(10, 100).error);
  assert.ok(list(104, 3).error);
  assert.ok(list(15, 4).error);
  assert.equal(list(30, 3).ok, true);
  assert.equal(trade(seller, "view").food.stock.wheat, 90);
  assert.equal(trade(buyer, "view", {}, new Set([10])).list.length, 0);
  const [offer] = trade(buyer, "view").list;
  const payload = { item: "wheat", from: 10, n: 20, price: 3, rev: offer.rev, req: "buy-first" };
  assert.equal(trade(buyer, "buy", payload).cost, 60);
  assert.equal(trade(buyer, "buy", payload).cost, 60);
  assert.ok(trade(other, "buy", { ...payload, req: "old-quote", n: 1 }).error);
  assert.equal(trade(buyer, "view").food.stock.wheat, 116);
  assert.deepEqual(db.list("charge", { k1: "20" }).map(r => r.amount), [60]);
  assert.deepEqual(db.list("charge", { k1: "10" }).map(r => r.amount), [-60]);
  const [remaining] = trade(seller, "view").own;
  assert.equal(remaining.n, 10);
  assert.equal(trade(seller, "cancel", { item: "wheat", rev: remaining.rev, req: "cancel" }).ok, true);
  assert.equal(trade(seller, "view").food.stock.wheat, 100);
  assert.equal(war.acct(10).seq, 1);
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
  assert.equal(trade(qurayyat, "view").food.production.wheat, 6);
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
  assert.equal(FOOD.wheat.price, 1);
});

test("daily dashboard uses one game day and accounts for free support in the balance", () => {
  assert.deepEqual(foodDaily({ need: 24, support: 3, production: { wheat: 16, vegetables: 7 } }),
    { need: 576, production: 552, support: 72, balance: 48 });
  assert.equal(foodDaily({ need: 889, support: 3, production: { wheat: 16 } }).balance, -20880);
});

test("large towns can trade a full day of food without splitting it into 2000-item orders", () => {
  const { add, trade } = marketWorld();
  const [seller] = add(10, 197000), [buyer] = add(20, 88800);
  const quantity = (888 - 3) * 24;
  assert.ok(trade(seller, "list", { item: "wheat", n: quantity, price: 1, req: "daily-sell" }).ok);
  const [offer] = trade(buyer, "view").list;
  assert.ok(trade(buyer, "buy", { item: "wheat", from: 10, n: quantity, price: 1, rev: offer.rev, req: "daily-buy" }).ok);
  assert.equal(trade(buyer, "view").food.stock.wheat, 888 * 24 + quantity);
});
