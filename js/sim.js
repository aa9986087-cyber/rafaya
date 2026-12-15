// The town simulation: pure functions on a plain state object, so it saves as JSON and can be tested.
import { foodEffects, foodPlace, localSalesLoss } from "./jouf-market.js";
import { B, TECH, EVENTS, DECISIONS, ACHIEVEMENTS, GOALS, ERAS, MAP_SIZE, START_MONEY, SEASONS, SEASON_DAYS, HOURS, OWN_START, RINGS, PLOTS, PLOT_PRICES, UPKEEP_RULES, PROVINCE_FEES, YEAR_HOURS, LOANS, BIZ_LEVELS, BIZ_UP, bizLevel, MIL, MIL_UP, VAULT, VAULT_MORE, BASE_VAULT, PRAYERS, DISTRICT_NAMES, ELECTION_GRANT, GROUND, FILL_COST, CHAINS, MAT, ROAD_IDS, TRAFFIC, TERRAINS, RAIN_NAMES, LIGHTNING } from "./data.js";
import { SOV, sovCost, sovMax, joufMult, statePlotPrice } from "./jouf.js";
import { upCostX, milSlotsMax, milSlotsUsed, fortPrice, CENTRAL_VAULT_LEVEL, GREATER_CITY_PROJECTS, GREATER_CITY_STAGE, greaterCityUpgrade } from "./data.js";
/** عالم الجوف: what a town earns, against the solo game (0.65: a third lower, 8 Dec 2026). */
export const WORLD_INCOME = 0.65;

// Quotes use the same income factor as the simulation. Upkeep stays unscaled.
export const incomeInTown = (s, amount) => amount * (s.world ? WORLD_INCOME : 1);
export const baseBuildingIncome = (s, def, up = 1) => incomeInTown(s, (def.income || 0) * up);
export function townTax(s, pop = s.pop, rate = s.tax) {
  return incomeInTown(s, pop * (rate / 100) * (3 - Math.min(1.2, pop / 2500)));
}

const N = MAP_SIZE;
export const idx = (x, y) => y * N + x;
export const inMap = (x, y) => x >= 0 && y >= 0 && x < N && y < N;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** «نقاهة بعد الحرب»: a day after losing a war, no wear and half the buildings' upkeep (s.war.mendUntil, set from the server's result). */
export const MEND_MS = 24 * 3600e3;
export const mendingNow = (s, now = Date.now()) => (s?.war?.mendUntil || 0) > now;

/** Small seeded random generator so a map is the same every time it loads. */
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// ---------- land ----------

const O = OWN_START, E = N - OWN_START;
/** The side of a ring a tile is on (lo … hi is the inside of that ring). The corners go clockwise. */
const sideOf = (x, y, lo, hi) => (y < lo && x < hi ? "n" : x >= hi && y < hi ? "e" : y >= hi && x >= lo ? "s" : "w");
/** Which plot a tile belongs to ("" for the land the town starts with): rings n…, n2…, n3… outward. */
export function plotAt(x, y) {
  if (x >= O && x < E && y >= O && y < E) return "";
  let inner = O;
  for (let k = 0; k < RINGS.length; k++) {
    const lo = RINGS[k], hi = N - lo;
    if (x >= lo && x < hi && y >= lo && y < hi) {
      const side = sideOf(x, y, inner, N - inner), half = (side === "n" || side === "s" ? x : y) < N / 2 ? "a" : "b";
      return side + (k ? k + 1 : "") + half;
    }
    inner = lo;
  }
  return "";
}
export const owns = (s, x, y) => { const p = plotAt(x, y); return !p || !!s.owned?.[p]; };
export const plotPrice = (s) => PLOT_PRICES[Math.min(PLOT_PRICES.length - 1, PLOTS.filter((p) => !p.state && s.owned?.[p.id]).length)];
/** The price in riyals of a plot: the state's land rises step by step (its dinars are paid on the server, js/jouf.js). */
export const plotPriceOf = (s, id) => PLOTS.find((p) => p.id === id)?.state ? statePlotPrice(PLOTS.filter((p) => p.state && s.owned?.[p.id]).length).money : plotPrice(s);
/** Keep a bounded receipt history alongside the town save. */
function recordMoney(s, amount, kind, detail = "", operating) {
  if (!Number.isFinite(amount) || (!amount && !operating)) return;
  const entries = s.moneyLog ||= [];
  const last = entries[entries.length - 1];
  if (amount && !operating && last?.day === s.day && last.kind === kind && last.detail === detail && Math.sign(last.amount) === Math.sign(amount)) {
    last.amount += amount;
    return;
  }
  entries.push({ day: s.day, amount, kind, detail, ...(operating ? { operating } : {}) });
  if (entries.length > 80) entries.shift();
}

export function changeMoney(s, amount, kind, detail) {
  if (!Number.isFinite(amount)) return;
  s.money += amount;
  recordMoney(s, amount, kind, detail);
}

/** Why this plot cannot be bought now ("" when it can): checked before a state plot's dinars are paid, and again by buyPlot. */
export function plotBlocker(s, id) {
  if (!PLOTS.some((p) => p.id === id)) return "ما فيه أرض كذا";
  if (s.owned[id]) return "الأرض لك من قبل";
  if (PLOTS.find((p) => p.id === id).state && !s.state) return "هالأرض للدولة بس: تنفتح لما تصير مدينتك دولة";
  const need = PLOTS.find((p) => p.id === id).needs;
  if (need && !s.owned[need]) return `اشترِ «${PLOTS.find((p) => p.id === need).name}» أول`;
  if (s.money < plotPriceOf(s, id)) return "ما يكفي المال";
  return "";
}
export function buyPlot(s, id) {
  const why = plotBlocker(s, id); if (why) return why;
  const price = plotPriceOf(s, id);
  changeMoney(s, -price, "land", PLOTS.find((p) => p.id === id).name);
  s.owned[id] = true;
  return "";
}

/** Sand, a winding wadi and scattered rocks over the whole map, shaped by the kind of land. */
function makeLand(r, terrain = "wadi") {
  const tiles = Array.from({ length: N * N }, () => ({ t: "sand", b: null }));
  const shape = { wadi: [1, 0.053, 5], mountain: [0, 0.16, 2], dunes: [-1, 0.008, 2], meadow: [1, 0.03, 9], bigwadi: [2, 0.04, 4], plain: [1, 0.035, 5] }[terrain] || [1, 0.053, 5];
  const [half, rocks, faydas] = shape;
  // A dry wadi winding across the land: fertile ground for farms (none in the dunes).
  if (half >= 0) {
    let y = Math.floor(N * 0.3 + r() * N * 0.2);
    for (let x = 0; x < N; x++) {
      for (let w = -half; w <= half; w++) if (inMap(x, y + w)) tiles[idx(x, y + w)].t = "wadi";
      if (r() < 0.35) y = clamp(y + (r() < 0.5 ? -1 : 1), 2, N - 3);
    }
  }
  // Rocks here and there (cost a little to clear); mountain land is full of them.
  for (let i = 0; i < N * N * rocks; i++) {
    const x = Math.floor(r() * N), yy = Math.floor(r() * N), t = tiles[idx(x, yy)];
    if (t.t === "sand") t.t = "rock";
  }
  addFayda(tiles, r, Math.round((faydas * N * N) / 1600)); // as many for each bit of land as on the old map
  return tiles;
}

// ---------- new game ----------

export function newGame(seed = Math.floor(Math.random() * 1e9), opts = {}) {
  const r = rng(seed);
  const terrain = opts.terrain || "wadi";
  const tiles = makeLand(r, terrain);
  // The old settlement in the middle: a lane, three tents, a well and palms on the wadi.
  const cx = Math.floor(N / 2), cy = Math.floor(N / 2) + 3;
  const put = (x, yy, id) => { const t = tiles[idx(x, yy)]; t.t = t.t === "rock" ? "sand" : t.t; t.b = { id, lvl: 0, res: id === "house" ? 3 : 0 }; };
  for (let x = cx - 3; x <= cx + 3; x++) put(x, cy, "road");
  put(cx - 2, cy - 1, "house"); put(cx, cy - 1, "house"); put(cx + 2, cy - 1, "house");
  put(cx - 1, cy + 1, "well");
  // Two palm groves on the nearest wadi ground the town owns (on sand if there is none).
  const spots = [];
  for (let yy = O; yy < E; yy++) for (let x = O; x < E; x++) if (!tiles[idx(x, yy)].b && tiles[idx(x, yy)].t !== "rock") spots.push([x, yy]);
  spots.sort(([ax, ay], [bx, by]) => (tiles[idx(ax, ay)].t === "wadi" ? 0 : 100) + Math.hypot(ax - cx, ay - cy) - (tiles[idx(bx, by)].t === "wadi" ? 0 : 100) - Math.hypot(bx - cx, by - cy));
  for (const [x, yy] of spots.slice(0, 2)) put(x, yy, "palms");
  return {
    v: 1, hv: 3, fv: 1, size: N, owned: {}, seed, day: 3, // hour 3 of day 1: two hours after sunrise
    name: opts.name || "الرافعية", site: opts.site || "main", terrain,
    aquifer: terrain === "mountain" ? 65 : 100,
    money: opts.money ?? START_MONEY, tax: 10, era: 0, pop: 9, happy: 55, tiles,
    tech: {}, research: null, events: [], goal: 0, history: [], log: [], savedAt: Date.now(), cam: null
  };
}

// ---------- building ----------

export const ROCK_CLEAR = 40;

// s.day counts hours (one step each). These turn it into days, hours and seasons.
export const dayOf = (hour) => Math.floor(Math.max(0, hour - 1) / HOURS) + 1;
export const hourOf = (hour) => Math.max(0, hour - 1) % HOURS;

/** The shared al-Jouf clock keeps its old 75-second hours between slowAt and fastAt. */
export function joufHours(now, { epoch, slowAt, fastAt }) {
  const ms = now - epoch, a = Math.max(0, slowAt - epoch), b = Math.max(a, fastAt - epoch);
  if (ms <= a) return ms / 50000;
  if (ms <= b) return a / 50000 + (ms - a) / 75000;
  return a / 50000 + (b - a) / 75000 + (ms - b) / 50000;
}
/** Convert a stored world timestamp to calendar time using the pause in effect when it was recorded. */
export function worldWallTime(at, pauses = []) {
  for (let i = pauses.length - 1; i >= 0; i--) {
    if (at >= pauses[i][0]) return at + pauses[i][1];
  }
  return at;
}

/** Find the world's time at a real deadline, even when the deadline lands during maintenance. */
export function worldVirtualTime(at, pauses = [], frozenAt = 0) {
  let offset = 0;
  for (const [start, total] of pauses) {
    if (at < start + offset) break;
    if (at < start + total) return start;
    offset = total;
  }
  return (frozenAt && at >= frozenAt ? frozenAt : at) - offset;
}
/** Wall-clock time at the start of the numbered game day (the world began on hour 3). */
export function joufDayStart(day, { epoch, slowAt, fastAt }) {
  const hours = (day - 1) * HOURS - 2;
  const a = Math.max(0, slowAt - epoch), b = Math.max(a, fastAt - epoch);
  const fast = a / 50000, slow = (b - a) / 75000;
  if (hours <= fast) return epoch + hours * 50000;
  if (hours <= fast + slow) return epoch + a + (hours - fast) * 75000;
  return epoch + b + (hours - fast - slow) * 50000;
}

/** Which season an hour falls in, which day of it, how far through it (0..1), and which year. */
export function seasonOf(hour) {
  const h = Math.max(0, hour - 1), day = Math.floor(h / HOURS), i = Math.floor(day / SEASON_DAYS) % 4;
  const inSeason = day % SEASON_DAYS;
  return { i, ...SEASONS[i], dayIn: inSeason + 1, left: SEASON_DAYS - inSeason, progress: (inSeason * HOURS + (h % HOURS)) / (SEASON_DAYS * HOURS), year: Math.floor(day / (SEASON_DAYS * 4)) + 1 };
}

// ---------- one weather and one calendar for the whole world of al-Jouf ----------
/** Events every town shares in the world (the rest — the governor's visit, the town festival — stay each town's own). */
export const SHARED_EVENTS = ["rain", "dust", "heat", "cold", "locust", "drought", "dates", "ramadan", "eid", "adha"];
const WEATHER_IDS = ["rain", "dust", "heat", "cold", "locust", "drought", "dates"];
const sharedCache = { upTo: -1, list: [], next: 13 };
/**
 * The world's shared events up to this world hour, the same on every phone and on the server:
 * a seeded series of weather by season, and a fixed calendar for Ramadan, Eid al-Fitr and Eid al-Adha
 * that moves through the seasons from year to year, like the Hijri calendar does.
 */
export function worldEventsAt(hour) {
  // weather: one after another, with a seeded gap; the kind is drawn by the season it starts in
  while (sharedCache.next <= hour + 400) {
    const start = sharedCache.next, r = rng(start * 7919 + 17), sid = seasonOf(start).id;
    const pool = EVENTS.filter((e) => WEATHER_IDS.includes(e.id) && (e.seasons?.[sid] || 0) > 0);
    let roll = r() * pool.reduce((t, e) => t + e.seasons[sid], 0);
    const ev = pool.find((e) => (roll -= e.seasons[sid]) < 0) || pool[0];
    sharedCache.list.push({ id: ev.id, start, end: start + ev.days, name: ev.id === "rain" ? RAIN_NAMES[sid] || ev.name : ev.name });
    sharedCache.next = start + ev.days + 20 + Math.floor(r() * 60);
  }
  const out = sharedCache.list.filter((e) => e.start <= hour && hour < e.end);
  if (!out.some((e) => e.id === "rain")) { const w = winterRainAt(hour); if (w) out.push(w); }
  return out.concat(calendarAt(hour));
}
/**
 * Winter is the rainy season of al-Jouf: on top of the weather series, three showers fall each winter
 * (early, middle, late, about a day each, seeded by the year), so a winter never passes dry.
 */
function winterRainAt(hour) {
  const S = SEASON_DAYS * HOURS, yearStart = Math.floor(Math.max(0, hour - 1) / (S * 4)) * S * 4, start = yearStart + 3 * S + 1; // the first hour of this year's winter (spring, summer, autumn, winter)
  if (hour < start || hour >= start + S) return null;
  const r = rng(Math.floor(yearStart / (S * 4)) * 104729 + 31);
  for (let k = 0; k < 3; k++) {
    const from = start + Math.floor(S * (k / 3 + r() * 0.12)), len = 14 + Math.floor(r() * 8);
    if (hour >= from && hour < from + len) return { id: "rain", start: from, end: from + len, name: RAIN_NAMES.winter };
  }
  return null;
}
export const CALENDAR_EVENTS = ["ramadan", "eid", "adha"];
/**
 * Ramadan and the two Eids, by a fixed calendar in both modes (never by chance): once a game year,
 * about as long as they are in a real year by share (Ramadan two game days of the 28, each Eid one day),
 * starting 33 hours earlier each year so they move through the seasons like the Hijri calendar does.
 */
export function calendarAt(hour) {
  const out = [], Y = YEAR_HOURS, yr = Math.floor(hour / Y);
  const first = Math.round(Y * 0.694), shift = Math.round(Y * 0.115); // where Ramadan starts in year 0, and how much earlier each year
  const ram = Math.round(Y / 14), eid = 24, adha = Math.round(Y * 0.28); // Ramadan about a twelfth of the year; Eid al-Adha about 99 days after it starts
  for (const y of [yr - 1, yr]) {
    const r0 = y * Y + (((first - y * shift) % Y) + Y) % Y;
    for (const [id, a, b] of [["ramadan", r0, r0 + ram], ["eid", r0 + ram, r0 + ram + eid], ["adha", r0 + adha, r0 + adha + eid]]) {
      const ev = EVENTS.find((e) => e.id === id);
      if (a <= hour && hour < b) out.push({ id, start: a, end: b, name: ev.name });
    }
  }
  return out;
}
/** In the world: the town's shared events become exactly the world's (they start and end for everyone at once).
 *  Alone: only the calendar (Ramadan and the Eids) is synced, by the town's own hour. */
function syncSharedEvents(s, msgs, ids = SHARED_EVENTS, want = worldEventsAt(s.day), where = " (بكل الجوف)") {
  const have = new Set(s.events.filter((e) => ids.includes(e.id)).map((e) => e.id));
  s.events = s.events.filter((e) => !ids.includes(e.id) || want.some((w) => w.id === e.id));
  for (const w of want) {
    const e = s.events.find((x) => x.id === w.id);
    if (e) { e.left = w.end - s.day; continue; }
    s.events.push({ id: w.id, left: w.end - s.day, name: w.name, shared: true });
    if (!have.has(w.id) && s.day - w.start < 2) {
      const ev = EVENTS.find((x) => x.id === w.id);
      msgs.push({ kind: "event", title: w.name, text: `${ev.text}${where}` });
    }
  }
}

/**
 * Faydah (فيضة): low ground where rainwater gathers. In spring it fills with annual plants and
 * flowers, and people go out to enjoy it. A few patches away from the old settlement.
 */
