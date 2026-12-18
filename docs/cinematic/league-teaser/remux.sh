#!/bin/bash
# master the current premaster to -14 LUFS (limiter at -1 dB) and put it under the encoded picture (video copied as is)
set -e
cd /tmp/claude-0/s/414168006950/scratchpad/teaser
G=$(ffmpeg -hide_banner -i mix/premaster.wav -af ebur128 -f null - 2>&1 | grep -E "^\s+I:" | tail -1 | awk '{print -14 - $2}')
echo "gain to -14 LUFS: $G dB"
ffmpeg -v error -y -i mix/premaster.wav -af "volume=${G}dB,alimiter=limit=0.89:attack=4:release=80:level=disabled" -ar 48000 -c:a pcm_s16le mix/master.wav
ffmpeg -hide_banner -i mix/master.wav -af ebur128=peak=true -f null - 2>&1 | grep -E "^\s+(I|Peak):" | tail -2
ffmpeg -v error -y -i teaser.mp4 -i mix/master.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 256k -ar 48000 -movflags +faststart -shortest teaser_mux.mp4
mv teaser_mux.mp4 teaser.mp4; ls -la teaser.mp4
