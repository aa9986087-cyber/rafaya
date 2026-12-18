# The war's sounds on the teaser's clock: the scenes' own sound calls (logged while filming), the air and sea films' events,
# and the air film's own recordings (the jet, missile fire, booms). Writes events.json for sfx.py.
import json, os
G = "/tmp/claude-0/s/414168006950/scratchpad/teaser/game/"; D = os.path.dirname(os.path.abspath(__file__))
clips = json.load(open(D + "/../comp/clips.json")) if os.path.exists(D + "/../comp/clips.json") else {}
A0, B0 = clips.get("salvoA", 80), clips.get("salvoB", 100)
BEAT = 60 / 152; BAR = 4 * BEAT; SH = 4 * BAR
HIT = 17.13 + SH; GAP = 15.5 + SH; F4 = HIT + 8 * BAR + 6 * BAR; CL = F4 + 2 * BAR
MB = lambda b: 4.5 + b * BAR
# the montage, as in comp/main.js: (from V, shot, first frame, speed)
MONT = [(MB(0), "runway", 0, 1), (MB(0.75), "climb", 0, 1), (MB(2), "f15", 14, 1), (MB(4), "toma-launch", 6, 1), (MB(5), "toma", 83, 1),
        (MB(6), "kasir-launch", 62, 1), (MB(7.25), "kasir", 104, 1), (MB(8), "salvo_a", 110, 1)]
def vt(shot, frame):  # when a frame of a montage shot is on screen (None if it is cut away)
    for i, (t0, s, f0, sp) in enumerate(MONT):
        if s != shot: continue
        t1 = MONT[i + 1][0] if i + 1 < len(MONT) else GAP
        t = t0 + (frame - f0) / (30 * sp)
        return t if t0 - 0.05 <= t <= t1 + 0.02 else None
def fev(shot):  # a film's events as (name, frame)
    e = json.load(open(G + shot + ".events.json")); per = 2 * e["speed"] / 60
    return [(n, (t - e["warm"]) / per) for n, t in e["events"]]
ev = []
def K(name, t, db=0, pan=0, **kw): ev.append({"src": "kit", "name": name, "t": round(t, 3), "db": db, "pan": pan, **kw})
def W(name, t, db=0, pan=0, **kw): ev.append({"name": name, "t": round(t, 3), "db": db, "pan": pan, **kw})
def S(kind, t, **kw): ev.append({"synth": kind, "t": round(t, 3), **kw})
# 1. the jet: full power down the runway, then the climb; it stays with us into the strike
K("jFull", MB(0) - 0.08, -1, 0, dur=MB(0.75) + 0.5 - MB(0), fade=(0.02, 0.6))
K("jAir", MB(0.75) - 0.35, -4, 0, dur=MB(2) + 1.2 - MB(0.75), fade=(0.35, 0.9))
K("whoosh", MB(0.75) - 0.05, -6, 0.2)
# 2. the F-15's strike: two missiles off the rails, their motors, two hits on the towers
imp = 0
for n, f in fev("f15"):
    t = vt("f15", f)
    if t is None: continue
    if n == "launch": K("mFire", t, -2, -0.3); K("mFire", t + 0.11, -4, 0.3); K("mMotor", t + 0.03, -8, 0, dur=1.4, fade=(0.05, 0.5)); K("mPass", t + 0.9, -5, 0.4)
    if n == "impact": W("war-b-missile2" if imp == 0 else "war-b-missile", t, -2, (-1) ** imp * 0.25); K("boomL" if imp else "boomM", t, -5, 0); imp += 1
# 3. the warship: the Tomahawk off the deck, its run over the town, the hit
for n, f in fev("toma-launch"):
    t = vt("toma-launch", f)
    if t is not None and n == "launch": W("war-l-cruise", t - 0.02, -1, 0.1); K("mSub", t, -5, 0); S("sea", MB(4) - 0.05, dur=t - MB(4) + 0.6, db=-14)
K("mPass", MB(5) + 0.12, -5, -0.3); K("mMotor", MB(5), -12, 0, dur=1.0, fade=(0.05, 0.3))
for n, f in fev("toma"):
    t = vt("toma", f)
    if t is not None and n == "impact": W("war-b-cruise", t, 0, 0); K("boomL", t, -4, 0)
# 4. the submarine: it slides under, the sea boils, the missile breaks out of the water and climbs
S("water", MB(6) - 0.05, dur=1.1, db=-12)
for n, f in fev("kasir-launch"):
    t = vt("kasir-launch", f)
    if t is not None and n == "launch": S("splash", t - 0.04, db=-6); W("war-l-missile2", t - 0.1, -2, 0); K("sub", t, -6, 0)
# 5. the night strike: it comes in, four hits on the towers
K("mPass", MB(7.25) + 0.02, -5, 0.3)
for i, (n, f) in enumerate([x for x in fev("kasir") if x[0] == "impact"]):
    t = vt("kasir", f)
    if t is not None: W(("war-b-missile2", "war-b-missile")[i % 2], t, -3 - i, ((i % 3) - 1) * 0.3); K(("boomM", "boomS")[i % 2], t, -7, 0)
# 6. the salvos: the scenes' own sound calls
BOOM = {"missile": "war-b-missile", "missile2": "war-b-missile2", "drone": "war-b-drone", "drone2": "war-b-drone2"}
def scene(log, f0, v0, v1, gain):
    out = []
    for e in log:
        t = v0 + (e["f"] - f0) / 30
        if t < v0 - 0.05 or t > v1: continue
        n = e["n"]
        if n == "radar": out.append({"name": "war-radar", "t": t, "db": -10 + gain})
        elif n == "alarm": out.append({"name": "war-siren", "t": t, "db": -16 + gain})
        elif n == "intercept": out.append({"name": "war-launch", "t": t, "db": -10 + gain, "pan": ((len(out) % 3) - 1) * 0.4})
        elif n == "airBurst": out.append({"name": "war-blast-air", "t": t, "db": -4 + gain, "pan": ((len(out) % 5) - 2) * 0.2})
        elif n == "boom": out.append({"name": BOOM.get(e["a"], "war-b-missile"), "t": t, "db": -3 + gain, "pan": ((len(out) % 5) - 2) * 0.15})
    return out
for name, alt, f0, v0, v1, gain in (("salvo_a", None, MONT[-1][2], MONT[-1][0], GAP - 0.2, 0), ("salvo_b_day", "salvo_b", B0, F4, CL - 0.1, -7)):
    p = G + name + ".sfx.json"
    if not os.path.exists(p) and alt: p = G + alt + ".sfx.json"
    if os.path.exists(p): ev += scene(json.load(open(p)), f0, v0, v1, gain)
json.dump({"sfx": ev}, open(D + "/events.json", "w"), indent=1)
for e in sorted(ev, key=lambda e: e["t"]): print(f'{e["t"]:6.2f} {e.get("src", "game") if "synth" not in e else "synth":5s} {e.get("name", e.get("synth")):16s} {e.get("db", 0):+.0f}')
