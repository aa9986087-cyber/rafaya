# «دوري أبطال الجوف» teaser (not in the game)

A 65 s vertical teaser (1080×1920, 30 fps) for the planned tournament. The film itself and its frames and media
stay outside the repo (they are big); these are the tools that make it. Paths inside point at the session's
scratchpad (`/tmp/claude-0/s/414168006950/scratchpad/`): change that root before running them elsewhere.

1. `serve.cjs` serves the repo on :8765 (and `/scratch/*` from the scratchpad); `mktrial.mjs` builds the local trial.
2. `cap/` films the game with Playwright, frame by frame (`capture.cjs`: town, sunset, launch; `salvo.cjs`: wide
   salvos with interceptions, the scene's own sound calls logged to `game/<shot>.sfx.json`).
3. `comp/` is the compositor page (three.js): graded footage, the original 3D al-Jouf cup (`cup.js`), the Arabic
   titles and cards (`ov.js`, `main.js`, timed on the music's 152 BPM grid). `render.cjs` captures it frame by frame;
   `clips.json` picks the salvo moments and the final's quick cuts.
4. `vo/tts.py` the narrator (ElevenLabs, voice «Abdullah - Dramatic Bass»); `mix/` the sound: `events.py` (war sounds
   on the film's clock), `sfx.py` (effects made in code + the game's CC0 war sounds), `mix.py` (music, voice, ducking),
   `vcheck.py` (voice over the bed, per line).
5. `build.sh` does all of it and encodes `teaser.mp4`; `remux.sh` only re-masters the sound under an encoded picture.

Music: «Generic Trailer Music» by emmama (OpenGameArt, CC0). Alliance names are made up (from the tournament prompt).
