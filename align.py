"""
Finds out when every word is sung. Runs two small models on this computer:

  1. Kim_Vocal_2   takes the band away and leaves the singer
  2. aligner       says which speech sound it hears, fifty times a second

We already know the words, so nothing gets transcribed. We only look for the best way to
lay the letters we have along the sounds the model hears (that's called forced alignment).

Without the files in models/ all of this is skipped and js/voice.js makes its best guess.
"""
import hashlib
import json
import os
import threading
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import talking
import unround

ROOT = Path(__file__).parent
MODELS = ROOT / "models"
CACHE = ROOT / "songs" / "heard"
RATE = 44100
PULL = .4           # how much the sheet's own line times count against what we hear
HELD = .02          # what a pause between two words costs per look, while somebody is clearly singing
STEP = .02          # seconds between two looks of the aligner
NFFT, HOP, BINS, FRAMES = 7680, 1024, 3072, 256  # what the vocal model was trained with

lock = threading.Lock()  # one song at a time, this uses most of the processor
loaded = {}
progress = {}            # audio hash -> 0..1, so the page can show something


def ready():
    if not all((MODELS / f).exists() for f in ("Kim_Vocal_2.onnx", "aligner.onnx", "vocab.json")):
        return False
    try:
        import numpy, onnxruntime  # noqa: F401
    except ImportError:
        return False
    return True


