# الميناء والسفن — الخطة المعتمدة (2026-12-05)

Approved by the owner in chat, step by step. Nothing here is live yet: the trial
(standalone artifact) comes first, then the game only after «ارفع».

## Where and when
- Every player has a sea OUTSIDE the current map edge (it touches no existing building); the port is built on it.
- The port opens at stage محافظة. Tapping the port itself opens its panel (no extra button).

## Ships (times in real minutes)
| # | ship | trip | catch per trip (base) | build: fish | build: money | opens at |
|---|---|---|---|---|---|---|
| 1 | قارب تجديف | 15 | 30 ساردين | — | free | محافظة |
| 2 | زورق خشبي | 20 | 33 ساردين، 27 سلمون (60) | 200 ساردين | 50,000 | محافظة |
| 3 | سفينة شراعية | 30 | 50/40/30 ساردين/سلمون/تونة (120) | 200 سلمون | 150,000 | محافظة |
| 4 | سفينة الصواري الثلاث | 40 | 62/50/38 + 25 مفلطح + 25 صافي (200) | 160 تونة | 400,000 | محافظة |
| 5 | سفينة صيد كبيرة | 50 | 98/78/58/39/39 + 19 مهرج + 19 هامور (350) | 100 مفلطح + 100 صافي | 1,200,000 | حاضرة |
| 6 | سفينة صيد عملاقة | 60 | 166/133/100/66/66/33/33 + 2 حوت + لولو ~1 in 3 trips (600) | 60 مهرج + 60 هامور | 3,000,000 | الحاضرة الكبرى |

- Catch varies a little per trip. A full ship stops fishing early and waits.
- Ships never come home by themselves: the player recalls them.
- Build times: 10 min, 30 min, 1 h, 3 h, 6 h (ships 2..6).

## Ship upgrades (each +20% of base capacity, 3 per ship)
| ship | 1 | 2 | 3 |
|---|---|---|---|
| قارب تجديف | 100 ساردين | 200 | 300 |
| زورق خشبي | 80 سلمون | 160 | 260 |
| سفينة شراعية | 90 تونة | 180 | 300 |
| الصواري الثلاث | 50 مفلطح + 50 صافي | 100+100 | 160+160 |
| صيد كبيرة | 40 مهرج + 40 هامور | 80+80 | 120+120 |
| صيد عملاقة | 100 مهرج + 100 هامور | 200+200 + 4 حوت | 300+300 + 8 حوت + 2 لولو |

## Port levels (ships owned + warehouse)
| level | ships | warehouse | cost |
|---|---|---|---|
| 1 | 2 | 1,500 | — |
| 2 | 3 | 3,000 | 300 ساردين + 200 سلمون |
| 3 | 4 | 5,000 | 400 سلمون + 300 تونة |
| 4 | 5 | 8,000 | 400 تونة + 200 مفلطح + 200 صافي |
| 5 | 6 | 12,000 | 200 مهرج + 200 هامور |

Expected pace (fish saved, not sold): active player (~7 rounds/day) full fleet ~10 days,
everything upgraded ~3 weeks; casual (~3/day) ~3.5 and ~7 weeks.

## Building the port (owner, 7 Dec 2026)
- «كل المدن مفروض عندها ميناء بس لازم يبنونه»: from «محافظة» every town builds its port once (500,000 riyals, 1 hour;
  `PORT_BUILD` in js/port.js, open to change). It comes with the rowing boat. Ports from before stay built.

## «هجمة وحدة» (owner, 7 Dec 2026)
- A bigger town that caught a thief may pick «هجمة وحدة» within its hour: it goes into the thief's town from «القيادة» and
  strikes once with all it can launch at once (one salvo of its pads and bases, or one navy missile). Not a war: no
  relation changes, it is only an answer. The pass lasts one hour (js/port-raid-server.js `right`, js/port-navy-server.js).