function addFayda(tiles, r, count = 5) {
  const cx = Math.floor(N / 2), cy = Math.floor(N / 2) + 3;
  let made = 0;
  for (let tries = 0; tries < 300 && made < count; tries++) {
    const x = 3 + Math.floor(r() * (N - 6)), y = 3 + Math.floor(r() * (N - 6));
    if (Math.hypot(x - cx, y - cy) < 8 || tiles[idx(x, y)].t !== "sand" || tiles[idx(x, y)].b) continue;
    const size = 7 + Math.floor(r() * 6), cells = [[x, y]];
    for (let k = 0; k < size * 3 && cells.length < size; k++) {
      const [bx, by] = cells[Math.floor(r() * cells.length)];
      const [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(r() * 4)];
      const nx = bx + dx, ny = by + dy;
      if (!inMap(nx, ny) || tiles[idx(nx, ny)].t !== "sand" || tiles[idx(nx, ny)].b || cells.some(([a, b]) => a === nx && b === ny)) continue;
      cells.push([nx, ny]);
    }
    for (const [a, b] of cells) tiles[idx(a, b)].t = "fayda";
    made++;
  }
}

export function techUnlocked(s, def) { return !def.tech || s.tech[def.tech]; }

const isCivicProject = (id) => Object.hasOwn(GREATER_CITY_PROJECTS, id);
const buildingReady = (b) => !(b.build > 0) && !(b.ruin > 0) && (b.cond ?? 100) > 0 && warWorks(b.wd) > 0;
const civicOperating = (s, x, y, b) => buildingReady(b) && onRoad(s, x, y);

/** Operating treasury capacity and project status in this town. */
export function greaterCityProgress(s) {
  let central = 0, hasTreasury = false, upgradedTowers = false;
  const projects = new Map();
  for (let i = 0; i < s.tiles.length; i++) {
    const { b } = s.tiles[i];
    if (!b) continue;
    if (b.id === "vault") {
      if (!buildingReady(b)) continue;
      if (b.lvl >= CENTRAL_VAULT_LEVEL - 1) hasTreasury = true;
      if (b.lvl === CENTRAL_VAULT_LEVEL) central++;
    } else if (b.id === "skyline" && b.lvl > 0) {
      upgradedTowers = civicOperating(s, i % N, Math.floor(i / N), b);
    } else if (isCivicProject(b.id)) {
      const state = b.build > 0 ? "building" : civicOperating(s, i % N, Math.floor(i / N), b) ? "open" : "stopped";
      projects.set(b.id, state);
    }
  }
  return { central, hasTreasury, upgradedTowers, projects };
}

export function greaterCityProjectBlocker(s, id) {
  if (!isCivicProject(id) || id === "civic_offices") return "";
  const { central, hasTreasury, upgradedTowers, projects } = greaterCityProgress(s);
  if (id === "civic_expo" && !hasTreasury) return "طوّر خزنة إلى خزينة الحاضرة";
  if (id === "civic_freight" && central < 1) return "تحتاج خزنة مركزية";
  if ((id === "civic_water" || id === "civic_energy") && central < 2) return "تحتاج خزنتين مركزيتين";
  if ((id === "civic_tower" || id === "civic_culture") && central < B.vault.max)
    return `الخزائن المركزية الشغّالة: ${central} من ${B.vault.max}`;
  if ((id === "civic_energy" || id === "civic_tower") && projects.get("civic_water") !== "open") return "تحتاج مجمّع المياه شغّال";
  if (id === "civic_tower" && projects.get("civic_energy") !== "open") return "تحتاج مجمّع الطاقة شغّال";
  if (id === "civic_culture") {
    if (!upgradedTowers) return "طوّر وشغّل أبراج الرافعية الكبرى";
    for (const project of Object.keys(GREATER_CITY_PROJECTS)) {
      if (project === id || projects.get(project) === "open") continue;
      return projects.get(project) === "stopped" ? `شغّل «${B[project].name}» أول` : `أكمل بناء «${B[project].name}» أول`;
    }
  }
  return "";
}

/** Why a building cannot go here ("" when it can). */
export function cantBuild(s, x, y, id) {
  const def = B[id];
  if (!inMap(x, y)) return "خارج الأرض";
  const t = s.tiles[idx(x, y)];
  if (!owns(s, x, y)) return "الأرض هذي مو لك: اضغط عليها عشان تشتريها";
  if (def.worldOnly && !s.world) return "هذا بعالم الجوف بس";
  if (def.foodRegion && foodPlace(s.world?.plot) !== def.foodRegion) return "ينبني قرب " + def.foodRegion;
  if (def.stateOnly && !s.state) return "للدول بس: أعلن مدينتك دولة من «👑 السيادة»";
  if (def.era > s.era) return `تحتاج الرافعية تصير ${ERAS[def.era].name}`;
  const civicLock = greaterCityProjectBlocker(s, id);
  if (civicLock) return civicLock;
  if (!techUnlocked(s, def)) return `تحتاج بحث «${TECH[def.tech].name}»`;
  if (def.unique && s.tiles.some((t) => t.b?.id === id)) return "عندك واحد منه";
  if (def.hq && !s.tiles.some((t) => t.b?.id === "milhq")) return "ابنِ مركز القيادة العسكرية أول";
  if (def.max && s.tiles.filter((t) => t.b?.id === id).length >= def.max) return `الحد ${def.max} بالمدينة`;
  if (def.slot && milSlotsUsed(s) >= milSlotsMax(s)) return `عندك ${milSlotsUsed(s)} مباني عسكرية، وهذا حد ${ERAS[s.era].name} (${milSlotsMax(s)}). كبّر مدينتك يزيد عددك`;
  if (def.monument && t.b?.id === "roundabout") return t.b.monument ? "الدوار فيه نصب من قبل" : s.money < def.cost ? "ما يكفي المال" : ""; // in the middle of a roundabout
  if (def.span) { // a big building: its span × span must all be free and yours
    for (let dy = 0; dy < def.span; dy++) for (let dx = 0; dx < def.span; dx++) {
      if (!dx && !dy) continue;
      const tt = inMap(x + dx, y + dy) && s.tiles[idx(x + dx, y + dy)];
      if (!tt || !owns(s, x + dx, y + dy) || tt.b || tt.t === "lake") return `تحتاج ${def.span === 3 ? "٣×٣" : "٢×٢"} مربعات فاضية: هذا المربع واللي يمينه وتحته`;
    }
  }
  if (t.b && def.quarter && t.b.id === id && (t.b.n || 1) < 4) return s.money < def.cost ? "ما يكفي المال" : ""; // another in the same tile
  if (t.b) {
    // a better road can be laid over an old one
    if (ROAD_IDS.includes(id) && id !== "road" && ROAD_IDS.includes(t.b.id) && t.b.id !== id) {
      if (t.b.monument) return "أزل الدوار أول عشان يرجع لك جزء من سعر النصب";
      return s.money < def.cost ? "ما يكفي المال" : "";
    }
    return `المكان مشغول: فيه «${B[t.b.id]?.name || "مبنى"}»`;
  }
  if (t.t === "lake") return "هذي بحيرة السد";
  if (def.onWadi && t.t !== "wadi") return "السد ينبني على الوادي بس";
  if (def.onRock && t.t !== "rock") return "الكسارة تنبني على الصخور";
  if (s.money < buildCost(s, x, y, id)) return "ما يكفي المال";
  return "";
}

/** What building this costs now: its price, except a vault, which costs half as much again for each one already built. */
export function priceOf(s, id) {
  const d = B[id];
  if (id === "fortdef") return fortPrice(s.era, 0); // by the town's stage
  if (id !== "vault") return d.cost;
  const n = s.tiles.reduce((k, t) => k + (t.b?.id === "vault" ? 1 : 0), 0);
  return Math.round(d.cost * (1 + VAULT_MORE * n));
}
/** Per-hour change after completion. Analyze once on a private set of buildings:
 * analyze writes works and local. Real buildings and the live analysis stay untouched. */
export function constructionQuote(s, before, id, spots, lvl = 0) {
  const d = B[id];
  if (!d || !spots.length || d.cat === "road") return null;
  const tiles = s.tiles.map(t => t.b ? { ...t, b: { ...t.b } } : t);
  for (const { x, y } of spots) {
    const i = idx(x, y), t = tiles[i], b = t.b;
    if (b?.id === id && d.quarter) b.n = (b.n || 1) + 1;
    else if (b?.id === "roundabout" && d.monument) b.monument = id;
    else tiles[i] = { ...t, b: { id, lvl, res: 0, cond: 100, span: d.span } };
  }
  const after = analyze({ ...s, tiles });
  const revenue = a => a.income + a.farmIncome + a.tax;
  let income = revenue(after) - revenue(before);
  const upkeep = after.upkeep - before.upkeep;
  // Housing earns additional tax as new residents arrive, only where connected.
  if (id === "house") income += townTax(s, s.pop + Math.max(0, after.cap - before.cap)) - townTax(s);
  return { income, upkeep, net: income - upkeep, jobs: (d.jobs || 0) * spots.length };
}

/** Full build price, including every rock under a multi-tile building. */
export function buildCost(s, x, y, id) {
  const def = B[id], tile = s.tiles[idx(x, y)];
  let cost = priceOf(s, id);
  if (def.onRock || (def.monument && tile.b?.id === "roundabout")) return cost;
  const size = def.span || 1;
  for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) {
    if (inMap(x + dx, y + dy) && s.tiles[idx(x + dx, y + dy)].t === "rock") cost += ROCK_CLEAR;
  }
  return cost;
}
export function build(s, x, y, id) {
  const why = cantBuild(s, x, y, id);
  if (why) return why;
  const t = s.tiles[idx(x, y)];
  if (t.b?.id === "roundabout" && B[id].monument) { changeMoney(s, -priceOf(s, id), "build", B[id].name); t.b.monument = id; return ""; } // set in the roundabout
  if (t.b && t.b.id === id && B[id].quarter) { changeMoney(s, -priceOf(s, id), "build", B[id].name); t.b.n = (t.b.n || 1) + 1; return ""; } // a small decoration: one more on this tile
  const keepRock = B[id].onRock;
  changeMoney(s, -priceOf(s, id), "build", B[id].name);
  if (t.t === "rock" && !keepRock) changeMoney(s, -ROCK_CLEAR, "rock");
  if (t.t === "rock" && !keepRock) t.t = "sand";
  t.b = { id, lvl: 0, res: 0, day: s.day, cond: 100 };
  if (B[id].span) { // the other tiles of a big decoration (rocks under them are cleared, at the usual price)
    t.b.span = B[id].span;
    for (let dy = 0; dy < t.b.span; dy++) for (let dx = 0; dx < t.b.span; dx++) {
      if (!dx && !dy) continue;
      const tt = s.tiles[idx(x + dx, y + dy)];
      if (tt.t === "rock") { changeMoney(s, -ROCK_CLEAR, "rock"); tt.t = "sand"; }
      tt.b = { id: "decopart", of: idx(x, y), cond: 100 };
    }
  }
  if (B[id].buildHours) t.b.build = B[id].buildHours; // a grand project: a building site for a while
  return "";
}

// ---------- power poles ----------
/** How far a wire runs between two poles, or from a source to its first pole. */
export const POLE_LINK = 4;
const poleOffsets = [];
const powerNetworks = new WeakMap();
for (let dy = -POLE_LINK; dy <= POLE_LINK; dy++) for (let dx = -POLE_LINK; dx <= POLE_LINK; dx++) {
  const distance = dx * dx + dy * dy;
  if (distance > 0 && distance <= POLE_LINK * POLE_LINK) poleOffsets.push({ dx, dy, distance });
}
/**
 * Physical spans stay in place when power is cut. Short spans connect each group of poles,
 * with continuous wiring along electrified roads and a single lead from each nearby source.
 */
export function powerNet(s) {
  const poles = new Map(), sources = new Map(), topology = [];
  s.tiles.forEach((t, i) => {
    const b = t.b;
    if (!b || b.build > 0) return;
    if ((B[b.id]?.pole || B[b.id]?.wire) && !b.ruin) {
      poles.set(i, b.id);
      topology.push(i * 4 + (B[b.id].wire ? 1 : 0));
    } else if (B[b.id]?.power > 0 && B[b.id]?.reach) {
      const active = isCivicProject(b.id) ? civicOperating(s, i % N, Math.floor(i / N), b) : !b.ruin && warWorks(b.wd) > 0;
      sources.set(i, active);
      topology.push(i * 4 + (active ? 2 : 3));
    }
  });
  const key = topology.join(","), previous = powerNetworks.get(s);
  if (previous?.key === key) return previous.net;
  const live = new Set(), wires = [], net = { live, wires };
  powerNetworks.set(s, { key, net });
  if (!poles.size) return net;
  const parent = new Map([...poles.keys()].map((i) => [i, i]));
  function root(i) {
    while (i !== parent.get(i)) {
      parent.set(i, parent.get(parent.get(i)));
      i = parent.get(i);
    }
    return i;
  }
  const spans = [], feeders = [];
  for (const [a, id] of poles) {
    const x = a % N, y = Math.floor(a / N);
    for (const { dx, dy, distance } of poleOffsets) {
      if (!inMap(x + dx, y + dy)) continue;
      const b = idx(x + dx, y + dy);
      if (sources.has(b)) feeders.push({ a: b, b: a, distance });
      if (b > a && poles.has(b)) {
        const road = distance === 1 && !!B[id]?.wire && !!B[poles.get(b)]?.wire; // along a powered road or main street
        spans.push({ a, b, distance, road });
      }
    }
  }
  spans.sort((p, q) => Number(q.road) - Number(p.road) || p.distance - q.distance || p.a - q.a || p.b - q.b);
  for (const { a, b, road } of spans) {
    const p = root(a), q = root(b);
    if (p === q && !road) continue;
    parent.set(q, p);
    wires.push([a, b]);
  }
  const connected = new Set(), powered = new Set();
  feeders.sort((p, q) => p.distance - q.distance || p.a - q.a || p.b - q.b);
  for (const { a, b } of feeders) {
    const group = root(b), key = a * N * N + group;
    if (connected.has(key)) continue;
    connected.add(key);
    wires.push([a, b]);
    if (sources.get(a)) powered.add(group);
  }
  for (const i of poles.keys()) if (powered.has(root(i))) live.add(i);
  return net;
}

// ---------- paths ----------
/** The road tile beside a building (its door), or -1. */
export function doorOf(s, i) {
  const x = i % N, y = Math.floor(i / N);
  for (const [dx, dy] of near4) if (inMap(x + dx, y + dy) && isRoad(s.tiles[idx(x + dx, y + dy)])) return idx(x + dx, y + dy);
  return -1;
}
/** The shortest way along the roads between two road tiles (a list of tiles), or null. */
export function roadPath(s, from, to) {
  if (from < 0 || to < 0) return null;
  const prev = new Int32Array(N * N).fill(-2); prev[from] = -1;
  const q = [from];
  for (let h = 0; h < q.length && prev[to] === -2; h++) {
    const j = q[h], x = j % N, y = Math.floor(j / N);
    for (const [dx, dy] of near4) { const xx = x + dx, yy = y + dy; if (!inMap(xx, yy)) continue; const k = idx(xx, yy); if (prev[k] === -2 && isRoad(s.tiles[k])) { prev[k] = j; q.push(k); } }
  }
  if (prev[to] === -2) return null;
  const out = [];
  for (let j = to; j !== -1; j = prev[j]) out.push(j);
  return out.reverse();
}

// ---------- traffic ----------
/** The share of the people who work (the rest are children, the old and those at home). */
const WORKER_SHARE = 0.55;
/**
 * Rush hour: from every home the residents drive to the nearest workplace along the roads (a
 * multi-source search from the workplaces' doors gives every road tile its way to work). A workplace draws cars by
 * its jobs (the owner, 15 Dec 2026: a university with 30 jobs drew 2,500 cars, so no road could ever carry it): at
 * most TRAFFIC.pull times its share of the town's commuters; the rest of those homes' workers find work nearer by.
 * Each road tile then carries a load against its capacity; where the load is more than it can take, it jams.
 */
