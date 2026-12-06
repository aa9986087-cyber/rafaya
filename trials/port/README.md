# Port trials (not in the game)

Trial-only work for «الميناء» (rules: docs/PORT_PLAN.md). Nothing here is loaded by the game.

- `port-trial.js`: the port beside the city (ships, fishing, upgrades, protection, selling, missile hits and repairs, pearls, battleship and submarine). It runs inside the trial build: apply `port-trial-hooks.patch` to a checkout, copy the file to `js/`, then `node scripts/bundle.mjs --preview`.
- `launch/`: the naval launch scene (Tomahawk and الكاسر, interception, cluster bomblets, ships sailing out before firing). `python3 build.py` writes `launch.html`.
