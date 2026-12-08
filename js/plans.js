// «📐 المخططات» (the owner, 8 Dec 2026): ready town plans for the layout editor, and three plan slots of one's own.
// A ready plan is a way of laying the town out (its roads in a shape, the buildings found a place near where they
// stood), worked out on the player's own land and buildings. The owner's rule: a plan never makes anything worse.
// Before a plan is offered the game's own reckoning (analyze) is run on the town as it is and as the plan would
// make it; the plan keeps trying better places until every number is the same or better, or it is not offered.
// Defences are hidden among the buildings (the owner: «الناس يغيبون دفاعاتهم بالمباني»).
// Nothing here costs money or touches a building's level, residents or damage; damaged buildings, buildings
// still going up, rubble, dams and crushers stay where they are.
import { analyze, idx, inMap, needsRoad, onRoad, owns } from "./sim.js";
import { B, MAP_SIZE as N, ROAD_IDS } from "./data.js";

/** The ready plans: who may use them and what they look like. */
export const PLAN_STYLES = [
  { id: "grid", icon: "🏙️", name: "الشبكة", text: "شوارع مستقيمة مثل المربعات، والأحياء صفوف على جنباتها.", minEra: 0 },
  { id: "rings", icon: "🕌", name: "حول الجامع", text: "الجامع بالوسط، والأحياء حوله حلقات، وأربع طرق توصل له.", minEra: 0 },
  { id: "avenue", icon: "🛣️", name: "الجادة", text: "شارع رئيسي عريض يقسم المدينة، والزينة والمعالم على طوله.", minEra: 1 },
  { id: "war", icon: "⚔️", name: "التوزيع الحربي", text: "المباني المهمة متفرقة بكل جهة، والدفاعات مدسوسة بين المباني عشان المهاجم ما يلقاها بسهولة.", minEra: 1 },
  { id: "capital", icon: "👑", name: "العاصمة", text: "قصر الحكم بالوسط، ومباني الدولة حوله، والأحياء حلقات بعدها.", minEra: 0, state: true }
];
/** Why this plan is not open to the town yet, or "". */
export function planLock(s, st) {
  if (st.state && !(s.world && s.state)) return "للدول بس";
  if ((s.era || 0) < st.minEra) return "ينفتح لما تصير بلدة";
  return "";
}

const isRoadB = (b) => !!b && ROAD_IDS.includes(b.id);
const GRADE = { avenue: 0, powerroad: 1, asphalt: 2, road: 3, signal: 4, roundabout: 5 };
const MOSQUE_RANK = { grandmosque: 3, bigmosque: 2, mosque: 1 };
/** Stays where it is: damaged, still building, rubble, or bound to its ground (a dam on the wadi, a crusher on rock). */
const fixedB = (b) => !b || b.build > 0 || b.wd > 0 || b.flat || b.ruin > 0 || !B[b.id] || B[b.id].onWadi || B[b.id].onRock || b.id === "pivot";

/** The numbers a plan must keep (or better), from the game's own reckoning. */
export function planMetrics(s) {
  const a = analyze(s);
  let idle = 0, fay = 0, wadi = 0;
  s.tiles.forEach((t) => {
    const b = t.b;
    if (!b || b.id === "decopart") return;
    if (t.t === "fayda") fay++;
    if (t.t === "wadi" && B[b.id]?.cat !== "farm" && !isRoadB(b)) wadi++; // floods: no more homes on the wadi than before
    if (b.works === false && !(b.build > 0) && !isRoadB(b)) idle++;
  });
  return { net: a.net, happy: a.happyTarget, cap: a.cap, jobs: a.jobs, dry: a.dryHomes, dark: a.darkHomes, idle, fay, wadi, a };
}
/** The rows the player sees: [label, before, after, ok] (more is better unless `less`). */
export const PLAN_ROWS = [
  { k: "net", label: "💰 الصافي بالساعة", round: true },
  { k: "happy", label: "🙂 الرضا المتوقع", round: true, pct: true },
  { k: "cap", label: "🏠 سعة السكن" },
  { k: "jobs", label: "💼 الوظائف" },
  { k: "dry", label: "💧 بيوت بلا ماء", less: true },
  { k: "dark", label: "⚡ بيوت بلا كهرباء", less: true },
  { k: "idle", label: "🛣️ مباني واقفة", less: true }
];
const HIDDEN = [{ k: "fay", less: true }, { k: "wadi", less: true }];
const shown = (r, v) => (r.round ? Math.round(v) : v);
/** Is every number the same or better? */
export function planOk(m0, m) {
  return [...PLAN_ROWS, ...HIDDEN].every((r) => r.less ? shown(r, m[r.k]) <= shown(r, m0[r.k]) : shown(r, m[r.k]) >= shown(r, m0[r.k]));
}
/** How far from the town as it was (negative: worse), for the search: a loss counts a lot, a gain a little. */
function planScore(m0, m) {
  const d = [
    (m.net - m0.net) / Math.max(20, Math.abs(m0.net) * 0.002),
    (m.happy - m0.happy) / 0.15,
    (m.cap - m0.cap) / Math.max(4, m0.cap * 0.001),
    (m.jobs - m0.jobs) / Math.max(4, m0.jobs * 0.001),
    (m0.dry - m.dry) * 2, (m0.dark - m.dark) * 2, (m0.idle - m.idle) * 3, (m0.fay - m.fay), (m0.wadi - m.wadi) * 3
  ];
  // a number that shows worse (after rounding) costs more than the same small loss under it
  const lost = planOk(m0, m) ? 0 : 1;
  return d.reduce((n, v) => n + (v < 0 ? v * 10 : Math.min(v, 30) * 0.1), 0) - lost * 5;
}

