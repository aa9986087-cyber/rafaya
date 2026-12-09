// The developer's town («الايطريه», plot DEV_PLOT): the grand state the owner asked for (9 Dec 2026: «ابيها دوله
// عظيمه … ابي يعرف اللي يدخله اني المطور»). devTown(s) lays it out over the whole map: a royal centre with his own
// decorations (devmonument, devfountain, devgate, devflag, devlantern, devpalm: built nowhere else), the state's
// buildings around it, a ring of landmarks, then districts of towers, work streets and services on a road grid of
// 3 × 3 lots, with farms on the map's rim and the wadi kept green. It is applied once, on the server (worker.js),
// and in the trial (preview.js).
import { B, PLOTS, TECH, GREATER_CITY_STAGE, CENTRAL_VAULT_LEVEL, MIL, BIZ_LEVELS, GREATER_CITY_UPGRADES, MAP_SIZE } from "./data.js";
import { SOV, sovMax } from "./jouf.js";

const DT_N = MAP_SIZE, dtAt = (x, y) => y * DT_N + x;
/** The lot grid: roads on lines 3, 7, … 95; lot k covers 4k + 4 … 4k + 6 (k 0 … 22); the middle lot (11) is 48 … 50. */
const DT_LINE = (c) => c % 4 === 3 && c >= 3 && c <= 95;
const DT_LOTS = 23, dtLot = (k) => 4 * k + 4;
const DT_ROYAL = [9, 13], DT_RING = [6, 16];

/** The top level a building can reach. */
function dtTopLevel(id) {
  if (id === "house") return B.house.levels.length - 1;
  if (id === "vault") return CENTRAL_VAULT_LEVEL;
  if (SOV[id]) return sovMax(id) - 1;
  if (MIL[id]) return MIL[id].length - 1;
  const civic = GREATER_CITY_UPGRADES[id];
  if (civic) return civic.from + 1;
  if (BIZ_LEVELS[id]) return BIZ_LEVELS[id].length - 1;
  return 0;
}

