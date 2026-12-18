# The owner's cup picture (sent in the chat, not kept in the repo) -> cup_hi.png for comp/cupimg.js.
# Crop to the cup, give the see-through rim the colour of the gold next to it (no dark-red halo on navy),
# then 2x Lanczos and a light unsharp mask.   python3 prep.py <picture.png> <out/cup_hi.png>
import sys, numpy as np, cv2
from PIL import Image, ImageFilter
src, dst = sys.argv[1], sys.argv[2]
im = Image.open(src).convert("RGBA").crop((12, 8, 1074, 1443))      # the 1086x1448 picture, its empty margin cut
a = np.asarray(im).astype(np.float32) / 255; rgb, al = a[..., :3], a[..., 3:4]
pm = cv2.GaussianBlur(rgb * al, (0, 0), 2.5); pa = cv2.GaussianBlur(al[..., 0], (0, 0), 2.5)[..., None]
est = pm / np.maximum(pa, 1e-4)
w = np.clip((0.94 - al) / 0.5, 0, 1)                                 # only where it is see-through
out = np.concatenate([np.clip(rgb * (1 - w) + est * w, 0, 1), al], -1)
big = Image.fromarray((out * 255 + 0.5).astype(np.uint8), "RGBA").resize((im.width * 2, im.height * 2), Image.LANCZOS)
r, g, b, A = big.split(); sharp = Image.merge("RGB", (r, g, b)).filter(ImageFilter.UnsharpMask(radius=2.2, percent=55, threshold=2))
Image.merge("RGBA", (*sharp.split(), A)).save(dst)
