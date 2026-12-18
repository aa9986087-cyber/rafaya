// «الميناء» (the owner, 5–7 Dec 2026; docs/PORT_PLAN.md): the rules the server and the game share. Every town from
// «محافظة» has a sea outside its map with a fishing port: six ships that fish in real minutes (also while the mayor is
// away), a warehouse of fish, upgrades paid in fish, eight hours of protection, and pearls from the giant ship.
// The server decides everything (js/port-server.js); the game only shows it.

export const PORT_ERA = 3; // «محافظة»
export const PORT_FISH = {
  sardine: { name: "ساردين" }, salmon: { name: "سلمون" }, tuna: { name: "تونة" }, flat: { name: "مفلطح" },
  safi: { name: "صافي" }, clown: { name: "مهرج" }, hamour: { name: "هامور" }, whale: { name: "حوت" }
};
export const PORT_FISH_IDS = Object.keys(PORT_FISH);
// trip: real minutes; catch: a full trip before upgrades; money/fish: to build it; build: minutes in the yard; era: opens at
export const PORT_SHIPS = [
  { name: "قارب تجديف", trip: 15, catch: { sardine: 30 }, money: 0, fish: {}, build: 0, era: 3,
    upg: [{ sardine: 100 }, { sardine: 200 }, { sardine: 300 }] },
  { name: "زورق خشبي", trip: 20, catch: { sardine: 33, salmon: 27 }, money: 50000, fish: { sardine: 200 }, build: 10, era: 3,
    upg: [{ salmon: 80 }, { salmon: 160 }, { salmon: 260 }] },
  { name: "سفينة شراعية", trip: 30, catch: { sardine: 50, salmon: 40, tuna: 30 }, money: 150000, fish: { salmon: 200 }, build: 30, era: 3,
    upg: [{ tuna: 90 }, { tuna: 180 }, { tuna: 300 }] },
  { name: "سفينة الصواري الثلاث", trip: 40, catch: { sardine: 62, salmon: 50, tuna: 38, flat: 25, safi: 25 }, money: 400000, fish: { tuna: 160 }, build: 60, era: 3,
    upg: [{ flat: 50, safi: 50 }, { flat: 100, safi: 100 }, { flat: 160, safi: 160 }] },
  { name: "سفينة صيد كبيرة", trip: 50, catch: { sardine: 98, salmon: 78, tuna: 58, flat: 39, safi: 39, clown: 19, hamour: 19 }, money: 1200000, fish: { flat: 100, safi: 100 }, build: 180, era: 4,
    upg: [{ clown: 40, hamour: 40 }, { clown: 80, hamour: 80 }, { clown: 120, hamour: 120 }] },
  { name: "سفينة صيد عملاقة", trip: 60, catch: { sardine: 166, salmon: 133, tuna: 100, flat: 66, safi: 66, clown: 33, hamour: 33, whale: 2 }, money: 3000000, fish: { clown: 60, hamour: 60 }, build: 360, era: 5, pearls: true,
    upg: [{ clown: 100, hamour: 100 }, { clown: 200, hamour: 200, whale: 4 }, { clown: 300, hamour: 300, whale: 8, pearl: 2 }] }
];
// the owner (7 Dec 2026): three ships at most; a town with more from before keeps them but can't build another
export const PORT_LEVELS = [
  { ships: 2, wh: 1500, cost: {} },
  { ships: 3, wh: 3000, cost: { sardine: 300, salmon: 200 } },
  { ships: 3, wh: 5000, cost: { salmon: 400, tuna: 300 } },
  { ships: 3, wh: 8000, cost: { tuna: 400, flat: 200, safi: 200 } },
  { ships: 3, wh: 12000, cost: { clown: 200, hamour: 200 } }
];
export const PORT_UP = 0.2; // each upgrade: +20% of the ship's base catch
export const PORT_PEARL = [[0.25, 1, 1], [0.3, 1, 1], [0.35, 1, 2], [0.4, 1, 3]]; // the giant ship by its upgrades: [chance a trip, least, most]
// the port's clock: one minute of the rules in ms (the trial copy makes it a second, js/preview.js)
export const PORT_CLOCK = { min: 60000, navy: 1 }; // navy: the trial runs the warships' hours faster still
const portHour = () => 60 * PORT_CLOCK.min;
export const PORT_PROTECT = { money: { 3: 150000, 4: 400000, 5: 800000 }, hours: 8, everyHours: 24 };
export const portProtectMs = () => PORT_PROTECT.hours * portHour();
export const portProtectEvery = () => PORT_PROTECT.everyHours * portHour();
export const PORT_SPOIL = { afterHours: 1, perHour: 0.1, most: 0.5 }; // a full ship left at sea: 10% an hour after the first, half at most

/** How much a ship brings home from a full trip, before the trip's own luck. */
export const portCap = (id, up = 0) => Object.fromEntries(Object.entries(PORT_SHIPS[id].catch).map(([k, n]) => [k, Math.round(n * (1 + PORT_UP * up))]));
export const portSum = (load) => Object.values(load || {}).reduce((a, b) => a + (b || 0), 0);
export const portTripMs = (id) => PORT_SHIPS[id].trip * PORT_CLOCK.min;
export const portBuildMs = (id) => PORT_SHIPS[id].build * PORT_CLOCK.min;
export const portProtectPrice = (era) => PORT_PROTECT.money[Math.max(3, Math.min(5, era))];

/**
 * A ship at sea, now: what it holds (the trip's roll, as far as it has fished, less what spoiled), and whether it is full.
 * s: { at, roll } — at: when it left; roll: the catch of the whole trip, decided when it left.
 */
