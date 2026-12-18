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

## وين وقفنا — دوري أبطال الجوف

**18 Dec (Claude), الدفع وإنشاء التحالف** (the owner: «سويت بوت بالتلقرام حق دفع … تحت زر البطوله … زر اسمه أنشاء تحالفك …
https://t.me/GamesVamosbot … تاكيد انه دفع … بالتحكم انا اضغط … تفتح له صفحه اسم تحالفه وشعاره ومن يرسل دعوه له ينضاف معه وياخلصه
تفتح خانه البطوله كامله»; his answers: the player writes his town's name in the bot; the leader pays, two members, the invited
joins free; crest: ready ones or a phone picture that the developer approves, same size; the trial now, the game after approval):
- Server (`alliances.mjs`): `s.paid` (founder ids), `teamPaid` (developer), only a paid player may `teamCreate`; `upload` on
  create/edit (a 128 px data picture, ≤16000 chars, pending), `crestReview` (developer); the view gives `allyPaid`, `payBot`,
  and to the developer `paidList`, `crestQueue` (the field is not `paid`: extras' view already has one).
- Centre: a player without a complete alliance sees only «تحالفي» (`gated` in `public/app.js`): unpaid → «أنشئ تحالفك ثم افتح
  البطولة» with the bot link and his town's name, invitations above it; paid → the alliance form with «ارفع شعارك» (`shrink`
  in `teams.js`); one member → «البطولة تنفتح لك كاملة لما ينضم عضوك». An uploaded crest: `crest()` in `ui.js`.
- Control room tab «الدفع والشعارات» (`pay` in `admin.js`): search by town, «دفع ✓», crests to approve or refuse.
- Game: «أنشئ تحالفك» under the cup (`#joufMake` in `city.js`/`city.css`, a sheet with the bot), «كمّل تحالفك» once paid,
  gone when complete. The game reads the cup with `CUP_TOKEN` (static: 'static'; server.mjs gives /game its own session).
- 43 pass; headless at Pixel 7: locked → paid in the control room → alliance with an uploaded picture → invite → the second
  player joins → the whole cup opens, the button goes, the crest approved shows in «التحالفات». Artifact v7.
- To try it in the trial: control room «التجربة» → play as a free player (غرب الرافعية, غرب دومة الجندل, غرب سكاكا).
- Not done: the real game's control panel and accounts (after approval); nothing reads the bot itself.

**18 Dec (Claude), الهجوم من داخل اللعبة** (the owner: «طيب كمل»), on this branch, artifact v5:
- The enemy town drawn in a raid had the new map's own lane, tents, well and palms (`newGame`): targets the cup never knew, so a
  plane refused «حدّد موقعًا داخل مدينة الخصم». `townOf` in `city.js` now clears the map and lays only the cup city (spans too).
- A strike's scene waited ~30 s for its result: the game's `op` poll went to the game's own server. Now `gameRead('op')`
  (`combat.mjs`, `core.mjs`) answers it; a plane's scene ends in ~18 s and the game goes back into the enemy town.
- Arming from the game's war room in a raid is paid by the cup budget (`gameFire('buy')`); planes are not bought, no permit.
  Repair stays in the centre («بالبطولة: إصلاح مدينتك من مركز البطولة»).
- A cup refusal shows its own reason (was «ما قدرت أوصل للسيرفر»); every match city's town comes from the cup (`raid.cities`),
  so the war room no longer says «ما لقيت المدينة».
- A raid sometimes never started: the 1.5 s «left the enemy town?» check ran while the town was still loading and ended it.
  Now `raid.entering` holds it while entering and while going back in after a scene (`city.js`).
- Test in `combat.test.mjs`; 42 pass. Headless at Pixel 7: raid starts 3/3; a spit sortie and a submarine strike (its film
  to the end) counted in the match and the game went back into the enemy town. Artifact v5 (1797616201-14af).
  Not tried on a real phone.
- (the owner: «صلح عدد الاعتراضية وكمل») A struck battery holds fewer interceptors (`capacity` in `js/war.js`), so the war
  room showed «عبّي الاعتراضية (٣١/٣٠)». Now a full store reads «✓ الاعتراضية مليانة (٣١)» (`js/ui-warroom.js`, a game
  file: the real game does the same, so it reaches main only with the cup). 277 + 42 pass. Artifact v6.