// ---------- the roads of a plan ----------
/** The tiles a plan's roads take, in order (main roads first), at a spacing `p` between streets and `q` between cross streets. */
function roadShape(style, box, p, q) {
  const { x0, y0, x1, y1, cx, cy } = box, out = [], seen = new Set();
  const add = (x, y, main) => { if (x < x0 || x > x1 || y < y0 || y > y1) return; const i = idx(x, y); if (seen.has(i)) return; seen.add(i); out.push({ i, main }); };
  const hline = (y, main) => { for (let x = cx, k = 0; x - k >= x0 || x + k <= x1; k++) { add(x + k, y, main); add(x - k, y, main); } };
  const vline = (x, main) => { for (let y = cy, k = 0; y - k >= y0 || y + k <= y1; k++) { add(x, y + k, main); add(x, y - k, main); } };
  const out1 = (n, step, fn) => { for (let k = step; k <= n; k += step) { fn(k); fn(-k); } };
  const W = Math.max(x1 - x0, y1 - y0) + 2;
  if (style === "grid" || style === "war") {
    hline(cy, true); vline(cx, true);
    // streets and cross streets outwards from the middle, so a short supply of road covers the middle first
    const far = Math.max(cx - x0, x1 - cx, cy - y0, y1 - cy) + p;
    for (let k = p; k <= far; k += p) { hline(cy + k); hline(cy - k); if (k % q < p) { vline(cx + k); vline(cx - k); } }
  } else if (style === "avenue") {
    hline(cy, true); hline(cy + 1, true); // the double avenue
    const far = Math.max(cx - x0, x1 - cx) + p;
    for (let k = 0; k <= far; k += p) { vline(cx + k); if (k) vline(cx - k); }
    out1(W, q, (k) => hline(cy + 1 + Math.sign(k) * Math.abs(k)));
  } else { // rings around the middle (the mosque, or the palace), and four ways in
    for (let k = -W; k <= W; k++) { add(cx + k, cy, true); add(cx, cy + k, true); }
    for (let r = p - 1; r <= W; r += p) {
      for (let k = -r; k <= r; k++) { add(cx + k, cy - r); add(cx + k, cy + r); add(cx - r, cy + k); add(cx + r, cy + k); }
      if (r >= q) for (const f of [-1, 1]) for (let k = -r; k <= r; k++) { add(cx + Math.round(k), cy + f * Math.round(k)); } // diagonal ways out on the big rings
    }
  }
  return out;
}

/**
 * Work out a ready plan for town s. Returns { ok, tiles (index → the building object), m0, m, why, roads }.
 * Nothing in s changes. `budgetMs`: how long it may keep looking for better places; `tick(p)` reports 0…1.
 */