function traffic(s, a) {
  const load = new Float32Array(N * N), cap = new Float32Array(N * N), cong = new Float32Array(N * N);
  const next = new Int32Array(N * N).fill(-1), dist = new Int32Array(N * N).fill(-1), src = new Int32Array(N * N).fill(-1);
  a.workOf = new Int32Array(N * N).fill(-1);
  const q = [], room = new Float32Array(N * N); // room: the jobs of each workplace on a road
  let rooms = 0;
  a.parkingNear = new Uint8Array(N * N);
  s.tiles.forEach((t, i) => {
    if (!t.b) return;
    const def = B[t.b.id];
    if (isRoad(t)) {
      const x = i % N, y = Math.floor(i / N);
      const ways = near4.filter(([dx, dy]) => inMap(x + dx, y + dy) && isRoad(s.tiles[idx(x + dx, y + dy)])).length;
      cap[i] = (def.cap || 45) * (bizLevel(t.b).capacity || 1) * (ways >= 3 && !def.junction ? TRAFFIC.crossing : 1) * (s.tech?.transit ? 1.3 : 1);
      return;
    }
    if (t.b.id === "parking") {
      const x = i % N, y = Math.floor(i / N);
      for (let yy = y - 2; yy <= y + 2; yy++) for (let xx = x - 2; xx <= x + 2; xx++) if (inMap(xx, yy)) a.parkingNear[idx(xx, yy)] = 1;
    }
    // workplaces: their road doors are where the trips end
    if (def.jobs && t.b.id !== "house" && t.b.works !== false && !(t.b.build > 0)) {
      const x = i % N, y = Math.floor(i / N), n = t.b.span || 1; // a big one: a door along any of its sides
      for (let k = 0; k < n; k++) for (const [ax, ay] of [[x + k, y - 1], [x + k, y + n], [x - 1, y + k], [x + n, y + k]]) {
        const d = idx(ax, ay);
        if (!inMap(ax, ay) || !isRoad(s.tiles[d])) continue;
        if (!room[i]) { room[i] = Math.round(def.jobs * (bizLevel(t.b).jobs || 1)); rooms += room[i]; }
        if (dist[d] < 0) { dist[d] = 0; src[d] = i; q.push(d); }
      }
    }
  });
  for (let h = 0; h < q.length; h++) {
    const j = q[h], x = j % N, y = Math.floor(j / N);
    for (const [dx, dy] of near4) {
      const xx = x + dx, yy = y + dy;
      if (!inMap(xx, yy)) continue;
      const k = idx(xx, yy);
      if (dist[k] < 0 && isRoad(s.tiles[k])) { dist[k] = dist[j] + 1; next[k] = j; src[k] = src[j]; q.push(k); }
    }
  }
  let trips = 0, all = 0;
  const doorOf = new Int32Array(N * N).fill(-1), wants = new Float32Array(N * N); // wants: the cars heading to each workplace
  s.tiles.forEach((t, i) => {
    if (t.b?.id !== "house" || !t.b.res) return;
    const x = i % N, y = Math.floor(i / N);
    let door = -1;
    for (const [dx, dy] of near4) { const k = idx(x + dx, y + dy); if (inMap(x + dx, y + dy) && dist[k] >= 0 && (door < 0 || dist[k] < dist[door])) door = k; }
    if (door < 0) return;
    doorOf[i] = door; a.workOf[i] = src[door];
    wants[src[door]] += t.b.res * TRAFFIC.perResident; all += t.b.res * TRAFFIC.perResident;
  });
  const per = rooms ? TRAFFIC.pull * all / rooms : 0; // the cars one job may draw
  s.tiles.forEach((t, i) => {
    const door = doorOf[i];
    if (door < 0) return;
    const w = src[door], cars = t.b.res * TRAFFIC.perResident * Math.min(1, room[w] * per / wants[w]);
    trips += cars;
    for (let j = door, n = 0; j >= 0 && n < 200; j = next[j], n++) load[j] += cars;
  });
  // parking takes cars off the roads around the shops
  for (let i = 0; i < N * N; i++) if (load[i] && a.parkingNear[i]) load[i] *= 0.8;
  let jamWeighted = 0, jammed = 0;
  for (let i = 0; i < N * N; i++) {
    if (!cap[i] || !load[i]) continue;
    cong[i] = Math.max(0, Math.min(2, load[i] / cap[i] - 1));
    jamWeighted += cong[i] * load[i];
    if (cong[i] > 0.3) jammed++;
  }
  a.trafficLoad = load; a.trafficCap = cap; a.trafficCong = cong;
  a.trips = Math.round(trips);
  a.jam = load.reduce((n, v) => n + v, 0) ? jamWeighted / load.reduce((n, v) => n + v, 0) : 0;
  a.jammedRoads = jammed;
  // living on a jammed street is no fun
  s.tiles.forEach((t, i) => {
    if (t.b?.id !== "house") return;
    const x = i % N, y = Math.floor(i / N);
    for (const [dx, dy] of near4) { const k = idx(x + dx, y + dy); if (inMap(x + dx, y + dy) && cong[k] > 0.5) { a.local[i] -= 4; break; } }
  });
}

// ---------- production chains ----------
/** Road networks: each road tile gets the number of the network it belongs to. */
export function roadNets(s) {
  const net = new Int32Array(N * N).fill(-1);
  let n = 0;
  for (let i = 0; i < N * N; i++) {
    if (net[i] >= 0 || !isRoad(s.tiles[i])) continue;
    const stack = [i]; net[i] = n;
    while (stack.length) {
      const j = stack.pop(), x = j % N, y = Math.floor(j / N);
      for (const [dx, dy] of near4) {
        const xx = x + dx, yy = y + dy;
        if (!inMap(xx, yy)) continue;
        const k = idx(xx, yy);
        if (net[k] < 0 && isRoad(s.tiles[k])) { net[k] = n; stack.push(k); }
      }
    }
    n++;
  }
  return net;
}
/** The road networks a building touches. */
function netsOf(net, i) {
  const out = new Set(), x = i % N, y = Math.floor(i / N);
  for (const [dx, dy] of near4) if (inMap(x + dx, y + dy) && net[idx(x + dx, y + dy)] >= 0) out.add(net[idx(x + dx, y + dy)]);
  return out;
}
/**
 * Which producers feed which factory, by road. Each producer sends its goods to one factory of its
 * chain (the first that still has room). Returns the links (for the trucks) and per factory how full it runs.
 */
export function chainLinks(s, net = roadNets(s)) {
  const links = [], at = new Map();
  // one pass over the map for every chain (it was one pass per chain)
  const ends = new Map(CHAINS.map((c) => [c, { factories: [], producers: [] }]));
  const byTo = new Map(), byFrom = new Map();
  for (const c of CHAINS) { if (!byTo.has(c.to)) byTo.set(c.to, []); byTo.get(c.to).push(c); if (!byFrom.has(c.from)) byFrom.set(c.from, []); byFrom.get(c.from).push(c); }
  s.tiles.forEach((t, i) => {
    if (!t.b || t.b.build > 0 || t.b.ruin) return;
    const to = byTo.get(t.b.id), from = byFrom.get(t.b.id);
    if (!to && !from) return;
    const nets = netsOf(net, i);
    if (to) for (const c of to) ends.get(c).factories.push({ i, nets, got: 0 });
    if (from) for (const c of from) if (c.to !== t.b.id) ends.get(c).producers.push({ i, nets });
  });
  for (const c of CHAINS) {
    const { factories, producers } = ends.get(c), need = s.tech?.logistics ? Math.ceil(c.need * 0.7) : c.need;
    for (const p of producers) {
      const f = factories.find((f) => f.got < need && [...p.nets].some((n) => f.nets.has(n)));
      if (f) { f.got++; links.push({ from: p.i, to: f.i, chain: c.id, cargo: c.cargo }); }
    }
    for (const f of factories) at.set(f.i, { chain: c, got: f.got, need, fill: Math.min(1, f.got / need) });
  }
  return { links, at };
}
function chainsInto(s, a) {
  const { links, at } = chainLinks(s);
  a.chainLinks = links; a.chainAt = at;
  // materials made this hour
  let made = 0;
  s.tiles.forEach((t, i) => {
    if (!t.b?.works && t.b?.works !== undefined) return;
    if (t.b?.id === "quarry" && !(t.b.build > 0)) made += MAT.quarry * condFactor(t.b);
    if (t.b?.id === "blockfactory" && !(t.b.build > 0)) made += MAT.block * (at.get(i)?.fill || 0) * condFactor(t.b);
  });
  a.matMade = made * (0.3 + 0.7 * (a.staffing ?? 1));
}

// ---------- dams, lakes and groundwater ----------
/** Behind every finished dam (upstream, to the west) the empty wadi becomes a lake; without a dam it dries back. */
export function updateLake(s) {
  const want = new Set();
  s.tiles.forEach((t, i) => {
    if (t.b?.id !== "dam" || t.b.build > 0) return;
    const x = i % N, y = Math.floor(i / N);
    for (let xx = x - 4; xx < x; xx++) for (let yy = y - 2; yy <= y + 2; yy++) {
      if (!inMap(xx, yy)) continue;
      const u = s.tiles[idx(xx, yy)];
      if ((u.t === "wadi" || u.t === "lake") && !u.b) want.add(idx(xx, yy));
    }
  });
  let changed = false;
  s.tiles.forEach((t, i) => {
    if (want.has(i) && t.t !== "lake") { t.t = "lake"; changed = true; }
    else if (!want.has(i) && t.t === "lake") { t.t = "wadi"; changed = true; }
  });
  return changed;
}
/** Fill a tile of wadi with earth: safe from floods, but no longer fertile. */
export function fillWadi(s, x, y) {
  if (!inMap(x, y) || !owns(s, x, y)) return "الأرض هذي مو لك";
  const t = s.tiles[idx(x, y)];
  if (t.t !== "wadi") return "الردم على أرض الوادي بس";
  if (t.b) return "شيل اللي عليها أول";
  if (s.money < FILL_COST) return "ما يكفي المال";
  changeMoney(s, -FILL_COST, "fill"); t.t = "sand";
  return "";
}
/** One hour of groundwater: pumping by wells, tanks and pivots; rain, lakes and spring refill it. */
function stepGround(s, a, raining, msgs) {
  const before = s.aquifer ?? GROUND.start;
  const share = a.waterSupply ? Math.min(1, a.groundSupply / a.waterSupply) : 0;
  const pumped = Math.min(a.waterUse, a.waterSupply) * share;
  const lakes = (s.lake || 0) > 10 ? a.count.dam : 0;
  // every finished dam soaks some water into the ground, more with its lake full; a nearly dry aquifer is
  // pumped less (there is little left to draw), so a town that adds dams or desalination can climb back
  const dams = s.tiles.reduce((n, t) => n + (t.b?.id === "dam" && !(t.b.build > 0) ? 1 : 0), 0);
  const thin = before < 10 ? 0.5 : 1;
  const delta = -pumped * GROUND.pump * thin * (s.terrain === "plain" ? 0.6 : 1) - a.count.pivot * GROUND.pivot * thin + GROUND.base + (raining ? GROUND.rain : 0) + lakes * GROUND.lake + dams * GROUND.dam + (seasonOf(s.day).id === "spring" ? GROUND.spring : 0) + (s.tech.recharge ? GROUND.base * 1.5 + (raining ? GROUND.rain * 0.5 : 0) : 0);
  s.aquiferRate = delta; // shown on the water sheet (how fast it rises or falls)
  s.aquifer = Math.max(0, Math.min(100, before + delta));
  if (before >= GROUND.low && s.aquifer < GROUND.low) msgs.push({ kind: "event", title: "الماء الجوفي", text: `الآبار بدت تنشف: الماء الجوفي نزل لـ${Math.round(s.aquifer)}٪، والآبار تعطي أقل. ابنِ سد يجمع المطر أو خفف الضخ.` });
  if (before >= 15 && s.aquifer < 15) msgs.push({ kind: "event", title: "الماء الجوفي", text: "الماء الجوفي قرب يخلص! الآبار والخزانات صارت تعطي ثلث ماها. تحتاج سدود أو تحلية." });
  if (before < GROUND.low && s.aquifer >= GROUND.low + 5 && !s.aqBack) { s.aqBack = true; msgs.push({ kind: "goal", text: "الماء الجوفي رجع يرتفع، والآبار رجعت تعطي كامل." }); }
  if (s.aquifer < GROUND.low) s.aqBack = false;
}

// ---------- the year's weather ----------
/** How green spring is: from the rain of the autumn and winter before it (0.3 dry … 1 a good year). */
export const springGreen = (s) => clamp(0.3 + (s.wet ?? 24) / (34 * SEASON_DAYS / 3), 0.3, 1); // rain hours in autumn and winter, by how long they are
/** Decisions that suit a season come up more in it. */
const SEASON_DECISIONS = { fire: { summer: 2, winter: 1.3, spring: 0.7, autumn: 0.7 }, powercut: { summer: 2, winter: 1.3, spring: 0.6, autumn: 0.6 }, thirst: { summer: 1.6, winter: 0.6 }, fever: { winter: 1.6, summer: 0.7 }, dusty: { spring: 1.5, summer: 1.5, winter: 0.3 } };

// ---------- prayers ----------
/** The prayer whose time it is this town hour, or null. */
export function prayerNow(s) {
  const D = seasonOf(s.day).daylight * HOURS, h = hourOf(s.day);
  return PRAYERS.find((p) => p.at(D) === h) || null;
}

// ---------- the town's quarters ----------
/** Which quarter (0–8) a tile is in. */
// (the thirds of the town's own land in the middle; land bought further out belongs to the quarter beside it)
const third = (v) => clamp(Math.floor((v - O) / ((E - O) / 3)), 0, 2);
export const districtOf = (i) => third(Math.floor(i / N)) * 3 + third(i % N);
export const districtName = (s, d) => s.districts?.[d] || DISTRICT_NAMES[d];
/** Each lived-in quarter: homes, people, happiness and what is missing there. */
export function districtStats(s, a = analyze(s)) {
  const out = DISTRICT_NAMES.map((n, d) => ({ d, name: districtName(s, d), homes: 0, pop: 0, happy: 0, dry: 0, dark: 0, noRoad: 0 }));
  s.tiles.forEach((t, i) => {
    if (t.b?.id !== "house") return;
    const o = out[districtOf(i)];
    o.homes++; o.pop += t.b.res || 0;
    o.happy += Math.max(0, Math.min(100, s.happy + (t.b.local || 0) * 0.6));
    if (t.b.works === false) o.noRoad++;
    else if (!a.watered[i]) o.dry++;
    if (a.grid && t.b.lvl >= 3 && !a.powered[i]) o.dark++;
  });
  for (const o of out) o.happy = o.homes ? Math.round(o.happy / o.homes) : 0;
  return out.filter((o) => o.homes);
}

// ---------- elections ----------
/** The share of the vote the mayor would get today (0–1). */
export function voteShare(s) {
  const r = s.record || {};
  const v = 0.25 + ((s.trust ?? 60) / 100) * 0.35 + ((s.happy - 40) / 100) * 0.6 + (r.kept || 0) * 0.02 - (r.broken || 0) * 0.04 - (s.broke ? 0.15 : s.money < 0 ? 0.05 : 0);
  return Math.max(0.05, Math.min(0.95, v));
}
/** Hours until the next election (the end of the year). */
/**
 * The province's yearly fee, by the time the town spent at each stage this year (a town that became a
 * city last week pays a week's city fee); the hours still to come are counted at today's stage.
 */
export function provinceFee(s) {
  const fh = s.feeHours || {}, counted = Object.values(fh).reduce((n, v) => n + v, 0);
  const base = Object.entries(fh).reduce((n, [e, h]) => n + (PROVINCE_FEES[e] ?? 0) * h / YEAR_HOURS, 0) + (PROVINCE_FEES[s.era] ?? 0) * Math.max(0, YEAR_HOURS - counted) / YEAR_HOURS;
  return Math.round(base * (s.feeX || 1));
}
export const hoursToElection = (s) => YEAR_HOURS - ((s.day - 1) % YEAR_HOURS);

// ---------- moving a building ----------
/** Movers' fee: a tenth of the building's price. Level, residents and condition move with it. */
export const moveCost = (b) => (b ? Math.max(5, Math.round(B[b.id].cost * 0.1)) : 0);
/** Why this building cannot move to (tx, ty), or "". */
/**
 * «وقت الهجوم» (the owner, 13 Dec 2026): while an enemy is in the town choosing targets, or his strikes fly to it, its
 * military buildings stay where they are (the war server says until when; js/ui-war.js sets it).
 */
export const WAR_LOCK = { until: 0 };
export const UNDER_ATTACK = "مدينتك تحت الهجوم: المباني العسكرية ما تنشال ولا تنقل الحين";
/** The reason this building can't be moved, stored or torn down now ("" when it can). */
export const warLocked = (b) => (b && B[b.id]?.cat === "mil" && Date.now() < WAR_LOCK.until ? UNDER_ATTACK : "");
export function moveBlocker(s, fx, fy, tx, ty) {
  const from = inMap(fx, fy) && s.tiles[idx(fx, fy)].b;
  if (!from) return "ما فيه مبنى هنا";
  if (warLocked(from)) return UNDER_ATTACK;
  if (from.id === "milhq" && from.wd > 0 && !from.flat) return "القيادة مضروبة: صلّحها أول، ما تنقل وهي مضروبة";
  if (ROAD_IDS.includes(from.id)) return "الطرق ما تنقل: أزلها وارسمها من جديد";
  if (from.span || from.id === "decopart") return "الزينة الكبيرة ما تنقل: أزلها وابنها من جديد";
  if (from.build > 0) return "تحت الإنشاء: انتظر لين يخلص";
  if (from.wd > 0) return "فيه ضرر عسكري: أصلحه قبل تنقله";
  if (!inMap(tx, ty)) return "خارج الأرض";
  if (!owns(s, tx, ty)) return "الأرض هذي مو لك";
  const t = s.tiles[idx(tx, ty)];
  if (t.b) return "المكان مشغول";
  if (t.t === "lake") return "هذي بحيرة السد";
  if (B[from.id].onWadi && t.t !== "wadi") return "السد ينبني على الوادي بس";
  if (B[from.id].onRock && t.t !== "rock") return "الكسارة تنبني على الصخور";
  if (s.money < moveCost(from) + (t.t === "rock" && !B[from.id].onRock ? ROCK_CLEAR : 0)) return "ما يكفي المال";
  return "";
}
/** Move a building to an empty tile you own. Returns why not, or "". */
/**
 * Can this building stand on (x, y) in the layout editor? The same ground rules as building, but
 * moving costs nothing there (and rocks must be cleared first).
 */
