# Rafaya releases

> **«كمل الشغل» / «كمّل»:** the owner switches between AIs when one runs out of its limit. Those words mean:
> read `NOW.md` and carry on from «وين وقفنا» there. **While you work, after each finished step, commit and
> push to your work branch (never `main` without «ارفع») and update `NOW.md` in the same push**, so the next
> AI can carry on if you are cut off.

> **First read `PROJECT_MAP.md`**: where everything is, what must never break, and how to release.
>
> **Before every push to `main`: `node scripts/smoke-load.cjs` must pass** (it opens the game like a phone). If it fails, do not push. After the deploy, run it again on the live address.
>
> **Phones keep the game's files** (11 Dec 2026, `scripts/copy-site.mjs` writes `dist/site/_headers`). It is safe only because every game module is asked with its release key `?v=…`. So: import a game module only as `from "./name.js"` or `import("./name.js")` (never `../`, never a name built at run time); a changed file in `vendor/` or `media/` gets a **new file name**; never use `immutable`. `test/cache.test.mjs` checks the imports. After the deploy the load check runs on the live address **three times** (a copy caught mid-deploy heals within a minute).

For each player-facing production update, include a short Arabic note at the top of `WHATS_NEW.items` in `js/whats-new.js`. Describe what players will see or how they can use it. Use the existing mode labels and change `WHATS_NEW.v` for each affected mode so the update is marked as new.

Ship the note with the change and verify that the live build includes it under «النشرة ← التحديثات». Add entries for changes that have been approved for production.
