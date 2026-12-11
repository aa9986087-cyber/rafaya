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

**Branch:** `ccr-3c538531-v58jk9` has «⚔️ الحروب» in the control panel (NOT released yet, waiting for «ارفع»):
`GET /api/admin/wars?q=` (owner only, uses `warScore`), the `wars` tab in `admin.html`, tested in
`test/admin-panel.test.mjs`. Everything else below is released on `main`.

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

**Waiting for the owner (do nothing until they answer):**
- If the owner says «رجّع» about أبو النار: restore that town's defences with
  `this.layoutOnce("abunar_def_v2_undo")` at the worker's start-up, then release.

**Asked, waiting for the owner's choice:** players say the citizens' requests are too big (the food request in
`marketFoodRequest`, `js/jouf-market-server.js`: 10–15% of a day of food over 1–3 kinds) and sometimes ask for what
the town already has (`topics()` in `js/news.js`: safety counts only the police, not «دفاع مدني»; parks count only
«حديقة»; «homes out of reach» reads like asking for one more). Proposed fixes were sent; do nothing until he picks.