## Fish and spoilage
- Fish build ships, upgrade ships and upgrade the port. UPDATE (owner, 6 Dec 2026): fish are sold in «سوق الجوف», the
  market another agent builds on the branch `feature/jouf-market` (not on main yet). There fish is one food, «أسماك»
  (🐟, 3–9 a unit, `js/jouf-market.js`), kept in the town's food store; the port moves its catch in with
  `importMarketFish(plot, quantity, operation, withdraw)` (`js/jouf-market-server.js`), then the player lists it for sale.
- A ship that finished and waits at sea more than 1 hour loses 10% of its load each hour, at most half.
  Fish in the warehouse never spoil.

## Protection (replaces the guard levels)
- Bought by stage: محافظة 150,000 · حاضرة 400,000 · الحاضرة الكبرى 800,000 (approved by the owner, 6 Dec 2026).
- Lasts 8 hours: nobody can rob your ships. Can be bought once every 24 hours.
- A robbery (no protection): takes 30% of the ship's catch (up to the thief's hold) over 3 minutes.

## Repairs after a missile (by stage, approved 6 Dec 2026)
- Ship: 30,000 / 100,000 / 200,000. Port: 100,000 / 300,000 / 600,000.

## Robbery (real players)
- Visit any player's city; tap one of their ships at sea; choose «سرقة».
- One of your ships in port appears at once beside it, steals for 3 minutes, up to its own capacity, then returns at once; fish go to your warehouse.
- Anyone can rob anyone. The thief's name is shown.
- Caught ("كشف"): the owner taps the thief's ship while it steals → the robbery is cancelled, the fish
  go back, the thief's ship returns empty.
- When a robbery finishes, the robbed ship returns home at once with what is left.
- A ship can be robbed only once per trip.
- Small/big = stage. A small player whose robbery of a bigger one SUCCEEDED cannot be attacked for it.
  If the bigger one CAUGHT him, for 1 hour the bigger one picks ONE: a single attack on him, destroy the
  ship he robbed with (PERMANENT: the ship and its upgrades are gone; he must build it again from the yard), or demand compensation = twice the fish he tried to steal
  (paid in fish) within 15 minutes; unpaid → the bigger one picks: declare war on him, or forgive him.
- Reward for catching scales with the stage. Everything is decided on the server.

## War
- Missiles can hit the port: ships moored in port are damaged (no fishing until repaired), 20% of the
  warehouse burns, the port sends nothing until repaired. Shields protect it.
- In a war (owner, 2026-12-06), the enemy can fire at your ships AT SEA from the war room, and you at his.
  A ship hit in war is NEVER destroyed: half its catch burns, it returns to port damaged, and the repair
  (money by stage) takes time by the weapon, using the game's damage names:

  | weapon | damage | repair time |
  |---|---|---|
  | drones (شاهين، صقر) | خفيف | 30 min |
  | طويق / النفود | متوسط | 2 h |
  | state missiles (كروز، الرعد، الشبح، البرق) | شديد | 4 h |
  | الزلزال، الإعصار، الطوفان، النيزك | متعطل | 8 h |

- Protection (8 h) also stops war hits on ships at sea; air defence can intercept as in any war.
- Permanent destruction exists only in the robbery rule above (a bigger player who caught the thief).

## Release checklist
- Server-side timers (ships fish while offline; notification when done); no client-side timing trust.
- Old saves: existing players get an empty port with the rowing boat; nothing else changes.
- Arabic note at the top of WHATS_NEW.items + bump WHATS_NEW.v.

## Pearls (owner, 2026-12-06)
- Only the giant fishing ship finds pearls. Each trip has a chance that grows with its upgrades, and more pearls at the top:

  | giant ship | chance a trip | pearls when found |
  |---|---|---|
  | no upgrade | 25% | 1 |
  | upgrade 1 | 30% | 1 |
  | upgrade 2 | 35% | 1–2 |
  | upgrade 3 | 40% | 1–3 |

- Pearls are kept apart from the fish warehouse. They pay for everything in the naval base.

## «الميناء الحربي» (owner, 2026-12-06)
- Beside the fishing port; opens at الحاضرة الكبرى. Building, ships, upgrades and missiles all cost pearls, plus fish and money.
  Every money price stays under 10 million (owner).
