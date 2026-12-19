# NOW — the work in progress (the hand-over sheet)

> **The owner works with several AIs on this project (two Claude accounts and Codex).** When one runs out of
> its limit, the owner opens another and says only **«كمل الشغل»** (or «كمّل»). That means: read this file,
> then carry on from «وين وقفنا» below, on the branch it names, keeping the house rules in `PROJECT_MAP.md`.
>
> **Every AI keeps this file true while it works**, so that whoever comes next can carry on with no
> explanation from the owner:
> - after each finished step, commit and push to your **work branch** (never `main` without «ارفع»);
> - and update «وين وقفنا» here in the same push: what the owner asked (their words), what is done, what is
>   left in order, the branch, and what is not tested yet.
> - Keep it short: replace the old state, do not pile up history (git keeps the history).

---

## وين وقفنا (2026-12-19, Claude)

**Released to main, no note** (the owner: «ايه ارفع بدون نشره ووقف الاعلانين القديمه» + «قبل لا ترفع … ليكون تاخر اللعب والمزامنه؟»;
measured first, the released version against this one on two local servers (scratchpad `e2e/compare.cjs`), a minute in town after
opening the cup once: cup asks 19 → 2, the town's sync the same (war/state 3 asks, 9 ms; 9 sync asks, 11 ms). The two old notices
are gone from `zeroEnter` (`js/ui-zero.js`; `warNotice`, `clockNotice` and its names list deleted): a new player gets «كلمة من القلب»
and the military count only.) Live 1c610a3 (key 691ba6bb6d), smoke ok live ×3, the new `js/cup.js`, `cup/app.js`, `cup/teams.js` and
`js/ui-zero.js` served; 12 min after: 2,372 requests, no error (one «client disconnected» warn, as before). This NOW line is on the work
branch only (a push of docs alone to main would restart the server for nothing).
Before it (the owner: «ابيك تراجع كل الامور وتستكشف الاخطا وكل شي راجع اللعبه … واختبر كل شي»):
a review after the cup launch. Live server checked first: no errors, a short CPU rise at the launch (16 s a minute), sockets 16 → 29.
Played the real game as a plain player on a local copy of the server (scratchpad `e2e/`, real Worker on node:sqlite + Playwright). Fixed:
- **Load:** every player in town asked the whole cup page every 15 s (~63 KB) and each ask scored every live match (`cupSweep`). Now the
  game asks the light `/world/cup` every 30 s (~0.3 KB; `gate` = `gateOf` in the cup core: city, paid, members, bot; it also puts his
  town in the season, `cupSee` in `src/worker.js`); players' requests score the matches at most every 15 s (`cupSweptAt`), a strike scores
  only its own match (`cupScored(id)` → `cupSweep(only)`); a light record reads no save. The closed cup page kept asking every 4 s for
  the whole session: now it rests while the game has it closed (`away()` in the centre's `app.js`; `openCenter` wakes it).
- A paid player below «حاضرة» got «المشاركة تبدأ من مرحلة حاضرة» and no form (the server allowed him): `teams.js` follows `s.real`.
- Texts: a one-member alliance is told it takes part alone; the empty invite list; the countdown box counts «٧ أيام و٢٣س» like the
  buttons (`cupHypeCard`); the chip no longer covers «أنشئ تحالفك»; a stray «·» in the coin sheet; the HUD coin updates on closing the cup.
- Control panel: coins to a town number that doesn't exist were accepted (`townName` says «مدينة» for any number): refused now.
Tests in `test/cup.test.mjs`; 287 game + 50 trial pass, smoke ok. Cup branch 673ec4f.
Not done: the season is one JSON row saved whole on each strike in a match (fine now; split it if matches get heavy).

**Released to main with notes, the cup open to everyone** (the owner: «ارفع كل شي وعلمهم بالنشره وقدامهم ان بدا عداد البطوله وحمسهم له 🔥»):
everything below that said «waiting for «ارفع»» is on main. `cupLaunch("cup_launch_v1")` at the worker's start (`src/worker.js`, once, only with
≥200 towns): meta `cup_access` → `{mode:"all"}` (the old setting kept in the meta row `cup_launch_v1`.was; the owner closes it again from
«👁️ مين يشوف البطولة»; the launch never reopens it), a `cuphype` note to every town (box `cupHypeCard` in `js/ui-war.js`: the cup's picture,
days to alliances and draw, «🏆 شوف البطولة» = taps `#joufCup`; `.cup-hype` in `css/style.css`; shown by the notice loop in `js/main.js`), a chat
line and «نشرة الجوف». Towns in no alliance are kept light in the season row (`cupRecord(…, light)`: no buildings; whole record on an
alliance action or once in one), so the one JSON row stays small with every player in it. Notes «بدأ العد التنازلي لدوري أبطال الجوف 🔥» and
«الشات صار أنظف» (`WHATS_NEW.v.world` «2026-12-19-cup»). Tests in `test/admin-panel.test.mjs`, `test/cup.test.mjs`; 287 pass, smoke ok; the box
looked at phone-sized. **Before 27 Dec:** clear any test or made-up alliances from the live season (console «موسم جديد من الصفر» / «امسح الوهمية»).

**Released 19 Dec with the cup launch** (the owner: «ابي نضيف عمله اسمه عمله التحالف … زياده نسبه
الهجوم … الدفاع … فلوس بعملات التحالف … 2 بالميه 15 عمله، 4 بـ30، 6 بـ60، 8 بـ120، 10 بـ240 … المليون بـ20 عمله … عند ايقونه الدينار فوق …
رابط التلقرام … يصير شفاف لين الليله اللي قبل انشاء التحالف بيوم … حدث الشرح» + «اعطيهم عملات التحالف با ايقونه اللاعبين مثل دينار الجوف»):
- Coins per town on the server (`acct.acoin`, log `aclog`; `allyCoins`/`addAllyCoin`/`allyCoinMoney`, `ALLY_COIN` in `js/cup-war.js`).
  The owner adds them from the player's card «🛡️ عملة التحالف» (`POST /api/admin/acoin`, like the dinar).
- Upgrades belong to the alliance (`t.up {atk, def}` 0–5 in the cup core, `teamUp`/`raiseUp` in `core.mjs`); any member buys the next
  level. `cupGate` gives `atk`/`def` (2% a level); `resolve` multiplies a match strike's damage by (1+atk)(1−def) (`cm`; match strikes
  only, sea raids not). 20 coins → 1,000,000 riyals (gift charge + `plots.money`).
  The founder gets 50 coins once a town when his alliance is made (the owner: «ابي 50 عمله تكون للمؤسس»; `allyCoinFounder`, `acct.acoinStart`,
  called after a 200 `teamCreate` in `cupWorld`); the pay sheet, the guide and the coin sheet say it.
- The cup alliances' chats for the owner (the owner: «اقدر اشوف المحادثات بين المتحالفين صح؟» → «ايه ضيفه وخل الرسايل تنحفظ»): each line
  is kept for good in the table `cupchat` (`cupChatKeep` after a 200 `teamChat` in `cupWorld`, from `lastChat` in `core.mjs`); the season
  still keeps only 60 and drops them when a member leaves. `GET /api/admin/allychat` adds `cup` (`cupChats`: kept lines + the season's
  older ones, `teamChats`); the control panel's «🤝 شات التحالفات» shows «🏆 تحالفات البطولة» on top (town, owner, text, 📍 target,
  time; «(انحل)» for a gone alliance), the search covers it. Test in `test/cup.test.mjs`; looked at headless with sample data.
- Worker: `/world/cup` answers `coin` (`cupCoin`); `{coin:"atk"|"def"|"money"}` spends (`cupCoinBuy`, in a `txn`). `cupDates().coins`
  = when the bot's link lights up (default the day before `ally`: Sat 26 Dec 8 PM); a third field in «📅 المواعيد».
- Game (`js/cup.js`): the coin (`coinSvg`, navy with a gold shield) under the dinar at the top (`.coinStack`, both small); its sheet
  `coinSheet` (balance, the bot link faded with a countdown until its time, the two 5-step bars, the million, two taps to confirm);
  a third date card; the guide's section «عملة التحالف» (`#gCoin`, price table). Styles at the end of `trials/jouf/city.css`.
- Tests: `test/cup.test.mjs` (give, buy, money, whole alliance), `test/cup-war.test.mjs` (damage), `core.test.mjs`; 286 game + 50
  trial pass, smoke ok. Looked at with stand-in modules headless (scratchpad `hub/shot2.cjs`); not in the real game or on a phone.

**Released 19 Dec with the cup launch** (the owner: «أيقونة البطولة وأيقونة أنشئ فريقك أبي يكون عليهم
وقت … بالأيام وبساعات … أنشئ تحالفك … يوم الأحد» → «مو بداية البطولة يوم الثلوث … بداية القرعة يوم الثلوث، القرعة وتقفل التسجيل» → «اللي يضغط
على أيقونة البطولة أو … إنشاء التحالف، تطلع له … خيار التعليمات … تشرح … القوائم، الأزرار، كل شيء … بسيط … ممتع»):
- Server: `cupDates()` in `src/worker.js` (meta `cup_dates`, default `ally` Sun 27 Dec 2026 and `draw` Tue 29 Dec 2026, 8 PM Saudi time =
  17:00 UTC); `/world/cup` without req answers `{open, dates, now}`; before `ally` a player (not `DEV_PLOT`) gets 403 «إنشاء التحالفات يفتح …»
  for `CUP_ALLY_ACTIONS` (teamCreate/Invite/Join/Accept/Request/Register). The draw date only counts down: the developer still closes
  registration and draws from the console. Control panel: «📅 المواعيد» in the cup bar (`cupWhenBox` in `admin.html`, Saudi time fields).
