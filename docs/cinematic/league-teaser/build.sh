#!/bin/bash
# The whole teaser: sound, frames (3 workers), then the film. Run from anywhere.
set -e
T=/tmp/claude-0/s/414168006950/scratchpad/teaser
cd $T
python3 - <<'PY'
import os, json
d = "/tmp/claude-0/s/414168006950/scratchpad/teaser/game"
m = {n: len([f for f in os.listdir(f"{d}/{n}") if f.endswith(".jpg")]) for n in os.listdir(d) if os.path.isdir(f"{d}/{n}")}
json.dump(m, open(f"{d}/manifest.json", "w")); print(m)
PY
python3 mix/events.py > /dev/null && python3 mix/sfx.py && python3 mix/mix.py
G=$(ffmpeg -hide_banner -i mix/premaster.wav -af ebur128 -f null - 2>&1 | grep -E "^\s+I:" | tail -1 | awk '{print -14 - $2}')
echo "gain to -14 LUFS: $G dB"
ffmpeg -v error -y -i mix/premaster.wav -af "volume=${G}dB,alimiter=limit=0.86:attack=4:release=80:level=disabled" -ar 48000 -c:a pcm_s16le mix/master.wav
ffmpeg -hide_banner -i mix/master.wav -af ebur128=peak=true -f null - 2>&1 | grep -E "^\s+(I|Peak):" | tail -2
if [ "$1" != "audio" ]; then
  mkdir -p frames
  TOTAL=2389; N=3; STEP=$(( (TOTAL + N - 1) / N ))
  for k in $(seq 0 $((N-1))); do a=$((k*STEP)); b=$(( (k+1)*STEP < TOTAL ? (k+1)*STEP : TOTAL )); (cd comp && SKIP=$SKIP node render.cjs frames $a $b > ../render_$k.log 2>&1) & done
  wait
  ls frames | wc -l
fi
ffmpeg -v error -y -framerate 30 -i frames/f%05d.jpg -i mix/master.wav -c:v libx264 -preset slow -crf 19 -maxrate 12M -bufsize 24M -pix_fmt yuv420p -profile:v high -level 4.2 -g 60 -c:a aac -b:a 256k -ar 48000 -movflags +faststart -shortest teaser.mp4
ls -la teaser.mp4
