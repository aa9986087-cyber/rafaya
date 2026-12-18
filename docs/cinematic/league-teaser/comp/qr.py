# The game's QR (its live link) as an SVG for the end card: square modules, dark navy on cream, a small gold
# eight-point star in the middle (error correction H keeps it readable). python3 qr.py -> comp/qr.svg
import os, math, segno
URL = "https://rafaya.vamosx.workers.dev/"
D = os.path.dirname(os.path.abspath(__file__))
q = segno.make(URL, error="h", micro=False, boost_error=False)
m = [[bool(v) for v in row] for row in q.matrix]; n = len(m); Q = 4; S = n + 2 * Q   # modules, quiet zone
c = n / 2; hole = 3.6                                                            # the star's clear square (half-size, modules)
path = []
for y in range(n):
    for x in range(n):
        if m[y][x] and not (abs(x + 0.5 - c) < hole and abs(y + 0.5 - c) < hole): path.append(f"M{x + Q} {y + Q}h1v1h-1z")
cx = cy = Q + c
def star(r1, r2, k=8, rot=-math.pi / 2):
    pts = []
    for i in range(2 * k):
        r = r1 if i % 2 == 0 else r2; a = rot + i * math.pi / k; pts.append(f"{cx + r * math.cos(a):.3f},{cy + r * math.sin(a):.3f}")
    return " ".join(pts)
svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {S} {S}" shape-rendering="crispEdges">
<defs><linearGradient id="qg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff1c4"/><stop offset=".45" stop-color="#e2b75c"/><stop offset="1" stop-color="#9a6a22"/></linearGradient></defs>
<rect width="{S}" height="{S}" fill="#fbf6ea"/>
<path d="{''.join(path)}" fill="#0a0f1f"/>
<g shape-rendering="geometricPrecision"><polygon points="{star(3.1, 2.1)}" fill="url(#qg)" stroke="#7a5418" stroke-width=".12"/>
<polygon points="{star(1.75, 1.2)}" fill="#0a0f1f"/><circle cx="{cx}" cy="{cy}" r=".72" fill="#2f63d8"/><circle cx="{cx - .22}" cy="{cy - .24}" r=".22" fill="#bcd2ff"/></g>
</svg>"""
open(D + "/qr.svg", "w").write(svg)
print("version", q.version, "error", q.error, "modules", n, "with quiet zone", S, "dark modules", len(path))