- Game (`js/cup.js`): a red chip «⏳ ٨ أيام ٥س» on «أنشئ تحالفك» (to `ally`) and «البطولة» (to `draw`), `.cupClock` in `trials/jouf/city.css`;
  both buttons open `hub()` (the two dates, «📖 شرح البطولة», «🏆 ادخل البطولة» or «🛡️ أنشئ تحالفك» → `paySheet`; before `ally` no way in);
  `guide()` = the whole cup explained (what, dates, 4 steps, draw, match, who wins, after, protection, prizes and titles, every centre button).
  Then (the owner: «بدل الفيسات با ايقونات فخمه»): no emoji in the hub, the guide or the chips: gold line icons (`ic()` in `js/cup.js`,
  the game's `ICON_PATHS` + dice/tree/eye, one gradient `#cupGold`) in dark tiles with a gold rim (`.gi` in `city.css`).
- Tests: `test/cup.test.mjs` (dates, early join refused, setter); 285 game + 49 trial pass, smoke ok. Looked at with the real `js/cup.js`
  and stand-in game modules headless (scratchpad `hub/`); not in the real game or on a phone. Players still see nothing (access unchanged).

**Released 19 Dec with the cup launch** (the owner: «ابي بجنب اسمه بالشات او اي مكان … زي التايتلات
… ابي يكون بطل الجوف 1»): cup titles. The prize form's «الشارة» is now «اللقب جنب اسمه» (defaults بطل الجوف / وصيف الجوف / نخبة الجوف, then « S1» for the season (the owner: «خل فيه حرف S عشان يرمز للموسم 1»);
the old never-shown words map to them, `titleOf`/`titleTag` in `extras.mjs`); the season's number is added (`seasonNo` in `core.mjs`,
`pendingPayouts` sends `tag` and `rank`). `cupPrize` keeps `tag`, `tier` in the `cupprize` row; `mapTags` (`js/jouf-server.js`) gives
`cup: [{t, tier}]` (best first); `cupTitleHtml` (`js/ui-jouf.js`) draws a gold/silver/bronze pill with a slow shine (`.cup-title` in
`css/style.css`), by the town in the chat (the best one) and on the map card (all). **The chat changed for everyone** (the owner, after
seeing it crowded: «مايحتاج يطلع اسم الشخص تكفي اسم ديرته والاوسمه اللي كل 3 ايام مايحتاج تطلع بعد»): each line is signed by its town
alone (`chat-who`, tap = the town as before; no town → the name), with its flag, crown, the alliance as its badge alone in its colour (`townTagHtml(tag, true)`, `.jf-ally-tag.slim`; the owner: «خل التحالف بس يطلع علم له مو اسمه»; the map card keeps the name) and cup title; the player's name and the
medals are no longer shown in the chat (still on the map card and the war room); the time and 🚩 moved under the text (`.chat-foot`).
The prizes page shows a preview of the pill. Nothing
shows until a real season's prizes are paid. Tests: `test/cup-war.test.mjs`, `extras.test.mjs`; 49 trial + 285 game pass, smoke ok.
Shown to the owner as pictures (scratchpad `titles/`, mock markup with the game's CSS; the real chat not opened headless). Not shown: the war room's card. No release note yet (the chat change is visible to players: ask the owner about a note at «ارفع»).

**Released to main, no note, only the developer's town sees the cup** (the owner: «ارفع واهم شي مايشوفونه الاعبين»; live 598e163 with main's 200-players gift merged in, smoke ok live ×3, the new cup files served; who sees it unchanged) (the owner: «رسمه المواجهه مو كانت موجوده قبل؟» →
«ماتقدر تسوي انه شكل الديره الحقيقي» → «مو زي فخامه اللي سويته بالتجربه» → «الاماكن الاطلاق تكون دايم من النص … ووصول الضربه
دقيق مكانه / الخريطه بس تصغر وتكبر ماتلف» → «حطها بالتجربة وورني»): the real match's map now draws every town as it is.
- Server: `cupPlan(plot)` in `src/worker.js` answers the cup page's `/api/plan?plot=` (through `/world/cup` and `/admin/cup` req):
  a cup town's whole layout packed (3 chars a tile: building in `ids` + level; `terr` ground letters; `spans`, `roads`) and its
  war damage now (`dmg` rows [x,y,wd,flat]); only towns in the cup (404 else); kept per save (`cupPlans`, 16 towns).
  `cupShots` (`js/cup-war.js`) adds `x,y` = where the strike came down (middle of its area, else its aim); `setLoss` keeps them.
- Cup page: `public/real-map.js` (persistent stage across redraws): towns baked once with the game's far meshes, instanced
  (`makeTownBaker` in `battle-models.js`), on the trial map's background/plates/flights (`battle-map.js` exports them). Strikes
  fly from each town's middle (launchers stay hidden), land on `x,y`; the town is fetched and baked again after it lands.
  Zoom (pinch, wheel, ＋ － ⤢, tap a town); at full view no sliding, zoomed in a finger moves it («خل اقدر الف يمين يسار ياقربت»). One town each: one above the other; more: two columns.
  No 3D → the old SVG `realMap`. Feed under it without the launcher's name.
- Tests: `test/cup.test.mjs` (plan), `test/cup-war.test.mjs` (x,y); 49 trial + 283 game pass, smoke ok. Trial artifact a763f297…
  «٥ · مواجهة حقيقية»: the 8 made-up towns take the shapes of الايطريه and حاره ابو النار (`plans.js` from the live public town
  route, turned 4 ways). Example page ea96a762… (the two towns alone). Not tried on a real phone (memory/speed of baking 4 towns).

**Released to main with the map above, no note** (the owner: «وش بقي من امور البطوله؟» → «جائزه البطل انا احدده /
والدفع ايه انا يدوي» → «ايه سو الاثنين وورني تجربة»):
- The real match's map (`realMap` in `public/battle.js`, `.rm-*` in `battle.css`): both alliances' towns, each ring filling red with its
  harm, the newest 12 strikes flying from town to town (stopped ones break off with ✕), the last three in words. Data: `cupShots` in
  `js/cup-war.js` (op rows with `cup` = the match) → `cupScore().shots` → `setLoss(…, shots)` (`m.shots`, 30 at most) in `core.mjs`.
- Season prizes (the owner sets them): «الجوائز» (`rewards` in `public/extras.js`, `configureRewards`/`payRewards` in `extras.mjs`) has
  riyals, dinars and pearls per town for the champion, runner-up and semi-finalists; in the real season `payRewards` queues each real
  town (`x.payouts` with `game`, made-up towns get nothing), `cupSweep` in `src/worker.js` pays each in a `txn` (`cupPrize` in
  `js/cup-war.js`: gift card for the riyals + `plots.money`, `addDinar`, `acct.pearl`; once per key, table `cupprize`) and
  `markPayout`. The console has a «جوائز نهاية البطولة» card (`prizeCard` in `console.js`).
- Payment stays manual (the owner). Tests: `extras.test.mjs` (real prizes), `test/cup-war.test.mjs` (shots, `cupPrize`); 49 trial + 283
  game pass, smoke ok. Trial artifact a763f297… page «٥ · مواجهة حقيقية» (`real.html`, kept in the scratchpad; it plays the game's
  server with made-up strikes); looked at headless. Not tried on a real phone or with real towns.

**Released to main, no note** (the owner: «ارفعها»; live a9cfa94, smoke ok live ×3, the new cup files served): the crests, the draw's weights,
the match page fixes, the dock's «العمليات» and the war rules for a match (all below).
**Released to main, no note** (the owner: «ارفعه وسو الخطوة الجاية بعد»; live 2aa9c23, smoke ok live ×3) (before: «ابيك تشوف اللعبه اذا موجودين
100 شخص متصل تتحمل اللعبه؟»): the whole world is one Durable Object (one thread). Cloudflare's numbers: at most 32 open sockets an hour;
the busiest minutes in war evenings (17 Dec 19:00, ~16 connected, 400–750 requests a minute, 36 s of CPU in a minute = 60%); three short
overloads (15 Dec 00:16, 16 Dec 08:02 and 09:09). Fix released: `cleared()` looks the buildings up in a Map, `townInfo` keeps each
town's read save until it changes (`snapMemo`, at most 24 towns).
**Released to main, no note** (the owner: «اهم شي مايتغير عليهم شي» → «ارفع»; live e1b7b36, smoke ok live ×3, no slow/error log in the first 10 min), the next step: `sqlWarDb` (`js/warserver.js`) keeps each town's whole damage
(`list("dmg", {k1})`) in memory until one of its rows is written (put/del/delK1 drop that town; each read gets copies, `copy`);
the world object's own SQL that deletes war rows (`purgePlayer`) and a failed transaction (`txn` in `src/worker.js`, every
`transactionSync` goes through it) call `forget()`. The memory version (`memWarDb`, trial + tests) unchanged. Bench (`scratchpad/bench`,
not in the repo, now on node:sqlite): a big war's poll warm ~47 → ~17 ms, cold ~103 → ~44; war state with no war ~30 → ~12 ms.
Test in `test/war.test.mjs`; 282 pass, smoke ok. Checked before release: the whole suite run on SQLite with every remembered read compared to a fresh read: no difference (a scratch check, not kept). Left after it: each war's harm is still worked out once a minute (`hurtNow`, ~37 ms,
mostly reading its strikes).