export function layoutBlocker(s, x, y, b) {
  if (b?.span > 1) { // a big building (the state's 2×2 and 3×3): every tile of it (the owner, 8 Dec 2026)
    for (let dy = 0; dy < b.span; dy++) for (let dx = 0; dx < b.span; dx++) {
      const why = layoutBlocker(s, x + dx, y + dy, { id: b.id });
      if (why) return why;
    }
    return "";
  }
  if (!inMap(x, y)) return "خارج الأرض";
  if (!owns(s, x, y)) return "الأرض هذي مو لك";
  const t = s.tiles[idx(x, y)];
  if (t.b) return "المكان مشغول";
  if (t.t === "lake") return "هذي بحيرة السد";
  if (B[b.id].onWadi && t.t !== "wadi") return "السد ينبني على الوادي بس";
  if (B[b.id].onRock && t.t !== "rock") return "الكسارة تنبني على الصخور";
  if (t.t === "rock" && !B[b.id].onRock) return "فيه صخر: أزله أول";
  return "";
}
export function moveBuilding(s, fx, fy, tx, ty) {
  const why = moveBlocker(s, fx, fy, tx, ty);
  if (why) return why;
  const src = s.tiles[idx(fx, fy)], dst = s.tiles[idx(tx, ty)];
  changeMoney(s, -moveCost(src.b), "move", levelName(src.b));
  if (dst.t === "rock" && !B[src.b.id].onRock) changeMoney(s, -ROCK_CLEAR, "rock");
  if (dst.t === "rock" && !B[src.b.id].onRock) dst.t = "sand";
  dst.b = src.b; src.b = null;
  return "";
}

/** Remove a building (a third of its price comes back) or clear a rock. */
export const removalRefund = (b) => Math.floor((B[b.id].cost * (b.n || 1) + (B[b.monument]?.cost || 0)) / 3);
export function demolish(s, x, y) {
  const t = s.tiles[idx(x, y)];
  if (!owns(s, x, y)) return "الأرض هذي مو لك";
  if (t.b?.id === "decopart" && s.tiles[t.b.of]?.b?.span) return demolish(s, t.b.of % N, Math.floor(t.b.of / N)); // a piece of a big decoration: the whole of it
  if (t.b?.id === "decopart") { t.b = null; return ""; }
  if (t.b?.flat) return "هذا ركام: شيله أول من «🧹 شيل الركام»";
  // a struck HQ is repaired (paid), never torn down or moved to shed its damage (the owner, 12 Dec 2026); its rubble is cleared as usual
  if (t.b?.id === "milhq" && t.b.wd > 0 && !t.b.flat) return "القيادة مضروبة: صلّحها أول، ما تنهد وهي مضروبة";
  if (warLocked(t.b)) return UNDER_ATTACK;
  if (t.b?.span) dropParts(s, idx(x, y));
  if (t.b) {
    changeMoney(s, removalRefund(t.b), "remove", levelName(t.b));
    s.pop = Math.max(0, s.pop - (t.b.res || 0));
    t.b = null;
    return "";
  }
  if (t.t === "rock") {
    if (s.money < ROCK_CLEAR) return "ما يكفي المال";
    changeMoney(s, -ROCK_CLEAR, "rock"); t.t = "sand"; return "";
  }
  return "ما فيه شي هنا";
}

/** A building flattened in a war, its rubble cleared: the land is left empty (nothing is paid back). */
export function raze(s, x, y) {
  const i = idx(x, y), t = s.tiles[i];
  if (!t?.b) return;
  if (t.b.span) dropParts(s, i);
  s.pop = Math.max(0, s.pop - (t.b.res || 0));
  t.b = null;
}

// ---------- wear, repairs and insurance ----------

/** Buildings that wear out (roads and tents do not; tents are mended by their families). */
const wears = (b) => b && !ROAD_IDS.includes(b.id) && b.id !== "parking" && b.id !== "decopart" && !(b.id === "house" && b.lvl === 0) && !(b.build > 0);
/** A worn building (below the WEAK line) works at 60%. */
export const condFactor = (b) => ((b?.cond ?? 100) < UPKEEP_RULES.weak ? 0.6 : 1) * warWorks(b?.wd);
/** War damage (world of al-Jouf, kept apart from wear in b.wd, 0 … 100) slows a building; from 85 it stands idle. */
export const warWorks = (wd) => (!wd ? 1 : wd >= 85 ? 0 : 1 - wd * 0.007);
/** What it costs to bring a building back to new. */
export const repairCost = (b) => (wears(b) ? Math.round(B[b.id].cost * UPKEEP_RULES.repair * (100 - (b.cond ?? 100)) / 100) : 0);
export function repair(s, x, y) {
  const b = s.tiles[idx(x, y)].b, cost = repairCost(b);
  if (!cost) return "ما يحتاج ترميم";
  if (s.money < cost) return "ما يكفي المال";
  changeMoney(s, -cost, "repair", levelName(b)); b.cond = 100; b.ruin = 0;
  return "";
}
/** Repair everything that needs it (worst first) while the money lasts. Returns how many and the cost. */
export function repairAll(s) {
  const list = s.tiles.filter((t) => repairCost(t.b) > 0).sort((p, q) => (p.b.cond ?? 100) - (q.b.cond ?? 100));
  let n = 0, spent = 0;
  for (const t of list) { const c = repairCost(t.b); if (s.money < c) break; s.money -= c; spent += c; t.b.cond = 100; t.b.ruin = 0; n++; }
  recordMoney(s, -spent, "repair", s.away ? "ترميمات نائب العمدة" : "ترميم مجموعة مبانٍ");
  return { n, spent };
}
/** A building is lost (fire, flood, collapse): insurance pays part of it back. Returns the refund. */
/** Clear the other tiles of a big decoration. */
/** Lay the other tiles of a big building standing on tile at. */
export function placeParts(s, at) {
  const b = s.tiles[at]?.b, x = at % N, y = Math.floor(at / N);
  if (!b?.span) return;
  for (let dy = 0; dy < b.span; dy++) for (let dx = 0; dx < b.span; dx++) if ((dx || dy) && inMap(x + dx, y + dy)) s.tiles[idx(x + dx, y + dy)].b = { id: "decopart", of: at, cond: 100 };
}
export function dropParts(s, at) { for (const t of s.tiles) if (t.b?.id === "decopart" && t.b.of === at) t.b = null; }
export function lose(s, t) {
  if (t.b?.span) dropParts(s, s.tiles.indexOf(t));
  const refund = s.insured && t.b ? Math.round(B[t.b.id].cost * UPKEEP_RULES.insurePays) : 0;
  changeMoney(s, refund, "insurance", t.b ? levelName(t.b) : "");
  t.b = null;
  return refund;
}

// ---------- analysis: what the town looks like right now ----------

const near4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const isRoad = (t) => t && t.b && ROAD_IDS.includes(t.b.id);

export function onRoad(s, x, y) {
  const n = s.tiles[idx(x, y)]?.b?.span || 1; // a big building (2×2, 3×3): a road along any of its sides
  if (n === 1) return near4.some(([dx, dy]) => inMap(x + dx, y + dy) && isRoad(s.tiles[idx(x + dx, y + dy)]));
  for (let k = 0; k < n; k++) for (const [ax, ay] of [[x + k, y - 1], [x + k, y + n], [x - 1, y + k], [x + n, y + k]]) if (inMap(ax, ay) && isRoad(s.tiles[idx(ax, ay)])) return true;
  return false;
}

/** Needs a road to work: homes, shops and services. Farms and utilities work on their own. */
export const needsRoad = (def) => ["home", "shop", "serv"].includes(def.cat) || def.jobs && def.cat !== "farm";
/**
 * Why a building stands idle, in the player's words ("" when it works). A service also closes when the council
 * is broke or its staff strike: then the road is not the reason, and saying so sent players looking for a road they had.
 */
export function idleWhy(s, x, y) {
  const b = s.tiles[idx(x, y)]?.b, def = b && B[b.id];
  if (!b || b.works !== false) return "";
  if (b.build > 0) return "تحت الإنشاء";
  if (b.ruin > 0) return "خربان: رمّمه عشان يرجع يشتغل";
  if ((isCivicProject(b.id) || b.id === "skyline" && b.lvl > 0) && warWorks(b.wd) === 0) return "فيه ضرر عسكري: أصلحه عشان يرجع يشتغل";
  if (needsRoad(def) && !onRoad(s, x, y)) return "يحتاج طريق لاصق فيه من جنب (مو بالزاوية)";
  if (def.cat === "serv" && s.broke) return "مقفل لأن البلدية مفلسة: الموظفين ما استلموا رواتبهم. رجّع الميزانية فوق الصفر ويفتح";
  if (def.cat === "serv" && s.events.some((e) => e.strike)) return "مقفل لأن الموظفين مضربين: ينفتح إذا خلص الإضراب";
  return "";
}

// Events come from the EVENTS list, or are boosts made by a decision (they carry their own numbers).
const eventDef = (e) => (e.id === "boost" ? e : EVENTS.find((x) => x.id === e.id) || {});
export function activeEvent(s, key) {
  let m = 1;
  for (const e of s.events) { const d = eventDef(e); if (typeof d[key] === "number" && key !== "happy") m *= d[key]; }
  return m;
}
const eventHappy = (s) => s.events.reduce((a, e) => a + (eventDef(e).happy || 0), 0);

