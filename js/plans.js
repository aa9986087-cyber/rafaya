// «📐 مخططاتي» (the owner, 8 Dec 2026: «احفظ مخطط اعدل عليه واذا تعبت احفظه وارجع اكمل بعدين»): three plans of
// one's own in the layout editor. A plan is where each building stands (one line each); half-done work is saved as
// it is, and what is in the store then goes back to the store when the plan is opened again.
// Nothing here costs money or touches a building's level, residents or damage; damaged buildings, buildings
// still going up, rubble, dams and crushers stay where they are.
import { idx, owns } from "./sim.js";
import { B, MAP_SIZE as N, ROAD_IDS } from "./data.js";

const isRoadB = (b) => !!b && ROAD_IDS.includes(b.id);
/** Stays where it is: damaged, still building, rubble, or bound to its ground (a dam on the wadi, a crusher on rock). */
const fixedB = (b) => !b || b.build > 0 || b.wd > 0 || b.flat || b.ruin > 0 || !B[b.id] || B[b.id].onWadi || B[b.id].onRock || b.id === "pivot";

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
export function layoutApply(s, text, loose = []) {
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
  for (const b of loose) { if (!pool.has(b.id)) pool.set(b.id, []); pool.get(b.id).push(b); } // what is in the store finds its place too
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