- Models are made by us (no CC0 warship of luxury quality was found): a modern guided-missile battleship, a black attack submarine,
  and the base (concrete quay, long pier, command building with radar, hangar, floodlights, coastal battery).

  | | pearls | fish | money | build |
  |---|---|---|---|---|
  | naval base | 10 | 500 هامور + 500 مهرج | 4,000,000 | 6 h |
  | submarine | 15 | 10 حوت + 300 هامور | 6,000,000 | 12 h |
  | battleship | 25 | 20 حوت + 500 هامور | 9,000,000 | 24 h |

- Upgrades (3 per warship): 5 pearls + 300 هامور + 1M; 10 + 500 هامور + 5 حوت + 2M; 15 + 800 هامور + 10 حوت + 3M.
  Each: power +15%, reload 20% faster.
- Missiles (only in a war):
  - «توماهوك» from the battleship: long-range cruise missile on the enemy's city (targeted from the war room in the game);
    hard to intercept. Shot: 1 pearl + 300,000; reload 6 h; power 70.
  - «الكاسر» from the submarine (the owner wanted a name with more weight than «القرش»): ballistic cluster missile on
    his ships or his town (see below); on a ship, damage «شديد» (4 h repair). Shot: half a pearl + 150,000; reload 4 h; power 60.
- Every launch is from «القيادة» (the war room), never from the port (owner, 6 Dec 2026: «هذولي أدوات حرب فا تشوفهم
  بالقيادة وتطلق»). The room shows the battleship and the submarine as launchers (ready / reloading / being built), the
  pearls and money, a card per weapon, and the strikes on the enemy's fishing ships at sea. The port's «الحربي» tab only
  builds and upgrades, with a button that opens «القيادة».
- Targets are always the player's choice (owner, 6 Dec 2026: «أنا أحدد بالمدينة»): from «القيادة» you open the enemy's
  town and tap. توماهوك: any place in the town (blast radius like the other missiles; mosques never). الكاسر: one of his
  fishing ships at sea, or any place in his town (see the strength below). The launch plays in your sea,
  then a cut to his town where the missile comes in and lands on the chosen spot.
- Strength (the owner, 6 Dec 2026): توماهوك hits a small spot (blast radius about 1.7 houses' spacing) but flattens
  everything in it, flies very low and weaves, so it is hard to intercept (the trial shows their air defence firing and
  missing). الكاسر covers a very wide area (radius about 4.6): the middle (about 2.7) goes down, the rest is damaged
  (medium to strong); its blast is the big one: a great flash, a shock dome, a wall of dust, a fire column under a dark cap.
- الكاسر is BALLISTIC (the owner, 6 Dec 2026: «ودي انه بالستي مو مع الأرض»): the submarine fires it from a vertical
  tube under water, it breaks the surface standing up, lights above the sea and climbs out of sight; its glowing warhead
  then comes back down. It no longer skims the sea.
- الكاسر is a CLUSTER missile (the owner, 6 Dec 2026: «قنابل انشطارية»): the whole missile comes down nose first, opens
  over the target, and its small bomblets spread over the whole circle (or around the ship) and go off one after another.
- Interception (the owner, 6 Dec 2026): توماهوك 10% to 20% by the enemy's defence, never above 25%; الكاسر 20% to 40%.
  His fishing ships count as part of his town: the same chances. Caught = it blows up in the air and does nothing.
- توماهوك can also hit his fishing ships at sea (the owner, 6 Dec 2026), like الكاسر: severe damage, half the catch burns.
- Launch looks, after the real ones:
  - توماهوك (Mk 41 VLS): the cell hatch opens, gas throws the missile out, the booster lights clear of the deck in a
    white cloud, it climbs steeply and pitches over, the booster falls into the sea, the wings and fins spring out and it
    cruises off low over the sea.
  - الكاسر (ballistic, cluster): see above; the submarine comes back up after the launch.
- Money above ~4.9M needs more central vaults or a state's central bank: the warships are a late-game goal.