/** The sovereign buildings of a state that stand ready and undamaged: { id: level 1 … } (0 = none). */
export function sovLevels(s) {
  const out = {};
  if (!s.world || !s.state) return out;
  for (const t of s.tiles) if (t.b && SOV[t.b.id] && !(t.b.build > 0) && !(t.b.wd >= 85) && !t.b.flat) out[t.b.id] = (t.b.lvl || 0) + 1;
  return out;
}
/** Every tile within `r` steps (up, down, left, right) of x,y on the map: fn(index). */
function diamond(x, y, r, fn) {
  for (let yy = Math.max(0, y - r), y1 = Math.min(N - 1, y + r); yy <= y1; yy++) {
    const w = r - Math.abs(yy - y), row = yy * N;
    for (let xx = Math.max(0, x - w), x1 = Math.min(N - 1, x + w); xx <= x1; xx++) fn(row + xx);
  }
}
// The services a tile gets (mosque, school, health, safety…) as bits; one shared Set per mix, so analyze makes
// no Set per tile (it made 10,000 every hour and froze big towns on phones).
const SVC_BITS = new Map(), SVC_SETS = new Map();
const svcBit = (name) => { if (!SVC_BITS.has(name)) SVC_BITS.set(name, 1 << SVC_BITS.size); return SVC_BITS.get(name); };
const svcSet = (mask) => {
  let set = SVC_SETS.get(mask);
  if (!set) { set = new Set([...SVC_BITS].filter(([, b]) => mask & b).map(([n]) => n)); SVC_SETS.set(mask, set); }
  return set;
};
export function analyze(s) {
  const courtCut = s.world && s.state ? (() => { const l = sovLevels(s).court; return l ? SOV.court.police[l - 1] : 0; })() : 0; // المحكمة العليا: the police cost less
  const a = {
    count: Object.fromEntries(Object.keys(B).map((k) => [k, 0])), levels: B.house.levels.map(() => 0),
    waterSupply: 0, waterUse: 0, powerSupply: 0, powerUse: 0, cap: 0, capWar: 0, jobs: 0, income: 0, farmIncome: 0,
    upkeep: 0, idleUp: {}, costs: { military: 0, services: 0, utilities: 0, business: 0, sites: 0, staff: 0, cleaning: 0, waterNet: 0, roads: 0, loan: 0, insurance: 0, health: 0, theft: 0 },
    value: 0, repairBill: 0, homes: 0, connectedHomes: 0, local: new Float32Array(N * N), decor: new Float32Array(N * N), pollution: new Float32Array(N * N)
  };
  const svc = new Uint16Array(N * N); // the services that reach each tile, one bit each (a.services below)
  const concrete = s.tech.concrete ? 1.25 : 1;
  const palms = [];
  const strike = s.events.some((e) => e.strike); // the council's staff are on strike
  // Water and power only reach so far from their source (a well's pipes, a generator's wires).
  a.watered = new Uint8Array(N * N); a.powered = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const b = s.tiles[idx(x, y)].b, def = b && B[b.id];
    if (!def?.reach || b.build > 0 || b.ruin) continue;
    if (isCivicProject(b.id) && !civicOperating(s, x, y, b)) continue;
    const mark = def.water > 0 ? a.watered : def.power > 0 && warWorks(b.wd) > 0 ? a.powered : null;
    if (!mark) continue;
    diamond(x, y, def.reach, (i) => { mark[i] = 1; });
  }
  // Power poles carry the wires further: a pole near a source (or near a live pole) is live and lights its own reach.
  const net = powerNet(s);
  for (const i of net.live) {
    const x = i % N, y = Math.floor(i / N), r = B[s.tiles[i].b.id].reach || B.pole.reach;
    diamond(x, y, r, (i) => { a.powered[i] = 1; });
  }
  a.poles = net;
  a.dryHomes = 0; a.darkHomes = 0;
  a.aquifer = s.aquifer ?? GROUND.start;
  a.groundFactor = a.aquifer >= GROUND.low ? 1 : 0.35 + 0.65 * (a.aquifer / GROUND.low);
  a.groundSupply = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const t = s.tiles[idx(x, y)];
    if (!t.b) continue;
    const def = B[t.b.id];
    a.count[t.b.id]++;
    if (t.b.build > 0) { t.b.works = false; a.costs.sites += Math.round((def.upkeep || 0) / 4); continue; } // still being built
    // A bankrupt council cannot pay the people who run its services: they close.
    const civic = isCivicProject(t.b.id) || t.b.id === "skyline" && t.b.lvl > 0;
    const works = civic ? civicOperating(s, x, y, t.b)
      : (!needsRoad(def) || onRoad(s, x, y)) && !((s.broke || strike) && def.cat === "serv") && !(t.b.ruin > 0);
    const f = civic && !works ? 0 : condFactor(t.b);
    const up = bizLevel(t.b);
    const many = t.b.n || 1; // small decorations: several on one tile
    a.value += many * def.cost * (1 + (t.b.lvl && BIZ_LEVELS[t.b.id] ? BIZ_UP.slice(1, t.b.lvl + 1).reduce((n, u, i) => n + upCostX(t.b.id, i + 1), 0) : 0));
    a.repairBill += repairCost(t.b);
    t.b.works = works;
    const here = idx(x, y);
    // only places the pipes and wires reach draw water and power
    const gw = t.b.id === "well" || t.b.id === "tank";
    if (gw) a.groundSupply += def.water * f * a.groundFactor;
    if (def.water > 0) a.waterSupply += def.water * f * (up.capacity || 1) * (gw ? a.groundFactor : 1); else if (def.water && works && a.watered[here]) a.waterUse -= def.water;
    if (def.power > 0) a.powerSupply += def.power * f * (up.capacity || 1); else if (def.power && works && a.powered[here]) a.powerUse -= def.power;
    // Upkeep follows the work done (the owner, 9 Dec 2026): a ruined building pays a quarter, and one that
    // hires people pays more the more of its jobs are filled (see a.idleUp below), so an emptied town is not bled dry.
    const bucket = def.cat === "util" ? "utilities" : def.cat === "shop" || def.cat === "farm" ? "business" : def.cat === "mil" ? "military" : "services";
    const bill = (def.upkeep || 0) * up.upkeep * many * (def.service === "safety" ? 1 - courtCut : 1) * (t.b.ruin > 0 ? 0.25 : 1);
    a.costs[bucket] += bill;
    if (def.jobs && bucket !== "utilities" && bucket !== "military") a.idleUp[bucket] = (a.idleUp[bucket] || 0) + bill;
    if (t.b.id === "house") {
      a.homes++;
      a.levels[t.b.lvl]++;
      if (works) {
        a.connectedHomes++;
        const room = def.levels[t.b.lvl].cap * concrete, held = Math.round(room * warWorks(t.b.wd));
        a.cap += held; // a house hit in a war holds fewer until repaired
        a.capWar += Math.round(room) - held; // the homes a war took (their people leave over hours: step)
      }
      if (a.watered[here]) a.waterUse += t.b.lvl; // bigger homes use more
      else if (works) a.dryHomes++;
      if (!a.powered[here] && works && t.b.lvl >= 3) a.darkHomes++;
    }
    if (works && def.jobs) a.jobs += Math.round(def.jobs * up.jobs);
    if (t.b.id === "palms") palms.push(t);
    // A monument in a roundabout cheers its quarter like the decoration it is, and costs its upkeep.
    const mon = t.b.monument && B[t.b.monument];
    if (mon) {
      a.costs.services += mon.upkeep || 0;
      diamond(x, y, mon.radius, (i) => { a.decor[i] += mon.happy; });
    }
    // Services and nuisances spread over their radius.
    if (works && def.radius && (def.happy || def.pollute)) {
      const rad = def.radius + (up.radius || 0), cheer = (def.happy || 0) * (up.happy || 1) * many;
      const deco = def.happy && def.cat === "deco" ? cheer * f : 0; // decorations: a share of their own (below), so they still count in a well-served quarter
      const local = def.happy && def.cat !== "deco" ? (s.money < 0 && def.cat === "serv" ? cheer / 2 : cheer) * f : 0;
      const dirt = def.pollute || 0, bit = def.service ? svcBit(def.service) : 0;
      diamond(x, y, rad, (i) => {
        if (deco) a.decor[i] += deco; else if (local) a.local[i] += local;
        if (dirt) a.pollution[i] += dirt;
        if (bit) svc[i] |= bit;
      });
    }
  }
  a.services = Array.from(svc, svcSet); // a Set per tile, shared between tiles that get the same services (read only)
  // Running the town, per hour: the council's own staff (more of them at each stage), cleaning and
  // rubbish for every resident, keeping the water network up, road repairs and street lights, loans.
  const c = a.costs;
  for (const k of Object.keys(a.idleUp)) a.idleUp[k] = c[k] ? a.idleUp[k] / c[k] : 0; // the share of each bill that hires people
  c.staff = ([3, 25, 90, 250, 600][Math.min(4, s.era)] + s.pop * 0.02) * (1 + (s.staffRaise || 0)); // one per stage (the fifth, حاضرة, was missing: its budget turned to NaN)
  c.cleaning = s.pop * 0.05;
  c.waterNet = a.waterUse * 0.04;
  c.roads = a.count.road * 0.05 + a.count.asphalt * 0.15;
  c.loan = s.events.reduce((n, e) => n + (e.repay || 0), 0) + (s.loans || []).reduce((n, l) => n + l.per, 0);
  c.insurance = s.insured ? a.value * UPKEEP_RULES.insure : 0;
  // Smoke and noise next to homes make people ill: the clinic's bill.
  for (let i = 0; i < N * N; i++) { const t = s.tiles[i]; if (t.b?.id === "house" && a.pollution[i] > 0) c.health += (t.b.res || 0) * Math.min(30, a.pollution[i]) * 0.004; }
  if (s.tech.zakat) for (const k of ["services", "utilities", "business", "staff"]) c[k] *= 0.85;
  if (s.tech.health) c.health *= 0.5;
  if (s.tech.egov) c.staff *= 0.8;
  // the state update (js/jouf.js): «صيانة ذكية» and البنك المركزي lower the running costs
  a.sov = sovLevels(s); a.jouf = joufMult(s);
  if (a.jouf.upkeep < 1) for (const k of ["services", "utilities", "business", "military"]) c[k] *= a.jouf.upkeep;
  if (a.sov.cbank) for (const k of Object.keys(c)) if (k !== "loan") c[k] *= 1 - SOV.cbank.fees[a.sov.cbank - 1];
  // «نقاهة بعد الحرب» (the owner, 9 Dec 2026): a town that lost a war pays half its buildings' upkeep for a day
  a.mending = mendingNow(s);
  if (a.mending) for (const k of ["services", "utilities", "business", "military"]) c[k] *= 0.5;
  a.upkeep = Object.values(c).reduce((n, v) => n + v, 0);
  a.peopleCost = c.staff + c.cleaning + c.waterNet; a.roadCost = c.roads; a.loan = c.loan;
  a.waterSupply *= activeEvent(s, "water");
  a.powerSupply *= activeEvent(s, "power");
  if (a.jouf.utility > 1) { a.powerSupply *= a.jouf.utility; a.waterSupply *= a.jouf.utility; } // «كفاءة الماء والكهرباء»
  if (seasonOf(s.day).id === "summer") { a.waterUse = Math.round(a.waterUse * 1.1); a.powerUse = Math.round(a.powerUse * 1.15); } // heat: more water, air conditioners
  if (s.tech.recycle) a.waterUse = Math.round(a.waterUse * 0.85);
  if (s.tech.efficiency) a.powerUse = Math.round(a.powerUse * 0.85);
  a.waterRatio = a.waterUse ? clamp(a.waterSupply / a.waterUse, 0, 1) : 1;
  // Until the town builds its first power source nothing runs on electricity (and nothing misses it).
  a.grid = a.powerSupply > 0;
  a.powerRatio = !a.grid ? 1 : a.powerUse ? clamp(a.powerSupply / a.powerUse, 0, 1) : 1;
  traffic(s, a);
  a.workers = Math.round(s.pop * WORKER_SHARE);
  a.employed = Math.min(a.workers, a.jobs);
  // stuck in traffic: some arrive late, and the work suffers
  a.staffing = (a.jobs ? a.employed / a.jobs : 0) * (1 - Math.min(0.25, a.jam * 0.2));
  a.unemployment = a.workers ? 1 - a.employed / a.workers : 0;
  // buildings with nobody at work cost less: 30% of their upkeep always, the rest as their jobs are filled
  for (const [k, share] of Object.entries(a.idleUp)) {
    const cut = c[k] * share * 0.7 * (1 - clamp(a.staffing, 0, 1));
    if (cut > 0) { c[k] -= cut; a.upkeep -= cut; }
  }

  // Money for one day.
  const shopMult = activeEvent(s, "shop") * (s.tech.smart ? 1.2 : 1) * (s.tech.marketing ? 1.15 : 1);
  // Locusts take 60% of the harvest, or 15% with pest control.
  let farmEvents = activeEvent(s, "farm");
  if (s.tech.pest && s.events.some((e) => e.id === "locust")) farmEvents = (farmEvents / 0.4) * 0.85;
  const farmMult = farmEvents * (s.tech.irrigation ? 1.3 : 1) * (s.tech.smart ? 1.2 : 1) * (s.tech.hydro ? 1.15 : 1);
  // Local shops can only sell what the residents spend (about 0.6 riyal a person an hour, more in
  // Ramadan and Eid); more shops than that share the same customers. Visitors' places (hotel, the
  // grand projects) and industry sell outside the town, so they are not capped.
  // A full dam lake: families go out to it (a kashta by the water).
  a.lakeTiles = 0;
  if ((s.lake || 0) > 10) {
    const near = new Uint8Array(N * N);
    s.tiles.forEach((t, i) => {
      if (t.t !== "lake") return;
      a.lakeTiles++;
      const x = i % N, y = Math.floor(i / N);
      for (let yy = y - 5; yy <= y + 5; yy++) for (let xx = x - 5; xx <= x + 5; xx++) if (inMap(xx, yy) && Math.abs(xx - x) + Math.abs(yy - y) <= 5) near[idx(xx, yy)] = 1;
    });
    for (let i = 0; i < N * N; i++) if (near[i]) a.local[i] += 6;
  }
  // Production chains and building materials.
  chainsInto(s, a);
  a.shopRaw = 0; a.visitorIncome = 0; a.industryIncome = 0;
  // Spring grazing: pens with green fayda within 4 tiles.
  a.grazing = new Set();
  if (seasonOf(s.day).id === "spring") for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (s.tiles[idx(x, y)].b?.id !== "pen") continue;
    let near = false;
    for (let yy = y - 4; yy <= y + 4 && !near; yy++) for (let xx = x - 4; xx <= x + 4 && !near; xx++) if (inMap(xx, yy) && Math.abs(xx - x) + Math.abs(yy - y) <= 4 && s.tiles[idx(xx, yy)].t === "fayda") near = true;
    if (near) a.grazing.add(idx(x, y));
  }
  // At prayer time the shops close their doors for a while.
  a.prayer = prayerNow(s);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const t = s.tiles[idx(x, y)];
    if (!t.b || !t.b.works) continue;
    const def = B[t.b.id];
    if (!def.income) continue;
    if (def.cat === "farm" && (t.b.id === "palms" || t.b.id === "veg" || t.b.id === "olive")) {
      const wadi = t.t === "wadi" ? 1.5 : s.terrain === "dunes" ? 0.7 : 1;
      a.farmIncome += def.income * bizLevel(t.b).income * wadi * farmMult * (0.4 + 0.6 * a.waterRatio) * (0.5 + 0.5 * a.staffing) * condFactor(t.b);
    } else {
      let inc = def.income * bizLevel(t.b).income * (0.3 + 0.7 * a.staffing) * (0.4 + 0.6 * a.powerRatio) * condFactor(t.b);
      const ch = a.chainAt.get(idx(x, y));
      if (ch) inc *= 0.3 + 1.7 * ch.fill;
      if (t.b.id === "mazayen") inc *= 1 + Math.min(1, a.count.pen * 0.05);
      if (t.b.id === "pen" && a.grazing?.has(idx(x, y))) inc *= 1 + 0.5 * springGreen(s); // a dry spring has little grass
      if (t.b.id === "pivot") inc *= a.groundFactor;
      if (def.cat === "shop" && a.parkingNear?.[idx(x, y)]) inc *= 1.1;
      if (def.visitors) a.visitorIncome += inc * shopMult * (s.tech.heritage ? 1.25 : 1);
      else if (def.cat === "shop") a.shopRaw += inc * shopMult;
      else a.industryIncome += inc;
    }
  }
  // Towns linked by road in the region: their people shop here and their traders buy here.
  a.neighbourPop = (s.neighbours || []).reduce((n, t) => n + (t.pop || 0), 0);
  a.shopDemand = (s.pop + a.neighbourPop * 0.15) * 0.6 * shopMult;
  // Traffic jams keep customers away from the shops.
  a.congestion = Math.min(0.4, a.jam * 0.3) * (a.sov.express ? 1 - SOV.express.jam[a.sov.express - 1] : 1); // قطار الجوف السريع
  a.shopIncome = Math.min(a.shopRaw, a.shopDemand) * (1 - a.congestion) * (a.prayer && a.prayer.id !== "fajr" ? 0.6 : 1);
  // Workshops and factories sell outside, but the traders who buy from a town of this size only take
  // so much: past that, extra output sells at about a third of the price.
  if ((s.materials || 0) >= MAT.cap) a.industryIncome += a.matMade * MAT.sell;
  a.industryRaw = a.industryIncome;
  a.exportDemand = 300 + s.pop * 0.9 + a.neighbourPop * 0.4;
  if (a.industryRaw > a.exportDemand) a.industryIncome = a.exportDemand + (a.industryRaw - a.exportDemand) * 0.35;
  // Dates, vegetables and olives: the traders who buy a town's crops take only so much (more with more
  // people and road-linked neighbours); past that a farm's crop sells at 40%. A few farms never feel it.
  a.farmRaw = a.farmIncome;
  a.farmDemand = 45 + s.pop * 0.6 + a.neighbourPop * 0.3;
  if (a.farmRaw > a.farmDemand) a.farmIncome = a.farmDemand + (a.farmRaw - a.farmDemand) * 0.4;
  // the alliance's trade line, the research, the council, and the express train (js/jouf.js)
  { const tr = a.jouf.trade + (a.sov.express ? SOV.express.shop[a.sov.express - 1] : 0); a.shopIncome *= tr; a.visitorIncome *= tr; a.industryIncome *= a.jouf.industry; }
  a.shopMoodLoss = s.world && Number.isFinite(s.war?.foodCoverage) ? a.shopIncome * localSalesLoss(s.happy) : 0;
  a.shopIncome -= a.shopMoodLoss;
  a.income = a.shopIncome + a.visitorIncome + a.industryIncome;
  // Thefts: in a big town, shops in quarters no police reaches lose part of their takings.
  if (s.pop >= 300) {
    let homes = 0, safe = 0;
    for (let i = 0; i < N * N; i++) if (s.tiles[i].b?.id === "house" && s.tiles[i].b.works) { homes++; if (a.services[i].has("safety")) safe++; }
    a.costs.theft = a.sov.court ? 0 : (homes ? a.shopIncome * 0.12 * (1 - safe / homes) : 0) * (s.tech.security ? 0.4 : 1); // المحكمة العليا: no thefts
    a.upkeep += a.costs.theft;
  }
  // Tax per person falls a little as the town grows, so big cities do not drown in money.
  a.tax = townTax(s);
  if (s.world) { // عالم الجوف: every kind of income a third lower (the owner, 8 Dec 2026: big towns filled their vault in 10–15 minutes); costs stay
    for (const k of ["shopIncome", "visitorIncome", "industryIncome", "farmIncome", "shopMoodLoss"]) a[k] *= WORLD_INCOME;
    a.income = a.shopIncome + a.visitorIncome + a.industryIncome;
  }
  a.net = Math.round(a.income + a.farmIncome + a.tax - a.upkeep);

  // How happy people are where they live.
  let sum = 0, weight = 0;
  const part = { cheer: 0, smoke: 0, dry: 0, dark: 0 };
  for (let i = 0; i < N * N; i++) {
    const t = s.tiles[i];
    if (!t.b || t.b.id !== "house" || !t.b.works) continue;
    const cheer = Math.min(40, a.local[i]) + Math.min(15, a.decor[i]); // services and parks up to 40, decorations up to 15 more
    const local = cheer - Math.min(30, a.pollution[i]) - (a.watered[i] ? 0 : 10) - (a.grid && t.b.lvl >= 3 && !a.powered[i] ? 6 : 0); // villas and towers live on electricity
    t.b.local = local;
    const w = Math.max(1, t.b.res || 1);
    sum += local * w; weight += w;
    part.cheer += cheer * w; part.smoke += Math.min(30, a.pollution[i]) * w;
    part.dry += (a.watered[i] ? 0 : 10) * w; part.dark += (a.grid && t.b.lvl >= 3 && !a.powered[i] ? 6 : 0) * w;
  }
  const local = weight ? sum / weight : 0;
  // Seasons: a green faydah in spring lifts spirits; summer heat makes homes thirstier.
  const season = seasonOf(s.day);
  a.season = season;
  a.fayda = 0;
  if (season.id === "spring") for (const t of s.tiles) if (t.t === "fayda" && !t.b) a.fayda++;
  a.faydaHappy = Math.min(8, a.fayda * 0.35) * springGreen(s);
  // How much people trust the mayor (from answering them in the news): ±12 at most (±8 until 9 Dec 2026)
  a.councilMood = Math.max(-12, Math.min(12, ((s.trust ?? 60) - 60) * 0.3));
  a.foodEffects = foodEffects(s.world ? s.war?.foodCoverage : 100);
  const foodPenalty = a.foodEffects.mood, foodBonus = s.world && [3, 4, 5, 6].includes(s.war?.foodBonus) ? s.war.foodBonus : 0;
  a.happyTarget = clamp(
    48 + a.faydaHappy + a.councilMood + local * 0.9 - (1 - a.waterRatio) * 35 - (1 - a.powerRatio) * 22 - a.unemployment * 30 - (s.tax - 10) * 1.6 + eventHappy(s) - foodPenalty + foodBonus - (s.money < 0 ? 12 : 0), 0, 100); // in debt: wages run late
  // the same sum, item by item, for the happiness sheet
  const k = weight ? 0.9 / weight : 0;
  a.happyParts = [
    { id: "base", label: "الأساس", v: 48 },
    { id: "near", label: "الخدمات والأماكن الحلوة قرب البيوت", v: part.cheer * k, fix: "ابنِ مساجد ومدارس وحدائق ومستوصفات قريبة من البيوت، وطوّرها عشان توصل أبعد" },
    { id: "smoke", label: "الدخان والإزعاج قرب البيوت", v: -part.smoke * k, fix: "انقل المولد والورش والمصانع بعيد عن البيوت، ووصّل الكهرب بعمدان" },
    { id: "dry", label: "بيوت ما يوصلها ماء", v: -part.dry * k, fix: "ابنِ بئر أو خزان قريب من البيوت اللي ما يوصلها ماء" },
    { id: "dark", label: "فلل وعماير بلا كهرباء", v: -part.dark * k, fix: "ابنِ مولد قريب منها" },
    { id: "water", label: "الماء ما يكفي البلد", v: -(1 - a.waterRatio) * 35, fix: "زد الآبار والخزانات" },
    { id: "power", label: "الكهرباء ما تكفي", v: -(1 - a.powerRatio) * 22, fix: "زد المولدات" },
    { id: "food", label: "نقص أكل السكان", v: -foodPenalty, fix: "زد الإنتاج أو اشترِ من سوق الجوف" },
    { id: "foodRequest", label: "توفّر طلب الأهالي من السوق", v: foodBonus },
    { id: "jobs", label: "البطالة", v: -a.unemployment * 30, fix: "افتح محلات ومزارع وورش" },
    { id: "tax", label: `الضريبة (${s.tax}٪)`, v: -(s.tax - 10) * 1.6, fix: "نزّل الضريبة من «الأرقام»" },
    { id: "fayda", label: "الفيضة خضرا بالربيع", v: a.faydaHappy },
    { id: "trust", label: "ثقتهم فيك (ردودك ووعودك)", v: a.councilMood, fix: "رد على النشرة ووفّ بوعودك" },
    ...s.events.filter((e) => eventDef(e).happy).map((e) => ({ id: "ev", label: e.name || eventDef(e).name || "حدث", v: eventDef(e).happy })),
    { id: "debt", label: "الميزانية بالسالب (رواتب متأخرة)", v: s.money < 0 ? -12 : 0, fix: "رجّع الميزانية فوق الصفر" }
  ];
  a.unconnected = a.homes - a.connectedHomes;
  return a;
}

// ---------- one day ----------

/** Can this house move up a level today? Returns the missing thing, or "". */
export function houseBlocker(s, a, x, y) {
  const t = s.tiles[idx(x, y)];
  const next = B.house.levels[t.b.lvl + 1];
  if (!next) return "أعلى مستوى";
  if (next.era === GREATER_CITY_STAGE && !s.world) return "أعلى مستوى";
  if (next.era && s.era < next.era) return `تحتاج الرافعية تصير ${ERAS[next.era].name}`;
  const n = next.needs || {};
  if (n.road && !t.b.works) return idleWhy(s, x, y) || "يحتاج طريق";
  const tile = idx(x, y);
  if (n.water && !a.watered[tile]) return "ما يوصله ماء: ابنِ بئر قريب منه (البئر يوصل لين ٥ مربعات)";
  if (n.water && a.waterRatio < 0.95) return "الماء ما يكفي البلد: زد الآبار";
  if (n.power && !a.powered[tile]) return "ما توصله الكهرباء: ابنِ مولد بعيد شوي عن البيوت، ووصّل الكهرب لهنا بعمدان";
  if (n.power && a.powerRatio < 0.95) return "الكهرباء ما تكفي: زد المولدات";
  const here = s.happy + (t.b.local || 0) * 0.6;
  if (n.happy && here < n.happy) return "يحتاج رضا أكثر (خدمات قريبة، حدائق، مساجد)";
  if (n.services && a.services[tile].size < n.services) return `يحتاج ${n.services} خدمات قريبة (مسجد، مدرسة، مستوصف، أمن)`;
  return "";
}

