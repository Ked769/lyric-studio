"""
Music videos aren't always just the song. There's a scene in the middle, or somebody talks before it
starts. This file answers two questions about a song that align.py has listened to:

  where is the video a film instead of a song?   scenes()
  where is each line sung?                       find_lines(), even when there are scenes in between

Talking and singing look very different. Talkers never hold a pitch, but say their letters clearly.
Singers do the opposite. Fast singing and rap can fool that, but films also turn the music down
when people talk, and nobody does that for a rapper. A stretch with hardly any sound is a scene too.
"""
import re

import numpy as np

RATE, LOOK = 16000, .02      # sound per second, and seconds per look of the aligner
HOP = .1                     # find_lines() works in steps of this many seconds
JUMP, DRIFT = 30., 10.       # what it costs to skip a scene, and to be a second off from the sheet
LETTER = 2.6                 # what every letter that fits is worth
SKIP, REPEAT = 12., 2.       # what it costs to leave a line out, and one that's the same as the line next to it


def pitch(voice, hop=160, size=640):
    """Every 10 ms: the pitch in semitones, and how much of a pitch there is. Plain autocorrelation."""
    n, lo, hi = max(0, (len(voice) - size) // hop), RATE // 600, RATE // 75
    out, sure, window = np.zeros(n), np.zeros(n), np.hanning(size)
    for at in range(0, n, 4000):
        some = np.arange(at, min(n, at + 4000))
        x = voice[some[:, None] * hop + np.arange(size)] * window
        r = np.fft.irfft(np.abs(np.fft.rfft(x, 1536)) ** 2)[:, :hi + 1]
        r = r / (r[:, :1] + 1e-9) / (1 - np.arange(hi + 1) / size * .9)
        best = r[:, lo:hi].argmax(1) + lo
        out[some], sure[some] = 12 * np.log2(RATE / best / 55), r[np.arange(len(some)), best]
    return out, sure


def loudness(voice, frames, seconds=1.):
    """How loud the voice is around every look, where 1 is the singer at full strength."""
    n = int(RATE * seconds)
    total = np.concatenate(([0.], np.cumsum(voice.astype(np.float64) ** 2)))
    mid = np.arange(frames) * int(RATE * LOOK)
    a, b = np.clip(mid - n // 2, 0, len(voice)), np.clip(mid + n // 2, 0, len(voice))
    rms = np.sqrt((total[b] - total[a]) / np.maximum(1, b - a))
    return rms / (np.percentile(rms, 90) + 1e-9)


def talking(letters, voice):
    """[[from, to], ...] in seconds, wherever it sounds like speech. Some of it may still be rap."""
    tone, sure = pitch(voice)
    if len(tone) < 700:
        return []
    rms = np.sqrt(np.convolve(voice ** 2, np.ones(160) / 160, "same")[::160][:len(tone)])
    voiced = (rms > np.percentile(rms, 95) * .12) & (sure > .55)
    steady = (np.abs(np.diff(tone, prepend=tone[0])) < .35) & voiced
    held, run = np.zeros(len(tone), bool), 0
    for i, ok in enumerate(steady):  # held means a tenth of a second or longer
        run = run + 1 if ok else 0
        if run >= 10:
            held[i - 9:i + 1] = True
    clear = np.exp(letters[:, 4:]).max(1) > .5
    begins = clear & ~np.concatenate(([False], clear[:-1]))
    found = []
    for t in range(0, int(len(letters) * LOOK) - 6):
        a, b = t * 100, (t + 6) * 100
        if held[a:b].sum() < .25 * max(1, voiced[a:b].sum()) and begins[t * 50:(t + 6) * 50].sum() > 11:
            if found and t + 1 - found[-1][1] <= 7:
                found[-1][1] = t + 5
            else:
                found.append([t + 1, t + 5])
    return [[float(a), float(b)] for a, b in found if b - a >= 4]


def level(sound, frames, seconds=2.):
    """Loudness around every look, in the sound's own units."""
    n = int(RATE * seconds)
    total = np.concatenate(([0.], np.cumsum(sound.astype(np.float64) ** 2)))
    mid = np.arange(frames) * int(RATE * LOOK)
    a, b = np.clip(mid - n // 2, 0, len(sound)), np.clip(mid + n // 2, 0, len(sound))
    return np.sqrt((total[b] - total[a]) / np.maximum(1, b - a))


def scenes(letters, voice, mix):
    """[[from, to], ...] in seconds. mix is the loudness of the whole recording at every look, see level()."""
    frames = len(letters)
    music = np.sqrt(np.maximum(0, mix ** 2 - level(voice, frames) ** 2))  # what's left without the voice
    usual, full = np.median(music[mix > np.percentile(mix, 30)]), np.median(mix)
    out = [[a, b] for a, b in talking(letters, voice) if np.median(music[int(a / LOOK):int(b / LOOK)]) < .65 * usual]
    # people pause while they talk, so a scene goes on until the band is back
    for part in out:
        k = int(part[1] / LOOK)
        back = np.flatnonzero(music[k:k + 600] > .5 * usual)
        if len(back):
            part[1] = (k + int(back[0])) * LOOK
    # hardly any sound at all, for a good while
    still = np.concatenate(([False], mix < .25 * full, [False]))
    edges = np.flatnonzero(still[1:] != still[:-1]).reshape(-1, 2) * LOOK
    out += [[float(a), float(b)] for a, b in edges if b - a >= 8 and b < frames * LOOK - 2]  # the end just fades out
    joined = []
    for a, b in sorted(out):
        if joined and a - joined[-1][1] < 6:
            joined[-1][1] = max(b, joined[-1][1])
        else:
            joined.append([a, b])
    return [[round(a, 2), round(b, 2)] for a, b in joined]


def empty(voice, frames, film):
    """[[from, to], ...] where the band plays without a singer for ten seconds or more. Scenes don't count."""
    off = level(voice, frames, 3.)
    off = off < .4 * np.percentile(off, 80)
    for a, b in film:
        off[int(a / LOOK):int(b / LOOK)] = False
    line = np.concatenate(([False], off, [False]))
    edges = np.flatnonzero(line[1:] != line[:-1]).reshape(-1, 2) * LOOK
    joined = []
    for a, b in edges:  # a shout or a hum doesn't end a solo
        if joined and a - joined[-1][1] < 3 and not any(joined[-1][1] <= f[0] <= a for f in film):
            joined[-1][1] = b
        else:
            joined.append([a, b])
    return [[round(float(a), 2), round(float(b), 2)] for a, b in joined if b - a >= 10]


def fits(letters, lines, quiet):
    """
    For every line and every moment: how well does it fit if the line starts right there?
    Goes through the song backwards, all lines at once. A letter earns points, sounding like some
    other letter costs them. Zero is what a random spot in the song gets.
    """
    frames, anything = len(letters), np.maximum(letters[:, 4:].max(1), letters[:, 0])
    tokens = np.concatenate(lines)
    ends = np.cumsum([len(l) for l in lines]) - 1
    first = np.concatenate(([0], ends[:-1] + 1))
    is_end = np.zeros(len(tokens), bool)
    is_end[ends] = True
    on = np.full(len(tokens), -1e9, np.float32)   # this letter is being sung
    gap = on.copy()                               # a pause right after it
    out = np.empty((len(lines), frames), np.float32)
    for t in range(frames - 1, -1, -1):
        after = np.append(on[1:], -1e9)
        go_on = np.where(is_end, 0, np.maximum(after, gap))
        new = np.maximum(on, go_on + LETTER) + letters[t, tokens] - anything[t] - quiet[t]
        gap = (np.maximum(gap, np.where(is_end, -1e9, after)) + letters[t, 0] - anything[t] - .12 - quiet[t] * .3).astype(np.float32)
        on = new.astype(np.float32)
        out[:, t] = on[first]
    step = int(HOP / LOOK)
    out = out[:, :frames // step * step].reshape(len(lines), -1, step).max(2)
    return out - np.median(out, 1)[:, None]


def walk(fit, distance, shortest, jump, drift, skip):
    """
    The best start for every line, in order. Lines keep their distance, unless a jump is worth it.
    A line may also be left out (-1), because the video has one "la la la" less than the lyrics.
    distance and shortest: seconds from each line to the next. skip: what leaving each one out costs.
    """
    slots, reach, count = fit.shape[1], 30, len(fit)

    def step(score, far, low):
        """From wherever the line before was to everywhere this one can be: (score, where from)."""
        top = np.maximum.accumulate(score)
        where = np.maximum.accumulate(np.where(score == top, np.arange(slots), 0))
        best, source = np.full(slots, -1e9), np.zeros(slots, int)
        if low < slots:
            best[low:], source[low:] = top[:-low] - jump, where[:-low]
        for by in range(-reach, reach + 1):
            move = far + by
            if low <= move < slots:
                here = score[:-move] - drift * abs(by) * HOP
                better = here > best[move:]
                best[move:][better], source[move:][better] = here[better], np.arange(slots - move)[better]
        return best, source

    slot = lambda seconds: int(round(seconds / HOP))
    scores, came = [fit[0]], [(np.zeros(slots, int), np.zeros(slots, int))]  # came: which slot, how many lines were skipped
    for i in range(1, count):
        best, source = step(scores[i - 1], slot(distance[i - 1]), max(1, slot(shortest[i - 1])))
        skipped = np.zeros(slots, int)
        if i > 1:  # the line before this one isn't there. Then this one comes where that one would have been
            for far in (distance[i - 2], distance[i - 2] + distance[i - 1]):
                other, there = step(scores[i - 2], slot(far), max(1, slot(shortest[i - 2])))
                better = other - skip[i - 1] > best
                best[better], source[better], skipped[better] = other[better] - skip[i - 1], there[better], 1
        scores.append(best + fit[i])
        came.append((source, skipped))
    starts, i, at = np.full(count, -1), count - 1, int(scores[-1].argmax())
    total = float(scores[-1].max())
    while i >= 0:
        starts[i] = at
        source, skipped = came[i]
        i, at = i - 1 - int(skipped[at]), int(source[at])
    return starts, total


def as_written(fit, sheet):
    """What the sheet's own times are worth, with the whole sheet moved to wherever it fits best."""
    spots, rows = np.round(sheet / HOP).astype(int), np.arange(len(sheet))
    near = np.max([np.pad(fit, ((0, 0), (6, 6)), constant_values=-10)[:, 6 + by:][:, :fit.shape[1]] for by in range(-6, 7)], 0)  # half a second either way
    return max(near[rows, np.clip(spots + move, 0, fit.shape[1] - 1)].sum() for move in range(-600, 601, 2))


def find_lines(letters, voice, lines, spelled, mix):
    """
    lines as align() gets them, spelled: their letters as numbers. Gives back the start of every line
    in seconds (None for one that isn't sung), or None when the sheet's own times are fine. And where the scenes are.
    """
    film = scenes(letters, voice, mix)
    quiet = 1.2 * np.clip((.35 - loudness(voice, len(letters))) / .2, 0, 1)  # a radio in the background isn't the singer
    fit = fits(letters, spelled, quiet)
    for a, b in film:  # nobody sings during a scene
        fit[:, int(a / HOP):int((b - .5) / HOP)] -= 80
    words = np.array([len(l["words"]) for l in lines])
    said = [" ".join(re.sub(r"\W", "", w.lower()) for w in l["words"]) for l in lines]
    skip = [REPEAT if said[n] in (said[n - 1] if n else None, said[n + 1] if n + 1 < len(said) else None) else SKIP for n in range(len(said))]
    timed = not any(l.get("anywhere") for l in lines)
    sheet = np.array([l["start"] for l in lines], float)
    shortest = .13 * words
    if timed:
        # singing a bit faster than the record happens, a lot faster doesn't
        gaps = np.diff(sheet)
        shortest = np.append(np.maximum(shortest[:-1], np.where(gaps < 6, .75 * gaps, 0)), shortest[-1])
        starts, found = walk(fit, np.diff(sheet), shortest, JUMP, DRIFT, skip)
        # Is that really better than believing the sheet? With scenes in between it's obvious (17 points a
        # line in one film song), while mumbled lyrics gain next to nothing by moving around (0.2)
        jumps = found - as_written(fit, sheet) > max(30, 4 * len(lines))
    else:
        starts, _ = walk(fit, np.maximum(1, .42 * words), shortest, 14., .5, skip)
        jumps = True
    return ([None if s < 0 else s * HOP for s in starts] if jumps else None), film
