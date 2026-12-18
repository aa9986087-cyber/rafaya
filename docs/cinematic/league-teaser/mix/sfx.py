# The teaser's sound design: every effect made here (or taken from the game's own CC0 war sounds), placed on the cut.
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from dsp import *
TOTAL = 2389 / 30; N = int(TOTAL * SR)
BEAT = 60 / 152; BAR = 4 * BEAT; SH = 4 * BAR   # the war montage is four bars longer than in the first cut
SH2 = 2 * BAR                                   # the end card is two bars shorter
HIT = 17.13 + SH; TITLE = HIT + 4 * BAR; F1 = HIT + 8 * BAR; F2 = F1 + 2 * BAR; F3 = F2 + 2 * BAR; F4 = F3 + 2 * BAR
CL = F4 + 2 * BAR; FIN = CL + 2 * BAR; CH = FIN + 2 * BAR; END = CH + 4 * BAR; LAST = END + 2 * BAR
GAME = "/home/user/rafaya/vendor/sound/"; KIT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../audio/kit_airbase/")
HALL = ir(4.0, 3.4, 80, 6000, seed=11)
ROOM = ir(1.6, 1.1, 150, 8000, seed=12)

def boom(size=1.0, f0=62, f1=27, dur=5.0, bright=0.45, seed=0, tail=0.4):
    n = int(dur * SR); t = tsec(n); r = np.random.default_rng(seed)
    f = f1 + (f0 - f1) * np.exp(-t / 0.16)
    sub = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / (0.55 + 0.6 * size)) * (1 - np.exp(-t / 0.0015))
    crack = lp(r.standard_normal(n), 3200) * np.exp(-t / 0.045) * bright
    body = lp(r.standard_normal(n), 320) * np.exp(-t / 0.3) * 0.7
    s = st(sub * 1.1 + crack + body)
    wet = conv(s, HALL)[:n]
    return (s + wet * tail * size) * size
def ting(f0=330, dur=4.0, amp=0.25, seed=0):  # a struck-gold shimmer: inharmonic partials
    n = int(dur * SR); t = tsec(n); r = np.random.default_rng(seed); out = np.zeros((n, 2))
    for k, (ratio, d, a) in enumerate([(1, 2.4, 1), (2.76, 1.4, 0.55), (5.4, 0.8, 0.35), (8.93, 0.5, 0.22), (13.3, 0.3, 0.14)]):
        for ch, det in ((0, 0.997), (1, 1.003)):
            out[:, ch] += a * np.sin(2 * np.pi * f0 * ratio * det * t + r.uniform(0, 6)) * np.exp(-t / d)
    out *= (1 - np.exp(-t / 0.002))[:, None] * amp
    return out + conv(out, HALL)[:n] * 0.35
def whoosh(dur=0.7, f0=350, f1=2600, amp=0.5, pan0=-0.6, pan1=0.6, seed=0):
    n = int(dur * SR); t = tsec(n); k = t / dur; r = np.random.default_rng(seed)
    x = tvbp(r.standard_normal(n), lambda s: f0 * (f1 / f0) ** min(1, s / dur * 1.4) if s / dur < 0.7 else f1 * (f0 / f1) ** ((s / dur - 0.7) / 0.3), 1.2)
    e = np.sin(np.pi * np.clip(k, 0, 1)) ** 2 * np.exp(-((k - 0.62) ** 2) * 3)
    x = x * e / (np.abs(x).max() + 1e-9) * amp
    a = (np.clip(L(pan0, pan1, k), -1, 1) + 1) * np.pi / 4
    s = np.stack([x * np.cos(a), x * np.sin(a)], 1)
    return s + conv(s, ROOM)[:n] * 0.25