/** Building materials the next level needs. */
export function upgradeMats(b) {
  const civic = greaterCityUpgrade(b);
  if (civic && b.lvl === civic.from) return civic.mats || 0;
  return b?.id === "house" ? MAT.house[b.lvl + 1] || 0 : BIZ_LEVELS[b?.id] ? MAT.biz[b.lvl + 1] || 0 : MIL[b?.id] ? MAT.biz[b.lvl + 2] || 0 : 0;
}
/** Everything the next level costs now: money, plus whatever materials are short, bought from outside. */
export function upgradePrice(s, b) {
  const need = upgradeMats(b), short = Math.max(0, need - (s.materials || 0)), cost = b?.id === "fortdef" ? (MIL.fortdef[b.lvl + 1] ? fortPrice(s.era, b.lvl + 1) : 0) : upgradeCost(b);
  return { money: cost, mats: need, short, total: cost + short * MAT.price };
}
function payUpgrade(s, b) {
  const p = upgradePrice(s, b);
  if (s.money < p.total) return "ما يكفي المال";
  changeMoney(s, -p.money, "upgrade", levelName(b));
  changeMoney(s, -p.short * MAT.price, "materials");
  s.materials = Math.max(0, (s.materials || 0) - (p.mats - p.short));
  return "";
}
/** How much money the town can gather from its income (al-Jouf only; Infinity alone): the strongroom plus every vault. */
export function moneyCap(s) {
  if (!s.world) return Infinity;
  let cap = BASE_VAULT[Math.min(BASE_VAULT.length - 1, s.era)] ?? BASE_VAULT[0];
  for (const t of s.tiles) if (t.b?.id === "vault" && buildingReady(t.b)) cap += VAULT[t.b.lvl || 0]?.cap || 0;
  if (s.state) { const cb = s.tiles.find((t) => t.b?.id === "cbank" && buildingReady(t.b) && !(t.b.wd >= 85)); if (cb) cap += SOV.cbank.vault[Math.min(2, cb.b.lvl || 0)]; } // البنك المركزي
  return cap;
}
/** Hourly money into the town: up to the cap (money already above it stays; nothing is taken). */
function earn(s, amount, a) {
  if (amount <= 0 || !s.world) { s.money += amount; return 0; }
  const cap = a?.moneyCap ?? moneyCap(s), room = Math.max(0, cap - s.money), got = Math.min(amount, room);
  s.money += got;
  return amount - got; // what was lost to a full vault
}
/** What the next level of this house costs (0 at the top). */
export const upgradeCost = (b) => SOV[b?.id] ? sovCost(b.id, (b.lvl || 0) + 1)?.money || 0 : b && greaterCityUpgrade(b)?.from === b.lvl ? greaterCityUpgrade(b).cost : (b?.id === "house" ? B.house.levels[b.lvl + 1]?.cost || 0
  : b?.id === "vault" ? VAULT[b.lvl + 1]?.up || 0
  : MIL[b?.id] ? (MIL[b.id][b.lvl + 1] ? Math.round(B[b.id].cost * MIL_UP[b.lvl + 1].cost) : 0)
  : BIZ_LEVELS[b?.id] && BIZ_UP[b.lvl + 1] ? Math.round(B[b.id].cost * upCostX(b.id, b.lvl + 1)) : 0);
/** Can this building be upgraded at all (a house, a farm, a shop, a workshop, a military building with levels)? */
export const upgradable = (b) => !!SOV[b?.id] || b?.id === "house" || b?.id === "vault" || !!greaterCityUpgrade(b) || !!BIZ_LEVELS[b?.id] || (MIL[b?.id]?.length || 0) > 1;
/** Why this farm, shop or workshop cannot move up a level now, or "". */
export function bizBlocker(s, a, x, y) {
  const b = s.tiles[idx(x, y)]?.b;
  const civic = greaterCityUpgrade(b);
  if (civic && b.lvl >= civic.from) {
    if (b.lvl > civic.from || !s.world) return "أعلى مستوى";
    if (s.era < GREATER_CITY_STAGE) return BIZ_LEVELS[b.id] ? "أعلى مستوى" : "تحتاج الحاضرة الكبرى";
    if (b.build > 0) return "تحت الإنشاء";
    if (b.wd > 0) return "فيه ضرر عسكري: أصلحه أول";
    if (b.ruin || (b.cond ?? 100) < 40) return "رمّمه أول";
    if (b.id === "skyline") {
      const { central } = greaterCityProgress(s);
      if (central < B.vault.max) return `الخزائن المركزية الشغّالة: ${central} من ${B.vault.max}`;
      if (!onRoad(s, x, y)) return "يحتاج طريق لاصق فيه من جنب";
    }
    return "";
  }
  if (b && SOV[b.id]) {
    if ((b.lvl || 0) + 1 >= sovMax(b.id)) return "أعلى مستوى";
    if (!s.state) return "للدول بس";
    if (b.build > 0) return "تحت الإنشاء";
    if (b.wd > 0 || b.flat) return "فيه ضرر عسكري: أصلحه أول";
    if ((b.cond ?? 100) < 40) return "رمّمه أول";
    return "";
  }
  if (b?.id === "vault") {
    const next = VAULT[b.lvl + 1];
    if (!next) return "أعلى مستوى";
    if (b.build > 0) return "تحت الإنشاء";
    if (b.wd > 0) return "فيه ضرر عسكري: أصلحه أول";
    if ((b.cond ?? 100) < 40) return "رمّمه أول";
    if (s.era < next.era) return `يحتاج تصير ${ERAS[next.era].name}`;
    return "";
  }
  if (b && MIL[b.id]) {
    const next = MIL[b.id][b.lvl + 1];
    if (!next) return "أعلى مستوى";
    if (b.build > 0) return "تحت الإنشاء";
    if (b.wd > 0) return "فيه ضرر عسكري: أصلحه أول";
    if ((b.cond ?? 100) < 40) return "رمّمه أول";
    if (s.era < next.era) return `يحتاج تصير ${ERAS[next.era].name}`;
    return "";
  }
  if (!b || !BIZ_LEVELS[b.id]) return "ما يتطور";
  const next = BIZ_UP[b.lvl + 1];
  if (!next) return "أعلى مستوى";
  if (b.build > 0) return "تحت الإنشاء";
  if (b.ruin > 0 || (b.cond ?? 100) < 40) return "رمّمه أول";
  if (b.works === false) return `ما يشتغل: ${idleWhy(s, x, y) || "يحتاج طريق"}`;
  if (next.era && s.era < next.era) return `يحتاج تصير الرافعية ${ERAS[next.era].name}`;
  const here = idx(x, y), farm = B[b.id].cat === "farm" && b.id !== "workshop";
  if (next.era && farm && !a.watered[here]) return "ما يوصله ماء: ابنِ بئر قريب منه";
  if (next.era && !farm && !a.powered[here]) return "ما توصله الكهرباء: ابنِ مولد أو وصّل له عمدان كهرب";
  return "";
}
/** Why a building cannot be upgraded now (house or business), or "". */
export const upgradeBlocker = (s, a, x, y) => (s.tiles[idx(x, y)]?.b?.id === "house" ? houseBlocker(s, a, x, y) : bizBlocker(s, a, x, y));
/** Upgrade a farm, shop or workshop one level. Returns why not, or "". */
export function upgradeBiz(s, x, y, a = analyze(s)) {
  const b = s.tiles[idx(x, y)]?.b;
  const why = bizBlocker(s, a, x, y);
  if (why) return why;
  const paid = payUpgrade(s, b);
  if (paid) return paid;
  b.lvl++; b.cond = 100; b.upAt = s.day;
  return "";
}
/** What the next level changes, in numbers (income and costs an hour, jobs, cheer and reach, homes). */
export function upgradeEffect(s, b) {
  if (!b) return null;
  const def = B[b.id];
  if (b.id === "house") {
    const now = def.levels[b.lvl], next = def.levels[b.lvl + 1];
    if (!next) return null;
    const concrete = s.tech?.concrete ? 1.25 : 1;
    const capNow = Math.round(now.cap * concrete), capNext = Math.round(next.cap * concrete);
    return { house: true, capNow, capNext, taxGain: townTax(s, s.pop + capNext - capNow) - townTax(s) };
  }
  if (b.id === "vault") {
    const now = VAULT[b.lvl || 0], next = VAULT[(b.lvl || 0) + 1];
    if (!next) return null;
    return { vault: true, capNow: now.cap, capNext: next.cap, upkeepNow: (def.upkeep || 0) * now.upkeepX, upkeepNext: (def.upkeep || 0) * next.upkeepX };
  }
  if (MIL[b.id]) {
    if (!MIL[b.id][b.lvl + 1]) return null;
    return { mil: true, upkeepNow: (def.upkeep || 0) * MIL_UP[b.lvl].upkeep, upkeepNext: (def.upkeep || 0) * MIL_UP[b.lvl + 1].upkeep, now: MIL[b.id][b.lvl], next: MIL[b.id][b.lvl + 1] };
  }
  const civic = greaterCityUpgrade(b), nextCivic = civic && b.lvl === civic.from, sov = !!SOV[b.id];
  if (sov && (b.lvl || 0) + 1 >= sovMax(b.id)) return null;
  if (!sov && !nextCivic && (!BIZ_LEVELS[b.id] || !BIZ_UP[b.lvl + 1])) return null;
  const u0 = bizLevel(b), u1 = sov ? bizLevel({ id: b.id, lvl: (b.lvl || 0) + 1 }) : BIZ_UP[b.lvl + 1];
  const next = nextCivic ? bizLevel({ id: b.id, lvl: b.lvl + 1 }) : u1;
  if (nextCivic && civic.capacity) {
    const output = def.water || def.power || def.cap;
    return { utility: true, output, outputNext: Math.round(output * civic.capacity), upkeepNow: def.upkeep * u0.upkeep, upkeepNext: def.upkeep * next.upkeep };
  }
  return {
    incomeNow: baseBuildingIncome(s, def, u0.income), incomeNext: baseBuildingIncome(s, def, next.income),
    upkeepNow: (def.upkeep || 0) * u0.upkeep, upkeepNext: (def.upkeep || 0) * next.upkeep,
    jobsNow: Math.round((def.jobs || 0) * u0.jobs), jobsNext: Math.round((def.jobs || 0) * next.jobs),
    happyNow: (def.happy || 0) * (u0.happy || 1), happyNext: (def.happy || 0) * (next.happy || 1),
    // reach only matters for what cheers or bothers its neighbours
    radiusNow: def.radius && (def.happy || def.pollute) ? def.radius + (u0.radius || 0) : 0, radiusNext: def.radius && (def.happy || def.pollute) ? def.radius + (next.radius || 0) : 0
  };
}
/** Upgrade whatever is on this tile. */
export const upgradeAt = (s, x, y, a = analyze(s)) => (s.tiles[idx(x, y)]?.b?.id === "house" ? upgradeHouse(s, x, y, a) : upgradeBiz(s, x, y, a));
/** The name of a building at its level. */
export const levelName = (b) => SOV[b.id] ? SOV[b.id].levels[Math.min(SOV[b.id].levels.length - 1, b.lvl || 0)] : b.lvl > greaterCityUpgrade(b)?.from ? greaterCityUpgrade(b).name :
  (b.id === "house" ? B.house.levels[b.lvl].name : b.id === "vault" ? VAULT[b.lvl || 0]?.name || B.vault.name : MIL[b.id]?.length > 1 ? MIL[b.id][b.lvl]?.name || B[b.id].name : BIZ_LEVELS[b.id]?.[b.lvl] || B[b.id].name);

/** The mayor upgrades a house one level. Returns why not, or "". */
export function upgradeHouse(s, x, y, a = analyze(s)) {
  const b = s.tiles[idx(x, y)]?.b;
  if (b?.id !== "house") return "مو بيت";
  const why = houseBlocker(s, a, x, y);
  if (why) return why;
  const paid = payUpgrade(s, b);
  if (paid) return paid;
  b.lvl++; b.cond = 100; b.ruin = 0; b.upAt = s.day;
  s.houseTop = Math.max(s.houseTop || 0, b.lvl);
  return "";
}

/** The highest house level this town has reached (once reached it stays open, even if that house is gone). */
export function houseTop(s) {
  let top = s.houseTop || 0;
  for (const t of s.tiles) if (t.b?.id === "house" && t.b.lvl > top) top = t.b.lvl;
  s.houseTop = top;
  return top;
}
/** A house built straight at a level reached before: the tent, every upgrade up to it and their building materials. */
export function housePrice(s, lvl) {
  let money = priceOf(s, "house"), mats = 0;
  for (let k = 1; k <= lvl; k++) { money += B.house.levels[k].cost || 0; mats += MAT.house[k] || 0; }
  const short = Math.max(0, mats - (s.materials || 0));
  return { money, mats, short, total: money + short * MAT.price };
}
export function buildHouseAt(s, x, y, lvl) {
  if (!lvl) return build(s, x, y, "house");
  const era = B.house.levels[lvl]?.era;
  if (!B.house.levels[lvl] || (era === GREATER_CITY_STAGE && (!s.world || s.era < era))) return "تحتاج الحاضرة الكبرى";
  if (lvl > houseTop(s)) return "طوّر بيت لهالمستوى أول عشان ينفتح";
  const why = cantBuild(s, x, y, "house");
  if (why && why !== "ما يكفي المال") return why;
  const p = housePrice(s, lvl), rock = s.tiles[idx(x, y)].t === "rock" ? ROCK_CLEAR : 0;
  if (s.money < p.total + rock) return "ما يكفي المال";
  const base = build(s, x, y, "house");
  if (base) return base;
  changeMoney(s, -(p.total - priceOf(s, "house")), "upgrade", B.house.levels[lvl].name);
  s.materials = Math.max(0, (s.materials || 0) - p.mats);
  const b = s.tiles[idx(x, y)].b;
  b.lvl = lvl; b.upAt = s.day;
  return "";
}

/** What the bank will still lend: grows with what the town owns, less what is still owed. */
export function creditLimit(s, a = analyze(s)) {
  const owed = (s.loans || []).reduce((n, l) => n + l.per * l.left, 0);
  return Math.max(0, Math.round(3000 + a.value * 0.3 + s.pop * 15 - owed));
}
/** Why the bank says no to this loan, or "". */
export function loanBlocker(s, id, a = analyze(s)) {
  const o = LOANS.find((l) => l.id === id);
  if (!o) return "ما فيه قرض كذا";
  if (!a.count.bank) return "تحتاج تبني بنك";
  if (s.broke) return "البنك ما يقرض بلدية مفلسة";
  if ((s.loans || []).length >= 3) return "عندك ٣ قروض، سدد واحد أول";
  if (o.amount > creditLimit(s, a)) return "أكبر من اللي يقدر البنك يعطيك الحين";
  return "";
}
export const loanPer = (o) => Math.ceil((o.amount * (1 + o.rate)) / (o.days * 24));
export function takeLoan(s, id, a = analyze(s)) {
  const why = loanBlocker(s, id, a);
  if (why) return why;
  const o = LOANS.find((l) => l.id === id);
  s.loans ||= [];
  s.loans.push({ id: o.id, name: o.name, amount: o.amount, rate: o.rate, per: loanPer(o), left: o.days * 24, total: o.days * 24 });
  changeMoney(s, o.amount, "loan", o.name);
  return "";
}
/** Paying a loan off early: what is left of the amount, without the interest still to come. */
export const payoffCost = (l) => Math.ceil((l.amount * l.left) / l.total);
export function payLoan(s, i) {
  const l = s.loans?.[i];
  if (!l) return "ما فيه قرض";
  const cost = payoffCost(l);
  if (s.money < cost) return "ما يكفي المال";
  changeMoney(s, -cost, "payoff");
  s.loans.splice(i, 1);
  return "";
}