**Released to main, no note** (the owner: «بخيار من يشوف البطوله … اذا ضغطت عليها مو اكتب اساميهم يطلع لي الناس وابحث واحط منهم» → «ارفع هذا بس»):
in the control panel's «👁️ مين يشوف البطولة» the option «👥 ديرتي وأسماء أختارها» lists the players (`players?q=`, search by name or town);
a tap adds one, ✕ removes him, each saves at once (`cup()` in `admin.html`). Looked at headless; admin + cache + cup tests pass, smoke ok.
**Released 19 Dec with the cup launch** (the owner: «اوزان التصنيف تكون موجوده بالقرعه … وسالفه الصوره
اللي يضيفها الشخص ابيك تشيلها وابيك تكثر الشعارات ويقدر يخصص الشعار الوانه وتفاصيله … وابيك توريني تجربه» → «كمّل الشعارات وورني التجربة»):
the draw screen's box «على أي أساس انصنّفتوا؟» (`weightsBox` in `public/center.js`: the weights, and an alliance's own parts 0–100, `parts`
in `alliancesView`); no more uploaded crest pictures (`takeUpload`, `crestReview`, the panel's queue gone); the crest maker: `public/badge.js`
(shapes, patterns, rims, 21 colours, 57 symbols, 0–3 stars, up to 3 letters checked by `cleanText`; `cleanBadge`, `badgeFrom`), drawn by
`badge-art.js` (symbols `badge-symbols.js` from game-icons.net, CC BY 3.0), editor `badgeMaker` in `teams.js`; an alliance without one gets one from its
number. Copied to `src/cup/badge.js` by `site.mjs`. Then (the owner: «ادخل ديرتها … خل ادخل ديرته … اصلح الكل … التسليح يطلع لي الاسلحه اللي املكها واقدر اشري واضيف»):
the match page says «ادخل ديرته وهاجم»; «أصلح الكل (n) · cost» (`repair` with `all` in `combat.mjs`); «التسليح» lists what he owns, then each weapon with «عندك N» and +1/+5/+10 (`replenish` in `public/battle.js`). Then (the owner: «غرفه العمليات … تكون تحت مع مباشر والرئيسيه»): the dock's «العمليات» (`myMatch` in `public/app.js`: his live match, else the next, else the last) opens his match at the operations room (`toOps` in `battle.js`). His «أصلح الكل» said «حدّد المبنى»: his phone kept the old trial server.js; the trial copy now asks its files with `?v=3`. Then (the owner: «ابي نفس قوانين الحرب العاديه»): a match's score is counted as in an ordinary war: `cupHurt` in `js/cup-war.js` mirrors `warHurt` (damage the match did not do left out of the worth, mosques out, a cleared rubble's building still counted, the spot worth the bigger of old and new) and `cupPeak` mirrors `hurtPeak` (each town keeps its highest %, table `cuppeak`; building never lowers it; old damage repaired brings it down by that alone). Before, building in a match lowered the % and clearing rubble raised it. The match page's rules say it. Test in `test/cup-war.test.mjs`; 281 pass. 48 trial tests, cup tests pass; looked at headless. Private trial artifact a763f297… (crest,
draw, live matches, the in-game war). Not tried on a real phone.

**Released to main, no note, only the developer's town sees the cup** (the owner: «ارفع للعبه بس لحد يشوفه غيري»; live b58f3c0, smoke ok live ×3,
the control panel opens `#admin/console` live; who sees it stays the control panel's setting, default the developer only) (the owner: «تحديد مواعيد
المباريات ومدتها … حتى الوقت الساعة … وتطلع على طول دايركت عندهم بالبطولة», «ديرة … كأني جديد … بعد ما أخلص … المفروض أنها تطلع لي القرعة»,
«والأشياء اللي كان فيها نقص اشتغل عليها وخلصها»):
- Console: the cup's control room is one page in the real season (`cup/console.js`, `devConsole` from `render` in `admin.js`, the
  control panel opens `#admin/console`): next step, his town («أكّد دفعي», «رجّع ديرتي جديدة» = action `devFresh`, dev id
  `initial.dev` = "u"+DEV_PLOT from the worker), the draw buttons, the matches by اليوم/بكرة/بعد بكرة with day + hour + length
  (`scheduleMatch` takes `duration` 15–720 min), live score and «أنهِ الحين», made-up alliances (`fakeTeams {count}`, `clearFake`;
  players `f…`, `fake: true`, never real towns: `sideOf` keeps only `u…`), a word to players, a fresh season. Old tabs under «كل الأدوات».
- Real season: a drawn pair has no time (`startAt` null) until the developer sets it; the notice «📅 موعد … · بكرة 9:00 م · مدتها …»
  goes to everyone's notices and the centre's new «نشرة البطولة» (home). No cap on matches at once.
- Player: a player with an alliance (one member is enough) sees the whole centre; when the draw's screen opens he is taken to it once a
  round (`drawCall` in `app.js`). A real match's page (`realRoom` in `battle.js`): each town's harm (`m.towns` from `setLoss`), «هاجمها»
  (`cupHit` → `startTargeting` in `js/cup.js`), «تابعها» (`cupFollow`).
- Game: the war room shows a cup opponent with its own card (`cupCard` in `js/ui-warroom.js`: the alliances' loss, the match's clock,
  only the attack). Sea/port strikes count in a match (`portResolve`, the port and ships' damage put back at the end; burned goods stay
  burned). The people the match's strikes killed or hurt come back at its end (`cupBack` rows → `state.cupBack` → `js/main.js`, once).
- Tests: `core.test.mjs` (console), `test/cup-war.test.mjs` (towns' harm, cup card data, sea, people back); 47 trial + 281 game pass,
  smoke ok; console, draw and match page looked at headless. Not tried on a real phone; the sea in a match not tried with a real port.

**Released to main, no note (the owner: «ارفع»; live 52392a5, smoke ok live ×3)** (the owner, with a screenshot: «القوائم حقت البطوله خله على كامل الواجهه … يادخلت
خانه البطوله تدخل كامله»): the control panel's «🏆 البطولة» covers the whole screen (`#cupFull` in `admin.html`: a thin bar with «→ رجوع»
and «👁️ مين يشوفها» that opens the access buttons; the dock hides, `body.cup-full`). Looked at headless; admin + cache tests pass, smoke ok.

## (2026-12-18, Claude)

**On the work branch `claude/ecstatic-davinci-kg0veq` and the branch «دوري-أبطال-الجوف», not on main (waiting for «ارفع»)**:
1. Registration and draw (the owner: «يشارك اي شخص سوا تحالف يعني دفع وخلص … ومايهم كم عضو … تفتح لهم واجهه بعدين انا اختار وقته …
فوق كل التحالفات … وتحت … الجدول … اضغط الزر … والفريق يروح بانميشن … اذا صار الرقم فردي … دور تمهيدي»): in the real season
(`s.real`) a paid founder's alliance takes part the moment it exists, one member or two, any stage (`eligible`, `available`,
`teamCreate` in `alliances.mjs`). Closing registration makes a round whose draw waits for the developer (`openAt`/`drawAt` null,
`showDraw`). Draw screen `drawRoom` in `public/center.js`: the alliances on top (two levels), the round's table under, «اسحب» on the
screen for the developer (control panel ← «🏆 البطولة» ← «القرعة» ← «شاشة القرعة»), each pick flies into its seat (`fly`). Seeding and
preliminary: the old `planRound`.
2. Real matches (the owner: «تخرب مدنهم فعلا … بعد نهايه الحرب النظام يصلحها», «نهايه المواجهه كل شي يرجع طبيعي قبل حربهم الا خسائرهم
بالفلوس والدنانير والؤلو», the weapons used «ماترجع», «يافزو على تيم معين يجيهم 3 دنانير من فوزهم لان مايقدرون يهجمون على احد اذا
بالبطوله او احد يهجم عليهم»): `js/cup-war.js` (mixin of the war server). The cup core answers `cupGate(from,to)` (`core.mjs`): a live
match pair → `plan`/`resolve` in `js/warserver.js` let the strike through with no war, shield or «غايب» (`op.cup`, the dmg rows
tagged `cup`; inside the match clearing rubble and building are as in any war — the owner: «خله طبيعي يقدر يشيل ركام ويبني» — and at the end what is still rubble comes back, a spot he started clearing stays his); a registered town not in its match → blocked from every strike and war (`relAct` too) until 6 h after it leaves.
The war room lists the opponents as wars (`cupRels` in `state`). Score: each town's harm from the match's strikes over its worth
less the damage it had at the start (`cupScore`, snapshot `cupsnap` at the first look), side = average; 100 ends it, else the less
hurt side at the end of time; tie → 15 min, interceptions, draw (`realTick` in `season.mjs`). The end (`cupEnd`): every town's dmg
rows put back as they were (but rubble being cleared), each town of the winner gets `CUP_DINARS` 3 (the owner: «لكل ديرة ٣ دنانير»). The worker:
`cupSweep` (alarm every minute while a match runs, cup requests, after each match strike), world hooks `cupGate`/`cupMatches`/`cupScored`.
The developer can start a match now («startMatch») or end it now («finishMatch»: the less hurt wins); no clock jumps in the real season.
Tests: `test/cup-war.test.mjs` (a whole match with the war server), `core.test.mjs`; 46 trial + 281 game pass, smoke ok.
Not done / not tried: on real phones; the cup's battle page still draws the trial's map (not the real strikes); the war room shows a
cup opponent like a war (its surrender/talk buttons do nothing useful); sea and port raids are not part of a match; people who die in
a strike don't come back (the town regrows them).