def L(a, b, k): return a + (b - a) * k
def riser(dur=1.56, amp=0.6, seed=0):
    n = int(dur * SR); t = tsec(n); k = t / dur; r = np.random.default_rng(seed)
    nz = tvbp(r.standard_normal(n), lambda s: 250 * (7000 / 250) ** (s / dur), 1.4); nz /= np.abs(nz).max()
    glide = np.sin(2 * np.pi * np.cumsum(70 * (6.0 ** k)) / SR) * (0.6 + 0.4 * np.sin(2 * np.pi * np.cumsum(4 + 22 * k) / SR))
    cym = hp(r.standard_normal(n), 5000); cym /= np.abs(cym).max()
    m = nz * k ** 2.2 * 0.8 + glide * k ** 1.6 * 0.45 + cym * np.exp((k - 1) * 6) * 0.5
    s = np.stack([m * (0.9 + 0.1 * np.sin(t * 9)), m * (0.9 + 0.1 * np.cos(t * 9))], 1)
    return (s + conv(s, ROOM)[:n] * 0.3) * amp
def heartbeat(amp=0.7):
    n = int(0.7 * SR); t = tsec(n); out = np.zeros(n)
    for at, f, d in ((0, 58, 0.09), (0.19, 50, 0.12)):
        tt = np.clip(t - at, 0, None); on = t >= at
        out += on * np.sin(2 * np.pi * f * tt * (1 + 0.6 * np.exp(-tt / 0.03))) * np.exp(-tt / d) * (1 - np.exp(-tt / 0.002))
    return st(lp(out, 180) * amp)
def click(amp=0.3, f=3200, seed=0):
    n = int(0.05 * SR); t = tsec(n); r = np.random.default_rng(seed)
    x = hp(r.standard_normal(n), 1800) * np.exp(-t / 0.0035) + np.sin(2 * np.pi * f * t) * np.exp(-t / 0.006) * 0.5
    return x * amp
def beep(f=880, dur=0.12, amp=0.2):
    n = int(dur * SR); t = tsec(n); return st(np.sin(2 * np.pi * f * t) * np.minimum(1, t / 0.004) * np.exp(-t / (dur * 0.5)) * amp)
def sparkle(dur=2.5, rate=26, amp=0.12, seed=0):
    n = int((dur + 1.5) * SR); out = np.zeros((n, 2)); r = np.random.default_rng(seed); t = tsec(int(0.35 * SR))
    for i in range(int(rate * dur)):
        at = r.uniform(0, dur) * (r.uniform() ** 0.6); f = r.uniform(2600, 9500); a = amp * (1 - at / dur) * r.uniform(0.3, 1)
        x = np.sin(2 * np.pi * f * t + r.uniform(0, 6)) * np.exp(-t / r.uniform(0.04, 0.15))
        place(out, st(x * a, r.uniform(-0.8, 0.8)), at)
    return out + conv(out, HALL)[:n] * 0.4
def drone(dur=5.6):
    n = int(dur * SR); t = tsec(n); r = np.random.default_rng(5)
    saw = lambda f: 2 * ((t * f) % 1) - 1
    d = lp(saw(36.7) + saw(36.95) * 0.8 + saw(55.0) * 0.5 + saw(73.6) * 0.25, 220, 2)
    wind = tvbp(r.standard_normal(n), lambda s: 500 + 300 * np.sin(s * 0.9) + 200 * np.sin(s * 2.3), 1.6)
    wind /= np.abs(wind).max(); wind *= 0.55 + 0.45 * np.sin(t * 1.3 + 1)
    e = np.clip(t / 1.4, 0, 1) * np.clip((dur - t) / 1.0, 0, 1)
    s = np.stack([d * 0.5 + wind * 0.22, d * 0.5 + np.roll(wind, 900) * 0.22], 1) * e[:, None]
    return s