export function step(s, r = Math.random) {
  const a = analyze(s);
  // People move in when there is room and life is good, and leave when it is not.
  // Homes fill up when life is good (fully from 60% content), and empty when it is not.
  const pull = clamp((s.happy - 20) / 40, 0, 1.2) * (1 - a.unemployment * 0.8);
  const target = a.cap * clamp(pull, 0, 1);
  const before = s.pop;
  // People come quickly when there is room, but leave slowly: a bad day does not empty a town.
  const entering = target > s.pop;
  const migration = entering ? ((target - s.pop) * 0.12 + 1) * (1 - a.foodEffects.growth / 100) : (target - s.pop) * 0.03;
  s.pop = Math.max(0, Math.round(s.pop + migration));
  // more people than homes: they go at once, except those a war put out of their homes (the owner, 10 Dec 2026: «حاره ابو
  // النار» fell from 134,000 to about 800 in minutes as its houses were hit); a tenth of those leave each hour, the
  // rest wait in the town, and they are home again as soon as their houses are repaired
  if (s.pop > a.cap) {
    const waiting = Math.min(s.pop - a.cap, a.capWar || 0, Math.max(0, before - a.cap));
    s.pop = a.cap + Math.floor(waiting * 0.9);
  }
  // The developer's town (devtown.js) is for show (the owner, 11 Dec 2026: «سكاني ماينقصون ولا يزعلون لانه ديرتي جماليه
  // فقط»): every home always full, nobody leaves, nobody is unhappy, nothing wears.
  if (s.dev) s.pop = a.cap;
  s.displaced = Math.max(0, s.pop - a.cap);
  // Spread residents evenly over the connected houses (every house about equally full).
  const concrete = s.tech.concrete ? 1.25 : 1;
  const fill = a.cap ? s.pop / a.cap : 0;
  let left = s.pop;
  for (let i = 0; i < N * N; i++) {
    const t = s.tiles[i];
    if (t.b?.id !== "house") continue;
    const cap = t.b.works ? Math.round(B.house.levels[t.b.lvl].cap * concrete) : 0;
    t.b.res = Math.min(cap, left, Math.round(cap * fill));
    left -= t.b.res;
  }
  for (let i = 0; i < N * N && left > 0; i++) {
    const t = s.tiles[i];
    if (t.b?.id !== "house" || !t.b.works) continue;
    const room = Math.round(B.house.levels[t.b.lvl].cap * concrete) - t.b.res;
    const add = Math.min(room, left);
    t.b.res += add; left -= add;
  }
  // Houses do not change by themselves: the mayor upgrades them (upgradeHouse); only neglect brings one down.
  // Building sites move on; a finished grand project is news.
  const done = [];
  for (const t of s.tiles) if (t.b?.build > 0 && --t.b.build <= 0) { delete t.b.build; done.push(B[t.b.id].name); }
  // Wear: every building loses a little every hour; mud houses faster. At zero it falls down.
  const fell = [];
  if (!a.mending && !s.dev) s.tiles.forEach((t, i) => { // no wear while the town mends after a lost war
    if (!wears(t.b)) return;
    const rate = t.b.id === "house" && t.b.lvl === 1 ? UPKEEP_RULES.mudDecay : B[t.b.id].cat === "deco" ? UPKEEP_RULES.decay / 2 : UPKEEP_RULES.decay;
    t.b.cond = Math.max(0, (t.b.cond ?? 100) - rate);
    if (t.b.cond > 0) return;
    // Worn out: it stops working, and after two days more it falls down.
    t.b.ruin = (t.b.ruin || 0) + 1;
    if (t.b.ruin === 1) fell.push({ i, name: B[t.b.id].name, warn: true });
    if (t.b.ruin < UPKEEP_RULES.ruinHours) return;
    if (t.b.id === "house") { t.b.lvl--; t.b.cond = 60; t.b.ruin = 0; fell.push({ i, name: "بيت", house: true }); }
    else { const name = B[t.b.id].name; fell.push({ i, name, refund: lose(s, t) }); }
  });
  a.moneyCap = moneyCap(s);
  s.capLost = earn(s, a.net, a); // al-Jouf: income stops at a full vault
  a.appliedNet = a.net - s.capLost;
  if (!s.away) recordMoney(s, a.appliedNet, "hour", "", {
    income: a.income + a.farmIncome + a.tax, expenses: a.upkeep, limited: s.capLost,
    costs: a.costs,
    revenue: { tax: a.tax, shops: a.shopIncome, farms: a.farmIncome, industry: a.industryIncome, visitors: a.visitorIncome }
  });
  s.happy = s.dev ? 100 : Math.round((s.happy * 0.7 + a.happyTarget * 0.3) * 10) / 10;
  const seasonBefore = seasonOf(s.day).i, yearBefore = Math.floor((s.day - 1) / YEAR_HOURS);
  s.day++;

  const msgs = done.map((name) => ({ kind: "goal", text: `اكتمل مشروع «${name}»! 🎉` }));
  for (const f of fell) msgs.push(f.warn ? { kind: "event", title: "مبنى خربان", tile: f.i, text: `«${f.name}» خرب ووقف عن الشغل. رمّمه خلال يومين وإلا بيطيح.` } : { kind: "collapse", tile: f.i, text: f.house ? "بيت انهار من الإهمال ورجع أصغر. رمّم بيوتك قبل لا تطيح." : `انهار «${f.name}» من الإهمال!${f.refund ? ` التأمين عوّضك ${f.refund} ريال.` : " ما كان عليه تأمين."}` });
  // Building materials: what the quarries made goes in the store.
  s.materials = Math.min(MAT.cap, (s.materials || 0) + (a.matMade || 0));
  // Groundwater, and the water held behind the dams.
  const raining = s.events.some((e) => e.id === "rain");
  const aNow = a;
  stepGround(s, aNow, raining, msgs);
  if (updateLake(s)) msgs.push({ kind: "land" });
  if (aNow.count.dam) {
    const dry = seasonOf(s.day).id === "summer" ? 0.2 : 0.06;
    s.lake = Math.max(0, Math.min(100, (s.lake || 0) + (raining ? 2.2 : -dry)));
  } else s.lake = 0;
  // A flash flood down the wadi, now and then while it rains. Water runs from west to east: a dam
  // holds it while its lake has room, and nothing below (east of) a dam is touched.
  const damXs = [];
  s.tiles.forEach((t, i) => { if (t.b?.id === "dam" && !(t.b.build > 0)) damXs.push(i % N); });
  const firstDam = damXs.length ? Math.min(...damXs) : N;
  if (raining && s.day - (s.lastFlood ?? -999) > 72 && r() < (s.tech.dams ? 0.02 : 0.03)) {
    if (damXs.length && (s.lake || 0) < 80) {
      s.lastFlood = s.day; s.lake = Math.min(100, (s.lake || 0) + 30);
      msgs.push({ kind: "event", title: "السد حجز السيل", text: "نزل سيل قوي والسد حجزه! البحيرة امتلت والماء الجوفي بيرتفع، وما تضرر شي." });
    }
  }
  if (raining && s.day - (s.lastFlood ?? -999) > 72 && r() < (s.tech.dams ? 0.02 : 0.03) * (s.away ? 0.3 : 1)) {
    const lost = [], damaged = [];
    let refund = 0;
    const targets = new Set();
    s.tiles.forEach((t, i) => {
      if (t.t !== "wadi" || !t.b || i % N > firstDam || t.b.id === "dam") return;
      if (t.b.id === "decopart") {
        if (s.tiles[t.b.of]?.b?.span) targets.add(t.b.of);
      } else targets.add(i);
    });
    for (const i of targets) {
      const t = s.tiles[i];
      const isRoad = ROAD_IDS.includes(t.b.id);
      if (r() < (isRoad ? 0.3 : 0.45) * (s.terrain === "bigwadi" ? 1.4 : 1) * (s.tech.floodworks ? 0.5 : 1)) { lost.push({ i, id: t.b.id }); refund += lose(s, t); }
      else if (!isRoad) { t.b.cond = Math.max(1, (t.b.cond ?? 100) - 50); damaged.push(i); }
    }
    if (lost.length || damaged.length) {
      s.lastFlood = s.day;
      const names = [...new Set(lost.filter((x) => !ROAD_IDS.includes(x.id)).map((x) => B[x.id].name))].slice(0, 3);
      msgs.push({ kind: "flood", lost: lost.map((x) => x.i), damaged, text: `سيل جارف نزل الوادي! راح ${lost.length} مبنى وطريق${names.length ? ` (منها ${names.join("، ")})` : ""}، وتضرر ${damaged.length}.${refund ? ` التأمين عوّضك ${refund} ريال.` : s.insured ? "" : " ما كان فيه تأمين."}` });
    }
  }
  // Lightning, now and then while it rains: a bolt hits somewhere on the town's own land. A building it hits loses
  // part of its condition (repairable; the bolt itself never knocks it down); open ground is only scorched.
  if (raining && r() < LIGHTNING.chance * (s.away ? 0.3 : 1)) {
    const land = [];
    s.tiles.forEach((t, i) => { if (t.t !== "lake" && owns(s, i % N, Math.floor(i / N))) land.push(i); });
    if (land.length) {
      const i = land[Math.floor(r() * land.length)], b = s.tiles[i].b;
      if (wears(b) && b.cond > 1) {
        const hit = Math.min(b.cond - 1, Math.round(LIGHTNING.min + r() * (LIGHTNING.max - LIGHTNING.min)));
        b.cond -= hit;
        msgs.push({ kind: "bolt", i, hit, text: `⚡ صاعقة ضربت «${B[b.id].name}» وتضرر ${Math.round(hit)}٪. اضغط عليه ورمّمه.` });
      } else msgs.push({ kind: "bolt", i });
    }
  }
  // Investments come due: the trader pays double, or the money is gone.
  s.investments = (s.investments || []).filter((v) => {
    if (s.day < v.at) return true;
    if (r() < v.chance) { changeMoney(s, v.back, "investment"); msgs.push({ kind: "goal", text: `الاستثمار نجح! رجع لك ${v.back} ريال.` }); }
    else msgs.push({ kind: "event", title: "خسارة", text: `التاجر خسر في المشروع وراحت الـ${v.amount} ريال.` });
    return false;
  });
  // Contractors sometimes run late.
  for (const t of s.tiles) if (t.b?.build > 0 && r() < 0.003) { t.b.build += 24; msgs.push({ kind: "event", title: "تأخير", text: `المقاول تعثّر في «${B[t.b.id].name}»، والمشروع تأخر يوم.` }); }
  riseStage(s, msgs);
  // Bankruptcy: deep in debt the council stops paying its services; back above zero they reopen.
  const limit = 1500 + a.upkeep * 12;
  if (!s.broke && s.money < -limit) { s.broke = true; msgs.push({ kind: "event", title: "البلدية أفلست", text: "الديون فاقت الحد، والمساجد والمدارس والمستوصفات قفلت لأن الرواتب ما انصرفت. ارفع الدخل أو خذ قرض." }); }
  else if (s.broke && s.money >= 0) { s.broke = false; msgs.push({ kind: "goal", text: "سددت الديون! الخدمات رجعت تشتغل." }); }
  s.feeHours ||= {}; s.feeHours[s.era] = (s.feeHours[s.era] || 0) + 1; // hours at each stage this year (the yearly fee)
  // a warning before the fee: three days and one day ahead, with about how much
  const toFee = hoursToElection(s);
  if ((toFee === 72 || toFee === 24) && provinceFee(s) > 0) msgs.push({ kind: "event", title: "رسوم المحافظة", text: `رسوم المحافظة السنوية بعد ${toFee === 72 ? "٣ أيام" : "يوم واحد"}: تقريبًا ${provinceFee(s)} ريال. خلّ لها مكان بالميزانية.` });
  // A new year: the province's fee, and the council's staff ask for a raise.
  if (Math.floor((s.day - 1) / YEAR_HOURS) > yearBefore) {
    const fee = provinceFee(s);
    s.feeHours = {};
    if (fee) { changeMoney(s, -fee, "fee"); msgs.push({ kind: "event", title: "رسوم المحافظة", text: `دفعت الرافعية رسومها السنوية للمحافظة: ${fee} ريال.` }); }
    if (!s.decision && s.pop >= 30) { s.decision = { id: "raise" }; msgs.push({ kind: "decision", text: "علاوة" }); }
    if (s.pop >= 30) {
      const share = voteShare(s), won = share >= 0.5, year = Math.floor((s.day - 1) / YEAR_HOURS);
      const grant = won ? (ELECTION_GRANT[s.era] ?? 0) : 0;
      if (won) { changeMoney(s, grant, "election"); s.events.push({ id: "boost", name: "فرحة الفوز بالانتخابات", left: 48, hours: 48, happy: 6 }); s.feeX = 1; }
      else { s.events.push({ id: "boost", name: "زعل بعد الانتخابات", left: 48, hours: 48, happy: -5 }); s.feeX = 2; s.trust = Math.max(s.trust ?? 60, 50); }
      s.elections = [...(s.elections || []), { year, share: Math.round(share * 100), won }].slice(-10);
      msgs.push({ kind: "election", share, won, grant, record: { ...(s.record || {}) } });
      s.record = { kept: 0, broken: 0 };
    }
  } else if (s.pop >= 30 && hoursToElection(s) === 48) msgs.push({ kind: "event", title: "الانتخابات", text: `انتخابات المجلس البلدي بعد يومين. لو صارت اليوم بتاخذ ${Math.round(voteShare(s) * 100)}٪ من الأصوات.` });
  // A new season.
  const season = seasonOf(s.day);
  if (season.i !== seasonBefore) {
    let text = season.start;
    if (season.id === "spring") text += springGreen(s) < 0.6 ? " بس الوسم والشتاء ما نزل فيهم مطر يكفي، فالربيع هالسنة ضعيف." : springGreen(s) >= 0.95 ? " والمطر اللي نزل بالشتاء خلى الربيع ما شاء الله." : "";
    if (season.id === "summer") s.wet = 0;
    msgs.push({ kind: "season", title: season.name, text });
  }
  // Research.
  if (s.research && --s.research.left <= 0) {
    s.tech[s.research.id] = true;
    msgs.push({ kind: "tech", text: `انتهى بحث «${TECH[s.research.id].name}».` });
    s.research = null;
  }
  // Bank loans: one instalment an hour (it is in the costs above) until paid.
  if (s.loans?.length) s.loans = s.loans.filter((l) => { if (--l.left > 0) return true; msgs.push({ kind: "event", title: "البنك", text: `خلصت أقساط «${l.name}». الله يبارك لك.` }); return false; });
  // Events.
  // Rain that falls in autumn and winter makes next spring green.
  if (s.events.some((e) => e.id === "rain") && ["autumn", "winter"].includes(seasonOf(s.day).id)) s.wet = (s.wet ?? 24) + 1;
  s.events = s.events.filter((e) => --e.left > 0);
  if (s.world) syncSharedEvents(s, msgs); // the world: one weather and one calendar for every town
  else syncSharedEvents(s, msgs, CALENDAR_EVENTS, calendarAt(s.day), ""); // alone: Ramadan and the Eids by the calendar, never by chance
  const sid = seasonOf(s.day).id;
  if (!s.events.some((e) => e.id !== "boost" && !CALENDAR_EVENTS.includes(e.id) && (!s.world || !SHARED_EVENTS.includes(e.id))) && s.day > 12 && r() < 0.025) {
    const pool = EVENTS.filter((e) => (!e.tech || s.tech[e.tech]) && (e.seasons?.[sid] || 0) > 0 && !CALENDAR_EVENTS.includes(e.id) && (!s.world || !SHARED_EVENTS.includes(e.id)));
    if (!pool.length) pool.push(...EVENTS.filter((e) => e.id === "visit"));
    let roll = r() * pool.reduce((t, e) => t + e.seasons[sid], 0);
    const ev = pool.find((e) => (roll -= e.seasons[sid]) < 0) || pool[0];
    const name = ev.id === "rain" ? RAIN_NAMES[sid] || ev.name : ev.name;
    s.events.push({ id: ev.id, left: ev.days, name });
    let text = ev.text;
    if (ev.id === "dust" && a.count.road) { const clean = a.count.road * 3; changeMoney(s, -clean, "cleaning", "تنظيف الطرق بعد الغبار"); text += ` (تنظيف الطرق الترابية: ${clean} ريال)`; }
    if (ev.gift) { const g = 200 + Math.round(s.pop * 0.8); changeMoney(s, g, "grant"); text += ` (+${g} ريال)`; }
    msgs.push({ kind: "event", title: name, text });
  }
  // Now and then a choice for the mayor, with at least three days between them.
  if (!s.decision && s.day > 30 && s.day - (s.lastDecisionAt || 0) >= 72 && r() < 0.015) {
    s.lastDecisionAt = s.day;
    const pool = DECISIONS.filter((d) => d.when(s, a, season) && d.id !== s.lastDecision);
    const w = (d) => (d.weight || 1) * (SEASON_DECISIONS[d.id]?.[season.id] ?? 1);
    let roll = r() * pool.reduce((n, d) => n + w(d), 0);
    if (pool.length) { const d = pool.find((x) => (roll -= w(x)) < 0) || pool[0]; s.decision = { id: d.id }; s.lastDecision = d.id; msgs.push({ kind: "decision", text: d.title }); }
  }
  // Goals.
  // The current goal and the two shown after it pay the moment they are done, in any order
  // (a research finished before the school still pays now); s.goalsEarly keeps the ones paid ahead.
  // the town as it is now, worked out once for the goals and the achievements (each was its own full pass)
  let now = null;
  const fresh = () => (now ||= analyze(s));
  if (GOALS[s.goal]) {
    const view = goalView(s, fresh());
    s.goalsEarly ||= [];
    for (let k = s.goal; k < Math.min(GOALS.length, s.goal + 3); k++) {
      const g = GOALS[k];
      if (s.goalsEarly.includes(k) || !g.test(view)) continue;
      changeMoney(s, g.reward, "goal", g.text); now = null; // paid: the money changed
      msgs.push({ kind: "goal", text: `أنجزت: ${g.text} (+${g.reward} ريال)` });
      s.goalsEarly.push(k);
    }
    while (s.goalsEarly.includes(s.goal)) { s.goalsEarly = s.goalsEarly.filter((k) => k !== s.goal); s.goal++; }
  }
  // Achievements, once each.
  s.ach ||= {};
  const after = ACHIEVEMENTS.some((x) => !s.ach[x.id]) ? fresh() : null;
  for (const x of ACHIEVEMENTS) if (!s.ach[x.id] && x.test(s, after)) { s.ach[x.id] = s.day; msgs.push({ kind: "ach", text: `🏆 إنجاز: ${x.name}` }); }
  s.history.push({ d: s.day, p: s.pop, m: Math.round(s.money), h: Math.round(s.happy), n: a.net });
  if (s.history.length > 60) s.history.shift();
  // the last 24 real hourly nets, so "per day" is what really came in, not this hour × 24
  s.netLog = (s.netLog || []).concat(a.net).slice(-24);
  s.lastGrowth = s.pop - before;
  return { a, msgs, now }; // now: the town after the hour, when it was worked out (the screen can use it)
}