**Released to main, no note; only the developer's town sees it** (the owner: «اذا صار ما حد يشوفها ممتاز أجل ارفع»; before: «ابيك تشيل التجربه من كل
الاشياء ابي اشوف شلون اللعبه فعلا عشان اعرف وش ناقص» → option 2, the real server version): «دوري أبطال الجوف» runs on the game's
server. `src/cup/*.mjs` = the season modules copied by `node trials/jouf/site.mjs` from the branch «دوري-أبطال-الجوف» (change them
there). `cupCore()` in `src/worker.js` keeps the season in the table `cup` (row `season`), real mode (`realSeed`: no made-up towns
or alliances). `POST /api/world/cup {name, secret, req}`: `{open}` without req; with req the centre's `/api/state|action|live` as
that player (`handleAs` with `play`: only `PLAYER_ACTIONS`), his town refreshed every 10 min (`cupRecord`: owner, numbers, military
buildings + 200 biggest others, war account). `POST /api/admin/cup {req}` = the control room; `{access:{mode,names}}` = who sees it
(meta `cup_access`: `dev` = only `DEV_PLOT` (default), `list` = names, `all`). Game: `enterWorldTown` asks `/world/cup` and loads
`js/cup.js` only when open; `cupServe` in `js/cup.js` and in `admin.html` (`cup()`: the access buttons + the room iframe). The game's
in-phone season (`cup/server.js`, localStorage) is gone. Not built yet: registration rules for real towns, the draw and real matches
(a match on real towns). **The owner decided** («تخرب مدنهم فعلا ولكن بعد نهايه الحرب النظام يصلحها … لكن يكون بالحاله هذي اكيد
خسر فلوس ودفاعات واشياء واجد»): a match strikes the real towns with the real war system; when it ends the server repairs what the
match broke (as `finish` in the trial's `combat.mjs` removes its overlay), but what was spent stays spent (money, interceptors,
weapons, planes' sorties). Next: build that (match ↔ the war server's damage on real towns, the repair at the end). Test `test/cup.test.mjs`; 279 pass, smoke ok; checked
headless with the real Worker code (newcomer locked → paid from the room → «✓ دفعت»). Not tried on a real phone.
Live d50b2485dc, smoke ok live ×3. To show it to players later, the owner does it himself: control panel ← «🏆 البطولة» ← «كل اللاعبين» (or names).

**Released to main with a note «عدّينا ٢٠٠ لاعب! هدية لكل مدينة» (world, `WHATS_NEW.v.world` «2026-12-19-200»; the owner: «ارفع وخله تنزل بالنشره وبالواجهه وبالشات وبالنشره»)** (2026-12-19, the owner: «سو مثلها
لـ٢٠٠ لاعب وابي الدنانير 3 ومليون ريال لكل شخص وتشكرهم زي شكرك وافضل وتشجعهم ان ينشرون اللعبه وتخلي بطاقه نشر فيها باركود للعبه
ياضغط الزر يقدر ينشره على اي منصه او يحفظه عنده»): `thanks200("thanks_200_v1")` at the worker's start (`src/worker.js`), like
`thanksDinar`: once, only if ≥200 players or towns (the live map had 203 towns): 3 dinars + a 1,000,000 gift charge per town,
a `dinargift` note with `amount` and `share: true`, a chat line and «نشرة الجوف». The box (`apologyBox` in `js/ui-war.js`)
shows the riyals too and «📤 انشر اللعبة» (stays until «تمام»); it opens `js/ui-share.js`: a 1080×1350 card drawn on a
canvas with the game's QR (`media/game-qr-v1.png`, https://rafaya.vamosx.workers.dev/, read back OK from the card),
«📤 انشر» (the phone's share sheet with the picture and a line; else saves it and copies the text) and «💾 احفظ الصورة».
Test in `test/admin-panel.test.mjs`; 280 pass, smoke ok; box and card looked at phone-sized. Not tried on a real phone's share sheet.

**Released to main, no note (the owner: «ارفع بدون نشره»; live, smoke ok live ×3)** (the owner: «الغواصه ابي
يستخدمه كل 24 ساعه مره / وفيه كلمه بعباره الغواصه مكتوب ماي غيره واكتب ماء»): «الكاسر» reloads in a fixed 24 h, upgrades
don't shorten it (they still add power; the battleship's upgrade still loads faster): `NAVY_SHOT.kasir` `hours: 24, fixed`
and `navyReloadMs` in `js/port.js`; the port sheet's `WPN.kasir`, `reloadOf` and the upgrade line in `js/port-trial.js`.
A submarine already loading keeps its old ready time. The texts: the port sheet and the aim card say «يتعبّى كل ٢٤ ساعة» (`hrs` in `js/port-trial.js`), the war guide line in `js/ui-help.js` says the submarine fires once every 24 h. «تحت الماي» → «تحت الماء» (the submarine's card, the launch film's two
captions in `js/port-launch-scene.js` and `trials/port/launch/flow.js`). Test in `test/port-war.test.mjs`; 279 pass, smoke ok.
No release note (the owner).

