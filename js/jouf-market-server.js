import { bizLevel, HOURS } from "./data.js";
import { dayOf } from "./sim.js";
import { FOOD, FOOD_IDS, FOOD_FARMS, foodStoreCap, FOOD_REGIONS, FOOD_BALANCE_VERSION, FOOD_STARTER_MS, foodNeed, foodDaily, foodDayGap, foodPlace, foodReserve, marketQuantityLimit } from "./jouf-market.js";
import { WEAPONS, WEAPON_IDS, weaponBlocker, kindSum, capacity } from "./war.js";
/** By stage (2 مدينة … 5 الحاضرة الكبرى and the state): the share of a day's food the citizens ask for, in how many kinds, and the mood it buys. */
const FOOD_ASK = { 2: { share: 0.1, kinds: 1, points: 3 }, 3: { share: 0.12, kinds: 2, points: 4 }, 4: { share: 0.15, kinds: 3, points: 5 }, 5: { share: 0.15, kinds: 3, points: 6 } };
/** A round number to ask for: two leading digits (14,437 → 14,000; 193 → 190), never under 3. */
const niceAmount = (n) => { const step = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, n))) - 1); return Math.max(3, Math.round(n / step) * step); };

const validUnits = (n) => Number.isSafeInteger(n) && n > 0;
const tradeArms = WEAPON_IDS.filter(id => !WEAPONS[id].state && !WEAPONS[id].plane && !WEAPONS[id].navy); // a plane's bombs are never sold: they come with the plane (js/airforce-server.js)
// the seller sets the price above the least one (the owner, 8 Dec 2026): no highest price any more, only a ceiling
// far past any real price so a cost (price × quantity) stays an exact number
const MARKET_CEIL = 1e9;
/** «الشراء الغالي»: above x times an item's price, a buyer pays one seller at most limit a day. */
const MARKET_DEAR = { x: 3, limit: 100000 };
const marketItem = (id) => {
  if (Object.hasOwn(FOOD, id)) return { ...FOOD[id], max: MARKET_CEIL, fair: FOOD[id].price * MARKET_DEAR.x };
  if (!tradeArms.includes(id)) return null;
  const w = WEAPONS[id];
  return { name: w.name, icon: w.icon, price: w.price, min: Math.ceil(w.price * 0.75), max: MARKET_CEIL, fair: w.price * MARKET_DEAR.x };
};
const emptyFood = () => Object.fromEntries(FOOD_IDS.map(id => [id, 0]));
const countFood = (stock) => FOOD_IDS.reduce((total, id) => total + stock[id], 0);
const stallKey = (plot, id) => plot + ":" + id;

