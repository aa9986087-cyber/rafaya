# python3 flashes.py <shot> : mean brightness per frame and the frames where it jumps (blasts, launches)
import sys, os
from PIL import Image
import numpy as np
shot = sys.argv[1]; d = f"/tmp/claude-0/s/414168006950/scratchpad/teaser/game/{shot}"
fs = sorted(os.listdir(d)); b = []
for f in fs:
    im = Image.open(f"{d}/{f}").convert("L").resize((108, 192)); a = np.asarray(im, dtype=np.float32)
    b.append((a.mean(), (a > 235).mean() * 100))
b = np.array(b); m = b[:, 0]; hot = b[:, 1]
dm = np.diff(m, prepend=m[0]); dh = np.diff(hot, prepend=hot[0])
print(shot, len(fs), "frames")
print("jumps (frame, mean, d_mean, hot%, d_hot):")
for i in range(len(m)):
    if dm[i] > 2.0 or dh[i] > 1.0: print(f"  {i:4d} {m[i]:6.1f} {dm[i]:+5.1f} {hot[i]:5.1f} {dh[i]:+5.1f}")
print("mean every 10:", " ".join(f"{i}:{m[i]:.0f}/{hot[i]:.0f}" for i in range(0, len(m), 10)))