**Released to main, no note, developer only** (the owner: «ايه سو الاولى وارفع بدون نشره لاني بجرب اني شخص جديد»):
«دوري أبطال الجوف» inside the real game for the developer's town only (plot `DEV_PLOT`): `enterWorldTown` (`js/main.js`) loads
`js/cup.js` only for him. Players see nothing. The cup button, «أنشئ تحالفك» (Telegram bot link, his town's name), and the centre
(`cup/center.html` in an iframe) with its season server (`cup/server.js`) all run in his browser, kept in its localStorage
(`rafaya-cup-dev`): made-up cities, nothing sent to the game's server. He starts as a newcomer (his name and town, no alliance,
not paid); he confirms payment in the centre's «غرفة التحكّم ← الدفع والشعارات». The raid into a match city goes through
`globalThis.RAFAYA_CUP` in `api()` (`js/ui-online.js`). `cup/` is built from the branch «دوري-أبطال-الجوف» by
`node trials/jouf/site.mjs` and copied to the site (`scripts/copy-site.mjs`). The war-room interceptor label stays on that
branch. Live e48eaea7cb, smoke ok live ×3. Not tried on a real phone. The real server version (for players) is not built.
**Then, released, no note** (the owner: «غرفه التحكم … انقله كامله للوحه التحكم وابي تكون واضحه / وابي اجرب ديرتي مره ثانيه» → «ارفع»):
the cup's control room left the town's centre; it is the control panel's group «🏆 البطولة» (`cup()` in `admin.html`): it loads
`cup/server.js` (`CUP_ROOM = true`) and shows `cup/center.html?embed=1&room=1#admin/pay` (the room alone, payments first). The game
opens its session with `room: false` (`CUP_ROOM` in `js/cup.js`). Both pages share the season through localStorage (`reload` in the
core on the `storage` event; the game's «أنشئ تحالفك» updates at once); «العب كأي لاعب» moves `defaultPlayer`, so the game follows.
The pay tab starts with «تجربتك: <town>»: steps, where he is, «رجوع لديرتي», «ابدأ من جديد كشخص جديد» (the reset keeps
`s.newcomer`). Works only on the same phone and browser. Live 5eb8c0e663, smoke ok live ×3. Not tried on a real phone.

**Released to main, no note (the owner: «ارفع»; live, smoke ok live ×3, `/api/world/lockcheck` answers ok live)** (the owner: «حط لي خيار بلوحه
التحكم اقفل على شخص اللعبه»): «🔒 اقفل اللعبة عليه» / «🔓 افتح اللعبة له» on the player's card in the control panel
(`data-lock`/`data-unlock` in `admin.html`): hours (0 = until opened) and the words he sees: the owner writes the lock screen's headline himself (the owner: «خل العباره اللي تطلع له اقدر اكتبه»; empty = «اللعبة مقفلة عليك من الإدارة»). Server: `POST /api/admin/lock`
(`players.locked_until` −1 = until opened, `lock_msg`, and `locked_devices` for his phone), `lockOf` in `src/worker.js`;
every `/world/*` request from his name or phone answers 403 `locked`; his open game is told on the live socket
(`locked`/`unlocked`, also on `hello`). Game: `gameLock`/`lockCheck` in `js/ui-online.js` — a full-screen dialog that
can't be closed, with the message and a countdown, kept on the phone until its time; asked again when the game opens and
at the end of the time; no trailer over it (`playIntro`). His town is kept (the town's sim still runs on his phone behind
the lock; its saves are refused while locked). Test in `test/admin-panel.test.mjs`; 278 pass, smoke ok; the lock screen
looked at in a phone-sized browser. No release note (only the owner uses it). Not tried with a real locked phone.

**Looked into, waiting for the owner** (the owner: «الساطي مختفي عنده العملات وكان دوله ورجع حاضره كبرى» + his screenshot):
the server is fine: الساطي (27) is still a state (`acct.state`, its flag on the map) and its dinars live on the server.
His phone shows another copy: pop 72,308 and 2.52M, while the server's last save (~16 h of world time old) has 46,795
and 4.0M; «١٢ متصل» shows the phone is online, but its food row is empty (no war state). So his saves don't land:
most likely the server refuses them as a conflict (`conflict()` in the save route, `src/worker.js`), and the phone never
takes the server's copy: `recoverWorldSave` (`js/main.js`) first keeps a device copy with `keepDeviceSave`
(`js/ui-online.js`), and `store.set` drops a full-storage error silently, so for a big town it returns false and the phone
stays stuck on its own copy for good. Not proven (no admin key). Offered the owner: which copy to keep, and a fix so a
stuck phone says so and asks.
The owner: «ابي على نسخه السيرفر واي شخص يادخل اللعبه يصير على نسخه السيرفر». **Released to main, no note** (the owner: «ايه كمل وارفع»): on entry `readOwnTown` (`js/ui-account.js`) asks the server which
save it holds (`only: "version"` on the owner's `POST /world/town/:plot`, `src/worker.js`); another copy → the phone
takes the server's (`keepDeviceSave` is a backup only if there is room; the same in `recoverWorldSave`, `js/main.js`).
Test in `test/world-save.test.mjs`; 277 pass; live 3184c3934b, smoke ok live ×3. الساطي gets the server's copy (state,
dinars, 46,795 pop) the next time he opens the game; his phone's copy stays as a backup only if it fits. Not tried on a real phone.

**Released to main, no note: «دوري أبطال الجوف» teaser in the game** (live, both halves served, smoke ok live ×3; not watched on a real phone) (the owner, after v4: «طيب ممتاز ابي ياجت نزل المقطع باللعبه زي القاطع اللي قبل
يا فتح قريته يبدا المقطع بدون تخطي»): like «صراع الجو والبحر», once per player on entering their own town, no skip.
`FILMS` in `js/ui-zero.js` (newest first, one film an entry; a player who has seen neither gets the teaser now and the
air-sea film next entry). Two halves under 25 MB: `media/league-teaser-1.mp4` (0–39.23 s) and `-2.mp4` (to 79.63 s),
1080×1920 30 fps ~4.4 Mbps, cut on the F2 card's hit; the QR in half 2 read 60/60. No release note (as the air-sea film,
and the tournament prompt forbids a bulletin note before he approves the tournament). The tournament itself is not built.
Teaser tools: `docs/cinematic/league-teaser/` (frames only in the session's scratchpad).

**Released to main, no note** (the owner: «ارفع»; before, after the map release: «ليه … يختفي اسم الرافعيه!!! الرافعيه هي الاساس»):
الرافعية's name was hidden under دومة الجندل (the bigger region won). Now الرافعية is placed first among the region names
(`regions` sort in `wmAtlasLayer`, `js/main.js`), so it always shows. 276 pass; live f6144325f0, smoke ok live ×3.

**Released to main, no note** (the owner: «ارفع»; before: «بخريطه الجوف … اختفت اسامي
المناطق بسبب كثره الناس» → «ورني شكل الخريطه مع نفس الناس»): the region names of «عالم الجوف» are their own layer over the
map (`.wm-lands` in `css/style.css`, `lands` in `wmAtlasLayer`, `js/main.js`), shown, 10–16 px by the region's size (the owner: «اصغر … متداخله»), two regions never on each other (the bigger stays);
the towns' name tags make room for them (their boxes go in `reserved` after the dots). Shown to the owner as before/after
pictures from the live map's towns. 276 pass; live 969ba2e549, smoke ok live ×3. Not looked at on a real phone. The war room's maps (`js/ui-war.js`, `js/ui-warroom.js`) are unchanged.

**Released to main, no note** (the owner: «مو افضل … تقيس 100 على الخمسين الباقيه من المدينه؟ ولو صلح الخمسين اللي ماضربها ترجع
النسبه» → «سوه وطبقه على الحروب الشغالة وارفع بدون نشره»): a war's harm is now over what still stood for it (`warHurt` in
`js/warserver.js`): damage on the town now that this war's enemy did not do (another war, an older one, rubble; per spot: now
minus what this war's strikes did there, `mine`) and the mosques are left out of the worth; repairing that old damage puts it
back and the peak comes down by it alone (`hurtPeak` keeps `pk.m` {hurt, den, old}; building more still never lowers it). A
judged war keeps the old count. The knockout's quick count uses the same worth (`hurtDen`). Running wars get it at once (the
knockout comes on the next strike or the next read of the war's score). Test in `test/war.test.mjs`; 276 pass, smoke ok.
Live ba1fc3e459, smoke ok live ×3: حارة الماوي ⚔️ الجحيم ended at once by knockout (الجحيم 100%, حارة الماوي won).

