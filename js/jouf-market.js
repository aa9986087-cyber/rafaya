import { HOURS, worldPlace } from "./data.js";

// The trial puts a full wheat import bill near 25–45% of default tax across city stages.
export const FOOD = {
  wheat: { name: "قمح", icon: "🌾", min: 1, max: 3, price: 2, farms: { wheatfield: 8, pivot: 48, grainfarm: 144, grainestate: 480 } },
  vegetables: { name: "خضار", icon: "🥬", min: 1, max: 4, price: 2, farms: { veg: 10 } },
  meat: { name: "لحوم", icon: "🥩", min: 2, max: 6, price: 3, farms: { pen: 8 } },
  fish: { name: "أسماك", icon: "🐟", min: 2, max: 7, price: 4, farms: {} },
  dates: { name: "تمور سكاكا", icon: "🌴", min: 2, max: 8, price: 4, region: "سكاكا", farms: { palms: 8 } },
  potatoes: { name: "بطاطس القريات", icon: "🥔", min: 2, max: 7, price: 3, region: "القريات", farms: { potatofield: 10 } },
  olives: { name: "زيتون دومة الجندل", icon: "🫒", min: 2, max: 8, price: 4, region: "دومة الجندل", farms: { olive: 8 } }
};
export const FOOD_PEOPLE_PER_UNIT = 25;
export const FOOD_SUPPORT_POPULATION = 300;
export const FOOD_BALANCE_VERSION = 2;
export function foodRates(population) {
  const need = Math.max(0, Math.min(20000, Math.ceil((Number(population) || 0) / FOOD_PEOPLE_PER_UNIT)));
  return { need, support: Math.min(need, FOOD_SUPPORT_POPULATION / FOOD_PEOPLE_PER_UNIT) };
}
export const FOOD_IDS = Object.keys(FOOD);
export const marketQuantityLimit = (id) => Object.hasOwn(FOOD, id) ? 200000 : 2000;
/** All values use the same in-game day as the rest of the town. */
export function foodDaily({ need, support, production }) {
  const local = FOOD_IDS.reduce((sum, id) => sum + (production[id] || 0), 0);
  return { need: need * HOURS, production: local * HOURS, support: support * HOURS, balance: (local + support - need) * HOURS };
}
export const foodDayGap = (daily, stock) => Math.max(0, -daily.balance - stock);
export const foodReserve = (food) => Math.max(0, -foodDaily(food).balance) / 2;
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