/** What really came in over the last 24 hours (short logs are scaled up to a day). */
export function dayNet(s, a) {
  const log = s.netLog || [];
  if (!log.length) return a.net * 24;
  return Math.round(log.reduce((n, v) => n + v, 0) * 24 / log.length);
}

/** What an option costs right now (some depend on how many tents or roads there are). */
export function optionCost(s, a, o) {
  if (o.costPer) {
    const site = s.tiles.find((t) => t.b?.build > 0);
    return Math.round((o.costPer.tents || 0) * a.levels[0] + (o.costPer.roads || 0) * a.count.road + (o.costPer.people || 0) * s.pop + (o.costPer.project && site ? o.costPer.project * B[site.b.id].cost : 0));
  }
  return o.cost || 0;
}

/** The mayor picks an option of the waiting decision. Returns what happened, or why not. */
export function decide(s, i) {
  const d = DECISIONS.find((x) => x.id === s.decision?.id), o = d?.options[i];
  if (!o) { s.decision = null; return { error: "ما فيه قرار" }; }
  const a = analyze(s);
  const cost = optionCost(s, a, o);
  if (cost && s.money < cost) return { error: "ما يكفي المال" };
  changeMoney(s, -cost, "decision", d.title || d.name);
  if (o.popLoss) s.pop = Math.max(0, Math.round(s.pop * (1 - o.popLoss)));
  if (o.moneyLoss && s.money > 0) changeMoney(s, Math.round(s.money * (1 - o.moneyLoss)) - s.money, "decision", d.title || d.name);
  let lost = "";
  if (o.destroy) {
    const spots = [];
    s.tiles.forEach((t) => { if (t.b && o.destroy.includes(t.b.id)) spots.push(t); });
    if (spots.length) { const t = spots[(s.day * 7919 + spots.length) % spots.length]; lost = B[t.b.id].name; lose(s, t); }
  }
  changeMoney(s, (o.money || 0) + (o.moneyPerPalm || 0) * a.count.palms, "decision", d.title || d.name);
  if (o.tax) s.tax = clamp(s.tax + o.tax, 0, 25);
  if (o.raise) s.staffRaise = (s.staffRaise || 0) + o.raise;
  if (o.invest) (s.investments ||= []).push({ ...o.invest, at: s.day + o.invest.hours });
  if (o.hurry) for (const t of s.tiles) if (t.b?.build > 0) t.b.build = Math.max(1, Math.round(t.b.build * o.hurry));
  if (o.boost) s.events.push({ id: "boost", left: o.boost.hours, ...o.boost });
  let built = "";
  if (o.freeBuild) {
    let best = null; // the free owned tile nearest the middle of the town
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const t = s.tiles[idx(x, y)];
      if (t.b || t.t === "rock" || !owns(s, x, y)) continue;
      const dist = Math.hypot(x - N / 2, y - N / 2 - 3);
      if (!best || dist < best.dist) best = { x, y, dist };
    }
    if (best) { s.tiles[idx(best.x, best.y)].b = { id: o.freeBuild, lvl: 0, res: 0 }; built = o.freeBuild; }
  }
  s.decision = null;
  return { ok: true, built, lost };
}

/** While the player was away, the last option of a decision is taken. */
const decideDefault = (s) => { const d = DECISIONS.find((x) => x.id === s.decision?.id); decide(s, d ? d.options.length - 1 : 0); };

export function goalView(s, a) {
  return { ...a, pop: s.pop, happy: s.happy, tech: s.tech, net: a.net };
}

export function startResearch(s, id) {
  const t = TECH[id];
  if (!t || s.tech[id] || s.research) return "فيه بحث شغّال";
  if (t.era > s.era) return `تحتاج الرافعية تصير ${ERAS[t.era].name}`;
  if (s.money < t.cost) return "ما يكفي المال";
  changeMoney(s, -t.cost, "research", t.name);
  s.research = { id, left: t.days };
  return "";
}

/** While the app was closed the town carried on, slowly: one day for every two minutes away, at most 60. */
export function catchUp(s, now = Date.now()) {
  const away = Math.max(0, now - (s.savedAt || now));
  const days = Math.min(144, Math.floor(away / 60000)); // one town hour per minute away, up to six days
  if (!days) return null;
  const start = { pop: s.pop, money: s.money, day: s.day };
  const msgs = [];
  for (let i = 0; i < days; i++) { msgs.push(...step(s).msgs); if (s.decision) decideDefault(s); }
  return { days, pop: s.pop - start.pop, money: Math.round(s.money - start.money), msgs };
}

// ---------- the world: the deputy mayor while the mayor is away ----------
/** Standing orders the mayor leaves the deputy. */
export const DEPUTY = { repair: true, floor: 2000, tax: true };
/** The most a town can gain while its mayor is away, by its stage (قرية … حاضرة); losses are not capped (the shield guards them). */
export const AWAY_CAP = [5000, 10000, 20000, 40000, 80000, 120000];
/** How many hours the deputy runs the town in full; after that the town is kept steady. */
export const DEPUTY_FULL_HOURS = 168;
/** After this long away (a week of real time, in town hours) the town sleeps: nothing changes. */
export const SLEEP_HOURS = Math.round((7 * 86400) / 50);
/**
 * The town carries on while its mayor is away: the deputy runs it (repairs, pays, answers with the
 * safe choice, raises the tax a little if money runs short) under the shield: the town never goes
 * bankrupt while away and never loses more than 5% of its people a day. The first week of town time
 * is worked out hour by hour; after that the town is kept as it is and only earns (or pays) its
 * steady income, until it falls asleep. Returns a summary.
 */
export function deputyCatchUp(s, hours, r = Math.random, budgetMs = Infinity) {
  if (hours <= 0) return null;
  const orders = { ...DEPUTY, ...(s.deputy || {}) };
  const start = { pop: s.pop, money: s.money, tax: s.tax, era: s.era };
  const msgs = [], did = { repairs: 0, decisions: 0, shield: 0, taxUp: 0 };
  let full = Math.min(hours, DEPUTY_FULL_HOURS);
  s.away = true;
  let dayPop = s.pop, operating = 0;
  // a phone has a time budget (the owner, 30 Nov 2026: a big town caught up a day hour by hour and froze the phone
  // for seconds, and iPhones and Samsungs killed the page: a white screen): past it, the rest is worked out steady
  const t0 = typeof performance !== "undefined" ? performance.now() : 0;
  for (let i = 0; i < full; i++) {
    if (budgetMs < Infinity && i > 0 && performance.now() - t0 > budgetMs) { full = i; break; }
    const hour = step(s, r);
    operating += hour.a.appliedNet;
    msgs.push(...hour.msgs);
    if (s.decision) { decideDefault(s); did.decisions++; }
    if (s.money < 0) { changeMoney(s, -s.money, "shield"); did.shield++; }
    if (i % 24 === 23) {
      if (s.pop < Math.ceil(dayPop * 0.95)) { s.pop = Math.ceil(dayPop * 0.95); did.shield++; }
      dayPop = s.pop;
      if (orders.repair) { const bill = analyze(s).repairBill; if (bill && s.money - bill > orders.floor) { repairAll(s); did.repairs++; } }
      // only when the money is short and still falling
      if (orders.tax && s.money < orders.floor && s.tax < 15 && analyze(s).net < 0) { s.tax++; did.taxUp++; }
    }
  }
  s.away = false;
  // the rest of the time: steady, the deputy careful with money (80% of the income)
  const rest = Math.min(hours, SLEEP_HOURS) - full;
  let steady = 0;
  if (rest > 0) {
    const net = analyze(s).net;
    steady = Math.round(net > 0 ? net * rest * 0.8 : Math.max(net * rest, -Math.max(0, s.money - orders.floor)));
    const beforeSteady = s.money;
    if (steady > 0) earn(s, steady); else s.money = Math.max(0, s.money + steady);
    operating += s.money - beforeSteady;
  }
  s.day += hours - full; // the town keeps the world's hour
  recordMoney(s, operating, "away");
  // away, a town gains at most AWAY_CAP for its stage (the money it had before is never touched)
  // (from zero when the town was in debt: the shield clearing a debt is not income, and is never taken back)
  const cap = AWAY_CAP[Math.min(AWAY_CAP.length - 1, s.era)] ?? AWAY_CAP[0], base = Math.max(0, start.money);
  const capped = Math.max(0, Math.round(s.money - base - cap));
  if (capped) changeMoney(s, base + cap - s.money, "awayLimit");
  return { hours, full, steady, slept: hours > SLEEP_HOURS, pop: s.pop - start.pop, money: Math.round(s.money - start.money), taxFrom: start.tax, did, msgs, cap, capped };
}

// ---------- saving ----------

/**
 * The town's stage goes up with its people. In al-Jouf a war can take one back: s.war.eraCap (the server's word)
 * holds it there until the town's ruins are repaired.
 */
/** After a war (the owner, 5 Dec 2026): the stage the town's people fit now (a state keeps its own). */
export function stageAfterWar(s) {
  if (s.state) return s.era || 0;
  const fit = ERAS.filter((e) => (s.pop || 0) >= e.pop && (!e.worldOnly || s.world)).reduce((m, e) => Math.max(m, e.id), 0);
  return Math.min(s.era || 0, fit);
}
export function riseStage(s, msgs = []) {
  for (const e of ERAS) if (s.pop >= e.pop && e.id > s.era && (!e.worldOnly || s.world) && e.id <= (s.war?.eraCap ?? Infinity)) { s.era = e.id; msgs.push({ kind: "era", text: `الرافعية صارت ${e.name}! مباني جديدة انفتحت.` }); }
  return msgs;
}

export function pack(s) {
  // Preserve fractional wear in the existing numeric field. Rounding changes
  // repair costs on reload and can cross the 40% threshold.
  const tiles = s.tiles.map(({ t, b }) => {
    const ground = t === "sand" ? "" : t[0];
    if (!b) return ground;
    const ext = [b.n, b.span, b.of, b.monument, b.ruin].map((value) => value ?? "").join(",").replace(/,+$/, "");
    const rotation = b.rot || b.wd || ext ? `:${b.rot || 0}` : "";
    const damage = b.wd || ext ? `:${Math.round((b.wd || 0) * 10) / 10}` : "";
    return `${ground}:${b.id}:${b.lvl || 0}:${b.res || 0}:${b.build || 0}:${b.cond ?? 100}${rotation}${damage}${ext ? `:${ext}` : ""}`;
  });
  const { tiles: _, ...rest } = s;
  return JSON.stringify({ ...rest, tiles });
}

export function unpack(text) {
  const o = JSON.parse(text);
  if (!o || o.v !== 1 || !Array.isArray(o.tiles)) throw new Error("bad save");
  if (!Number.isInteger(o.day) || o.day < 1 || !Number.isInteger(o.era) || !ERAS[o.era] || !Number.isFinite(o.pop) || !Number.isFinite(o.happy)) throw new Error("bad save");
  o.tech ??= {};
  o.events ??= [];
  if (typeof o.tech !== "object" || Array.isArray(o.tech) || !Array.isArray(o.events) || o.events.some((event) => !event || typeof event.id !== "string")) throw new Error("bad save");
  if (!Number.isFinite(o.money)) o.money = 0; // a budget that went NaN (a town at the last stage, before its staff cost was set) is saved as null
  // Saves from the 30×30 map: the old town goes in the middle, with new land around it to buy.
  const old = Math.round(Math.sqrt(o.tiles.length));
  if (!old || old * old !== o.tiles.length || old > N || (N - old) % 2) throw new Error("bad save");
  if (old < N) {
    const off = (N - old) / 2, land = makeLand(rng((o.seed || 1) + 7));
    const fresh = land.map((t) => (t.t === "sand" || t.t === "wadi" ? "" : t.t[0]));
    o.tiles.forEach((str, i) => { fresh[idx((i % old) + off, Math.floor(i / old) + off)] = str; });
    // the town's own wadi runs on into the new land, west and east (lakes count as wadi here)
    const wet = (str) => /^[wl]/.test(String(str));
    for (let y = 0; y < old; y++) {
      if (wet(o.tiles[y * old])) for (let x = 0; x < off; x++) fresh[idx(x, y + off)] = "w";
      if (wet(o.tiles[y * old + old - 1])) for (let x = off + old; x < N; x++) fresh[idx(x, y + off)] = "w";
    }
    o.tiles = fresh;
    if (o.cam) { o.cam = null; }
  }
  if (Array.isArray(o.moneyLog)) o.moneyLog = o.moneyLog.filter((x) =>
    Number.isFinite(x?.amount) && Number.isFinite(x.day) && typeof x.kind === "string" && typeof x.detail === "string"
  ).slice(-80);
  else delete o.moneyLog;
  o.size = N;
  o.owned ||= {};
  o.name ||= "الرافعية"; o.site ||= "main"; o.terrain ||= "wadi";
  // Version 3 (houses are upgraded by the mayor): every house in an older save goes back to a tent.
  const toTents = o.hv !== 3;
  o.hv = 3;
  const faydaMissing = o.fv !== 1;
  o.fv = 1;
  o.tiles = o.tiles.map((str) => {
    const [t, id, lvl, res, build, cond, rot, wd, ext] = String(str).split(":");
    const ground = t === "w" ? "wadi" : t === "r" ? "rock" : t === "f" ? "fayda" : t === "l" ? "lake" : "sand";
    const civic = greaterCityUpgrade({ id });
    const maxLevel = SOV[id] ? sovMax(id) - 1 : civic ? civic.from + 1 : (B[id]?.levels?.length || BIZ_LEVELS[id]?.length || MIL[id]?.length || (id === "vault" ? VAULT.length : 1)) - 1;
    const level = id === "house" && toTents ? 0 : clamp(Math.floor(Number(lvl) || 0), 0, maxLevel);
    const b = id && B[id] ? { id, lvl: level, res: Number(res) || 0 } : null;
    if (b && Number(build) > 0) b.build = Number(build);
    if (b) b.cond = cond === undefined || !Number.isFinite(Number(cond)) ? 100 : clamp(Number(cond), 0, 100);
    if (b && Number(rot) > 0) b.rot = Number(rot) % 4; // quarter turns the mayor gave it
    if (b && Number(wd) > 0) b.wd = Math.min(100, Number(wd)); // war damage (world of al-Jouf), kept by the server
    if (b && ext) {
      const [count, span, anchor, monument, ruin] = ext.split(",");
      if (B[id].quarter && Number(count) > 1) b.n = Math.min(4, Math.floor(Number(count)));
      if (B[id].span && Number(span) === B[id].span) b.span = B[id].span;
      if (id === "decopart" && /^\d+$/.test(anchor) && Number(anchor) < old * old) {
        const offset = (N - old) / 2, from = Number(anchor);
        b.of = idx(from % old + offset, Math.floor(from / old) + offset);
      }
      if (id === "roundabout" && B[monument]?.monument) b.monument = monument;
      if (Number.isFinite(Number(ruin)) && Number(ruin) > 0) b.ruin = Math.floor(Number(ruin));
    }
    if (b && ground === "rock" && !B[id].onRock) return { t: "sand", b }; // a building never stands on loose rocks (only the quarry does)
    return { t: ground, b };
  });
  // Existing saves kept the three occupied tiles but lost their links to the large decoration.
  const parts = new Set();
  o.tiles.forEach(({ b }, i) => {
    const size = B[b?.id]?.span;
    if (!size) return;
    const x = i % N, y = Math.floor(i / N), footprint = [];
    if (inMap(x + size - 1, y + size - 1)) {
      for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) if (dx || dy) footprint.push(idx(x + dx, y + dy));
    }
    if (footprint.length && footprint.every((at) => {
      const part = o.tiles[at].b;
      return part?.id === "decopart" && (part.of === undefined || part.of === i) && !parts.has(at);
    })) {
      b.span = size;
      for (const at of footprint) { o.tiles[at].b.of = i; parts.add(at); }
    } else delete b.span;
  });
  o.tiles.forEach((tile, i) => { if (tile.b?.id === "decopart" && !parts.has(i)) tile.b = null; });
  if (faydaMissing) addFayda(o.tiles, rng((o.seed || 1) + 99));
  // Plots bought before they were split in halves: both halves are yours.
  for (const k of Object.keys(o.owned)) if (o.owned[k] && /^[nesw]\d?$/.test(k)) { o.owned[`${k}a`] = o.owned[`${k}b`] = true; delete o.owned[k]; }
  // The land the town already used is its own, even outside the middle.
  o.tiles.forEach((t, i) => { if (t.b) { const p = plotAt(i % N, Math.floor(i / N)); if (p) o.owned[p] = true; } });
  return o;
}