**Looked into first** (the owner: «حاره الماوي والجحيم … ديره الجحيم صارت ركام كله ليه
ما انتصر حاره الماوي 100؟»): حارة الماوي (67) declared on الجحيم (133). الجحيم's harm has been stuck at 77.4% for ~7 h; it fired
nothing. Not a bug: harm counts only what this war's enemy destroyed (`warHurt` adds `a.dmg`, nothing for rubble), over the
town's whole worth (50.0M). **The cause is a second war at the same time** (first told the owner «old rubble from حارة الضبع»: wrong,
he pushed back: الجحيم had cleared it): «اصفان» (1136) declared on الجحيم 25 min before حارة الماوي (public «نشرة الجوف»: «صامدة قدام
مدينتين»); in ~3 h it fired 2,128 and flattened 1,013 (الجحيم 80.6% in that war), then الجحيم surrendered to اصفان. What اصفان
flattened counts in اصفان's war and is rubble for حارة الماوي (1,088 flattened). 1,013 + 1,088 − ~600 cleared and rebuilt during the
wars (the save's `war.razed`) ≈ the 1,503 rubble now. So حارة الماوي can reach ~78% at most. It still wins at the war's end (real
18 Dec ~17:51 UTC): a knockout and a time win pay the same (`koEnd` calls `judge`). Also found: mosques count in the worth
(`total` in `warHurt` and `knockout`) but are never struck (`blastArea`), here 0.16%, so a town that never repairs stays under the
99.95% knockout even when all of it falls. The owner chose the fix above instead.

**Released to main with two notes** (the owner, after a summary of the whole update: «حلو ارفع»). The work branch
`claude/ecstatic-davinci-kg0veq` = branch `جرافيكس` (Codex: cd4b2c5, 93c3a14) + Claude's work (04b1987) + main efd571e.
Looks only: no change to saves, combat numbers, prices or progression.
- Codex: building models (facades on every side, towers with lit rooms and glass lanterns, arches, roof terraces,
  tents), wall textures (`js/building-surfaces.js`), one street atlas (`streetAtlas` in `js/world3d.js`), wadi and lake
  banks without canvas blur, water waves (`js/world-weather.js`), sunrise and sunset colours, war smoke and fire
  (`plumeBatch` in `js/warfx.js`), each missile its own look, launches off the rails, battery levels, the harbour
  (`js/port-trial.js` is the live port module, loaded from «محافظة»; its port camera `goPort` opens wider), the Jouf
  map atlas (`wmAtlasLayer`, `wmSkylineDefs` in `js/main.js`, `.wm-atlas` in `css/style.css`).
- Claude: rooftop flicker (`crownLantern`, `glassWall`, `tent0` in `js/models.js`), radar by level, a salvo of up to 3
  different missiles (`salvoIds` in `js/ui-war.js`), new rubble (`addFlat`/`buildRubble`) and the collapse (`collapse()`,
  at most 10 at once, 3 on «خفيفة»), thinner heavy smoke.
- Notes «حلة جديدة للمدينة» (both) and «حلة جديدة للحرب والميناء والخريطة» (world); `WHATS_NEW.v` «2026-12-18-look».
- Tested: 275 pass, smoke ok; every trial scenario headless with no error; performance against main with a fixed camera
  (the same cost at rest, ~20% fewer triangles zoomed out, strikes that flatten buildings ~3 s longer with more dust
  under the same particle cap, no leak over 6 strikes, +9 MB textures for the street atlas). Live: 9f74b92d4a,
  both notes and the new code served, smoke ok live ×3. This session now runs on the personal environment «rafaya»
  (allows rafaya.vamosx.workers.dev for live checks).
- Not tested: the frame rate on a real phone. Waiting for the owner: «ركام» instead of «متعطل مؤقتًا» in the operation
  report (`res.state` in `js/warserver.js`). Private artifacts: tour 3f386362…, trial 9b057cac…, report 994b7495….
- Tools on this branch: `node scripts/cinema.mjs` (the tour) and `--game` (the trial copy without the tour).

## (2026-12-17, main: B-52) Claude

**Released to main, no note** (the owner: «ابي تشيل سالفه ان اللي يجيب الشبح تصير بالنشره وابيك تحط لي بلوحه التحكم عن الشبح
اللي قصف واللي جابها وارفع»). The whole B-52 package:
- A launch roams 3 min over the map (`GHOST_ROAM` in `js/airforce-server.js`, `roam` rows, `ghosts()`), then lands. Every open
  game gets a red banner + siren (live `{t:"ghost"}`, `ghostLive` in `js/ui-air.js`), and the flying wing wanders on both maps
  (`ghostSvg`, `ghostWing`). When it lands, every open game but the town hit and the sender gets «💥 الشبح ضرب «X»» with
  «🎬 شوف ضربة الشبح» (`ghostHit` from `resolve` in `js/warserver.js`, `ghostHitLive` → `replayFeed`).
- **No lines in نشرة الجوف any more** for the launch or the strike (the owner's ask; both `news("ghost", …)` removed).
- The bomb `b52b` (`js/war.js`): `stopMax: 0` (never intercepted), `core: 3` (rubble, measured from a building's nearest tile),
  `blast: 5.5` with `fall` (power 85 → 40% at the edge), in the `core` branch of `resolve`.
- Control panel «🌑 الشبح» (group «الحروب والدول»): `GET /api/admin/ghosts` in `src/worker.js` lists the last 30 days' sorties
  by salvo: sender town + owner (`realTown`), target town + owner, buildings hit, rubble, bombs. Helper key reads it too.
  Test in `test/admin-panel.test.mjs`.
- **Released (the owner: «ارفع»)** (the owner: «بلوحه التحكم بعد ابي اشوف من عنده الشبح»): the same tab lists every town
  that owns a B-52 (`owners` in `/api/admin/ghosts`, from `acct` rows with `air.planes.b52 > 0`): town, owner, ready or hours
  left, last sortie. Test in `test/admin-panel.test.mjs`. Live: answers, 0 owners and 0 sorties on release.
- Trial (artifact 7y9Qcq…): `jb52see` packs the target's land (`pvDense`) and strikes it; `jb52`. Trial roams 45 s.
- Also released with it: the war-explanation box (below, «earlier 2»).
- 275 pass, smoke ok; live b034cc417d, smoke ok live ×3 (one more run caught mid-deploy, healed); `/api/admin/ghosts` answers live. Not tried with two real phones.

## (2026-12-17, earlier 4) Claude

**Released to main, no note** (the owner: «اللي عنده طياره الشبح … مايدرى من ضربه … ومو لازم حرب بينهم» + «سوه والدرع يحمي»
+ «كل 24 ساعه يقدر يطلق»): «B-52» hits any town with no war (`opt.ghost` in `plan`, `op.ghost` passes `resolve`'s war
check), never a town in a war or warning now, never an ally; shields, away, calm, era gap, new player and the developer's
town still protect. Its damage outside a war counts in no war. Once every 24 h from launch (`PLANES.b52.every`,
`airSortie`). Client: `ghostPick` in `js/ui-air.js` lists every town (wars first), `startTargeting` lets it in.
Released alone from main (the war-explanation box stays on the branch). Test in `test/airforce.test.mjs`; 275 pass,
smoke ok live ×3. Not tried by hand on a phone.

## (2026-12-17, earlier 3) Claude

**Released to main, no note** (the owner: «اللي عليهم العقوبات … الخاسر مايقدر ينسحب ابد بما ان عليه عقاب الا فوق نسبه
الدنانير اللي هي 45»): a punished town can't surrender until its harm is over 45% (`surrender` in `js/warserver.js`,
`P.dinarHurt`). Released alone from main (the war-explanation box below stays on the branch). Test in
`test/jouf.test.mjs`; 274 pass, smoke ok live ×3. Looked into الجحيم (133) money: no bug (534 malls over the shops'
customer cap; prayer hours cut shop income 40%: hours swing +5k / −18k).

## (2026-12-17, earlier 2) Claude

**On the work branch, not on main yet (waiting for «ارفع»)** (the owner: «ياجاء شخص يعلن حرب … يجيه توضيح بسيط ان الحرب
مايحسب بعدد الصواريخ … وبعده يجيه خيار اعلن الحرب» → «سوه وبدون نشره»): the «قبل لا تعلن الحرب» form (`ROOM.form === "war"`
in `js/ui-warroom.js`) has a gold box «📊 الحرب ما تنحسب بعدد الصواريخ» (`.dp-how` in `css/style.css`) above the rules.
No release note. Smoke ok. Asked after a war review: السريحة (1200) ⚔️ مملكة النخيل (206), no bug (السريحة worth 105M
vs 34M, 55% in level-7 houses; re-hits 46% of its harm).

## (2026-12-17, earlier) Claude

**Released to main, no note** (the owner: «صلح رسم مجرى الحرب وارفعه بدون نشره»): «📈 مجرى الحرب» ends on the war's own
number; the whole line is scaled to it (`hurtPeak` in `js/warserver.js`). Test in `test/war.test.mjs`; 273 pass, smoke ok.
**Looked into, waiting for the owner** (his video: a battery that is rubble fires interceptors, السريحة on مملكة النخيل 206):
the server stops missiles only with working batteries (206 has 3: one whole, one 51%, one 98%); the film draws every
interceptor from the battery nearest the strike, broken or rubble (`playIncoming` in `js/warfx.js`, `airdefs` from
`prof.airdefs` in `js/ui-war.js`). **Fixed and released, no note** (the owner: «سوه وارفعه بدون نشره»): the film fires
only from working batteries (wd < 85, not rubble; `defenceOf` and `salvoOpts` in `js/ui-war.js`).
**Released with a note** «عقوبة على الساطي» (the owner: «عقوبه على الساطي بسبب الفتنه والتلاعب … 4 ايام … خل كلامك صارم»;
plot 27, owner صدام): `penalty_1217` in `PENALTIES`, `ms` 96 h, same terms; strict chat announcement once (meta
`penalty_1217_told`, `src/worker.js`). Test in `test/jouf.test.mjs`; 274 pass.

## (2026-12-16, Claude)

**Released to main 17 Dec with notes (the owner: «ارفع كلهم»)** (the owner: «تقلل 5 ساعات وتصير ساعه وحده والضرر لازم يتجاوز
5 بالميه ولا تنتهي الحرب»): «حرب بلا ضرب» now looks at a war one hour in (`WAR.calm.after` in `js/war.js`); texts in
`calmCheck` («مرّت ساعة»), the war guide and the result card (`js/ui-news.js`); release note «الحرب بلا ضرب تنتهي بعد ساعة»
(world). The old-rules test in `test/war.test.mjs` uses `oldWar`. 272 pass, smoke ok. A running war whose relation is
saved again (a strike, a talk) gets the one-hour look at once.
Also released: «عقوبة على الرافعيه٢» (announced in the chat, live) (the owner: «وليد الرافعيه2 تعاقبه نفس الجحيم ونفس خوعا بسبب
التحالف»; plot 72, owner وليد طايس): `penalty_1216b` in `PENALTIES`, its own two days from its release, announced once
(meta `penalty_1216b_told`), release note. Test in `test/jouf.test.mjs`; 273 pass, smoke ok.

## (2026-12-16, earlier 3) Claude

**Released to main with a note** «عقوبة على الجحيم وخوعا» (the owner: «ابي قرار با ابو زيد وخوعا … مثل القرار اللي
سويناه بالحزم والاول … التهمه هي التحالف … نفس العقوبه وارفع» + «خلهم مايقدرون يسوون حمايه بفتره العقوبه لو عندهم
حمايه»; ابو زيد = owner of الجحيم, account «منكم وفيكم»): `PENALTIES` in `js/warserver.js` (the old `PENALTY` is
`PENALTIES[0]`); new `penalty_1216`, plots 133 and 90, `from: 0` = starts at the server's first look (fixed in jmeta at the
worker's start, `src/worker.js`, announced once: meta `penalty_1216_told`). Same terms as الحزم/الاول, plus: no shield
can be raised and an old shield protects nothing in the two days (`shieldUntil`, `buyShield`). Not done: wars a shield
ended earlier keep their pair's `warCool`. Test in `test/jouf.test.mjs`; 272 pass.

## (2026-12-16, earlier 2) Claude

**Looked into, nothing changed** (the owner, with حارة الضبع's result card: «راجع حرب حاره الضبع والجحيم وش صار به»):
حارة الضبع (227) declared on الجحيم (133) and fired 2,259 (632 in the first 3 h); الجحيم fired nothing for ~6 h, then 780
and knocked حارة الضبع out at 100% after 13.6 h (الجحيم 92.3%). Not a bug: harm is a share of each town's worth and الجحيم
is worth ~3× (harm done 131M vs 41M riyals); 38% of حارة الضبع's counted harm was re-hits on repaired buildings
(`waraudit` againPct 72.1 of harmPct 188.5). Side note told to the owner: خوعا (90) declared on الجحيم without a strike
(calm draw at 5 h, it held الجحيم's second war slot) and 22 min later struck حارة الضبع (162 shots, peace after 54 min);
no alliance found. **Offered, waiting for the owner:** «📈 مجرى الحرب» after a war is drawn with the towns' worth *now*
(`hurtLine` in `js/warserver.js`), so it shows الجحيم at 100% while the result is 92.3%; fix = for a judged war scale the
line so its end equals the final harm.

## (2026-12-16, earlier) Claude

**Released to main 16 Dec, no note** (the owner: «ارفع بدون نشره»; before, with two screenshots of «ما قدرت أوصل للسيرفر» in war time: «عدله وصلحه»):
- Found: the war room opened while the entry's war poll still ran got nothing back at once (`warPoll(true)` while busy
  returned the old state, null on entry) and said «ما قدرت أوصل للسيرفر». Now a forced poll waits for the one on its way
  (`WARX.running`, `warPollRun` in `js/ui-war.js`); the war room's failure shows «حاول مرة ثانية» (`netFailSheet`).
- The 20 s request timer counts the phone's free seconds (`setInterval` ticks in `api`, `js/ui-online.js`): a phone busy
  drawing a big town or a war scene no longer cuts answers that already came.
- Server: a request that throws is logged (`broke:` in `serve`, `src/worker.js`); before it came back as 400 with no trace.
- Measured: war state for two 180k towns at war takes ~20 ms on the server, the public map ~0.3 s: the server is not slow.
- 271 tests pass, smoke ok. Not tried on a real phone in a war. No release note (the owner).

## (2026-12-12) Claude

**Released to main with a note** «المدى يطلع وانت تعدّل مدينتك» (the owner: «ياسوى تعديل المباني اللي به مدى مايطلع
له مداه … حطه وارفع»): in «تعديل المباني» a picked building with reach (radius or `reach`, with its upgrades via
`bizLevel`) shows its reach on the ground; while dragging it (on land or from the tray) and in the move tool the reach
follows it (`showReachOf` in `js/ui-arrange.js`). Looked at the overlay in the game; the drag itself was not tried on a
phone. Still waiting for the owner: the 4 citizens'-text fixes for الشمال (see below).

## (earlier today, 3) Claude

**Released to main with a note** «الشارع الرئيسي المكهرب» (the owner: «سو الشارع الرئيسي المكهرب وارفعه بالنشره»;
الشمال has 1,603 powered-road tiles at 110 cars each and a bad jam): new road `powerave` in `js/data.js` (cap 300 like
the avenue, `wire`/`reach: 2` like `powerroad`, 150 riyals, upkeep 2, in `ROAD_IDS`). `roadNext` upgrades
`powerroad → powerave` (`js/ui-tools.js`; the old wrong «الدوار والإشارة ما تتطور» for a powered road is gone). Power
spans along any `wire` road (`js/sim.js`), drawn as the avenue with the road's poles (`js/world3d.js`), card model
`powerave` (`js/models.js`). No «شارع سريع» (greater-city) upgrade for it. Test in `test/sim.test.mjs`; looked at it in
the game (median, poles and wires). Waiting for the owner: the 4 citizens'-text fixes for الشمال (jobs advice that
suggests factories to a town over its market, «قبل يومين» fixed text, «٨٠ أيام / بـالشغل», «كل البيوت مسكونة» with
roadless homes empty), he was asked «أسويها؟» and has not answered.

## (earlier today, 2) Claude

**Released to main, no note** (the owner: «سوهم وارفعه بدون نشره»; on entering, the game looks offline for a few
seconds, then everything comes at once; the map sits on «نحمّل الخريطة…»):
- Found: the phone fires chat/news/online at entry, then builds the town (his has 5,239 buildings) and catches up,
  so the answers are shown only after; and the war's state waited for two full town uploads (the socket's
  `warPoll` → `warSyncNow` queued a second send behind the entry's). Now `warSyncNow` waits for the send already on
  its way and sends again only if the town changed (`saveRequests` from `js/ui-online.js`).
- `openWorld` (from the menu) asks the clock and the war's state together. Inside the town the map button already
  asks once (`worldMapSheet`), so nothing changed there; its delay is the phone being busy.
- Server: fast (p50 ~20 ms, the object is in Paris); the only 8 s things are alarms sending a push to a phone that
  never answers (`AbortSignal.timeout(8000)` in `wake`), not in a player's way. `/world/*` requests still
  `await this.flush()` (pushes) before answering: offered, not done.
- Not tested on a real phone (the trial copy has no live socket).

## (earlier today) Claude

**Released to main, no note** (the owner: «سو الاثنين وارفعه بدون نشره»; his phone showed «ما قدرت أوصل للسيرفر» while
the server had no error, only 3 requests cut by a phone after 26–51 s):
- Worker log on (`observability` in `wrangler.jsonc`, invocation logs off so headers are never kept). The DO's
  `fetch` now times `serve()` and writes `{slow: path, ms, status, err}` when a request takes over 5 s, fails or
  answers 500+. Read it in Cloudflare ← Workers ← rafaya ← Logs (or the API) to find what hangs.
- The phone tries once more by itself after 1.5 s when war/state (`warPoll`) or the map gets no answer; the
  command, sovereignty, Jouf and airport sheets show why and a «حاول مرة ثانية» button (`netFailSheet`, `NET_ERR`
  in `js/ui-war.js`).
- Not done: the developer's town money is −43,578 on the server while his screen showed 0 (only told the owner).

## (earlier) 2026-12-12, Claude

**Released to main** «عقوبة الحزم والاول» (the owner, 12 Dec: «تلاعب بنتائج الحرب والتحايل على النظام»): `PENALTY` in
`js/warserver.js` (plots 1171 الحزم, 843 الاول). Two days (48 h) from the end of «هدنة الجوف» (the last passed council
truce after `from`; fixed in jmeta `penalty_1212` once the truce is over): they can't declare war, tribute or threats
(`penaltyBlock`); others may declare on them and they fight back; in a war declared in the window a punished winner gets
no prize, dinars, win stat or bounty; beating one gives dinars only above 45% harm (`judge`). Announced once in chat and
«نشرة الجوف» at the worker's start (meta `penalty_1212_told`), release note «عقوبة على الحزم والاول». Test in
`test/jouf.test.mjs`. Not done: no countdown in their UI (they see the reason when they try to declare).


**Released to main** (the owner: «سو الحل حقي ونقص مده تصليح القيادة الا سبع دقايق ... وارفع بالنشره»): a struck HQ
(`wd > 0`, not rubble) can't be torn down or moved (`demolish`/`moveBlocker` in `js/sim.js`; client-side only, the
server does not check it); the HQ's rubble clears in 7 min (`rubble.hqMs`, `rubbleMsOf(cfg, id)` in `js/war.js`).
Release note «القيادة المضروبة تتصلح، ما تنهد». Still open on purpose: rubble path (clear + rebuild) stays cheaper
than the paid HQ repair. Also found, waiting for the owner: people eat wheat first, so wheat stock stays 0
(`FOOD_IDS` order in the pantry loop, `js/jouf-market-server.js`); the owner was offered «eat from each kind by its
share» and has not answered.


**Released to main** (the owner: «سوه مع الدفاع المدني وارفعه بالنشره»): police and civil defence have 3 upgrades
(`BIZ_LEVELS` in `js/data.js`, the usual `BIZ_UP`): reach 7 → 8 → 9 → 10, prices 1,680 / 3,360 / 6,240 (the same
formula as every building), level 3 needs بلدة and level 4 محافظة, both need power. Release note «تطوير الشرطة
والدفاع المدني». Earlier today, no notes: meteor stop up to 20%, fort upgrade button on the fort's card, greater city
at 75,000 (see below).

## (before) 2026-12-11, Codex

**Release to main** on top of `1ec4620` — «ارفع ووضح بالنشره الاصلاحات».
- Preserve saved building condition and state upgrades. Align displayed income, tax and lost sales with the simulation. Correct service coverage, power advice, construction previews and small-screen spacing. No price or payout changes.
- New entries in «النشرة ← التحديثات» for both modes. Added nine regression tests. Verified the world bulletin and 15 panels in WebKit. Reloads preserve the levels still in a save, but cannot recover levels already lost.
- All 259 tests and phone startup passed. Release key `3208b7559e`. Verify the live key, notes and three phone loads after deployment.

## Previous status
### 2026-12-11, Claude

**Branch:** nothing open; everything is released. The helper key now reads everything (`HELPER_READ`), and
«🔬 تفاصيل الضربات» (`warAudit`, `waraudit?q=`) is live.

**Done and released today:**
- «النيزك» can be stopped up to 20% (was 1%; `stopMax` in `js/war.js`) by a fort with «درع النيزك» (the owner: the
  upgrade changed nothing). Almost any fort reaches the 20% cap (level 1 with no radar: 15%). No release note.
- «منظومة الحصن»'s own card (tap the building in your town) has the button «🛡️ تطوير منظومة الحصن ضد الطوفان
  والنيزك» (`data-armsfort` in `js/main.js`, opens `fortSheet`); the war room's button stays. No release note.
- «الحاضرة الكبرى» opens at 75,000 people (was 23,000; `ERAS` in `js/data.js`), no release note. The owner: towns
  already in it keep it; but a town that loses a war and has fewer than 75,000 drops back (`stageAfterWar`, his
  choice). On release 7 towns were in it under 75,000 (هجرة الشايم, طبرجل, السريحة, مملكة النخيل, هجرة شاهر,
  حارة الفارس, الارنبية).
- War harm fix «الارنبية ⚔️ اصفان» (the owner chose option 1, no release note): a building raised again on
  cleared rubble counts like a repaired one when struck, and the flattened old building is not counted in the
  town's worth on top of the new one (`warHurt` in `js/warserver.js`, `WHOLE_DAMAGE_AT`). Applies to running wars
  too (the peak never goes down). Test in `test/war.test.mjs`. Live result: الارنبية 100%, اصفان 52%; the war
  ended by knockout, اصفان won.
- The developer's town «الايطريه» (plot 714) never loses people or contentment and does not wear
  (`s.dev` in `js/sim.js step()`); no release note (the owner).
- War log «سجل حروب الجوف», «الترتيب ومين يحارب مين» and «تابع» update at once: the server sends a `feed`
  hint on the live socket when a war, launch or landing happens (`feedChanged` in `js/warserver.js`,
  `feedHint` in `src/worker.js`, `feedLive` in `js/ui-war.js`). The world map stays at most every 30 s on
  purpose (it jumped under the finger). No release note.
- Light colours only (`color-scheme: only light`): Galaxy browsers in dark mode no longer repaint the game.
  No release note.
- The spy drone's hook in `js/ui-spy.js` waits for `ui-war.js` (it threw «Cannot access WARX» on some phones). No release note.
- The air-and-sea trailer «صراع الجو والبحر» (v4) is in the game: once per player on entering their own town,
  no skip, before the truce trailer; 1080p60 in two halves (`media/air-sea-1.mp4`, `-2.mp4`, each under the
  25 MB file limit) played back to back (`playIntro`'s `next` in `js/ui-zero.js`). No release note (the owner).
  Its making tools are on the branch `film/air-sea-handoff`.

- The control panel (`admin.html`) redesigned: dark gold theme, five groups (bottom dock on phones, side list on
  wide screens), a red count on what waits (reports). Every action works as before.
- The release stamp is now a hash of the game's own files (`gameStamp` in `scripts/copy-site.mjs`): a release of
  only `admin.html`, docs or tools keeps the stamp, so players are not asked to update.

- Control panel batch (the owner: «سو كل شي قلته وارفع»): the player's file (click any name), search at the top,
  red counts (`pending`/`seen`), 30-day charts (`trend`), the admin action log (`adminlog` table; every successful
  POST is logged in the admin wrapper), grouped errors, owner alerts on his phone (`ownerAlert`: new report, an error
  on 3+ players in 6 h), maintenance switch (`maint`, the front serves `maintenance.html` for "/"), general truce
  (`calm`), scheduled notices (`sched` table, `schedTick`), server health (`health`, needs the Worker secret
  `CF_API_TOKEN` that the owner adds himself). Test: `test/admin-panel.test.mjs`. No release note.
- «⚔️ الحروب» in the control panel: `GET /api/admin/wars?q=` (owner only, `warScore`), the `wars` tab.
- Citizens' requests (the owner: «الاكل لا تغير شي به الباقي عدله وارفعه»): civil defence counts as safety,
  stadium and theme park count as a place for families, «homes out of reach» says the town has one but it is far,
  water and power gaps name the biggest source the stage can build (`supplyFix` in `js/news.js`, also the advisor).
  The food request is unchanged on purpose. Release note «طلبات الأهالي صارت أوضح».

**Waiting for the owner (do nothing until they answer):**
- If the owner says «رجّع» about أبو النار: restore that town's defences with
  `this.layoutOnce("abunar_def_v2_undo")` at the worker's start-up, then release.

- Jobs complaint only when at least 1% of workers have no job (`js/news.js`), «أقل من ١٪» in the unemployment
  rows; release note «طلب الشغل صار منطقي» (released 12 Dec).

**Released to main 12 Dec:** citizens' requests made truthful (`js/news.js`):
smoke complaints name the real source and its homes (`smokeBy`), clinic-bill and theft complaints scale with town size,
no theft post beside the police-reach one, traffic text by road type, no tents/generators/wells advice where it does not
fit, jobs idea by stage. Release note «طلبات الأهالي صارت أصدق». Tests and smoke pass.

**Released to main 12 Dec** (the owner: «اللي يعلن حرب ومايهجم … الى 5 بالميه تنتهي
الحرب تعادل … ومايحسب من حد الشخصين باليوم، تتطبق بعد 5 ساعات … واعلن بالنشره»): «حرب بلا ضرب». 5 hours into a war,
if both sides' harm is under 5%, it ends a draw (`calmCheck` in `js/warserver.js`, due kind `calm`, `WAR.calm` in
`js/war.js`): no winner, prize or dinars, not counted in `warsOf`; the pair's usual 24 h `warCool` stays. Only wars
declared after the release (`calm5` flag). War guide line + release note «الحرب بلا ضرب تنتهي تعادل». Tests in
`test/war.test.mjs` (old late-strike tests use `oldWar`; `test/jouf.test.mjs` runs with `calm: null`). 263 pass, smoke ok.

**Released to main 14 Dec** (the owner: «ارفع»):
- Restart knockout wording: a town that starts again mid-war loses by knockout, and the card and bulletin now say
  «بدأت من جديد وهي داخل الحرب», not «100%» (`ko.restart`, `restartKO` → `koEnd(…, true)`). Old wars fixed once by
  `restartKoOnce` in `src/worker.js`: «وادي نايف» (717) vs «الشقيق» (1251), and «الطربيون» (1099, not on the map yet
  after starting again, so its name is passed) vs «الصالحية» (294). No release note.
- «وقت الهجوم» (the owner: «خله وقت الهجوم عليه يعني شخص دخل ديرته وحدد صواريخه على الاهداف هذاك مايقدر يشيل مبانيه
  العسكريه»): while an enemy targets the town (his game sends `aim` every 30 s, held 75 s, `WAR.aimHold`) or his
  strikes fly to it, `state().attacked` says until when (`underAttack` in `js/warserver.js`); the game sets
  `WAR_LOCK.until` (`js/sim.js`) and military buildings (cat "mil") can't be stored, moved, removed or torn down
  (`warLocked`; editor ✓ refuses if one left its place). Client-side only. Release note «وقت الهجوم المباني العسكرية
  ثابتة», war guide line. Not tested with two real players.
- Merged the other session's main (المدى في التعديل، الشارع الرئيسي المكهرب، عقوبة الحزم والاول). 268 tests pass.

**Released to main 14 Dec** (the owner: «ارفع»; before: «راجع مدينه الحزم يقول انه شال المباني كله وجاه 7 مليون ثم
اختفت منه» → «صلح الخطا وعوضه»): الحزم (1171) tore its town down in the editor for over 10 minutes; the editor sends
nothing until ✓, so the sync looked like a return from away and the away cap took 7,311,126 (awayfix row, 12 Dec
virtual). Fix: the live socket keeps `since` (start of an unbroken stretch in front; a gap over a minute resets it), and
the away cap is skipped when `inFrontSince(plot, was.updated)` (`src/worker.js`). Refund once:
`awayRefundOnce("refund_hazm_edit_v1", 1171, 7311126, …)` with an apology on his screen. No release note. Test in
`test/world-save.test.mjs`; 269 pass, smoke ok.

الحزم's refund landed (awayfix −7,311,126, money 7,604,748).

**Released to main 15 Dec** (the owner: «الشمال العميد يشكي من الزحمه ونقص ثقه المواطنين» → «حل المشكله وارفع»):
traffic sent every home to its nearest workplace whatever its jobs (a 30-job university drew ~2,500 cars; the best road
takes 390). Now `traffic()` in `js/sim.js`: a workplace's doors are along all its sides (big ones too), and it draws at
most `TRAFFIC.pull` (6, `js/data.js`) times its share of the commuters by its jobs; the rest of those homes' workers
don't drive. الشمال: jam 0.27 → 0.01. Tried and dropped: capacity-honest assignment (long cross-town commutes, worse
jams everywhere, 3-6× slower). Trust: الشمال has 77 broken promises (−10 each) vs 24 kept (+4), mostly traffic/jobs;
not changed. Release note «الزحمة صارت منطقية» (both). Test in `test/sim.test.mjs`; 270 pass.

