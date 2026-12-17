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

## وين وقفنا (2026-12-17, Claude)

**Private visual review only, nothing on `main`.** Work branch `claude/ecstatic-davinci-kg0veq`, based on branch `جرافيكس` (93c3a14). Owner reviewed the trial and asked: «الصواريخ احيانا تطلق اكثر من صاروخ بالمنصه 3 صواريخ والصواريخ مو وحده اشكال مختلفه / وبطاريات الدفاع اشكالهم مختلفه / بعض المباني فيها اعلى شي انعكاس يخرب او يتحرك بشكل غلط واشكال المباني الدفاعيه غيره ... خله على حسب التطويرات / وابيك تضبط الركام ... ابي يا صار انفجار وركام يصير فخم».

Done (looks only, no change to saves, combat numbers, prices or progression):
- Rooftop flicker: z-fighting in `crownLantern`, `glassWall` and `tent0` seams (js/models.js).
- Air defence and radar: each level has its own shape (radar trailer, then radar tower with launch cells; guyed mast, then concrete tower with radomes).
- The pad fires up to 3 missiles, each kind its own model: `salvoIds()` in js/ui-war.js passes `wids` to `playLaunch`.
- Rubble (js/warfx.js `addFlat`/`buildRubble`): pancaked floors, a standing broken corner with a window, angular chunks in the building's own colours (`heapLook`), steel bars. Roughly the same piece count as before.
- A flattened building now comes down: `collapse()` uses a stand-in model that shudders, then sinks into its dust. `playIncoming` waits for it. The heavy smoke column is thinner and rises faster.
- Tour (trials/cinema): «إطلاق» fires the mixed salvo; «انهيار» is a quake strike on the towers, and its rubble stays until another scene; «دفاعات» is a yard with each defence at levels 1–3.

Tests: `npm test`, `node scripts/smoke-load.cjs`, and the headless tour (buttons, war-state poll keeps the rubble, restore). The private trial artifact «الرافعية • جولة في الجوف» is updated (version 1797535357-1d0f).

Left: the owner's review; frame rate on real phones (collapse stand-ins: at most 10 at once, 3 on low); merging into `جرافيكس`/`main` only when the owner says so. If you merge `جرافيكس` into main, keep main's NOW.md history (`جرافيكس` dropped it).