def model(name):
    if name not in loaded:
        import onnxruntime as ort
        file = MODELS / f"{name}.onnx"
        if name == "aligner":  # five times faster with its first layers unrounded
            file = MODELS / "aligner-sharp.onnx"
            if not file.exists():
                unround.unround(MODELS / "aligner.onnx", file)
        opts = ort.SessionOptions()
        opts.log_severity_level = 3
        opts.intra_op_num_threads = max(1, (os.cpu_count() or 4) // 2)  # leave some for the person using it
        loaded[name] = ort.InferenceSession(str(file), opts, providers=["CPUExecutionProvider"])
    return loaded[name]


# ---- 1. the singer, please ------------------------------------------------

def only_vocals(song, report):
    """song is [2, samples] at 44.1 kHz. Works in six second chunks that overlap a little."""
    import numpy as np
    net, trim = model("Kim_Vocal_2"), NFFT // 2
    size = HOP * (FRAMES - 1)
    keep = size - 2 * trim
    window = np.hanning(NFFT + 1)[:-1].astype(np.float32)
    samples = song.shape[1]
    padded = np.pad(song, ((0, 0), (trim, size + keep)))
    out = np.zeros_like(padded)
    norm = np.zeros(size + NFFT, np.float32)
    for f in range(FRAMES):
        norm[f * HOP:f * HOP + NFFT] += window ** 2
    chunks = range(0, samples, keep)
    for n, at in enumerate(chunks):
        piece = np.pad(padded[:, at:at + size], ((0, 0), (trim, trim)), mode="reflect")
        frames = np.lib.stride_tricks.sliding_window_view(piece, NFFT, axis=1)[:, ::HOP][:, :FRAMES]
        spec = np.fft.rfft(frames * window, axis=2)[:, :, :BINS].transpose(0, 2, 1)
        x = np.stack([spec[0].real, spec[0].imag, spec[1].real, spec[1].imag])[None].astype(np.float32)
        x[:, :, :3] = 0
        y = net.run(None, {"input": x})[0][0]
        full = np.zeros((2, FRAMES, NFFT // 2 + 1), np.complex64)
        full[0, :, :BINS] = (y[0] + 1j * y[1]).T
        full[1, :, :BINS] = (y[2] + 1j * y[3]).T
        waves = np.fft.irfft(full, NFFT, axis=2).astype(np.float32) * window
        whole = np.zeros((2, size + NFFT), np.float32)
        for f in range(FRAMES):
            whole[:, f * HOP:f * HOP + NFFT] += waves[:, f]
        whole = whole[:, trim:trim + size] / np.maximum(norm[trim:trim + size], 1e-6)
        out[:, at + trim:at + trim + keep] = whole[:, trim:trim + keep]
        report((n + 1) / len(chunks))
    return out[:, trim:trim + samples]


# ---- 2. what sound is that? -----------------------------------------------

def resample(x, old, new):
    import numpy as np
    n = int(round(len(x) * new / old))
    spec = np.fft.rfft(x)[:n // 2 + 1]
    return (np.fft.irfft(spec, n) * n / len(x)).astype(np.float32)


def sounds(voice, report, level=True):
    """Log probability of every letter, every 20 ms. voice is mono at 16 kHz."""
    import numpy as np
    net, out = model("aligner"), []
    chunk, side = 16000 * 10, 16000 * 2
    padded = np.pad(voice, (side, side + chunk))
    total = range(0, len(voice), chunk)
    for n, at in enumerate(total):
        x = padded[at:at + chunk + 2 * side]
        if level:
            x = (x - x.mean()) / (x.std() + 1e-5)
        logits = net.run(None, {"input_values": np.append(x, np.zeros(80, np.float32))[None].astype(np.float32)})[0][0]
        logits = logits[side // 320:(side + chunk) // 320]
        top = logits.max(1, keepdims=True)
        out.append(logits - top - np.log(np.exp(logits - top).sum(1, keepdims=True)))
        report((n + 1) / len(total))
    out = np.concatenate(out)[:len(voice) // 320]
    # On difficult singing the model prefers to say it hears nothing at all, even while the right
    # letter is clearly ahead of the wrong ones. So "nothing" doesn't get to win by a mile.
    out[:, 0] = np.minimum(out[:, 0], np.log(np.exp(out[:, 4:]).sum(1) + 1e-12) + .5)
    return out.astype(np.float32)


def listen(pcm):
    """
    pcm is raw 16 bit stereo at 44.1 kHz. The slow part, a few minutes, so the result is kept.
    The aligner hears the song twice: just the singer, and the whole mix. They get different
    things wrong, and the average is better than either.
    """
    import numpy as np
    key = hashlib.sha1(pcm).hexdigest()[:16]
    file = CACHE / f"{key}.npz"
    with lock:
        if not file.exists():
            done = {"vocals": 0., "mix": 0., "voice": 0.}

            def report(part):
                def tell(p):
                    done[part] = p
                    progress[key] = done["vocals"] * .6 + done["mix"] * .15 + done["voice"] * .25
                return tell

            try:
                song = np.frombuffer(pcm, "<i2").reshape(-1, 2).T.astype(np.float32) / 32768
                model("aligner"), model("Kim_Vocal_2")
                with ThreadPoolExecutor(1) as other:
                    mix = other.submit(lambda: sounds(resample(song.mean(0), RATE, 16000), report("mix"), level=False))
                    voice = resample(only_vocals(song, report("vocals")).mean(0), RATE, 16000)
                    alone, mix = sounds(voice, report("voice")), mix.result()
                n = min(len(alone), len(mix))
                CACHE.mkdir(parents=True, exist_ok=True)
                part = file.with_suffix(".part.npz")
                np.savez_compressed(part, letters=((alone[:n] + mix[:n]) / 2).astype(np.float16), voice=(np.clip(voice, -1, 1) * 32767).astype(np.int16))
                part.replace(file)
            finally:
                progress.pop(key, None)
    data = np.load(file)
    return data["letters"].astype(np.float32), data["voice"].astype(np.float32) / 32768


# ---- live mode ------------------------------------------------------------

def speech(letters):
    """
    What the mouth is doing, ten times a second: 27 numbers, one per letter. "Nothing" is left out
    and the rest softened, so two people singing the same words look alike even when the
    model couldn't spell out either of them.
    """
    import numpy as np
    x = letters[:, 4:] / 2
    x = np.exp(x - x.max(1, keepdims=True))
    x /= x.sum(1, keepdims=True)
    n = len(x) // 5
    return np.sqrt(x[:n * 5].reshape(n, 5, -1).mean(1)).astype("<f4")


def speech_of(key):
    """The recording's own speech sounds. Only works once align() has heard it."""
    import numpy as np
    file = CACHE / f"{Path(key).name}.npz"
    return speech(np.load(file)["letters"].astype(np.float32)) if file.exists() else None


def hear_now(pcm):
    """The last few seconds of a performance, 16 bit mono at 16 kHz. Quick enough to call twice a second."""
    import numpy as np
    x = np.frombuffer(pcm, "<i2").astype(np.float32) / 32768
    x = (x - x.mean()) / (x.std() + 1e-4)
    logits = model("aligner").run(None, {"input_values": np.append(x, np.zeros(80, np.float32))[None]})[0][0]
    return speech(logits[:len(x) // 320 // 5 * 5])


# ---- 3. lay the words along the sounds ------------------------------------

DIGITS = "zero one two three four five six seven eight nine".split()


def spell(word):
    """The aligner only knows a to z. Other alphabets get spelled roughly how they sound."""
    out = ""
    for ch in unicodedata.normalize("NFC", word.lower()):
        if "a" <= ch <= "z" or ch == "'":
            out += ch
        elif ch.isdigit():
            out += DIGITS[unicodedata.digit(ch, 0)]
        elif ch.isalpha() or unicodedata.category(ch).startswith("M"):
            plain = "".join(c for c in unicodedata.normalize("NFD", ch) if "a" <= c <= "z")
            name = unicodedata.name(ch, "")
            if plain:
                out += plain
            elif "VOWEL SIGN" in name:       # Hindi and friends: replaces the "a" every consonant comes with
                out = out.removesuffix("a") + name.split()[-1].lower()
            elif "SIGN VIRAMA" in name:
                out = out.removesuffix("a")
            elif name and "IDEOGRAPH" not in name and "COMBINING" not in name:
                out += "".join(c for c in name.split()[-1].lower() if "a" <= c <= "z")
    return out.strip("'") or None


def best_path(letters, tokens, first, last, expected=None, pull=0., gaps=None, sung=None):
    """
    Viterbi. tokens is the list of letters to get through, in order. first/last limit when each
    may happen (in frames). Gives back the frame each token starts and ends at.
    Between any two letters there may be silence, which is token 0.
    expected: {token index: frame}, for the ones we have a fair idea about. pull is how much that counts.
    gaps: the tokens with a new word right after them in the same line. sung: how much a pause there costs, per frame.
    """
    import numpy as np
    T, n = len(letters), len(tokens)
    states = np.zeros(2 * n + 1, int)
    states[1::2] = tokens
    lo, hi = np.zeros(2 * n + 1, int), np.full(2 * n + 1, T)
    lo[1::2], hi[1::2] = first, last
    skip = np.zeros(2 * n + 1, bool)     # letter straight to the next letter, unless it's a double
    skip[3::2] = states[3::2] != states[1:-2:2]
    known = np.array([2 * k + 1 for k in expected or ()], int)
    when = np.array(list((expected or {}).values()), float)
    between = 2 * np.array(gaps, int) + 2 if gaps else None
    score = np.full(2 * n + 1, -1e9, np.float32)
    score[0] = 0
    back = np.zeros((T, 2 * n + 1), np.int8)
    for t in range(T):
        one = np.concatenate(([-1e9], score[:-1]))
        two = np.where(skip, np.concatenate(([-1e9, -1e9], score[:-2])), -1e9)
        if len(known):  # arriving early or late costs something, but never so much that it can't happen
            cost = pull * np.minimum(((t - when) * STEP / .15) ** 2, 40)
            one[known] -= cost
            two[known] -= cost
        move = np.stack([score, one, two])
        back[t] = move.argmax(0)
        score = move.max(0) + letters[t, states]
        if between is not None:
            score[between] -= sung[t]
        score[(t < lo) | (t > hi)] = -1e9
    at = 2 * n if score[2 * n] > score[2 * n - 1] else 2 * n - 1
    ok = score[at] > -1e8
    begin, end = np.zeros(n, int), np.zeros(n, int)
    for t in range(T - 1, -1, -1):
        if at % 2:
            k = at // 2
            begin[k] = t
            end[k] = max(end[k], t)
        at -= int(back[t, at])
    return (begin, end) if ok else None


def snap(words, voice):
    """
    The aligner is right about which syllable, but it only looks fifty times a second and reacts
    a little early. So nudge every word to where the voice really comes up, if that's close by.
    """
    import numpy as np
    tick = .005
    power = np.sqrt(np.convolve(voice ** 2, np.ones(240) / 240, "same"))[::80]
    loud = np.log(power / (np.percentile(power, 90) + 1e-9) + .02)
    total = np.concatenate(([0.], np.cumsum(loud)))
    climb = np.zeros(len(loud))
    climb[10:-10] = (total[20:-1] - 2 * total[10:-11] + total[:-21]) / 10  # next 50 ms against the last 50 ms
    before = -1.
    for line in words:
        for w in line:
            aim, reach = w[0] + .03, .09
            spots = np.arange(int((max(aim - reach, before + .06)) / tick), int((aim + reach) / tick) + 1)
            spots = spots[(spots > 10) & (spots < len(climb) - 10)]
            if len(spots):
                w[0] = round(float(spots[np.argmax(climb[spots] - .5 * ((spots * tick - aim) / reach) ** 2)] * tick), 3)
            w[1] = max(w[1], round(w[0] + .06, 3))
            before = w[0]


def whole_level(pcm, frames):
    """How loud the whole recording is at every look, on the same scale as the voice."""
    import numpy as np
    x = np.frombuffer(pcm, "<i2").reshape(-1, 2).astype(np.float32).mean(1) / 32768
    x = x[:len(x) // 3 * 3].reshape(-1, 3).mean(1)  # a rough 14.7 kHz is fine for loudness
    spots = np.arange(frames) * STEP * RATE / 3
    total = np.concatenate(([0.], np.cumsum(x.astype(np.float64) ** 2)))
    a, b = (np.clip(spots + side * RATE / 3, 0, len(x)).astype(int) for side in (-1, 1))
    return np.sqrt((total[b] - total[a]) / np.maximum(1, b - a))


def singing(voice, frames):
    """0 to 1 for every look of the aligner: is there clearly a voice?"""
    import numpy as np
    power = np.sqrt(np.convolve(voice ** 2, np.ones(1600) / 1600, "same"))[::320][:frames]
    power = np.pad(power, (0, frames - len(power)))
    return np.clip((power / (np.percentile(power, 90) + 1e-9) - .3) / .3, 0, 1)


def align(pcm, lines):
    """lines: [{"words": [...], "start": s, "limit": s}]. Returns starts, ends and how sure we are, per word (nothing
    for a line that isn't in there), and where the scenes without singing are."""
    import numpy as np
    letters, voice = listen(pcm)
    key = hashlib.sha1(pcm).hexdigest()[:16]
    vocab = json.loads((MODELS / "vocab.json").read_text(encoding="utf8"))
    T = len(letters)

    # The video may have scenes in it that the lyrics know nothing about, so first find every line's own place
    spelled = [np.array([vocab[ch] for word in line["words"] for ch in spell(word) or "" if ch in vocab] or [vocab["a"]]) for line in lines]
    places, film = talking.find_lines(letters, voice, lines, spelled, whole_level(pcm, T))
    for a, b in film:  # nobody sings during a scene
        letters[int(a / STEP):int(b / STEP), 4:] -= 4
    wanted, kept = len(lines), list(range(len(lines)))
    if places is not None:
        kept = [n for n in kept if places[n] is not None]
        # until the next line, but nobody holds the last word for half a minute
        ends = [places[n] for n in kept[1:]] + [T * STEP]
        lines = [{"words": lines[n]["words"], "start": float(places[n]), "limit": float(max(places[n] + .3, min(e, places[n] + 4 + 1.5 * len(lines[n]["words"]))))} for n, e in zip(kept, ends)]

    # "Anything goes": lets the path sit out oohs, ad-libs and the crowd between two lines
    anything = np.maximum(letters[:, 4:].max(1), letters[:, 0]) - 1.2
    letters = np.concatenate([letters, anything[:, None]], 1)
    star = letters.shape[1] - 1

    tokens, owner, where = [], [], []
    for n, line in enumerate(lines):
        tokens.append(star); owner.append(None); where.append(n)
        for w, word in enumerate(line["words"]):
            text = spell(word)
            for ch in (text or "*"):
                tokens.append(vocab.get(ch, star)); owner.append((n, w)); where.append(n)
    tokens.append(star); owner.append(None); where.append(len(lines) - 1)
    starts = np.array([lines[n]["start"] for n in where]) / STEP
    limits = np.array([lines[n]["limit"] for n in where]) / STEP

    opening = [k for k, who in enumerate(owner) if who and who != owner[k - 1] and who[1] == 0]

    # A long note has no clear letters in it, and used to pass for a pause: the word then began when
    # the note was over. Somebody is singing something there, so let it be one of the two words.
    gaps = [k for k in range(len(owner) - 1) if owner[k] and owner[k + 1] and owner[k] != owner[k + 1]]
    sung = HELD * singing(voice, T)

    def run(shift, slack):
        first = np.clip(starts + shift - slack, 0, T).astype(int)
        last = np.clip(limits + shift + slack, 0, T).astype(int)
        first[0], last[-1] = 0, T
        expected = {k: starts[k] + shift for k in opening} if slack < T else None
        return best_path(letters, tokens, first, last, expected, PULL, gaps, sung)

    def pack(path, shift):
        sure = [np.exp(letters[path[0][k]:path[1][k] + 1, tokens[k]].max()) if tokens[k] != star else 0 for k in range(len(tokens))]
        words = {}
        for k, who in enumerate(owner):
            if who:
                w = words.setdefault(who, [path[0][k] * STEP, 0, []])
                w[1] = (path[1][k] + 1) * STEP
                w[2].append(sure[k])
        out = [[[round(float(words[n, w][0]), 3), round(float(words[n, w][1]), 3), round(float(np.mean(words[n, w][2])), 2)]
                for w in range(len(line["words"]))] for n, line in enumerate(lines)]
        snap(out, voice)
        # The film may have cut a line where the scene is. It had to go somewhere, but nobody sings it
        for n, line in enumerate(out):
            a, b = line[0][0], line[-1][1]
            if sum(max(0, min(b, y) - max(a, x)) for x, y in film) > .6 * (b - a):
                out[n] = []
        every = [[] for _ in range(wanted)]
        for n, line in zip(kept, out):
            every[n] = line
        return {"shift": round(shift, 2), "words": every, "key": key, "scenes": film, "empty": talking.empty(voice, T, film), "jumps": places is not None}

    def line_starts(path):
        seen = {}
        for k, who in enumerate(owner):
            if who and who[0] not in seen:
                seen[who[0]] = path[0][k] * STEP
        return seen

    if any(line.get("anywhere") for line in lines):  # no times at all, so the order is all we've got
        shift, path = 0., run(0, T)
        return pack(path, 0.) if path else None

    # Is the sheet for another cut of the song? Try with all the freedom in the world first.
    free = run(0, T) if places is None else None  # those lines already know where they belong
    offs = np.array([t - lines[n]["start"] for n, t in line_starts(free).items()]) if free else np.zeros(1)
    shift = float(np.median(offs))
    if np.mean(np.abs(offs - shift) < 1.5) < .5:
        shift = 0.
    path = run(shift / STEP, (.8 if places is not None else 1.5) / STEP) or run(shift / STEP, 5 / STEP) or free
    if path is None:
        return None

    return pack(path, shift)
