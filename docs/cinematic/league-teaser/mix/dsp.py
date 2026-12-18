# Small DSP kit in numpy: filters by FFT, a time-varying band-pass by STFT, reverb by convolution.
import numpy as np, subprocess
SR = 48000
rng = np.random.default_rng(7)
def load(path, sr=SR):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-f", "f32le", "-ac", "2", "-ar", str(sr), "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).copy()
def save(path, x, sr=SR):
    p = subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ac", "2", "-ar", str(sr), "-i", "-", "-c:a", "pcm_f32le", path], input=np.ascontiguousarray(x, dtype=np.float32).tobytes(), check=True)
def tsec(n): return np.arange(n) / SR
def fftfilt(x, H):  # H(f) -> gain; x mono or (n,2)
    n = len(x); N = 1 << int(np.ceil(np.log2(n + 1)))
    f = np.fft.rfftfreq(N, 1 / SR); g = H(f)
    if x.ndim == 1: return np.fft.irfft(np.fft.rfft(x, N) * g, N)[:n]
    return np.stack([np.fft.irfft(np.fft.rfft(x[:, c], N) * g, N)[:n] for c in range(x.shape[1])], 1)
def lp(x, fc, order=2): return fftfilt(x, lambda f: 1 / np.sqrt(1 + (f / fc) ** (2 * order)))
def hp(x, fc, order=2): return fftfilt(x, lambda f: 1 / np.sqrt(1 + (fc / np.maximum(f, 1e-3)) ** (2 * order)))
def bp(x, lo, hi, order=2): return hp(lp(x, hi, order), lo, order)
def peq(x, fc, gain_db, q=1.0):  # a bell
    return fftfilt(x, lambda f: 1 + (10 ** (gain_db / 20) - 1) * np.exp(-0.5 * (np.log2(np.maximum(f, 1) / fc) * q * 2.2) ** 2))
def tvbp(x, fc_of_t, bw_oct=1.0, win=2048, hop=512):  # time-varying band-pass (mono)
    n = len(x); w = np.hanning(win); out = np.zeros(n + win); norm = np.zeros(n + win)
    f = np.fft.rfftfreq(win, 1 / SR)
    for s in range(0, n, hop):
        fr = np.zeros(win); seg = x[s:s + win]; fr[:len(seg)] = seg
        fc = fc_of_t((s + win / 2) / SR)
        g = np.exp(-0.5 * (np.log2(np.maximum(f, 1) / fc) / (bw_oct / 2)) ** 2)
        y = np.fft.irfft(np.fft.rfft(fr * w) * g, win)
        out[s:s + win] += y * w; norm[s:s + win] += w * w
    return (out / np.maximum(norm, 1e-6))[:n]
def ir(dur=2.5, decay=0.9, lo=200, hi=7000, pre=0.012, seed=3):  # a stereo hall impulse
    r = np.random.default_rng(seed); n = int(dur * SR); t = tsec(n)
    e = np.exp(-t / (decay / 6.9)) * (1 - np.exp(-t / 0.004))
    h = r.standard_normal((n, 2)) * e[:, None]
    h = bp(h, lo, hi, 1); h[:int(pre * SR)] = 0
    return h / np.sqrt((h ** 2).sum() / 2)
def conv(x, h):  # x (n,2) or (n,), h (m,2)
    if x.ndim == 1: x = np.stack([x, x], 1)
    n = len(x) + len(h) - 1; N = 1 << int(np.ceil(np.log2(n)))
    return np.stack([np.fft.irfft(np.fft.rfft(x[:, c], N) * np.fft.rfft(h[:, c], N), N)[:n] for c in range(2)], 1)
def st(x, pan=0.0):  # mono -> stereo, equal power
    a = (pan + 1) * np.pi / 4; return np.stack([x * np.cos(a), x * np.sin(a)], 1)
def place(bus, x, at):  # add x (n,2) into bus at time 'at' (s)
    i = int(round(at * SR));
    if i < 0: x = x[-i:]; i = 0
    j = min(len(bus), i + len(x)); bus[i:j] += x[:j - i]
def db(v): return 10 ** (v / 20)