export async function makePlan(s, styleId, { budgetMs = 9000, tick = () => {}, seed = 1 } = {}) {
  const m0 = planMetrics(s);
  let rnd = seed * 9301 + 49297; const R = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
  const T = s.tiles.length;
  // what stays, what moves
  const fixed = new Array(T).fill(null), movers = [], roads = [], at = new Map();
  s.tiles.forEach((t, i) => {
    const b = t.b;
    if (!b) return;
    if (b.id === "decopart") { const a = s.tiles[b.of]?.b; if (a && fixedB(a)) fixed[i] = b; return; }
    if (fixedB(b)) { fixed[i] = b; return; }
    at.set(b, i);
    if (isRoadB(b)) roads.push(b); else movers.push(b);
  });
  // a building that stays put keeps one of the roads it stood on (a dam, a site still going up)
  const near4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const sides = (i, n) => { const x = i % N, y = Math.floor(i / N), out = []; for (let k = 0; k < n; k++) for (const [ax, ay] of [[x + k, y - 1], [x + k, y + n], [x - 1, y + k], [x + n, y + k]]) if (inMap(ax, ay)) out.push(idx(ax, ay)); return out; };
  s.tiles.forEach((t, i) => {
    const b = t.b;
    if (!b || isRoadB(b) || b.id === "decopart" || !fixed[i] || !sim_onRoad(s, i)) return;
    const k = sides(i, b.span || 1).find((j) => isRoadB(s.tiles[j].b));
    if (k === undefined) return;
    const rb = s.tiles[k].b;
    if (!fixed[k]) { fixed[k] = rb; const ri = roads.indexOf(rb); if (ri >= 0) roads.splice(ri, 1); at.delete(rb); }
  });
  const own = new Uint8Array(T);
  s.tiles.forEach((t, i) => { if (owns(s, i % N, Math.floor(i / N)) && t.t !== "lake" && t.t !== "rock") own[i] = 1; });
  const free = (i) => own[i] && !fixed[i];
  // the box of the land
  let x0 = N, y0 = N, x1 = -1, y1 = -1, sx = 0, sy = 0, n = 0;
  for (let i = 0; i < T; i++) if (free(i)) { const x = i % N, y = Math.floor(i / N); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); sx += x; sy += y; n++; }
  if (!n || !movers.length) return { ok: false, why: "ما فيه مباني تنرتب", m0 };
  let cx = Math.round(sx / n), cy = Math.round(sy / n);
  const box = { x0, y0, x1, y1, cx, cy };
  // needs a road: homes, shops, services and workplaces, and anything that stood on one (the grand projects)
  const wants = new Set(movers.filter((b) => needsRoad(B[b.id]) || sim_onRoad(s, at.get(b))));
  const roadFor = wants.size;
  const wadiOk = (b, i) => (s.tiles[i].t !== "wadi" || B[b.id].cat === "farm" || s.tiles[at.get(b)]?.t === "wadi") && (s.tiles[i].t !== "fayda" || s.tiles[at.get(b)]?.t === "fayda"); // the spring's green is kept

  // the roads: the spacings the player's own roads cover, with room for every building (closest first)
  const pieces = [...roads].sort((a, b) => (GRADE[a.id] ?? 9) - (GRADE[b.id] ?? 9));
  const open = (i) => free(i) && s.tiles[i].t !== "wadi" && s.tiles[i].t !== "fayda";
  const dens = new Float32Array(T);
  for (const b of wants) { const i = at.get(b), x = i % N, y = Math.floor(i / N); for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (inMap(x + dx, y + dy)) dens[idx(x + dx, y + dy)] += 1; }
  // the wadi and the spring's green: for the farms, and for what already stood on them
  const specialTiles = s.tiles.filter((t, i) => free(i) && (t.t === "wadi" || t.t === "fayda")).length;
  const special = Math.min(specialTiles, movers.filter((b) => { const t = s.tiles[at.get(b)].t; return t === "wadi" || t === "fayda" || B[b.id].cat === "farm"; }).length);
  const cands = [];
  for (const p of style2p(styleId)) for (const q of [12, 16, 24, 40, p]) {
    // the main lines first, then the streets where the town's homes, shops and workplaces stood (the quarters
    // that need roads get them; the works and the farms keep their open ground)
    const shape0 = roadShape(styleId, box, p, q).filter((c) => open(c.i));
    const shape = [...shape0.filter((c) => c.main), ...shape0.filter((c) => !c.main).map((c, k) => ({ c, k, d: dens[c.i] })).sort((a, b) => b.d - a.d || a.k - b.k).map((o) => o.c)];
    const take = shape.slice(0, pieces.length), on = new Uint8Array(T);
    take.forEach((c) => { on[c.i] = 1; });
    let side = 0, rest = 0;
    for (let i = 0; i < T; i++) if (open(i) && !on[i]) { const x = i % N, y = Math.floor(i / N); if (near4.some(([dx, dy]) => inMap(x + dx, y + dy) && on[idx(x + dx, y + dy)])) side++; else rest++; }
    if (globalThis.PLAN_DEBUG) console.log("try", p, q, "roads", take.length, "/", shape.length, "side", side, "need", roadFor, "rest", rest, "movers", movers.length);
    const extra = pieces.length - take.length; // more roads than the shape takes: they go on spare ground by the roads at the end
    if (side >= roadFor + 2 && side + rest + special >= movers.length + extra + 2) cands.push({ take, on, p, q });
  }
  if (!cands.length) return { ok: false, why: "أرضك أو طرقك ما تكفي لهالشكل", m0 };
  let L = null;
  for (const best of cands.slice(0, 6)) if ((L = layOut(best))) break;
  if (!L) return { ok: false, why: "ما لقيت مكان لكل المباني بهالشكل", m0 };
  const { w, orig, place, empty, fits, put, lift, best } = L;
  function layOut(best) {
  // the plan's map, for the reckoning (copies of the buildings, so the town's own are not touched)
  const w = { ...s, tiles: s.tiles.map((t, i) => ({ ...t, b: fixed[i] })) };
  const copy = new Map(), orig = new Map();
  const cp = (b) => { const c = { ...b }; copy.set(b, c); orig.set(c, b); return c; };
  const roadAt = new Uint8Array(T);
  // the best roads on the main lines; the junction pieces on the crossings
  const main = best.take.filter((c) => c.main), side = best.take.filter((c) => !c.main), cells = [...main, ...side];
  const junction = pieces.filter((b) => b.id === "roundabout" || b.id === "signal"), plain = pieces.filter((b) => !junction.includes(b));
  const cross = new Set(cells.filter((c) => { const x = c.i % N, y = Math.floor(c.i / N); return [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => inMap(x + dx, y + dy) && best.on[idx(x + dx, y + dy)]).length >= 3; }).map((c) => c.i));
  const order = [...cells.filter((c) => cross.has(c.i)), ...cells.filter((c) => !cross.has(c.i))];
  const jq = [...junction], pq = [...plain];
  for (const c of order) { const b = (cross.has(c.i) && jq.length ? jq : pq.length ? pq : jq).shift(); if (!b) break; w.tiles[c.i].b = cp(b); roadAt[c.i] = 1; }
  const hasRoad = (i) => { const x = i % N, y = Math.floor(i / N); return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => inMap(x + dx, y + dy) && roadAt[idx(x + dx, y + dy)]); };
  const spanRoad = (i, n) => { const x = i % N, y = Math.floor(i / N); for (let k = 0; k < n; k++) for (const [ax, ay] of [[x + k, y - 1], [x + k, y + n], [x - 1, y + k], [x + n, y + k]]) if (inMap(ax, ay) && roadAt[idx(ax, ay)]) return true; return false; };
  const empty = (i) => free(i) && !w.tiles[i].b;
  const fits = (b, i) => {
    const sp = b.span || 1, x = i % N, y = Math.floor(i / N);
    if (x + sp > N || y + sp > N) return false;
    for (let dy = 0; dy < sp; dy++) for (let dx = 0; dx < sp; dx++) { const k = idx(x + dx, y + dy); if (!empty(k) || !wadiOk(b, k)) return false; }
    return !wants.has(orig.get(b) || b) || (sp > 1 ? spanRoad(i, sp) : hasRoad(i));
  };
  const put = (c, i) => { w.tiles[i].b = c; const sp = c.span || 1; if (sp > 1) for (let dy = 0; dy < sp; dy++) for (let dx = 0; dx < sp; dx++) if (dx || dy) w.tiles[i + dy * N + dx].b = { id: "decopart", of: i, cond: 100 }; };
  const lift = (c, i) => { const sp = c.span || 1; for (let dy = 0; dy < sp; dy++) for (let dx = 0; dx < sp; dx++) w.tiles[i + dy * N + dx].b = null; };
  /** The nearest place b fits, from (tx, ty). */
  let pen = null;
  const homesNear = (i) => { const x = i % N, y = Math.floor(i / N); let n = 0; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (inMap(x + dx, y + dy) && w.tiles[idx(x + dx, y + dy)].b?.id === "house") n++; return n; };
  let offRoad = 0;
  const nearest = (b, tx, ty, avoid) => {
    let best1 = -1, bd1 = 1e9;
    for (let r = 0; r < N * 2; r++) {
      let pick = -1, pd = 1e9;
      for (let k = -r; k <= r; k++) for (const [x, y] of [[tx + k, ty - r], [tx + k, ty + r], [tx - r, ty + k], [tx + r, ty + k]]) {
        if (!inMap(x, y)) continue;
        const i = idx(x, y);
        if (!fits(b, i) || (avoid && avoid(i))) continue;
        if (offRoad && Math.hypot(x - tx, y - ty) > 0 && (b.span > 1 ? spanRoad(i, b.span) : hasRoad(i)) && r <= offRoad) continue; // the roadside is kept for those that need it, near where it stood
        // what needs no road keeps off the roadside (the homes and shops need it), when it can
        const d = Math.hypot(x - tx, y - ty) + (s.tiles[i].t === "fayda" ? 40 : 0)
          + (b.id === "house" && pen ? pen(i, b) : 0) + (B[b.id]?.pollute && pen ? Math.min(20, homesNear(i)) : 0);
        if (d < pd) { pd = d; pick = i; }
      }
      if (pick >= 0) { best1 = best1 < 0 || pd < bd1 ? pick : best1; bd1 = Math.min(bd1, pd); if (r > bd1) return best1; }
      if (r > 3 && tx - r < 0 && ty - r < 0 && tx + r >= N && ty + r >= N) break;
    }
    return best1;
  };

  // where each building would like to go: near where it stood, unless the plan says otherwise
  const want = new Map(movers.map((b) => { const i = at.get(b); return [b, [i % N, Math.floor(i / N)]]; }));
  const sov = movers.filter((b) => b.span && B[b.id]?.cat === "state");
  const rank = movers.filter((b) => MOSQUE_RANK[b.id]).sort((a, b) => MOSQUE_RANK[b.id] - MOSQUE_RANK[a.id] || (b.lvl || 0) - (a.lvl || 0));
  if (styleId === "rings" && rank[0]) want.set(rank[0], [cx - Math.floor((rank[0].span || 1) / 2) + 1, cy + 1]);
  if (styleId === "capital") {
    const palace = sov.find((b) => b.id === "palace") || sov[0];
    if (palace) want.set(palace, [cx + 1, cy + 1]);
    sov.filter((b) => b !== palace).forEach((b, k, all) => { const a = (k / all.length) * Math.PI * 2; want.set(b, [Math.round(cx + Math.cos(a) * 7), Math.round(cy + Math.sin(a) * 7)]); });
  }
  if (styleId === "avenue") movers.filter((b) => B[b.id]?.cat === "deco" || B[b.id]?.cat === "proj").forEach((b) => { const [x] = want.get(b); want.set(b, [x, cy + (R() < 0.5 ? -1 : 3)]); });
  // the war plan: the important buildings spread to every side (one missile never takes them together)
  // (the wells and generators stay by the quarters they serve: there are many of them, and moved away the homes go dry and dark)
  const vital = movers.filter((b) => B[b.id]?.cat === "state" || b.id === "milhq" || B[b.id]?.cat === "proj");
  if (styleId === "war" && vital.length) {
    const spots = [[cx, cy]];
    while (spots.length < vital.length + 1) {
      let bx = cx, by = cy, bd = -1;
      for (let k = 0; k < 120; k++) { const x = x0 + Math.floor(R() * (x1 - x0 + 1)), y = y0 + Math.floor(R() * (y1 - y0 + 1)); if (!free(idx(x, y))) continue; const d = Math.min(...spots.map(([a, c]) => Math.hypot(a - x, c - y))); if (d > bd) { bd = d; bx = x; by = y; } }
      spots.push([bx, by]);
    }
    // each goes to the spread spot nearest to where it stood (its quarter stays served)
    const left = spots.slice(1);
    for (const b of vital) { const [ox, oy] = want.get(b); let k = 0, kd = 1e9; left.forEach(([x, y], j) => { const d = Math.hypot(x - ox, y - oy); if (d < kd) { kd = d; k = j; } }); want.set(b, left.splice(k, 1)[0]); }
  }
  // defences: pulled in among the homes, away from the edge of the town (every plan)
  const hide = (b) => B[b.id]?.cat === "mil";
  movers.filter(hide).forEach((b) => { const [x, y] = want.get(b); want.set(b, [Math.round(x + (cx - x) * 0.35), Math.round(y + (cy - y) * 0.35)]); });
  const edge = (i) => { const x = i % N, y = Math.floor(i / N); for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (!inMap(x + dx, y + dy) || !own[idx(x + dx, y + dy)]) return true; return false; };

  // lay them: the big ones, then what the plan places, then what serves a quarter, then homes, then the rest
  const prio = (b) => (b.span ? 0 : want.get(b) !== undefined && (sov.includes(b) || rank[0] === b || vital.includes(b) && styleId === "war") ? 1 : hide(b) ? 2 : B[b.id]?.radius && B[b.id].cat !== "deco" ? 3 : B[b.id]?.reach ? 3 : b.id === "house" ? 5 : needsRoad(B[b.id]) ? 4 : 6);
  // what needs a road first (the roadside is the scarce part), then what does not
  const spreads = (b) => !!(B[b.id]?.radius && (B[b.id].happy || B[b.id].pollute) && B[b.id].cat !== "deco") || !!((B[b.id]?.water > 0 || B[b.id]?.power > 0 || B[b.id]?.pole) && B[b.id]?.reach);
  const group = (b) => (b.span ? 0 : spreads(b) ? 1 : wants.has(b) ? (b.id === "house" ? 3 : 2) : 4);
  const lay = [...movers].sort((a, b) => group(a) - group(b) || prio(a) - prio(b) || (b.span || 1) - (a.span || 1));
  const place = new Map(); // copy → tile
  // what each tile gets so far (smoke, services, water), so the homes take the good places
  const pol = new Float32Array(T), cheer = new Float32Array(T), wat = new Uint8Array(T), pwr = new Uint8Array(T);
  const spread = (b, i) => {
    const d = B[b.id]; if (!d) return;
    const x = i % N, y = Math.floor(i / N);
    const r = d.radius || 0, rw = d.water > 0 ? d.reach || 0 : 0, rp = (d.power > 0 || d.pole || d.wire) ? d.reach || 0 : 0;
    const m = Math.max(r, rw, rp);
    for (let dy = -m; dy <= m; dy++) for (let dx = -m; dx <= m; dx++) {
      const D = Math.abs(dx) + Math.abs(dy); if (D > m || !inMap(x + dx, y + dy)) continue;
      const k = idx(x + dx, y + dy);
      if (D <= r) { if (d.pollute) pol[k] += d.pollute; if (d.happy && d.cat !== "deco") cheer[k] += d.happy; }
      if (D <= rw) wat[k] = 1;
      if (D <= rp) pwr[k] = 1;
    }
  };
  fixed.forEach((b, i) => { if (b && b.id !== "decopart") spread(b, i); });
  w.tiles.forEach((t, i) => { if (t.b && roadAt[i] && B[t.b.id]?.wire) spread(t.b, i); }); // the wired roads carry power
  pen = (i, b) => Math.min(30, pol[i]) * 1.5 + (wat[i] ? 0 : 12) + ((b?.lvl || 0) >= 3 && !pwr[i] ? 9 : 0) - Math.min(40, cheer[i]) * 0.15 + 6;
  for (const b of lay) {
    const [tx, ty] = want.get(b);
    offRoad = wants.has(b) ? 0 : 99; // it keeps off the roadside (the homes need it), unless there is no other place
    let i = nearest(b, tx, ty, hide(b) ? edge : null);
    if (i < 0 && hide(b)) i = nearest(b, tx, ty);
    if (i < 0 && offRoad) { offRoad = 0; i = nearest(b, tx, ty); }
    offRoad = 0;
    if (i < 0) { if (globalThis.PLAN_DEBUG) console.log("no place for", b.id, b.span, wants.has(b), "placed", place.size, "of", lay.length); return null; }
    const c = cp(b); put(c, i); place.set(c, i); spread(b, i);
  }
  // roads the shape had no room for: on spare ground next to a road (every road the town has stays on its map)
  for (const b of [...jq, ...pq]) {
    let k = -1;
    for (let i = 0; i < T && k < 0; i++) if (empty(i) && open(i) && hasRoad(i)) k = i;
    for (let i = 0; i < T && k < 0; i++) if (empty(i) && hasRoad(i)) k = i;
    for (let i = 0; i < T && k < 0; i++) if (empty(i)) k = i;
    if (k < 0) return null;
    w.tiles[k].b = cp(b); roadAt[k] = 1;
  }
  return { w, orig, place, empty, fits, put, lift, best };
  }
  tick(0.15);

  // look for better places: move or swap buildings while the town's numbers get better
  let m = planMetrics(w), sc = planScore(m0, m);
  // the wide roads where the traffic is: the plain road pieces change places by the cars each street carries
  // (the wired roads and the parking stay where they are, they light and serve their own corner)
  const regrade = () => {
    const load = m.a?.trafficLoad; if (!load) return;
    const cells = [];
    w.tiles.forEach((t, i) => { if (t.b && orig.has(t.b) && ["avenue", "asphalt", "road"].includes(t.b.id)) cells.push(i); });
    const was = cells.map((i) => w.tiles[i].b);
    const bycap = [...was].sort((a, b) => (B[b.id].cap || 45) - (B[a.id].cap || 45));
    [...cells].sort((a, b) => load[b] - load[a]).forEach((i, k) => { w.tiles[i].b = bycap[k]; });
    const m2 = planMetrics(w), s2 = planScore(m0, m2);
    if (s2 > sc) { m = m2; sc = s2; } else cells.forEach((i, k) => { w.tiles[i].b = was[k]; });
  };
  regrade();
  const cs = [...place.keys()].filter((c) => !c.span), t0 = Date.now();
  let tries = 0, gain = 0, lastYield = Date.now();
  const near = (i, r) => { const x = i % N, y = Math.floor(i / N); return idx(Math.max(0, Math.min(N - 1, x + Math.round((R() * 2 - 1) * r))), Math.max(0, Math.min(N - 1, y + Math.round((R() * 2 - 1) * r)))); };
  while (Date.now() - t0 < budgetMs) {
    if (planOk(m0, m) && tries > 60 && Date.now() - t0 > budgetMs * 0.35) break; // good already: a little polish is enough
    tries++;
    // most tries go to a building that is not doing well: idle, a home without water or power, a home with little
    // around it, or one that smokes; it looks for a place that has what it lacks
    const A = m.a;
    let a = cs[Math.floor(R() * cs.length)], need = null;
    if (R() < 0.7) for (let k = 0; k < 24; k++) {
      const c = cs[Math.floor(R() * cs.length)], i = place.get(c);
      if (c.works === false) { a = c; need = "road"; break; }
      if (c.id === "house" && !A.watered[i]) { a = c; need = "water"; break; }
      if (c.id === "house" && (c.lvl || 0) >= 3 && A.grid && !A.powered[i]) { a = c; need = "power"; break; }
      if ((c.id === "house" && (c.local ?? 99) < 25) || B[c.id]?.pollute) { a = c; break; }
    }
    const ia = place.get(a);
    let j = near(ia, 2 + R() * (R() < 0.15 ? 18 : 7));
    if (need) for (let k = 0; k < 30; k++) {
      const c = near(ia, 3 + R() * 12), t = w.tiles[c].b;
      if (t && (!orig.has(t) || t.span || (t.id === a.id && (t.lvl || 0) === (a.lvl || 0)))) continue;
      if ((need === "water" ? A.watered[c] : need === "power" ? A.powered[c] : 1) && (t ? true : empty(c))) { j = c; if (!t || t.id !== "house" || (need === "power" && (t.lvl || 0) < 3)) break; }
    }
    if (j === ia) continue;
    const there = w.tiles[j].b;
    let undo = null;
    if (!there && empty(j)) {
      lift(a, ia); if (!fits(a, j)) { put(a, ia); continue; }
      put(a, j); place.set(a, j); undo = () => { lift(a, j); put(a, ia); place.set(a, ia); };
    } else if (there && orig.has(there) && place.has(there) && !there.span && there !== a && !(there.id === a.id && (there.lvl || 0) === (a.lvl || 0))) {
      lift(a, ia); lift(there, j);
      if (fits(a, j)) { put(a, j); if (fits(there, ia)) { put(there, ia); place.set(a, j); place.set(there, j === ia ? j : ia); undo = () => { lift(a, j); lift(there, ia); put(a, ia); put(there, j); place.set(a, ia); place.set(there, j); }; } else lift(a, j); }
      if (!undo) { put(a, ia); put(there, j); continue; }
    } else continue;
    const m2 = planMetrics(w), s2 = planScore(m0, m2);
    if (s2 > sc) { m = m2; sc = s2; gain++; } else undo();
    if (tries % 150 === 0) regrade(); // the traffic moves with the buildings
    if (Date.now() - lastYield > 150) { tick(0.15 + 0.85 * Math.min(1, (Date.now() - t0) / budgetMs)); await new Promise((r) => setTimeout(r, 0)); lastYield = Date.now(); } // the screen stays alive, the reckoning gets most of the time
  }
  tick(1);
  m = planMetrics(w);
  const ok = planOk(m0, m);
  const tiles = new Array(T).fill(null);
  w.tiles.forEach((t, i) => { const b = t.b; if (!b) return; tiles[i] = orig.get(b) || (b.id === "decopart" && !fixed[i] ? null : b); });
  const worse = ok ? [] : [...PLAN_ROWS, ...HIDDEN].filter((r) => r.less ? shown(r, m[r.k]) > shown(r, m0[r.k]) : shown(r, m[r.k]) < shown(r, m0[r.k])).map((r) => r.label || r.k);
  return { ok, tiles, m0, m, tries, gain, why: ok ? "" : `ينقص: ${worse.join("، ")}`, spacing: best.p };
}
const sim_onRoad = (s, i) => onRoad(s, i % N, Math.floor(i / N));
function style2p() { return [3, 4, 5, 6, 2]; }
/** Put a plan's buildings on the town (the big ones with all their tiles). */
export function applyPlan(s, tiles) {
  s.tiles.forEach((t, i) => { t.b = tiles[i] || null; });
  s.tiles.forEach((t, i) => {
    const b = t.b; if (!b?.span) return;
    for (let dy = 0; dy < b.span; dy++) for (let dx = 0; dx < b.span; dx++) if (dx || dy) s.tiles[i + dy * N + dx].b = { id: "decopart", of: i, cond: 100 };
  });
}

