"""
Can a computer follow a band live? An experiment, not part of the studio (yet).

It knows one recording of the song (the studio version). Then it hears another performance,
a twentieth of a second at a time, and has to say where in the song we are right now.
It never gets to look ahead: listen() is fed one slice, and answers before the next one.

How: compare which notes are ringing (chroma) and what just got struck with every moment of the
recording, and keep a probability for every possible (place in the song, speed). A band moves
through a song forwards at a fairly steady speed, and that rules out nearly everything.

What came out, with one studio recording against two concerts of the same song, counting the
.15 s that microphone, computer and screen would add:

    clean live recording     half the words within 34 ms, 97% within .3 s, 1% over a second off
    same, crowd noise -10 dB about the same
    same, noise as loud      69% within .3 s, 27% over a second off
    recorded from the crowd  half within 50 ms, 80% within .3 s, 19% over a second off,
                             and it took 40 s to settle at the start

Two concerts is not many. Steady (below) was meant to hide wrong jumps. It hardly mattered on
the clean recording and made the crowd one worse, so it's off.
"""
import numpy as np

RATE = 22050
STEP = .05                     # seconds between answers
HOP = int(RATE * STEP)
SIZE = 8192                    # .37 s of sound, enough to tell low notes apart
SPEEDS = np.arange(.80, 1.2501, .025)


def features(x):
    """[slices, 24]: 12 notes that are sounding + 12 that just started. Slice i only uses sound before (i+1)*STEP."""
    window = np.hanning(SIZE * 2)[:SIZE] ** .5 * np.linspace(.3, 1, SIZE)  # leans towards what's newest
    freqs = np.fft.rfftfreq(SIZE, 1 / RATE)
    use = (freqs > 80) & (freqs < 2500)
    note = np.round(12 * np.log2(freqs[use] / 440)).astype(int) % 12
    fold = np.zeros((12, use.sum()))
    fold[note, np.arange(use.sum())] = 1
    x = np.concatenate([np.zeros(SIZE), x])
    out, last = [], np.zeros(12)
    for end in range(SIZE + HOP, len(x) + 1, HOP):
        power = np.abs(np.fft.rfft(x[end - SIZE:end] * window))[use]
        tones = fold @ np.log1p(power * 3)
        fresh = np.maximum(0, tones - last)
        last = last * .6 + tones * .4
        tones = tones - tones.min()
        out.append(np.concatenate([tones / (np.linalg.norm(tones) + 1e-6), .6 * fresh / (np.linalg.norm(fresh) + 1e-6)]))
    return np.array(out)


class Follower:
    def __init__(self, song, start=0., sure=1., sharp=9., lost=1e-6):
        """song: features of the recording. start: where we begin. sure: seconds of doubt about that, None for no idea."""
        self.song, self.sharp, self.lost = song, sharp, lost
        n, m = len(song), len(SPEEDS)
        at = np.arange(n) * STEP
        place = np.ones(n) if sure is None else np.exp(-.5 * ((at - start) / sure) ** 2) + 1e-9
        self.p = np.outer(np.exp(-.5 * ((SPEEDS - 1) / .08) ** 2), place)
        self.p /= self.p.sum()

    def listen(self, slice_):
        """One slice in, (place in the song in seconds, speed, how sure 0..1) out."""
        p, n = self.p, self.p.shape[1]
        moved = np.empty_like(p)
        for i, speed in enumerate(SPEEDS):      # everybody walks on at their own speed
            whole, part = int(speed), speed - int(speed)
            a = np.concatenate([np.zeros(whole), p[i, :n - whole]]) if whole else p[i]
            b = np.concatenate([np.zeros(whole + 1), p[i, :n - whole - 1]])
            moved[i] = a * (1 - part) + b * part
        mixed = moved * .96                     # and now and then changes speed a little
        mixed[1:] += moved[:-1] * .02
        mixed[:-1] += moved[1:] * .02
        mixed = mixed * (1 - self.lost) + self.lost / p.size   # or it was all wrong and we're elsewhere
        like = np.exp(self.sharp * (self.song @ slice_) * STEP * 4)
        p = mixed * like
        self.p = p / p.sum()
        here = self.p.sum(0)
        top = int(here.argmax())
        lo, hi = max(0, top - 6), min(n, top + 7)
        near = here[lo:hi]
        place = float((np.arange(lo, hi) * near).sum() / near.sum()) * STEP
        speed = float((self.p[:, lo:hi].sum(1) * SPEEDS).sum() / near.sum())
        return place, speed, float(here[max(0, top - 20):top + 21].sum())


class Steady:
    """
    What goes on the screen. The follower changes its mind now and then, for a second, and an
    audience would see that. So keep going at the current speed, drift towards the answer when
    it's close, and only jump if it has insisted on the same other place for a while.
    """
    def __init__(self, patience=2., sure=.9):
        self.place, self.speed, self.waiting, self.other = None, 1., 0, 0.
        self.patience, self.sure = patience / STEP, sure

    def show(self, place, speed, sure):
        if self.place is None:
            self.place, self.speed = place, speed
            return self.place
        self.place += self.speed * STEP
        off = place - self.place
        if abs(off) < 1:
            self.waiting = 0
            if sure > .5:
                self.place += off * .25
                self.speed += (speed - self.speed) * .1
        elif sure > self.sure and abs(place - self.other - STEP * speed) < .3:
            self.waiting += 1
            if self.waiting > self.patience:
                self.place, self.speed, self.waiting = place, speed, 0
        else:
            self.waiting = 0
        self.other = place
        return self.place


def follow(song, live, delay=.1, steady=False, **how):
    """
    Plays a performance to the follower. Returns, for every slice, what a screen would show then:
    the answer is already `delay` old when it gets there (microphone, computing, screen), so it's
    carried on to now at the current speed.
    """
    f, late = Follower(song, **how), int(round(delay / STEP))
    heard = [f.listen(s) for s in live]
    if steady:
        screen = Steady()
        heard = [(screen.show(p, v, c), v, c) for p, v, c in heard]
    shown = [(0., 1., 0.)] * late + [(p + v * delay, v, c) for p, v, c in heard]
    return np.array(shown[:len(live)])