def firework(seed, pan=0.0, amp=0.32):
    r = np.random.default_rng(seed); n = int(3.5 * SR); out = np.zeros((n, 2)); t = tsec(n)
    # the whistle up (0.7 s before the burst at 0.7)
    wt = tsec(int(0.7 * SR)); wk = wt / 0.7
    wh = np.sin(2 * np.pi * np.cumsum(900 + 1400 * wk) / SR) * wk * 0.18 + hp(r.standard_normal(len(wt)), 3000) * wk * 0.05
    place(out, st(wh, pan * 0.5), 0.0)
    bt = tsec(int(2.6 * SR))
    pop = lp(r.standard_normal(len(bt)), 1800) * np.exp(-bt / 0.07) + np.sin(2 * np.pi * 70 * bt) * np.exp(-bt / 0.12) * 0.8
    place(out, st(pop, pan), 0.7)
    for i in range(70):  # the crackle
        at = 0.85 + r.uniform(0, 1.6) * r.uniform() ** 0.5; place(out, st(click(r.uniform(0.05, 0.2), r.uniform(2500, 6000), seed * 100 + i), np.clip(pan + r.uniform(-0.4, 0.4), -1, 1)), at)
    return (out + conv(out, HALL)[:n] * 0.45) * amp
def game(name, amp=1.0, pan=0.0):
    x = load(GAME + name + ".mp3"); return x * amp

bus = np.zeros((N + SR * 6, 2))
# the cold open: the drone and the wind, a far thump
place(bus, drone(5.4) * 0.55, 0.0)
place(bus, boom(0.35, 48, 24, 4, 0.1, 1, 0.6) * 0.5, 0.55)
place(bus, whoosh(0.55, 400, 3000, 0.35, -0.5, 0.5, 2), 2.62)          # the split
place(bus, ting(220, 3, 0.12, 3), 2.78)
place(bus, riser(0.9, 0.35, 4), 3.6)
place(bus, boom(0.9, 64, 26, 5, 0.5, 5) * 0.75, T := 4.5)               # into the music (the jet takes off)
place(bus, boom(0.45, 60, 30, 3, 0.35, 6) * 0.7, 4.5 + 8 * BAR)         # the cut to the night salvo
# the gap: darkness, heartbeats, the riser, then the hit
place(bus, heartbeat(0.9), 16.08 + SH); place(bus, heartbeat(0.8), 16.48 + SH)
place(bus, riser(T2 := HIT - (15.55 + SH), 0.75, 7), 15.55 + SH)
place(bus, boom(1.4, 66, 25, 6, 0.6, 8, 0.55), HIT)
place(bus, ting(196, 5, 0.3, 9), HIT); place(bus, sparkle(3.0, 30, 0.1, 10), HIT + 0.1)
place(bus, whoosh(0.9, 300, 1800, 0.3, 0.6, -0.6, 11), HIT + 2 * BAR - 0.55)
place(bus, sparkle(2.5, 20, 0.08, 12), HIT + 2 * BAR)
# the name
place(bus, whoosh(0.6, 400, 3200, 0.4, -0.7, 0.7, 13), TITLE - 0.45)
place(bus, boom(1.2, 62, 26, 6, 0.5, 14, 0.5), TITLE); place(bus, ting(247, 5, 0.26, 15), TITLE)
place(bus, sparkle(2.4, 24, 0.09, 16), TITLE + 0.7)
# the four cards
for i, a in enumerate((F1, F2, F3, F4)):
    place(bus, whoosh(0.5, 450, 3400, 0.36, (-1) ** i * 0.7, -(-1) ** i * 0.7, 20 + i), a - 0.36)
    place(bus, boom(0.45, 70, 34, 2.5, 0.35, 24 + i, 0.3) * 0.55, a)
place(bus, ting(392, 2.5, 0.12, 30), F1 + 1.4)                          # the shield locks the two
for k, (s, e, f0, f1) in enumerate(((F2 + 0.5, F2 + 1.6, 300, 760), (F2 + 0.7, F2 + 2.1, 260, 700))):  # the meters fill
    n = int((e - s) * SR); tt = tsec(n); kk = tt / (e - s)
    g = np.sin(2 * np.pi * np.cumsum(f0 + (f1 - f0) * (1 - (1 - kk) ** 3)) / SR) * np.sin(np.pi * kk) * 0.08
    place(bus, st(g, -0.3 if k else 0.3), s)
