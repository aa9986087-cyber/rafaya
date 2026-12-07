# «الميناء» trial (not in the live game)

Rules and prices: `docs/PORT_PLAN.md`.

- `js/port-trial.js`: the port beside the city, loaded **only** in the trial build (`node scripts/bundle.mjs --preview` → `dist/rafaya-trial.html`): ships, fishing, upgrades, protection, selling, missile hits and repairs, pearls, «الميناء الحربي» with the battleship and the submarine, and the war room's naval launches.
- `js/port-launch-scene.js`: generated, do not edit. The naval launch scene as one page; the port opens it over the game for each shot (`launchScene` in port-trial.js) and hears back by `postMessage`: `fired` (pay), `hit` (result), `end` / `back` (close).
- `trials/port/launch/`: the launch scene's sources (Tomahawk and الكاسر, ships sailing out, interception, cluster bomblets). After changing them run `python3 build.py` in that folder: it writes `launch.html` (stand-alone) and `js/port-launch-scene.js`.
- The live game is unchanged: the trial modules are in `mods` only with `--preview`, and the camera's extra sea room is behind `RAFAYA_PORT_TRIAL` (set in js/preview.js).

Not done yet (needed before a release): the server side (ships fish while offline, timers checked by the server), saving the port with the town, robbery and compensation between real players, naval strikes inside the real war room, fish sold in «سوق الجوف» (`importMarketFish`), and the «التحديثات» note.
