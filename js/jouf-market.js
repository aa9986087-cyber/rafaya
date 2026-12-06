import { worldPlace } from "./data.js";

// A ration feeds up to 100 residents for one game hour. Premium crops use the same unit.
export const FOOD = {
  wheat: { name: "قمح", icon: "🌾", min: 1, max: 4, price: 2, farms: { wheatfield: 6, pivot: 16 } },
  vegetables: { name: "خضار", icon: "🥬", min: 1, max: 6, price: 3, farms: { veg: 7 } },
  meat: { name: "لحوم", icon: "🥩", min: 2, max: 8, price: 4, farms: { pen: 6 } },
  fish: { name: "أسماك", icon: "🐟", min: 2, max: 9, price: 5, farms: {} },
  dates: { name: "تمور سكاكا", icon: "🌴", min: 2, max: 10, price: 5, region: "سكاكا", farms: { palms: 8 } },
  potatoes: { name: "بطاطس القريات", icon: "🥔", min: 2, max: 9, price: 4, region: "القريات", farms: { potatofield: 10 } },
  olives: { name: "زيتون دومة الجندل", icon: "🫒", min: 2, max: 10, price: 5, region: "دومة الجندل", farms: { olive: 8 } }
};
export const FOOD_IDS = Object.keys(FOOD);
export const MARKET_MAX_QUANTITY = 2000;
export const FOOD_FARMS = new Map(FOOD_IDS.flatMap(id => Object.entries(FOOD[id].farms).map(([farm, rate]) => [farm, { id, rate }])));
export const FOOD_REGIONS = Object.fromEntries(FOOD_IDS.filter(id => FOOD[id].region).map(id => [FOOD[id].region, id]));
export const foodPlace = (plot) => Number.isSafeInteger(plot) ? worldPlace(plot) : "";
export function foodEffects(coverage) {
  const shortage = 1 - Math.max(0, Math.min(100, Number.isFinite(coverage) ? coverage : 100)) / 100;
  return { mood: Math.round(shortage * 15), growth: Math.round(shortage * 30) };
}