for b in (F2 + 2.2, F2 + 2.5, F2 + 2.8): place(bus, beep(1046, 0.11, 0.1), b)
# the draw: ticks as each name passes, a clack where it stops
for side, stop in ((0, F3 + 4 * BEAT), (1, F3 + 6 * BEAT)):
    a0 = F3 + 0.1; prev = 0; tt = a0
    while tt < stop:
        k = (tt - a0) / (stop - a0); pos = (1 - (1 - k) ** 3.2) * 18
        if int(pos) != prev: prev = int(pos); place(bus, st(click(0.22, 2600 + 400 * side, int(tt * 1000)), 0.45 if side == 0 else -0.45), tt)
        tt += 1 / 600
    place(bus, boom(0.5, 80, 40, 2, 0.6, 40 + side, 0.3) * 0.6, stop); place(bus, ting(523 if side else 440, 2.0, 0.12, 42 + side), stop)
# live
place(bus, beep(1318, 0.09, 0.08), F4 + 0.12); place(bus, beep(1760, 0.12, 0.07), F4 + 0.24)
# the bracket: the lines run, each round rings
place(bus, boom(1.25, 64, 25, 6, 0.6, 50, 0.5), CL)
for i, at in enumerate((CL + 1.05, CL + 1.65, CL + 2.2, CL + 2.6)): place(bus, ting(330 * (1.25 ** i), 2.0, 0.09 + 0.02 * i, 51 + i), at)
n = int(2.3 * SR); tt = tsec(n); zap = tvbp(rng.standard_normal(n), lambda s: 800 * (5.0 ** (s / 2.3)), 0.8); zap /= np.abs(zap).max()
place(bus, st(zap * np.sin(np.pi * tt / 2.3) * 0.08), CL + 0.35)
# the final: a hit on every cut
place(bus, boom(1.0, 60, 26, 4, 0.55, 60, 0.4), FIN)
for i in range(1, 8): place(bus, boom(0.32, 75, 38, 1.2, 0.5, 61 + i, 0.15) * 0.6, FIN + i * BEAT)
place(bus, ting(294, 3, 0.14, 70), FIN + 2.6)
# the champion: the cup comes up, fireworks
place(bus, whoosh(1.4, 200, 2400, 0.4, 0, 0, 71) * 0.9, CH + 0.05)
place(bus, boom(1.35, 64, 25, 6, 0.6, 72, 0.55), CH); place(bus, ting(196, 5, 0.25, 73), CH + 1.6); place(bus, sparkle(3.5, 28, 0.09, 74), CH + 1.6)
bt = [0, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14, 15]
rnd = lambda i: (np.sin(i * 127.1 + 311.7) * 43758.5453) % 1
for i, b in enumerate(bt):
    t0 = CH + 0.9 + b * BEAT; x = (rnd(i + 2) - 0.5) * 9
    if t0 < END - 0.2: place(bus, firework(80 + i, float(np.clip(x / 5, -0.9, 0.9)), 0.3), t0 - 0.7)
