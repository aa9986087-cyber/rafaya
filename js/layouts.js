// Layouts the owner asked for, laid out in one player's town once (src/worker.js layoutOnce), and taken back by
// the same plan's «_undo» key. A step moves the building standing on (fx, fy), if it is still that kind and can be
// moved, to (tx, ty) if that tile is still empty: a town that changed since keeps what it built.
import { MAP_SIZE } from "./data.js";
import { owns } from "./sim.js";

export const LAYOUTS = {
  // «خطة دفاع حاره ابو النار» (the owner, 10 Dec 2026): his 20 military buildings among his factories and workshops,
  // six tiles apart; each factory or workshop they took the place of goes to his empty land by the industry.
  // Nothing added or taken: the same buildings, the same income, water, power and homes.
  abunar_def_v1: { plot: 985, steps: [[62,21,62,23,"workshop"], [39,61,62,21,"milhq"], [15,15,15,23,"factory"], [52,60,15,15,"fortdef"], [39,16,39,23,"factory"], [21,55,39,16,"radar"], [84,15,68,23,"factory"], [53,79,84,15,"radar"], [51,16,51,23,"factory"], [16,48,51,16,"armory"], [27,20,27,23,"workshop"], [26,48,27,20,"airdef"], [72,15,67,23,"factory"], [52,53,72,15,"airdef"], [78,22,71,23,"workshop"], [24,61,78,22,"airdef"], [59,15,59,23,"factory"], [42,61,59,15,"airdef"], [45,21,45,23,"workshop"], [42,71,45,21,"airdef"], [34,21,34,23,"workshop"], [53,76,34,21,"airdef"], [20,21,20,23,"workshop"], [53,82,20,21,"airdef"], [31,15,31,23,"factory"], [83,90,31,15,"airdef"], [23,15,23,23,"factory"], [47,48,23,15,"missilepad"], [69,21,66,23,"workshop"], [34,51,69,21,"missilepad"], [78,16,67,24,"factory"], [35,55,78,16,"missilepad"], [65,15,65,23,"factory"], [24,71,65,15,"missilepad"], [55,21,55,23,"workshop"], [36,73,55,21,"missilepad"], [45,15,44,23,"factory"], [27,78,45,15,"missilepad"], [84,22,79,30,"workshop"], [42,81,84,22,"missilepad"]] }
};
/** The steps that put a layout back, last first. */
export const undoSteps = (steps) => steps.slice().reverse().map(([fx, fy, tx, ty, id]) => [tx, ty, fx, fy, id]);
/** Lay the steps in the town s. Returns how many buildings moved. */
export function applyLayout(s, steps) {
  let moved = 0;
  const at = (x, y) => (Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < MAP_SIZE && y < MAP_SIZE ? s.tiles[y * MAP_SIZE + x] : null);
  for (const [fx, fy, tx, ty, id] of Array.isArray(steps) ? steps : []) {
    const from = at(fx, fy), to = at(tx, ty), b = from?.b;
    if (!b || b.id !== id || b.span || b.build > 0 || b.wd > 0 || b.flat || !to || to.b || !owns(s, tx, ty) || ["lake", "rock"].includes(to.t)) continue;
    to.b = b; from.b = null; moved++;
  }
  return moved;
}
