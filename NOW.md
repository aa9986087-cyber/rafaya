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

**Branch:** nothing open. Everything below is released on `main`.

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

**Waiting for the owner (do nothing until they answer):**
- If the owner says «رجّع» about أبو النار: restore that town's defences with
  `this.layoutOnce("abunar_def_v2_undo")` at the worker's start-up, then release.

**Next:** nothing queued. Ask the owner what they want.
