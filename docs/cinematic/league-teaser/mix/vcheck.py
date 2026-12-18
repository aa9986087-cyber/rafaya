# voice vs bed in the speech band, per phrase (run after STEMS=1 python3 mix.py)
import numpy as np, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dsp import load, bp
D = os.path.dirname(os.path.abspath(__file__))
v = load(D + "/stem_voice.wav").mean(1); b = load(D + "/stem_bed.wav").mean(1); SR = 48000; hop = 2400
def rms(x): n = len(x) // hop; return 20 * np.log10(np.sqrt((x[:n*hop].reshape(n, hop) ** 2).mean(1)) + 1e-9)
rv, rb = rms(bp(v, 300, 4000)), rms(bp(b, 300, 4000)); act = rv > rv.max() - 30; t = np.arange(len(rv)) * hop / SR
print("all speech: median", round(float(np.median(rv[act] - rb[act])), 1)); i = 0
while i < len(act):
    if act[i]:
        j = i
        while j < len(act) and (act[j] or (j + 4 < len(act) and act[j:j+5].any())): j += 1
        d = rv[i:j][act[i:j]] - rb[i:j][act[i:j]]; print(f"{t[i]:6.2f}-{t[j-1]:6.2f}  median {np.median(d):5.1f}  low10 {np.percentile(d, 10):5.1f}"); i = j
    else: i += 1