export function devTown(s, { money = 50000000 } = {}) {
  const T = s.tiles;
  for (const t of T) { t.b = null; if (t.t === "rock") t.t = "sand"; delete t.fill; }
  const put = (x, y, id, lvl = dtTopLevel(id)) => {
    const def = B[id]; if (!def) throw new Error(id);
    const n = def.span || 1;
    for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) if (T[dtAt(x + dx, y + dy)].b || T[dtAt(x + dx, y + dy)].t === "lake") return false;
    const b = { id, lvl, res: 0, day: s.day, cond: 100 };
    if (id === "house") b.res = B.house.levels[lvl].cap;
    T[dtAt(x, y)].b = b;
    if (n > 1) { b.span = n; for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) if (dx || dy) T[dtAt(x + dx, y + dy)].b = { id: "decopart", of: dtAt(x, y), cond: 100 }; }
    return true;
  };
  const free = (x, y) => x >= 0 && y >= 0 && x < DT_N && y < DT_N && !T[dtAt(x, y)].b && T[dtAt(x, y)].t !== "lake";

  // ---- roads: avenues on the royal ring, the two grand axes and every third line; asphalt elsewhere ----
  const ringLine = (c) => c === dtLot(DT_ROYAL[0]) - 1 || c === dtLot(DT_ROYAL[1]) + 3 || c === dtLot(DT_RING[0]) - 1 || c === dtLot(DT_RING[1]) + 3;
  const big = (c) => ringLine(c) || c === 47 || c === 51 || (c - 3) % 12 === 0;
  for (let y = 3; y <= 95; y++) for (let x = 3; x <= 95; x++) {
    if (!DT_LINE(x) && !DT_LINE(y)) continue;
    if (T[dtAt(x, y)].t === "lake") continue;
    const inRoyal = x >= dtLot(DT_ROYAL[0]) - 1 && x <= dtLot(DT_ROYAL[1]) + 3 && y >= dtLot(DT_ROYAL[0]) - 1 && y <= dtLot(DT_ROYAL[1]) + 3;
    const avenue = inRoyal || (DT_LINE(x) && big(x)) || (DT_LINE(y) && big(y)); // the royal centre: palm avenues only
    T[dtAt(x, y)].b = { id: avenue ? "avenue" : "asphalt", lvl: avenue ? 1 : 0, res: 0, day: s.day, cond: 100 };
  }
  // roundabouts where two avenues cross, around the centre
  for (const x of [47, 51]) for (const y of [47, 51]) T[dtAt(x, y)].b = { id: "roundabout", lvl: 0, res: 0, day: s.day, cond: 100 };

  // ---- what goes in each lot ----
  const edge = (k) => { const o = dtLot(k); return [[1, 0], [0, 1], [2, 1], [1, 2], [0, 0], [2, 0], [0, 2], [2, 2]].map(([dx, dy]) => [o + dx, dy]); };
  const lotTiles = (kx, ky) => { const ox = dtLot(kx), oy = dtLot(ky), out = []; for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) out.push([ox + dx, oy + dy]); return out; };
  /** A 2 × 2 building in a lot's corner (touching two roads), the other five tiles royal lanterns and palms. */
  const lot2 = (kx, ky, id) => { const ox = dtLot(kx), oy = dtLot(ky); put(ox, oy, id); garden(kx, ky, true); };
  /** Palms, lanterns and a fountain or flowers in a lot's free tiles. */
  const garden = (kx, ky, royal) => {
    for (const [x, y] of lotTiles(kx, ky)) {
      if (!free(x, y)) continue;
      const ox = x - dtLot(kx), oy = y - dtLot(ky);
      if (ox === 1 && oy === 1) put(x, y, royal ? "fountain" : "flowers");
      else put(x, y, royal ? ((ox + oy) % 2 ? "devlantern" : "devpalm") : ((ox + oy) % 2 ? "lantern" : "streetpalm"));
    }
  };

  // the royal centre: 5 × 5 lots
  const R = {
    "9,9": ["cbank"], "10,9": ["court"], "11,9": ["palace"], "12,9": ["foreignmin"], "13,9": ["defmin"],
    "9,10": ["flagsq"], "10,10": ["devflag"], "11,10": ["devfountain"], "12,10": ["devflag"], "13,10": ["research"],
    "9,11": ["devgate"], "10,11": ["garden"], "11,11": ["devmonument"], "12,11": ["garden"], "13,11": ["devgate"],
    "9,12": ["intel"], "10,12": ["devflag"], "11,12": ["bigfountain"], "12,12": ["devflag"], "13,12": ["express"],
    "9,13": ["missilefac"], "10,13": ["dinarmine"], "11,13": ["grandmosque"], "12,13": ["vaults"], "13,13": ["vaults"],
  };
  // the landmark ring (lots 6 … 16 around the centre): every grand project, the airport of the state, and services
  const LANDMARKS = ["skyline", "civic_tower", "civic_offices", "civic_expo", "civic_culture", "civic_freight", "civic_water", "civic_energy",
    "airport", "station", "bigstadium", "themepark", "tower", "marid", "mazayen", "gate", "heritage", "university", "hospital", "library", "bigmosque", "stadium"];
  // the military, hidden among the far districts (the state's slots: 15 + وزارة الدفاع)
  const MILS = ["milhq", "armory", "radar", "radar", "airdef", "airdef", "airdef", "airdef", "airdef", "airdef", "fortdef", "fortdef", "fortdef", "missilepad", "missilepad", "missilepad", "dronebase", "dronebase", "dronebase"];
  const svc = ["mosque", "school", "clinic", "park", "police", "civil", "bigmosque", "hospital", "library", "mosque", "school", "clinic"];
  let li = 0, mi = 0;
  const wadi = (kx, ky) => lotTiles(kx, ky).filter(([x, y]) => T[dtAt(x, y)].t === "wadi").length;
  for (let ky = 0; ky < DT_LOTS; ky++) for (let kx = 0; kx < DT_LOTS; kx++) {
    const ox = dtLot(kx), oy = dtLot(ky);
    const royal = kx >= DT_ROYAL[0] && kx <= DT_ROYAL[1] && ky >= DT_ROYAL[0] && ky <= DT_ROYAL[1];
    const ring = !royal && kx >= DT_RING[0] && kx <= DT_RING[1] && ky >= DT_RING[0] && ky <= DT_RING[1];
    if (royal) {
      const [what] = R[`${kx},${ky}`];
      if (what === "garden") garden(kx, ky, true);
      else if (what === "vaults") { put(ox + 1, oy, "vault"); put(ox, oy + 1, "vault"); garden(kx, ky, true); }
      else if (B[what].span === 3) put(ox, oy, what);
      else if (B[what].span === 2) lot2(kx, ky, what);
      else { put(ox + 1, oy + 1, what); garden(kx, ky, true); }
      continue;
    }
    if (ring) {
      // a landmark in the lot's middle edge, shops around it, a fountain in the middle
      if (kx === 11 && (ky === DT_RING[0] || ky === DT_RING[1]) || ky === 11 && (kx === DT_RING[0] || kx === DT_RING[1])) { garden(kx, ky, true); continue; } // the grand axes: royal palms
      if (kx === DT_RING[1] - 1 && ky === DT_RING[1] - 1) { put(ox, oy, "intlairport"); continue; }
      const id = LANDMARKS[li++];
      if (id) { put(ox + 1, oy, id); for (const [x, y] of edge(kx)) { const yy = oy + y; if (free(x, yy)) put(x, yy, (x + yy) % 3 ? "mall" : "hotel"); } put(ox + 1, oy + 1, "fountain"); continue; }
    }
    // the far districts
    if (wadi(kx, ky) >= 5) { for (const [x, y] of lotTiles(kx, ky)) if (free(x, y)) put(x, y, (x + y) % 2 ? "palms" : "veg"); continue; } // the wadi stays green
    const edgeLot = kx === 0 || ky === 0 || kx === DT_LOTS - 1 || ky === DT_LOTS - 1;
    if (edgeLot && (kx + ky) % 5 === 0 && mi < MILS.length) { put(ox + 1, oy, MILS[mi++]); garden(kx, ky, false); continue; }
    if (edgeLot && kx === DT_LOTS - 1 && ky === DT_LOTS - 2) { put(ox, oy, "airbase"); continue; }
    const kind = (kx * 2 + ky) % 3;
    if (kind !== 0) { // a work street
      for (const [x, y] of lotTiles(kx, ky)) if (free(x, y)) put(x, y, x === ox + 1 && y === oy + 1 ? ((kx + ky) % 2 ? "windfarm" : "desal") : ((x + y) % 4 === 1 ? "mall" : "hotel"));
      continue;
    }
    for (const [x, y] of lotTiles(kx, ky)) {
      if (!free(x, y)) continue;
      if (x === ox + 1 && y === oy + 1) put(x, y, (kx + ky) % 4 === 0 ? "powerplant" : (kx + ky) % 2 ? "desal" : "windfarm");
      else if (x === ox + 1 && y === oy) put(x, y, svc[(kx * 5 + ky * 3) % svc.length]);
      else put(x, y, "house");
    }
  }
  // the rim of the map (outside the road grid): fields and palm groves, which need no road
  for (let y = 0; y < DT_N; y++) for (let x = 0; x < DT_N; x++) {
    if (x >= 3 && x <= 95 && y >= 3 && y <= 95 || !free(x, y)) continue;
    put(x, y, (x + y) % 7 === 0 ? "palms" : (x * 3 + y) % 5 === 0 ? "pivot" : "wheatfield");
  }

  // ---- the state itself ----
  s.era = Math.max(s.era || 0, GREATER_CITY_STAGE);
  s.owned = Object.fromEntries(PLOTS.map((p) => [p.id, true]));
  s.tech = Object.fromEntries(Object.keys(TECH).map((k) => [k, true]));
  s.research = null;
  s.money = Math.max(s.money || 0, money);
  s.pop = T.reduce((n, t) => n + (t.b?.res || 0), 0);
  s.happy = Math.max(s.happy || 0, 90);
  s.dev = true;
  return s;
}