export function portAtSea(id, s, now) {
  const ms = portTripMs(id), k = Math.max(0, Math.min(1, (now - s.at) / ms)), full = k >= 1;
  const late = full ? Math.max(0, now - s.at - ms - PORT_SPOIL.afterHours * portHour()) : 0;
  const spoil = Math.min(PORT_SPOIL.most, Math.floor(late / portHour() + (late > 0 ? 1 : 0)) * PORT_SPOIL.perHour);
  const load = {};
  for (const [f, n] of Object.entries(s.roll || {})) load[f] = Math.floor(Math.floor(n * k) * (1 - spoil));
  if (s.lost) for (const [f, n] of Object.entries(s.lost)) load[f] = Math.max(0, (load[f] || 0) - n); // taken from it at sea (a robbery, a hit)
  return { load, full, spoil, fullAt: s.at + ms };
}

// A robbery (the owner, 5–6 Dec 2026): one of your ships goes to another town's ship at sea and takes 30% of what it
// holds (up to its own hold) over 3 minutes; the owner can catch it in that time. Caught by a town of its stage or bigger (the owner, 8 Dec 2026: the same stage too), the thief owes:
// for one hour that town picks the ship's sinking, twice the fish within 15 minutes, or to forgive (unpaid: war or forgive).
export const PORT_RAID = { take: 0.3, mins: 3, reward: { 3: 15000, 4: 40000, 5: 100000 }, rightHours: 1, compMins: 15 };
export const portRaidMs = () => PORT_RAID.mins * PORT_CLOCK.min;
export const portRightMs = () => PORT_RAID.rightHours * 60 * PORT_CLOCK.min;
export const portCompMs = () => PORT_RAID.compMins * PORT_CLOCK.min;
/** What a thief's ship takes from a load: 30% of each fish, cut down together to the thief's hold. */
export function portSteal(load, hold) {
  const want = Object.fromEntries(Object.entries(load || {}).map(([k, n]) => [k, Math.floor((n || 0) * PORT_RAID.take)]).filter(([, n]) => n > 0));
  const sum = portSum(want); if (sum <= hold) return want;
  const k = hold / sum; return Object.fromEntries(Object.entries(want).map(([f, n]) => [f, Math.floor(n * k)]));
}

// Building the port (the owner, 7 Dec 2026: «كل المدن مفروض عندها ميناء بس لازم يبنونه»): from «محافظة» a town builds it
// once; it comes with the rowing boat.
export const PORT_BUILD = { money: 500000, mins: 60 };
export const portBuildPortMs = () => PORT_BUILD.mins * PORT_CLOCK.min;

// War on the port (docs/PORT_PLAN.md «War»): a hit ship is never destroyed: half its catch burns, it comes home damaged,
// and its repair (riyals by stage) takes time by the weapon. A hit port: its moored ships are damaged, 20% of the
// warehouse burns, and it sends nothing out until it is repaired.
export const PORT_HURT = [{ name: "خفيف", mins: 30 }, { name: "متوسط", mins: 120 }, { name: "شديد", mins: 240 }, { name: "متعطل", mins: 480 }];
/** How bad a weapon's hit is on the sea (W: its WEAPONS entry): drones light, طويق/النفود medium, the state's and the
 *  navy's missiles and the planes' bombs severe, the destructive ones out of action. */
export const portHurtOf = (W) => W.heavy ? 3 : W.kind === "drone" ? 0 : W.state || W.navy || W.kind === "jet" ? 2 : 1;
export const portHurtMs = (tier) => PORT_HURT[tier].mins * PORT_CLOCK.min;
export const PORT_FIX = { ship: { 3: 30000, 4: 100000, 5: 200000 }, port: { 3: 100000, 4: 300000, 5: 600000 } };
export const portFixPrice = (what, era) => PORT_FIX[what][Math.max(3, Math.min(5, era))];
export const PORT_BURN = 0.2; // of the warehouse, when the port is hit

// «الميناء الحربي» (docs/PORT_PLAN.md): from «الحاضرة الكبرى»; its base, the submarine and the battleship cost pearls, fish
// and riyals; three upgrades each (+15% power, 20% quicker reload); each fires its own missile from «القيادة».
export const NAVY_ERA = 5;
export const NAVY = {
  base: { name: "الميناء الحربي", pearl: 10, fish: { hamour: 500, clown: 500 }, money: 4000000, hours: 6 },
  // the owner (7 Dec 2026): the submarine is the stronger one, so it costs and takes more than the battleship
  sub: { name: "الغواصة", pearl: 25, fish: { whale: 20, hamour: 500 }, money: 9000000, hours: 24, fire: "kasir" },
  bs: { name: "البارجة", pearl: 15, fish: { whale: 10, hamour: 300 }, money: 6000000, hours: 12, fire: "toma" }
};
export const NAVY_UP = [
  { pearl: 5, fish: { hamour: 300 }, money: 1000000 },
  { pearl: 10, fish: { hamour: 500, whale: 5 }, money: 2000000 },
  { pearl: 15, fish: { hamour: 800, whale: 10 }, money: 3000000 }
];
export const NAVY_SHOT = { toma: { ship: "bs", pearl: 0.5, money: 150000, hours: 4 }, kasir: { ship: "sub", pearl: 1, money: 300000, hours: 24, fixed: true } }; // the submarine: once every 24 h, upgrades don't shorten it (the owner, 18 Dec 2026)
export const navyHoursMs = (h) => h * 60 * PORT_CLOCK.min * (PORT_CLOCK.navy || 1);
export const navyBoost = (up) => 1 + 0.15 * (up || 0);
export const navyReloadMs = (w, up) => Math.round(navyHoursMs(NAVY_SHOT[w].hours) * (NAVY_SHOT[w].fixed ? 1 : Math.pow(0.8, up || 0)));