# the end: the name again, then the last hit, ringing out
place(bus, whoosh(0.6, 400, 3200, 0.4, 0.7, -0.7, 90), END - 0.45)
place(bus, boom(1.35, 62, 25, 6, 0.55, 91, 0.55), END); place(bus, ting(247, 5, 0.25, 92), END); place(bus, sparkle(3, 22, 0.08, 93), END + 0.6)
place(bus, whoosh(0.7, 300, 3500, 0.45, -0.6, 0.6, 94), LAST - 0.5)
place(bus, boom(1.8, 60, 23, 7, 0.65, 95, 0.75), LAST); place(bus, ting(165, 6, 0.32, 96), LAST); place(bus, sparkle(4.0, 26, 0.09, 97), LAST + 0.2)
for i in range(6): place(bus, firework(110 + i, float(np.clip((rnd(i + 40) - 0.5) * 2, -0.9, 0.9)), 0.22), LAST + i * 0.42 - 0.7)
# the QR card (the game's link): the cup pulls back and the card rises, it settles with a ting, the last hit closes it
QR0, QR1, QR2 = 63.7 + SH - SH2, 65.0 + SH - SH2, 75.0 + SH - SH2
place(bus, whoosh(1.1, 260, 2400, 0.3, 0.5, -0.5, 120), QR0 + 0.25)
place(bus, ting(220, 6, 0.22, 121), QR1 - 0.05); place(bus, sparkle(3.2, 18, 0.06, 122), QR1)
place(bus, boom(1.0, 58, 24, 6, 0.5, 123, 0.7), QR2); place(bus, ting(110, 6, 0.2, 124), QR2)
# the war, from the game's own CC0 sounds: times from events.json (found in the frames)
ev = json.load(open(os.path.join(os.path.dirname(__file__), "events.json"))) if os.path.exists(os.path.join(os.path.dirname(__file__), "events.json")) else {}
def onset(x):  # where a recording really starts (10% of its loudest moment), so its attack lands on the cue
    e = np.sqrt(lp(x[:, 0] ** 2 + x[:, 1] ** 2, 60, 1).clip(0)); return int(np.argmax(e > e.max() * 0.1))
def pan2(x, p):  # constant-power pan of a stereo sound
    if not p: return x
    a = (np.clip(p, -1, 1) + 1) * np.pi / 4; return x * np.array([np.cos(a), np.sin(a)]) * np.sqrt(2)
def synth(kind, dur=1.0, seed=0):
    n = int(dur * SR); t = tsec(n); r = np.random.default_rng(seed)
    if kind == "sea":     # the open sea: slow swells of low noise
        x = lp(r.standard_normal(n), 420, 2) * (0.6 + 0.4 * np.sin(2 * np.pi * 0.7 * t)); x *= np.clip(t / 0.3, 0, 1) * np.clip((dur - t) / 0.5, 0, 1)
        return st(x / (np.abs(x).max() + 1e-9) * 0.6)
    if kind == "water":   # the boat goes under: a churn of bubbles
        x = bp(r.standard_normal(n), 300, 1400) * (0.5 + 0.5 * np.abs(np.sin(2 * np.pi * 9 * t + r.uniform(0, 3))))
        x += lp(r.standard_normal(n), 160) * 1.5; x *= np.clip(t / 0.25, 0, 1) * np.clip((dur - t) / 0.4, 0, 1)
        return st(x / (np.abs(x).max() + 1e-9) * 0.7)
    if kind == "splash":  # the missile breaks the surface
        n = int(1.6 * SR); t = tsec(n)
        x = lp(r.standard_normal(n), 2400) * np.exp(-t / 0.35) * (1 - np.exp(-t / 0.004)) + lp(r.standard_normal(n), 300) * np.exp(-t / 0.5) * 0.9
        s2 = st(x / (np.abs(x).max() + 1e-9)); return s2 + conv(s2, ROOM)[:n] * 0.3
    return np.zeros((n, 2))
for e in ev.get("sfx", []):
    if "synth" in e: x = synth(e["synth"], e.get("dur", 1.0), int(e["t"] * 100)); place(bus, x * db(e.get("db", 0)), e["t"]); continue
    x = load((KIT if e.get("src") == "kit" else GAME) + e["name"] + ".mp3")
    o = onset(x); x = x[o:]
    if "dur" in e: x = x[:int(e["dur"] * SR)].copy()
    fi, fo = e.get("fade", (0.0, 0.0))
    if fi > 0: k = min(len(x), int(fi * SR)); x[:k] *= np.linspace(0, 1, k)[:, None]
    if fo > 0: k = min(len(x), int(fo * SR)); x[-k:] *= (np.linspace(1, 0, k) ** 1.5)[:, None]
    place(bus, pan2(x, e.get("pan", 0)) * db(e.get("db", 0)), e["t"])
save(os.path.join(os.path.dirname(__file__), "sfx.wav"), bus[:N])
print("sfx ok", np.abs(bus).max())
