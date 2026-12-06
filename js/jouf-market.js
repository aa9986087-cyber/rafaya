// One ration feeds up to one hundred residents for one game hour.
export const FOOD = {
  wheat: { name: "قمح", icon: "🌾", min: 2, max: 7, price: 4, farms: { pivot: 12 } },
  vegetables: { name: "خضار", icon: "🥬", min: 2, max: 8, price: 5, farms: { veg: 5 } },
  meat: { name: "لحوم", icon: "🥩", min: 3, max: 10, price: 6, farms: { pen: 4 } },
  fish: { name: "أسماك", icon: "🐟", min: 3, max: 9, price: 5, farms: {} }
};
export const FOOD_IDS = Object.keys(FOOD);
export const MARKET_MAX_QUANTITY = 2000;
export const FOOD_FARMS = new Map(FOOD_IDS.flatMap(id => Object.entries(FOOD[id].farms).map(([farm, rate]) => [farm, { id, rate }])));
