# «دوري أبطال الجوف» teaser (not in the game)

A 79.6 s vertical teaser (1080×1920, 30 fps) for the planned tournament. The film, its frames and its media stay
outside the repo because they are big. This folder holds the tools that make them. Paths inside point at the
session's scratchpad (`/tmp/claude-0/s/414168006950/scratchpad/`). Change that root before you run them anywhere else.

1. `serve.cjs` serves the repo on :8765, and `/scratch/*` from the scratchpad. `mktrial.mjs` builds the local trial.
2. `cap/` films the game with Playwright, one frame at a time.
   - `capture.cjs` films the town, the sunset and the launch. It also films the day versions: `city_push_day`,
     `city_b_day` and `launch_day`, all at light 0.4.
   - `salvo.cjs` films wide salvos with their interceptions. It logs the scene's own sound calls to
     `game/<shot>.sfx.json`. `salvo_b_day` is the daylight version of `salvo_b`.
   - `airsea.cjs` films the air and sea shots from the game's own launch films. It uses the air-sea film kit on the
     branch `film/air-sea-handoff`, with `cap/airsea-director.inc` as the kit's `director.inc`, and the town that
     `towndump.cjs` writes. The shots are the F-15 on the runway and in the climb, its strike, a B-2, the warship's
     Tomahawk, and the submarine's missile with its night strike. Their film events (launch, impact) go to
     `game/<shot>.events.json`.
3. `comp/` is the compositor page (three.js). It holds the graded footage, the Arabic titles and cards (`ov.js` and
   `main.js`, timed on the music's 152 BPM grid), and the cup.
   - **The cup is the owner's own picture.** `cupimg.js` draws it as a 2.5D card that always faces the camera. Its
     shader undoes the final ACES tone mapping, so the picture keeps its own colours. On top of that it adds a gold
     shine sweep, a rim on the outline and a floor reflection.
   - `cupimg/prep.py` turns the picture into `cupimg/cup_hi.png`. The picture itself is not in the repo.
   - The old 3D cup in `cup.js` is no longer drawn. Its floor, rays, dust and fireworks are still used.
   - `render.cjs` captures the page one frame at a time.
   - `clips.json` picks the salvo moments and the final's quick cuts. The war montage table is `MONT` in `main.js`.
4. Sound:
   - `vo/tts.py` makes the narrator (ElevenLabs, voice «Abdullah - Dramatic Bass»). `vo/lines.json` holds every
     line's text. `l6a` is «قُرْعَةٌ على الهواء…» with the damma, as the owner asked.
   - `mix/events.py` places the war sounds on the film's clock: the scenes' logged calls, the air and sea films'
     events, and the air film's own recordings (`audio/kit_airbase/`, taken out of the kit's `airbase.html`).
   - `mix/sfx.py` adds the effects made in code and the game's CC0 war sounds.
   - `mix/mix.py` adds the music and the voice, with ducking. `mix/vcheck.py` measures the voice over the bed for
     each line.
5. `build.sh` runs every step and encodes `teaser.mp4`. `remux.sh` only re-masters the sound under a picture that is
   already encoded.
6. The cut, in order:
   - Two towns by day.
   - The war montage, cut on the bars: the jet takes off and strikes, the warship's Tomahawk, the submarine's missile,
     a night strike, then the night salvo.
   - Darkness and the cup's glimpses, then the cup's reveal and the name.
   - The four cards. Card A is over the town by day; card D is the live war by day.
   - The bracket, the final and the champion (night, fireworks), then the end card. The end card is 2 bars, so
     «قريبًا» comes about 1.9 s after «جهّز تحالفك». The music skips two of its repeating bars at the end card's hit
     (`SH2`).
7. The QR card:
   - It holds the game's QR still for 10 s (68.2–78.2 s). The QR is the live link, made by `comp/qr.py` into
     `comp/qr.svg`, with error correction H and a small gold star in the middle.
   - The music's calm ending plays under it, and the track's last low hit lands on 78.2 s.
   - Under the link: «المطوّر إبراهيم Vamos».
   - The QR was checked from the encoded video with two readers (zxing-cpp and OpenCV), at full size, half size and a
     third of the size.

Music: «Generic Trailer Music» by emmama (OpenGameArt, CC0). The alliance names are made up (from the tournament
prompt).
