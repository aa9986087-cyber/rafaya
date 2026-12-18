# The war's sounds on the teaser's clock: from the scenes' own sound calls (logged while filming) and the launch's flashes.
import json, os
G = "/tmp/claude-0/s/414168006950/scratchpad/teaser/game/"; D = os.path.dirname(os.path.abspath(__file__))
clips = json.load(open(D + "/../comp/clips.json")) if os.path.exists(D + "/../comp/clips.json") else {}
A0, B0 = clips.get("salvoA", 80), clips.get("salvoB", 100)
BEAT = 60 / 152; BAR = 4 * BEAT; HIT = 17.13; F4 = HIT + 8 * BAR + 6 * BAR; CL = F4 + 2 * BAR
ev = []
# the launch: ignition flashes at frames 136 and 152 (two missiles), on the clip's clock
lv = lambda f: 4.5 + (f - 95) / (30 * 1.67) if f < 140 else 5.4 + (f - 140) / 30
ev += [{"name": "war-l-missile2", "t": lv(136) - 0.05, "db": -1}, {"name": "war-roar", "t": lv(136) + 0.1, "db": -9},
       {"name": "war-l-missile", "t": lv(152) - 0.05, "db": -5, "pan": 0.3}]
BOOM = {"missile": "war-b-missile", "missile2": "war-b-missile2", "drone": "war-b-drone", "drone2": "war-b-drone2"}
def scene(log, f0, v0, v1, gain):
    out = []
    for e in log:
        t = v0 + (e["f"] - f0) / 30
        if t < v0 - 0.2 or t > v1: continue
        n = e["n"]
        if n == "radar": out.append({"name": "war-radar", "t": t, "db": -10 + gain})
        elif n == "alarm": out.append({"name": "war-siren", "t": t, "db": -16 + gain})
        elif n == "intercept": out.append({"name": "war-launch", "t": t, "db": -10 + gain, "pan": ((len(out) % 3) - 1) * 0.4})
        elif n == "airBurst": out.append({"name": "war-blast-air", "t": t, "db": -4 + gain, "pan": ((len(out) % 5) - 2) * 0.2})
        elif n == "boom": out.append({"name": BOOM.get(e["a"], "war-b-missile"), "t": t, "db": -3 + gain, "pan": ((len(out) % 5) - 2) * 0.15})
    return out
for name, f0, v0, v1, gain in (("salvo_a", A0, 9.0, 15.3, 0), ("salvo_b", B0, F4, CL - 0.1, -7)):
    p = G + name + ".sfx.json"
    if os.path.exists(p): ev += scene(json.load(open(p)), f0, v0, v1, gain)
json.dump({"sfx": ev}, open(D + "/events.json", "w"), indent=1)
for e in ev: print(f'{e["t"]:6.2f} {e["name"]:16s} {e.get("db", 0):+d}')