**18 Dec (Claude), غرفة التحكم + الشاشة** (the owner, with a screenshot of the game zoomed in and cut off: «وانا … ادخل واطلع
… صغرت الشاشه … ضبط كل الاياوت» + «الاشياء اللي تخص المطور ابيها تكون بلوحه التحكم … بتصميم فخم … يشوف نفس اللي يشوفون
الاعبين بس تخصيص اكثر»), artifact v4:
- Zoom: the trial page could be zoomed (no maximum-scale); now `maximum-scale=1, user-scalable=no` in both pages (`static.mjs`,
  `public/index.html`) and `unzoom()` in `city.js` (closing the cup, leaving a raid, any zoom while playing). Not reproduced
  in headless Chrome (no widening found through cup, raid, follow, state panel); not tried on his phone.
- The developer sees the players' pages: no referee box in the battle (`battle.js`), no role switcher in «تحالفي», no draw
  buttons on the draw stage, no «/game» link, no speed pill, no «تجربة المطوّر» rule; the profile opens the control room.
- Control room (`admin.js`, `admin.css`): a gold hero (season, phase, live count, speed, who you play as), icon tabs that
  scroll, «العب كأي لاعب» (role) in «التجربة», «العب بدوره» per city and the bots switch per live match (`auto` in
  `seasonView` for the admin) in «المواجهات».
- Every centre page checked at 360 and 412 px: nothing wider than the screen. 41 pass; raid checked again.

**18 Dec (Claude), آخر نسخة** (the owner: «سو تجربه من اخر نسخه باللعبه ثم ادمج اللي سويناه بالتجربه»): main (8d91214) merged
into this branch; the trial is rebuilt from it (`node scripts/bundle.mjs --preview`, then `static.mjs`), artifact v3. Following a
city now plays its latest strike at once (`watch.first` in `city.js`), then each new one. 41 + 277 pass; raid, follow and the
whole tree checked headless at 412 px.

**18 Dec (Claude), ملاحظات التجربة** (the owner: «خريطه المواجهه … زر يختار حرب … يشوف الضربات وهي جايه عليه بديرته» + «الشجره
ابيها تظهر كامله»), on the artifact (v2): under the battle map, inside the game, «تابع الضربات بالمدينة» lists the match's cities
(«ديرتي» first); one tap → the game's own «تابع» (`followTown`) on that city: each strike plays in its town as it lands, who fired
and with what (`watch` in `gameRead`, `combat.mjs`; `startWatch` in `city.js`; also «تابع الضربات عليها» on a picked city). The
tree («شجرة البطولة», `bracket` in `public/center.js`) shows whole on one screen (rounds side by side, crests and names, the
preliminary in its box); «التفاصيل» shows the old wide tree. 41 pass; tested headless at 412 px (the tree fits 384×726, a followed
city played «القريات» تضرب «شرق النفود الكبير»). Not tried on a real phone.

**18 Dec (Claude), تجربة الجوال** (the owner: «ارسلي تجربه بشوف»): a phone-only copy with no server, private artifact
fa4049e7… («دوري أبطال الجوف داخل اللعبة»). Build: `node trials/jouf/static.mjs` (needs esbuild: `ESBUILD=path` or npx) →
`dist/cup-static/` (index.html = the game + cup, center.html = the centre). The season logic moved into `trials/jouf/core.mjs`
(`createCore`), used by `server.mjs` and by `static-server.mjs` (in the page, saved in the phone's localStorage; `crypto-web.mjs`
stands in for node:crypto). Also: after a strike's scene the game goes back into the enemy town (`city.js` interval), the
centre's css paths are relative. Tested headless at 412 px: raid enters the enemy town, a drone fired from the game counts in
the match. 41 pass. Not tried on a real phone. Each phone has its own season (not shared).

