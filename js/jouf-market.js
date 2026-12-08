import { HOURS, worldPlace } from "./data.js";

// The trial puts a full wheat import bill near 25–45% of default tax across city stages.
export const FOOD = {
  wheat: { name: "قمح", icon: "🌾", min: 1, max: 3, price: 2, farms: { wheatfield: 8, pivot: 24, grainfarm: 72, grainestate: 240 } }, // the big farms halved (the owner, 8 Dec 2026: towns grew 3–7× their need)
  vegetables: { name: "خضار", icon: "🥬", min: 1, max: 4, price: 2, farms: { veg: 10 } },
  meat: { name: "لحوم", icon: "🥩", min: 2, max: 6, price: 3, farms: { pen: 8 } },
  fish: { name: "أسماك", icon: "🐟", min: 2, max: 7, price: 4, farms: {} },
  dates: { name: "تمور سكاكا", icon: "🌴", min: 2, max: 8, price: 4, region: "سكاكا", farms: { palms: 8 } },
  potatoes: { name: "بطاطس القريات", icon: "🥔", min: 2, max: 7, price: 3, region: "القريات", farms: { potatofield: 10 } },
  olives: { name: "زيتون دومة الجندل", icon: "🫒", min: 2, max: 8, price: 4, region: "دومة الجندل", farms: { olive: 8 } }
};
export const FOOD_PEOPLE_PER_UNIT = 25;
export const FOOD_STARTER_MS = 24 * 60 * 60 * 1000;
export const FOOD_BALANCE_VERSION = 3;
export const foodNeed = (population) => Math.max(0, Math.min(20000, Math.ceil((Number(population) || 0) / FOOD_PEOPLE_PER_UNIT)));
export const FOOD_IDS = Object.keys(FOOD);
/** The pantry (the owner, 8 Dec 2026): ONE store for every kind of food together, in plain numbers. A million to start;
 *  every working «صوامع ومطحنة» adds half a million, and half a million more for each level it is upgraded
 *  (level 1: +500,000 … level 4: +2,000,000). Food already kept above it is never taken: it only stops growing. */
export const FOOD_STORE = { base: 1000000, perLevel: 500000 };
export const foodStoreCap = (silos = []) => FOOD_STORE.base + silos.reduce((n, lvl) => n + ((lvl || 0) + 1) * FOOD_STORE.perLevel, 0);
export const marketQuantityLimit = (id) => Object.hasOwn(FOOD, id) ? 200000 : 2000;
/** All values use the same in-game day as the rest of the town. */
export function foodDaily({ need, production, starterHours = 0 }) {
  const local = FOOD_IDS.reduce((sum, id) => sum + (production[id] || 0), 0);
  const support = Math.min(HOURS, starterHours) * Math.max(0, need - local);
  return { need: need * HOURS, production: local * HOURS, support, balance: (local - need) * HOURS + support };
}
export const foodDayGap = (daily, stock) => Math.max(0, -daily.balance - stock);
export const foodReserve = ({ need, production }) => Math.max(0, -foodDaily({ need, production }).balance) / 2;
export const FOOD_FARMS = new Map(FOOD_IDS.flatMap(id => Object.entries(FOOD[id].farms).map(([farm, rate]) => [farm, { id, rate }])));
export const FOOD_REGIONS = Object.fromEntries(FOOD_IDS.filter(id => FOOD[id].region).map(id => [FOOD[id].region, id]));
export const foodPlace = (plot) => Number.isSafeInteger(plot) ? worldPlace(plot) : "";
export function foodEffects(coverage) {
  const shortage = 1 - Math.max(0, Math.min(100, Number.isFinite(coverage) ? coverage : 100)) / 100;
  return { mood: Math.round(shortage * 15), growth: Math.round(shortage * 30) };
}
export function localSalesLoss(happiness) {
  return (100 - Math.max(0, Math.min(100, happiness))) / 500;
}