**Released to main 15 Dec** (the owner: «ارفع»; before: «خوعا يشكي ان بعد ما صار عليه حرب اختفت منه منصات … يقول فل مع ان
عنده نقص 3 منصات / والحزم … يتابع لقطات حروب وفجاه يارجع لديرته تجي الصواريخ على ديرته ويتضرر … ولا تخليها تتكرر»):
- خوعا (plot 90, 15/15 military on the server now): flattened buildings stay rubble until cleared and held a military
  place. `milSlotsUsed` (`js/data.js`) no longer counts `flat`. Cleared rubble taking the building off is by design.
- الحزم: no strike on him in the last day; a replay of a strike on his own town (war log «🎬») takes the game home and
  plays it there, and `replayOp`/`warReplayAll` put back only `wd`, so `flat` (rubble) stayed on his buildings until the
  next war poll (and could be saved). Now `keepState`/`putBack` restore wd and flat on the same town object, the blast
  (`onHit` in `salvoOpts`) only touches the town the scene began in, and a replay shows «🎬 إعادة … ما يتضرر شي».
- Release note «الإعادة ما تضر مدينتك والركام ما ياخذ مكان» (world). Test in `test/sim.test.mjs`; 271 pass, smoke ok.
  Not tried on a phone with a real replay.

**Next:** nothing open on the branch.
