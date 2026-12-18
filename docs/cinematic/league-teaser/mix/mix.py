# Music (CC0 "Generic Trailer Music" by emmama) + the narrator + the sound design -> premaster.wav
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from dsp import *
D = os.path.dirname(os.path.abspath(__file__)); A = D + "/../audio/"; VO = D + "/../vo/"
TOTAL = 65.5; N = int(TOTAL * SR)
BEAT = 60 / 152; BAR = 4 * BEAT
HIT = 17.13; TITLE = HIT + 4 * BAR; F1 = HIT + 8 * BAR; F2 = F1 + 2 * BAR; F3 = F2 + 2 * BAR; F4 = F3 + 2 * BAR
CL = F4 + 2 * BAR; FIN = CL + 2 * BAR; CH = FIN + 2 * BAR; END = CH + 4 * BAR; LAST = END + 4 * BAR
OFF = 64.985                                   # music time = video time + OFF
music = load(A + "cand/trailer.mp3")
m0, m1 = 68.0, LAST + OFF                      # from V 3.0 to the last hit
seg = music[int(m0 * SR):int(m1 * SR)].copy()
k = np.clip(tsec(len(seg)) / 1.5, 0, 1) ** 2; seg *= k[:, None]           # in under the cold open
seg[-int(0.03 * SR):] *= np.linspace(1, 0, int(0.03 * SR))[:, None]       # out on the last hit (the boom covers it)
mbus = np.zeros((N, 2)); place(mbus, seg * db(-4.5), m0 - OFF)
# the narrator: (line, from s, to s, at V s)
CUTS = [("l1", 0.0, 0.80, 0.60), ("l1", 2.20, 4.62, 2.00), ("l2", 0, 2.6, 9.20), ("l3", 0, 2.6, 12.65), ("l4", 0, 1.75, TITLE + 0.55),
        ("l5", 0, 2.12, F1 + 0.20), ("l5", 2.60, 4.75, F2 + 0.12), ("l6", 0, 1.42, F3 + 0.15), ("l6", 1.55, 3.80, F4 + 0.20),
        ("l7", 0, 2.95, CL + 0.25), ("l8", 0, 2.85, CH + 0.35), ("l9", 0, 1.10, 56.35), ("l10", 0, 0.80, LAST + 0.45)]
vbus = np.zeros((N + SR, 2)); lines = {}
for name, a, b, at in CUTS:
    if name not in lines: lines[name] = load(VO + name + ".mp3")
    x = lines[name][int(a * SR):int(b * SR)].copy(); f = int(0.012 * SR)
    x[:f] *= np.linspace(0, 1, f)[:, None]; x[-f * 3:] *= np.linspace(1, 0, f * 3)[:, None]
    place(vbus, x, at)
vbus = vbus[:N]
vbus = hp(vbus, 85, 2); vbus = peq(vbus, 280, -2.5, 1.0); vbus = peq(vbus, 3400, 3.0, 0.8); vbus = peq(vbus, 9000, 1.5, 0.7)
# a gentle compressor: an RMS follower, 3:1 above the knee
env = np.sqrt(lp(vbus[:, 0] ** 2 + vbus[:, 1] ** 2, 25, 1).clip(1e-12)); thr = np.percentile(env[env > 1e-3], 60)
gain = np.where(env > thr, (env / thr) ** (1 / 3 - 1), 1.0); vbus *= gain[:, None]
vbus /= np.percentile(np.abs(vbus[np.abs(vbus) > 1e-3]), 99.5); vbus *= db(-7)
vwet = conv(vbus, ir(1.8, 1.4, 200, 7000, seed=21))[:N]
voice = vbus + vwet * 0.16
# the music bows under the voice
venv = lp(np.abs(vbus).max(1), 6, 1); venv = np.clip(venv / (np.percentile(venv[venv > 1e-4], 70) + 1e-9), 0, 1)
duck = 1 - 0.5 * venv
mbus *= duck[:, None]
sfx = load(D + "/sfx.wav")[:N]
sfx = np.pad(sfx, ((0, max(0, N - len(sfx))), (0, 0)))
sfx = sfx * db(-11.0)
sfx = np.tanh(sfx / db(-5)) * db(-5)          # the booms punch, they don't swamp
pre = mbus + voice * db(2.5) + sfx
save(D + "/premaster.wav", pre)
for nm, x in (("music", mbus), ("voice", voice), ("sfx", sfx)): print(nm, "peak", round(20 * np.log10(np.abs(x).max() + 1e-9), 1), "rms", round(20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9), 1))
