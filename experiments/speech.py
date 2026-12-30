"""What tells talking from singing? Prints a few measurements for every few seconds of a song that was already heard."""
import sys, numpy as np
RATE = 16000


def pitch(voice, hop=160, size=640):
    """Pitch every 10 ms, in semitones, and how sure we are. Plain autocorrelation."""
    n = (len(voice) - size) // hop
    out, sure = np.zeros(n), np.zeros(n)
    lo, hi = RATE // 600, RATE // 75
    for at in range(0, n, 4000):
        idx = np.arange(at, min(n, at + 4000))
        x = voice[idx[:, None] * hop + np.arange(size)] * np.hanning(size)
        p = np.fft.irfft(np.abs(np.fft.rfft(x, 1536)) ** 2)[:, :hi + 1]
        r = p / (p[:, :1] + 1e-9); r = r / (1 - np.arange(hi + 1) / size * .9)
        k = r[:, lo:hi].argmax(1) + lo
        out[idx], sure[idx] = 12 * np.log2(RATE / k / 55), r[np.arange(len(idx)), k]
    return out, sure


def measure(file):
    d = np.load(file); L = d["letters"].astype(np.float32); v = d["voice"].astype(np.float32) / 32768
    p, s = pitch(v)
    rms = np.sqrt(np.convolve(v ** 2, np.ones(160) / 160, "same")[::160][:len(p)])
    loud = rms > np.percentile(rms, 95) * .12
    voiced = loud & (s > .55)
    # held: the pitch stays within a third of a semitone for a tenth of a second or longer
    step = np.abs(np.diff(p, prepend=p[0])) < .35
    run = np.zeros(len(p), int); c = 0
    for i, ok in enumerate(step & voiced):
        c = c + 1 if ok else 0; run[i] = c
    held = np.zeros(len(p), bool)
    for i in np.flatnonzero(run >= 10): held[i - 9:i + 1] = True
    P = np.exp(L[:, 4:]); clear = P.max(1)      # how clearly a letter is heard, singing is mush to the aligner
    return dict(voiced=voiced, held=held, loud=loud, rms=rms, clear=clear, n=len(L) * .02)


if __name__ == "__main__":
    m = measure(sys.argv[1]); w = float(sys.argv[2]) if len(sys.argv) > 2 else 5
    print("  sec  voice%  held%ofvoiced  clear-letters/s  peak-rms")
    for t in np.arange(0, m["n"] - w, w):
        a, b = int(t * 100), int((t + w) * 100); q = m["clear"][int(t * 50):int((t + w) * 50)]
        vo = m["voiced"][a:b]; on = (q > .5) & (np.concatenate(([0], q[:-1])) <= .5)
        print(f"{t:6.0f} {m['loud'][a:b].mean():6.0%} {m['held'][a:b].sum() / max(1, vo.sum()):8.0%} {on.sum() / w:12.1f} {m['rms'][a:b].max():10.3f}")
