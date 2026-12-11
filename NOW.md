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

## وين وقفنا (last updated 2026-12-11, by Claude)

**Branch:** nothing open; everything is released. The helper key now reads everything (`HELPER_READ`), and
«🔬 تفاصيل الضربات» (`warAudit`, `waraudit?q=`) is live.

**Found, waiting for the owner's choice (do nothing until he picks):** «الارنبية ⚔️ اصفان» (49% vs 48.9%).
On الارنبية: 2,118 shots by اصفان (2,104 Nafud, 1 quake, 3 storms; one storm got through), 1,937 landed, only 36
on nothing; the strikes add up to 117.5% of its worth (25.1% of that on buildings hit again after a repair or a
rebuild), yet `warHurt` counts 49%. Cause: `warHurt` skips a hit on a spot that became rubble earlier in the war
unless its clearing is still in the `dmg` rows, and line ~477 deletes that row once the rubble is cleared, so every
hit on a building rebuilt there is lost (and the old building stays in the total too). On اصفان: 493 shots
(4 quakes, all stopped), the strikes add up to 55.5% (4.3% again after repairs), counted 48.9%.
Options sent: (1) remember clearings for the whole war so hits on rebuilt buildings count; (2) count each spot
at most once per war (repairs and rebuilds never raise it); for wars started after the release.

**Done and released today:**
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

**Next:** nothing queued. Ask the owner what they want.