export const marketMixin = {
  marketHour(at = this.now()) { return Math.floor(this.world.foodHour?.(at) ?? at / 50000); },
  foodStats(food, account) {
    if (!food) return null;
    const daily = foodDaily(food);
    const sales = account.foodSales?.day === dayOf(this.marketHour()) ? account.foodSales.total : 0;
    return { need: daily.need, production: daily.production, stock: food.total, gap: foodDayGap(daily, food.total), sales, starterMs: food.starterMs || 0, cap: food.cap, full: food.total >= food.cap };
  },
  settleMarketFood(plot, info) {
    const stored = this.db.get("food", String(plot));
    if (stored?.version === FOOD_BALANCE_VERSION && stored.hour >= this.marketHour()) return stored.coverage;
    if (!info) {
      try { info = this.townInfo(plot); }
      catch (error) { if (error instanceof SyntaxError) return stored?.coverage ?? 100; throw error; }
    }
    return this.foodTown(info, true)?.coverage ?? 100;
  },
  foodTown(info, persist = false, startStarter = false) {
    if (!info?.snap.n) return null;
    const plot = info.plot, key = String(plot);
    const hour = this.marketHour();
    const need = foodNeed(info.pop);
    const wallNow = this.world.foodWallNow?.() ?? this.now();
    const until = this.world.foodStarterUntil?.(info.owner, startStarter ? wallNow + FOOD_STARTER_MS : undefined) || 0;
    const starterMs = Math.max(0, until - wallNow);
    const wallHour = (at) => Math.floor(this.world.foodWallHour?.(at) ?? this.marketHour(at));
    const starterLast = until ? wallHour(until) : 0;
    const starterHours = starterMs ? Math.max(0, starterLast - hour) : 0;
    let food = this.db.get("food", key);
    const previous = food?.hour, rebalanced = food?.version !== FOOD_BALANCE_VERSION;
    if (!food) {
      food = { plot, hour, stock: emptyFood(), coverage: 100 };
    } else if (rebalanced) {
      // Start counting at the new rate now. Previously saved stock stays in the pantry.
      food.hour = hour;
    }
    food.version = FOOD_BALANCE_VERSION;
    // A save from the first market build only has the original pantry keys.
    food.stock = { ...emptyFood(), ...food.stock };
    const production = emptyFood(), damage = this.damage(plot), region = foodPlace(plot), silos = [];
    for (const b of info.snap.list) {
      if (b.id === "mill" && !(b.build > 0) && b.cond >= 40) { // the silos: a working one adds room to the pantry
        const hit = damage.get(b.x + ":" + b.y);
        if (!(hit?.bid === b.id && (hit.flat || hit.wd >= 85))) silos.push(b.lvl || 0);
      }
      const farm = FOOD_FARMS.get(b.id);
      if (!farm || (FOOD[farm.id].region && FOOD[farm.id].region !== region) || b.build > 0 || b.cond < 40) continue;
      const hurt = damage.get(b.x + ":" + b.y);
      if (hurt?.bid === b.id && (hurt.flat || hurt.wd >= 85)) continue;
      production[farm.id] += Math.round(farm.rate * bizLevel(b).income * (hurt?.bid === b.id && hurt.wd >= 30 ? 0.5 : 1));
    }
    const cap = foodStoreCap(silos); // all the kinds of food together
    const hours = Math.max(0, Math.min(168, hour - food.hour));
    if (hours > 0) {
      const hourlyProduction = countFood(production);
      const shortfall = Math.max(0, need - hourlyProduction);
      // The welcome supply covers only the hours inside the real-time window, including after returning offline.
      const starterFirst = until ? wallHour(until - FOOD_STARTER_MS) : hour;
      const coveredHours = Math.max(0, Math.min(hour, starterLast) - Math.max(hour - hours, starterFirst));
      const coveredLastHour = hour > starterFirst && hour <= starterLast;
      const beforeLastHour = Math.max(0, countFood(food.stock) + (hourlyProduction - need) * (hours - 1) + shortfall * (coveredHours - Number(coveredLastHour)));
      const missedLastHour = coveredLastHour ? 0 : Math.max(0, shortfall - beforeLastHour);
      let left = need * hours - shortfall * coveredHours;
      const kept = {}, gain = {};
      for (const id of FOOD_IDS) {
        const before = food.stock[id], total = before + production[id] * hours;
        const eaten = Math.min(left, total), after = total - eaten;
        kept[id] = Math.min(before, after); gain[id] = after - kept[id]; // what was there stays; the new harvest needs room
        left -= eaten;
      }
      const room = Math.max(0, cap - FOOD_IDS.reduce((n, id) => n + kept[id], 0)), grown = FOOD_IDS.reduce((n, id) => n + gain[id], 0);
      const share = grown > room ? room / grown : 1; // a full store: the harvest that has no room is lost, shared across the kinds
      for (const id of FOOD_IDS) food.stock[id] = kept[id] + Math.floor(gain[id] * share);
      food.coverage = need ? Math.round((1 - missedLastHour / need) * 100) : 100;
      food.hour = hour;
    }
    const coverageChanged = starterMs && food.coverage < 100;
    if (coverageChanged) food.coverage = 100;
    if (persist && (rebalanced || previous !== food.hour || coverageChanged)) this.saveMarketFood(food);
    return { ...food, production, need, starterMs, starterHours, cap, silos: silos.map((l) => l + 1), total: countFood(food.stock), region, specialty: FOOD_REGIONS[region] ?? null };
  },
  saveMarketFood({ plot, stock, hour, coverage, requested, bonusUntil, bonusPts, version }) {
    this.db.put("food", String(plot), { plot, stock, hour, coverage, requested, bonusUntil, bonusPts, version }, { k1: String(plot), at: this.now() });
  },
  marketFoodBonus(plot) {
    const food = this.db.get("food", String(plot));
    return food?.bonusUntil > this.marketHour() ? (food.bonusPts || 3) : 0;
  },
  /**
   * The citizens' food request (the owner, 10 Dec 2026: «له وزنه وقدره، على حسب مستوى ديرتك، ومو صنف واحد»):
   * a share of the town's own day of food, split over one to three kinds by stage, and a bigger mood bonus with it.
   */
  marketFoodRequest(info, food) {
    if (info.era < 2 || info.pop < 1200) return null;
    const hour = this.marketHour(), round = Math.floor(hour / 48), stage = Math.min(5, info.era);
    const ask = FOOD_ASK[stage];
    const types = FOOD_IDS.filter(id => id !== food.specialty);
    const kinds = Math.min(ask.kinds, types.length), start = (round + info.plot) % types.length;
    const each = niceAmount(foodNeed(info.pop) * HOURS * ask.share / kinds);
    const items = Array.from({ length: kinds }, (_, i) => ({ item: types[(start + i) % types.length], quantity: each }));
    return { round, items, item: items[0].item, quantity: each, points: ask.points, left: 48 - hour % 48, done: food.requested === round, bonus: this.marketFoodBonus(info.plot) };
  },
  giveRequestedFood(body, me) {
    const info = this.townInfo(me.plot), food = this.foodTown(info);
    const request = food && this.marketFoodRequest(info, food);
    if (!request || request.done || request.round !== body.round || request.item !== body.item) return { error: "طلب الأهالي تغيّر أو تم توفيره" };
    if (request.items.some(r => food.stock[r.item] < r.quantity)) return { error: "الكمية ما تكفي لتوفير طلب الأهالي" };
    const total = request.items.reduce((n, r) => n + r.quantity, 0);
    if (food.total - total < foodReserve(food)) return { error: "أمّن أكل المدينة أول. خل بالمخزون كفاية نص يوم" };
    for (const r of request.items) food.stock[r.item] -= r.quantity;
    food.requested = request.round;
    food.bonusUntil = this.marketHour() + 24;
    food.bonusPts = request.points;
    this.saveMarketFood(food);
    return { ok: true };
  },
  /**
   * «🗑️ تخلّص من أكل» (the owner, 9 Dec 2026): a player whose pantry is full may throw away as much of one kind as
   * they choose, to make room (for the port's fish, or the farms' harvest). Half a day's reserve always stays.
   */
  discardFood(body, me) {
    const id = String(body.item || ""), n = body.n;
    if (!FOOD_IDS.includes(id) || !validUnits(n)) return { error: "اختر الصنف واكتب الكمية" };
    const food = this.foodTown(this.townInfo(me.plot));
    if (!food) return { error: "زامن مدينتك أول" };
    if ((food.stock[id] || 0) < n) return { error: "ما عندك هالكمية من الصنف بالمخزن" };
    if (food.total - n < foodReserve(food)) return { error: "خل لمدينتك أكل يكفي نص يوم باللعبة" };
    food.stock[id] -= n;
    this.saveMarketFood(food);
    return { ok: true, left: food.stock[id], total: food.total - n, cap: food.cap };
  },
  // The port calls this inside its transfer transaction with a stable catch id.
  importMarketFish(plot, quantity, operation, withdraw) {
    if (typeof withdraw !== "function" || !validUnits(quantity) || typeof operation !== "string" || !/^[A-Za-z0-9_-]{1,34}$/.test(operation)) return { error: "طلب صيد غير صالح" };
    return this.once(plot, "fish-" + operation, () => {
      const food = this.foodTown(this.townInfo(plot));
      if (!food) return { error: "سوق الجوف مسكّر الحين" };
      // a full pantry takes no more (the owner, 9 Dec 2026): the player makes room (sell, destroy some, or more silos)
      if (food.total + quantity > food.cap) return { error: `مخزن أكلك ما فيه مكان للسمك (فاضي ${Math.max(0, food.cap - food.total).toLocaleString("ar-SA")}): فضّه من «سوق الجوف ← أكل السكان ← مخزن الأكل ← 🗑️ تخلّص من أكل»، أو بِع منه، أو كبّره بـ«صوامع ومطحنة»` };
      if (!withdraw(quantity)) return { error: "مخزون الميناء ما يكفي" };
      food.stock.fish += quantity;
      this.saveMarketFood(food);
      return { ok: true, fish: food.stock.fish };
    });
  },
  tradeRoom(info, account, id, n) {
    const p = this.profileOf(info);
    if (!p.hq || p.hq.wd >= 85) return "تحتاج مركز قيادة عسكرية شغّال";
    const why = weaponBlocker(p, id);
    if (why) return why;
    const kind = WEAPONS[id].kind, caps = capacity(p);
    return caps[kind === "drone" ? "drones" : "missiles"] - kindSum(account.arsenal, kind) >= n ? "" : "ما فيه مساحة كافية في الترسانة";
  },
  tradeView(me, hidden, id, startStarter) {
    const info = this.townInfo(me.plot), food = this.foodTown(info, true, startStarter === true);
    if (!food) return { error: "زامن مدينتك أول" };
    const a = this.acct(me.plot), own = this.db.list("stall", { k1: String(me.plot) });
    const kinds = id === "arms" ? tradeArms : marketItem(id) ? [id] : FOOD_IDS;
    const list = kinds.flatMap(k => this.db.list("stall", { k2: k }))
      .filter(o => o.price >= marketItem(o.id)?.min && o.price <= marketItem(o.id)?.max && o.plot !== me.plot && !hidden?.has(o.plot) && (this.world.townLite ? this.world.townLite(o.plot) : this.world.town(o.plot)))
      .sort((x, y) => x.price - y.price || x.at - y.at)
      .slice(0, 45)
      .map(o => ({ ...o, town: this.townName(o.plot) }));
    const surplus = Math.max(0, food.total - foodReserve(food));
    const items = Object.fromEntries([...FOOD_IDS, ...tradeArms].map(k => {
      const isFood = FOOD_IDS.includes(k);
      const have = isFood ? food.stock[k] : a.arsenal[k] || 0;
      return [k, { ...marketItem(k), have, sellable: isFood ? Math.min(have, surplus) : have }];
    }));
    const today = Math.floor(this.now() / 86400000);
    return { food, foodStats: this.foodStats(food, a), request: this.marketFoodRequest(info, food), own, list, items, money: this.available(info, a), dear: { limit: MARKET_DEAR.limit, x: MARKET_DEAR.x, used: a.dear?.day === today ? a.dear.by : {} } };
  },
  tradeChange(body, me) {
    const id = String(body.item || ""), item = marketItem(id);
    if (!item) return { error: "صنف غير متاح للبيع" };
    const isFood = FOOD_IDS.includes(id), key = stallKey(me.plot, id);
    const info = this.townInfo(me.plot), a = this.acct(me.plot);
    if (!info?.snapshot) return { error: "زامن مدينتك أول" };
    const food = isFood ? this.foodTown(info) : null, stock = isFood ? food.stock : a.arsenal;
    const old = this.db.get("stall", key), prev = old?.n || 0;
    const cancel = body.act === "cancel";
    if (cancel && !old) return { error: "العرض انتهى" };
    if ((body.rev ?? null) !== (old?.rev ?? null)) return { error: "تغيّر عرضك، حدّث السوق أول" };
    const n = cancel ? 0 : body.n, price = body.price;
    if (!cancel && (!validUnits(n) || n > marketQuantityLimit(id) || !validUnits(price) || price < item.min || price > item.max)) return { error: "راجع الكمية والسعر المسموح للصنف" };
    if ((stock[id] || 0) + prev < n) return { error: "المخزون ما يكفي لهالكمية" };
    if (isFood && n > prev && food.total - (n - prev) < foodReserve(food)) return { error: "خل لمدينتك مخزون يغطي نقص الأكل لنص يوم باللعبة" };
    if (!isFood && n < prev) {
      const why = this.tradeRoom(info, a, id, prev - n);
      if (why) return { error: why };
    }
    stock[id] = (stock[id] || 0) + prev - n;
    if (isFood) this.saveMarketFood(food);
    else this.saveAcct(me.plot, a);
    if (cancel) this.db.del("stall", key);
    else this.db.put("stall", key, { plot: me.plot, id, price, n, rev: crypto.randomUUID(), at: this.now() }, { k1: String(me.plot), k2: id, at: this.now() });
    return { ok: true };
  },
  tradeBuy(body, me, hidden) {
    const id = String(body.item || ""), item = marketItem(id), from = body.from, n = body.n;
    if (!item || !Number.isSafeInteger(from) || from === me.plot || !validUnits(n) || n > marketQuantityLimit(id)) return { error: "راجع العرض والكمية" };
    const key = stallKey(from, id), offer = this.db.get("stall", key);
    if (!offer || offer.price < item.min || offer.price > item.max || hidden?.has(from) || !this.world.town(from)?.snapshot) return { error: "العرض انتهى" };
    if (body.rev !== offer.rev || body.price !== offer.price || n > offer.n) return { error: "تغيّر العرض. حدّث السوق قبل الشراء" };
    const info = this.townInfo(me.plot), a = this.acct(me.plot), seller = this.acct(from), cost = offer.price * n;
    if (!info?.snapshot || this.available(info, a) < cost) return { error: "الرصيد المتاح ما يكفي" };
    // «الشراء الغالي» (the owner, 11 Dec 2026: money passed between friends through dear offers): above the fair
    // price, one buyer pays one seller 100,000 a day at most; at the fair price or under, no limit
    const today = Math.floor(this.now() / 86400000), dear = offer.price > item.fair;
    const book = a.dear?.day === today ? a.dear : { day: today, by: {} }, used = book.by[from] || 0;
    if (dear && used + cost > MARKET_DEAR.limit) {
      const left = MARKET_DEAR.limit - used;
      return { error: left > 0 ? `⛔ الشراء الغالي من «${this.townName(from)}» حده ١٠٠ ألف باليوم: باقي لك ${left.toLocaleString("ar-SA")} ريال. قلّل الكمية، أو اشترِ بالسعر الطبيعي` : `⛔ وصلت حد الشراء الغالي من «${this.townName(from)}» اليوم (١٠٠ ألف). تقدر تشتري بالسعر الطبيعي، أو ترجع بكرة` };
    }
    const food = FOOD_IDS.includes(id) ? this.foodTown(info) : null;
    if (food) {
      if (food.total + n > food.cap) return { error: `مخزن الأكل ما فيه مكان كافي (فيه ${(food.cap - food.total).toLocaleString("ar-SA")} بس). كبّره بـ«صوامع ومطحنة»` };
      food.stock[id] += n;
      this.saveMarketFood(food);
    } else {
      const why = this.tradeRoom(info, a, id, n);
      if (why) return { error: why };
      a.arsenal[id] = (a.arsenal[id] || 0) + n;
    }
    if (dear) { book.by[from] = used + cost; a.dear = book; }
    this.charge(me.plot, a, cost, "سوق الجوف · شراء " + item.name + " من «" + this.townName(from) + "»");
    this.charge(from, seller, -cost, "سوق الجوف · بيع " + item.name + " لـ«" + info.town + "»");
    if (food) {
      const day = dayOf(this.marketHour());
      const total = seller.foodSales?.day === day ? seller.foodSales.total : 0;
      seller.foodSales = { day, total: total + cost };
    }
    this.saveAcct(me.plot, a);
    this.saveAcct(from, seller);
    offer.n -= n;
    if (offer.n) {
      offer.rev = crypto.randomUUID();
      this.db.put("stall", key, offer, { k1: String(from), k2: id, at: this.now() });
    } else this.db.del("stall", key);
    return food ? { ok: true, cost, foodGap: foodDayGap(foodDaily(food), food.total + n) } : { ok: true, cost };
  },
  tradeMarket(body, me, hidden) {
    if (hidden?.has(me.plot)) return { error: "سوق الجوف غير متاح لهالمدينة حاليًا" };
    if (body.act === "view") return this.tradeView(me, hidden, body.item, body.foodStarter);
    if (body.act === "supply") return this.once(me.plot, body.req, () => this.giveRequestedFood(body, me));
    if (body.act === "buy") return this.once(me.plot, body.req, () => this.tradeBuy(body, me, hidden));
    if (body.act === "discard") return this.once(me.plot, body.req, () => this.discardFood(body, me));
    if (body.act === "list" || body.act === "cancel") return this.once(me.plot, body.req, () => this.tradeChange(body, me));
    return { error: "طلب سوق غير معروف" };
  }
};
