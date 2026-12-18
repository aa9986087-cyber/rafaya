# Music (CC0 "Generic Trailer Music" by emmama) + the narrator + the sound design -> premaster.wav
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
from dsp import *
DUCK, CARVE, SFXDUCK, VGAIN = (float(os.environ.get(k, v)) for k, v in (("DUCK", 0.5), ("CARVE", 0.55), ("SFXDUCK", 0.4), ("VGAIN", 3.5)))
D = os.path.dirname(os.path.abspath(__file__)); A = D + "/../audio/"; VO = D + "/../vo/"
TOTAL = 2389 / 30; N = int(TOTAL * SR)
BEAT = 60 / 152; BAR = 4 * BEAT; SH = 4 * BAR   # the war montage is four bars longer than in the first cut
SH2 = 2 * BAR                                   # the end card is two bars shorter («قريبًا» sooner, the owner after v3)
HIT = 17.13 + SH; TITLE = HIT + 4 * BAR; F1 = HIT + 8 * BAR; F2 = F1 + 2 * BAR; F3 = F2 + 2 * BAR; F4 = F3 + 2 * BAR
CL = F4 + 2 * BAR; FIN = CL + 2 * BAR; CH = FIN + 2 * BAR; END = CH + 4 * BAR; LAST = END + 2 * BAR
OFF = 64.985 - SH                              # music time = video time + OFF (the track starts four bars earlier in its build)
music = load(A + "cand/trailer.mp3")
m0, m1 = 68.0 - SH, LAST + OFF + SH2           # from V 3.0 to the last hit (still M 126.3)
XF = int(0.012 * SR); xf = np.sin(np.linspace(0, np.pi / 2, 2 * XF)) ** 2   # a 24 ms equal-power join
seg = music[int(m0 * SR):int((END + OFF) * SR) + XF].copy()                # up to the end card's hit...
k = np.clip(tsec(len(seg)) / 1.5, 0, 1) ** 2; seg *= k[:, None]           # in under the cold open
seg[-2 * XF:] *= np.sqrt(1 - xf)[:, None]
segB = music[int((END + OFF + SH2) * SR) - XF:int(m1 * SR)].copy()        # ...then two bars on, to the last hit
segB[:2 * XF] *= np.sqrt(xf)[:, None]
segB[-int(0.03 * SR):] *= np.linspace(1, 0, int(0.03 * SR))[:, None]     # out on the last hit (the boom covers it)
mbus = np.zeros((N, 2)); place(mbus, seg * db(-4.5), m0 - OFF); place(mbus, segB * db(-4.5), END - XF / SR)
# the QR card: the track's own calm ending (its arpeggio), its last low hit on the card's last moment (V 75.0)
OFF2 = 82.95 - SH + SH2                        # music time = video time + OFF2 here (the last hit, M 157.95)
v0 = 63.8 + SH - SH2; seg2 = music[int((v0 + OFF2) * SR):int((TOTAL + OFF2) * SR)].copy()
seg2 *= (np.clip(tsec(len(seg2)) / 1.4, 0, 1) ** 2)[:, None]
fo = int(0.9 * SR); seg2[-fo:] *= (np.linspace(1, 0, fo) ** 2)[:, None]
place(mbus, seg2 * db(-2.0), v0)
# the narrator: (line, from s, to s, at V s)
CUTS = [("l1", 0.0, 0.80, 0.60), ("l1", 2.20, 4.62, 2.00), ("l2", 0, 2.6, 5.95), ("l3", 0, 2.6, 12.65 + SH), ("l4", 0, 1.75, TITLE + 0.55),
        ("l5", 0, 2.12, F1 + 0.20), ("l5", 2.60, 4.75, F2 + 0.12), ("l6a", 0.08, 1.62, F3 + 0.08), ("l6", 1.55, 3.80, F4 + 0.20),
        ("l7", 0, 2.95, CL + 0.25), ("l8", 0, 2.85, CH + 0.35), ("l9", 0, 1.10, 56.35 + SH), ("l10", 0, 0.80, LAST + 0.45)]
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
# the two calls (the tournament's name, «جهّز تحالفك») stand a little prouder
lg = np.ones(N)
for name, a, b, at in CUTS:
    if name in ("l4", "l9"): lg[int(at * SR):min(N, int((at + b - a + 0.4) * SR))] = db(2.5 if name == "l4" else 3.5)   # «جهّز تحالفك» now sits on a fuller bar
voice *= lp(lg, 8, 1)[:, None]
# the music bows under the voice
venv = lp(np.abs(vbus).max(1), 6, 1); venv = np.clip(venv / (np.percentile(venv[venv > 1e-4], 70) + 1e-9), 0, 1)
# a held envelope (no pumping between words, a little look-ahead), a broad duck and a carve in the speech band
dec = 480; e = venv[: len(venv) // dec * dec].reshape(-1, dec).max(1)
eh = np.array([e[max(0, i - 22): i + 1].max() for i in range(len(e))]); eh = np.maximum(eh, np.r_[e[3:], np.zeros(3)])
hold = lp(np.interp(np.arange(len(venv)), np.arange(len(eh)) * dec + dec / 2, eh), 5, 1).clip(0, 1)
mbus *= (1 - DUCK * hold)[:, None]
mbus -= CARVE * hold[:, None] * bp(mbus, 900, 3800)
sfx = load(D + "/sfx.wav")[:N]
sfx = np.pad(sfx, ((0, max(0, N - len(sfx))), (0, 0)))
sfx = sfx * db(-11.0)
sfx = np.tanh(sfx / db(-5)) * db(-5)          # the booms punch, they don't swamp
sfx *= (1 - SFXDUCK * hold)[:, None]          # and step aside for the voice
pre = mbus + voice * db(VGAIN) + sfx
save(D + "/premaster.wav", pre)
for nm, x in (("music", mbus), ("voice", voice), ("sfx", sfx)): print(nm, "peak", round(20 * np.log10(np.abs(x).max() + 1e-9), 1), "rms", round(20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9), 1))
if os.environ.get("STEMS"): save(D + "/stem_voice.wav", voice * db(VGAIN)); save(D + "/stem_bed.wav", mbus + sfx)