- **18 ديسمبر (Claude): الكأس داخل اللعبة صار نفس المركز بالضبط** (Vamos: «الايقونه داخل اللعبه ابيها نفس اللي سواها بالواجهه الرئيسيه نفس كل شي بالضبط الا الهجوم … زي الرافعيه»).
  أيقونة الكأس في /game تفتح صفحة / نفسها فوق المدينة (`#joufCenter` في `city.js`، العلامة `?embed=1`)، ومعها زر «رجوع للمدينة» في رأس المركز (`cupHome` في `public/app.js`).
  الفرق الوحيد الهجوم: في غرفة العمليات (`raids` و`inGame` في `public/battle.js`) لكل مدينة خصم زر «ادخل ديرتها وهاجم». اللعبة تدخل ديرة الخصم بالاستهداف والأسلحة والمشاهد حقتها.
  طلبات الحرب أثناء الغارة تروح لخادم البطولة باسم مدينة اللاعب: `POST /api/game` في `server.mjs` يستدعي `gameRead` و`gameFire` في `combat.mjs`. المدينة تنرسم في وسط خريطة اللعبة بإزاحة `GAME_OFF` = 45، وساعة البطولة تتحول لساعة اللعبة.
  النتيجة والمخزون والسجل تبقى عند خادم البطولة. الخروج من ديرة الخصم يرجّع حرب اللعبة العادية.
  النهائي المحلي القديم (`city-war.js`) ما عاد مربوط بالأيقونة، وملفه واختباره باقيين.
  تحقّقنا: اختبار جديد في `combat.test.mjs`، ونجح 41 وتخطّى واحد. وفي Chromium بعرض 412: فتح المركز من الكأس ← مواجهة m2 بدور p11 ← «ادخل ديرتها وهاجم» ← استهداف اللعبة داخل «شرق صوير» بمخزون البطولة ← إطلاق مسيّرة انسجل في سجل المواجهة من p11، والهجوم الآلي مطفي.
  ما تجرّب: جوال حقيقي، ومشهد وصول الضربة لآخره، والطيران والبحرية من داخل اللعبة. التسليح والإصلاح من المركز بس، واللعبة ترفضها أثناء الغارة.

- الفرع المطلوب `دوري-أبطال-الجوف` وحده. طلب Vamos «كل ماتسوي شي ارفعه على الفرع». حدّث هذا الملف مع كل دفعة. لا دمج في main أو نشر أو نشرة قبل اعتماد التجربة.
- **آخر توجيه من Vamos يسبق التصور الأول** «داخل اللعبه ايقونه تدخل عليه وتشوف كل شي يتعلق بالبطوله» و«من هناك تبدا حروب زي حروب الرافعيه نفسه». أعجبه التصميم، لكنه رفض تجربة لعبة مستقلة داخل اللعبة.
- المحفوظ حتى الآن في `trials/jouf` نموذج للمراجعة. فيه مركز البطولة والقرعة والتحالفات والموسم والكأس وغرفة تحكم ومواجهات بمدن افتراضية. في /game انتقل الكأس من قائمة البدء إلى داخل المدينة ويفتح نافذة اللعبة فوقها. في city.js عرض للنهائي مع مدن التدريب الأربع وروابط القيادة والدفاع. ظهر الكأس على جوال محاكى بعرض 412. أوقفنا سيناريو الشبح والحروب والغارات التلقائية في مسار البطولة فقط لتفادي تداخلها.
- «ابدأ حرب البطولة» يفتح أربع جبهات بين الفريقين داخل WarServer لنسخة التدريب. ملف `public/city-war.js` يحسب النتيجة ويعيد أضرار المباني بعد الحسم مع بقاء تكلفة الشراء والذخيرة. للتسليح اضغط «الترسانة» وللإعدادات «الدفاع» داخل نافذة البطولة. أضفنا تبويب «الأرقام» للوقت وخسائر المدن والاعتراضات. تحققنا في Chromium بعرض 412 من الرجوع وبدء النهائي وشراء صاروخ من الترسانة واختيار هجرة الشعيب من داخل اللعبة وإطلاقه ووصوله لحالة الطيران. أوقفنا تحديث رسم المدينة في جزء من الفحص لتخفيف الحمل. لم نشاهد لحظة الاصطدام في المتصفح.
- **كمّل من هنا** النهائي المحلي للتجربة فقط. اربط الأدوار والقرعة والتحالفات في خادم الموسم بنفس النافذة وتوقيت دخول الحرب مع تحقق الخادم. لا تعتمد على المتصفح لحسم مباراة لاعبين حقيقيين. لا تعرض الإدارة أو خريطة البث للاعب المقاتل. اختبر المباريات والعودة والحفظ على الجوال. لا تغيّر الأسعار أو حسابات اللاعبين.
- طريقة التشغيل والفحوص في `trials/jouf/README.md` و`REVIEW.md`. نجح 41 اختبارًا للبطولة بينها 100 مشاهد محلي واختبارا النهائي داخل اللعبة. نجح 275 اختبارًا للعبة الأصلية قبل هذه الخطوة. لم يُختبر موسم متصل داخل المدينة ولا أجهزة حقيقية. المقترحات في `economy.md` للمراجعة فقط.

## آخر وضع للعبة المنشورة (2026-12-17)
## وين وقفنا (2026-12-18, Claude)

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

**«دوري أبطال الجوف» teaser in the game** (the owner, after v4: «طيب ممتاز ابي ياجت نزل المقطع باللعبه زي القاطع اللي قبل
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