// ---------- the player's own three plans (kept on this phone) ----------
/** A plan of one's own: where each building stands now (one line each). */
export function layoutOf(s) {
  const out = [];
  s.tiles.forEach((t, i) => { const b = t.b; if (b && b.id !== "decopart") out.push(`${i}:${b.id}:${b.lvl || 0}:${b.rot || 0}`); });
  return out.join(";");
}
/**
 * Lay the town out as a saved plan: each building goes to a place of its kind in the plan (the same level first);
 * what stays put (damaged, still building) stays; what finds no place goes to the store. Returns { tiles, tray }.
 */
export function layoutApply(s, text) {
  const T = s.tiles.length, tiles = new Array(T).fill(null), tray = [];
  const fixed = new Array(T).fill(false);
  const pool = new Map(); // id → buildings that can move
  s.tiles.forEach((t, i) => {
    const b = t.b;
    if (!b) return;
    if (b.id === "decopart") { const a = s.tiles[b.of]?.b; if (a && (fixedB(a) && !isRoadB(a))) { fixed[i] = true; tiles[i] = b; } return; }
    if (b.build > 0 || b.wd > 0 || b.flat || b.ruin > 0) { fixed[i] = true; tiles[i] = b; return; }
    if (!pool.has(b.id)) pool.set(b.id, []);
    pool.get(b.id).push(b);
  });
  const taken = new Uint8Array(T);
  for (const line of String(text || "").split(";")) {
    const [i, id, lvl, rot] = line.split(":"); const at = Number(i);
    const list = pool.get(id);
    if (!list?.length || !(at >= 0 && at < T)) continue;
    const sp = B[id]?.span || list[0].span || 1, x = at % N, y = Math.floor(at / N);
    let room = x + sp <= N && y + sp <= N;
    for (let dy = 0; dy < sp && room; dy++) for (let dx = 0; dx < sp && room; dx++) { const k = idx(x + dx, y + dy); if (fixed[k] || taken[k] || !owns(s, x + dx, y + dy) || s.tiles[k].t === "lake" || (s.tiles[k].t === "rock" && !B[id]?.onRock)) room = false; }
    if (!room) continue;
    let k = list.findIndex((b) => (b.lvl || 0) === Number(lvl)); if (k < 0) k = 0;
    const b = list.splice(k, 1)[0];
    if (Number(rot)) b.rot = Number(rot); else delete b.rot;
    tiles[at] = b;
    for (let dy = 0; dy < sp; dy++) for (let dx = 0; dx < sp; dx++) { taken[idx(x + dx, y + dy)] = 1; if (dx || dy) tiles[idx(x + dx, y + dy)] = { id: "decopart", of: at, cond: 100 }; }
  }
  for (const list of pool.values()) tray.push(...list);
  return { tiles, tray };
}
