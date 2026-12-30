"""
Little local server for the lyric video studio.

    python server.py        then open http://localhost:5173

It does the things a browser can't do on its own: grab the audio with yt-dlp,
look the lyrics up, talk to Claude, and save finished videos into renders/.
Everything you can actually see is drawn in js/.
"""
import difflib
import json
import os
import re
import shutil
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import align
import chat

PORT = 5173
ROOT = Path(__file__).parent
SONGS = ROOT / "songs"
RENDERS = ROOT / "renders"
LRCLIB = "https://lrclib.net/api"
HOSTS = {f"localhost:{PORT}", f"127.0.0.1:{PORT}"}


class Oops(Exception):
    """Something the person at the keyboard should read."""


# ---- lyrics ---------------------------------------------------------------

def lrclib(path, **params):
    query = urllib.parse.urlencode({k: v for k, v in params.items() if v})
    req = urllib.request.Request(f"{LRCLIB}/{path}?{query}", headers={"User-Agent": "word-canvas/1.0"})
    for wait in (1, 3, None):
        try:
            with urllib.request.urlopen(req, timeout=15) as res:
                return json.load(res)
        except (urllib.error.URLError, TimeoutError, ValueError) as err:
            if wait is None or getattr(err, "code", 500) == 404:
                return None  # not found, or offline. either way: no lyrics from here
            time.sleep(wait)  # a busy moment, it's a free service after all


def loose(text):
    """Saadda Haq and Sadda Haq are the same song. Compare without doubled letters, accents and signs."""
    plain = unicodedata.normalize("NFD", re.sub(r"[(\[].*?[)\]]", "", text or "").lower())
    return re.sub(r"(.)\1+", r"\1", "".join(c for c in plain if c.isalnum()))


def alike(a, b):
    return difflib.SequenceMatcher(None, loose(a), loose(b)).ratio()


def same_song(hit, title, people, duration):
    """The title isn't enough, plenty of songs share one. Somebody we know has to be on it, or it has to be as long."""
    around = loose(hit.get("artistName")) + loose(hit.get("albumName"))
    close = duration and abs((hit.get("duration") or 0) - duration) < max(12, duration * .04)
    return alike(hit.get("trackName"), title) > .85 and (close or any(len(loose(p)) > 2 and loose(p) in around for p in people))


def search_wide(title, people, duration):
    """The careful search found nothing. Look for single words of the title together with each of the
    names around it, and keep whatever turns out to be the same title in another spelling."""
    words = sorted({w for w in re.findall(r"\w+", title) if len(w) > 2}, key=len, reverse=True)[:3]
    asks = [title] + [f"{w} {p}" for p in people[-4:] for w in words]  # the last names tend to be the musicians
    with ThreadPoolExecutor(6) as pool:
        found = [hit for hits in pool.map(lambda q: lrclib("search", q=q), asks[:13]) for hit in hits or []]
    return list({hit["id"]: hit for hit in found if same_song(hit, title, people, duration)}.values())


def skeleton(word):
    """What's left of a word when you only keep the consonants, roughly by sound. The same in any alphabet."""
    text = (align.spell(word) or "").replace("ph", "f").replace("sh", "s").replace("ch", "c").translate(str.maketrans("wqkzxy", "vkkjs "))
    return re.sub(r"(.)\1+", r"\1", re.sub(r"[aeiouh' ]", "", text))


def borrow_times(plain, timed):
    """
    The same song written in two alphabets, but only one of them says when. Walk through both word
    by word, match the ones that sound alike, and give every line the time of its first word.
    """
    then = []  # [(sound, seconds)], words spread evenly over their line
    rows = [(int(m[1]) * 60 + float(m[2]), m[3].split()) for m in re.finditer(r"^\[(\d+):([\d.]+)\](.*)$", timed, re.M)]
    for n, (at, words) in enumerate(rows):
        until = min(rows[n + 1][0] if n + 1 < len(rows) else at + 4, at + 6)
        then += [(skeleton(w), at + (until - at) * k / len(words)) for k, w in enumerate(words) if skeleton(w)]
    lines = [l.strip() for l in plain.splitlines()]
    ours = [(skeleton(w), n) for n, l in enumerate(lines) for w in l.split() if skeleton(w)]
    if not then or not ours or len(ours) * len(then) > 4e6:
        return None

    alike_ = lru_cache(None)(lambda a, b: difflib.SequenceMatcher(None, a, b).ratio())
    score = [[0.] * (len(then) + 1) for _ in range(len(ours) + 1)]
    for i, (a, _) in enumerate(ours, 1):
        row, above = score[i], score[i - 1]
        for j, (b, _) in enumerate(then, 1):
            row[j] = max(above[j], row[j - 1], above[j - 1] + alike_(a, b) - .45)
    found, i, j = {}, len(ours), len(then)
    while i and j:
        if score[i][j] == score[i - 1][j]:
            i -= 1
        elif score[i][j] == score[i][j - 1]:
            j -= 1
        else:
            i, j = i - 1, j - 1
            found[i] = then[j][1]
    if len(found) < len(ours) * .6:
        return None  # not the same words after all

    # a line begins at its first word that was matched, minus a bit for the words before it
    starts, words = {}, Counter()
    for k, (_, n) in enumerate(ours):
        if k in found and n not in starts:
            starts[n] = found[k] - words[n] * .35
        words[n] += 1
    out, last = [], 0.
    for n, line in enumerate(lines):
        if not line:
            continue
        ahead = next((starts[m] for m in range(n + 1, len(lines)) if m in starts), None)
        at = starts.get(n, last + 1.5 if ahead is None else (last + ahead) / 2)
        last = max(at, last + .1)
        out.append(stamp(last) + " " + line)
    # and the singing stops where it stopped in the other one
    return "\n".join(out + [stamp(at) for at, words in rows[-1:] if not words and at > last])


def find_lyrics(title, artist, duration, people=()):
    """Returns the versions of the lyrics we could find, best one first: [{lyrics, source, title, artist}]."""
    exact = lrclib("get", track_name=title, artist_name=artist, duration=round(duration or 0)) if artist else None
    hits, everyone = [exact] if exact else [], [p for p in (*people, artist) if p]
    if not (exact and exact.get("syncedLyrics")):
        hits += (lrclib("search", track_name=title, artist_name=artist) if artist else None) or [
            h for h in lrclib("search", q=f"{artist} {title}".strip()) or [] if same_song(h, title, everyone, duration)]
    if not any(h.get("syncedLyrics") or h.get("plainLyrics") for h in hits):
        hits = search_wide(title, everyone, duration)

    # Music videos often have a longer intro than the album version. The closest
    # length is the best guess, and the shift buttons in the studio fix the rest.
    def distance(hit):
        return abs((hit.get("duration") or 0) - duration) if duration else 0

    out, seen = [], set()
    for hit in sorted(hits, key=lambda h: (not (h.get("syncedLyrics") and distance(h) < 30), distance(h))):
        timed = hit.get("syncedLyrics") and distance(hit) < 30
        # Timed for another cut of the song? Then the times are wrong, but the words are still good
        text = hit["syncedLyrics"] if timed else hit.get("plainLyrics") or ""
        words = re.sub(r"[\W\d_]+", "", text)[:160].lower()
        if not words or words in seen:
            continue
        seen.add(words)
        out.append({"lyrics": text, "source": "LRCLIB, timed" if timed else "LRCLIB, not timed", "title": hit.get("trackName"), "artist": hit.get("artistName"), "script": script_of(text)})
    timed = next((v["lyrics"] for v in out if v["source"] == "LRCLIB, timed"), None)
    untimed = [v for v in out if v["source"] != "LRCLIB, timed"]
    for v in untimed[:3] if timed else []:
        if (text := borrow_times(v["lyrics"], timed)):
            v.update(lyrics=text, source="LRCLIB, timed by another version")
    # our letterings only know A to Z, so that version goes first when there's a choice
    return sorted(out, key=lambda v: ("not timed" in v["source"], v["script"] != "English letters"))[:6]


def script_of(text):
    """Hindi written in Hindi and Hindi written in English letters are both around, so say which one this is."""
    kinds = Counter(unicodedata.name(c, "?").split()[0].title() for c in text if c.isalpha())
    top = kinds.most_common(1)[0][0] if kinds else ""
    return {"Latin": "English letters", "Cjk": "Chinese characters", "Hiragana": "Japanese", "Katakana": "Japanese"}.get(top, f"{top} script" if top else "")


def captions_to_lrc(data):
    """YouTube's json3 captions -> LRC."""
    out = []
    for event in data.get("events", []):
        text = "".join(s.get("utf8", "") for s in event.get("segs", []))
        text = re.sub(r"\[[^\]]*\]|[♪♫]", "", text).replace("\n", " ").strip()
        if not text:
            continue
        start = event.get("tStartMs", 0) / 1000
        out.append(stamp(start) + text)
        out.append(stamp(start + event.get("dDurationMs", 0) / 1000))
    return "\n".join(out)


def heard_words(ydl, info):
    """
    YouTube's automatic captions as [[seconds, word, vague], ...]. The words are often wrong on
    singing, but the times are good, and js/voice.js only wants the times. The first word of
    a caption just gets the caption's own start, so those are marked as vague.
    """
    auto = info.get("automatic_captions") or {}
    lang = next((k for k in auto if k.endswith("-orig")), None) or (info.get("language") if info.get("language") in auto else None) or ("en" if "en" in auto else None)
    track = next((f for f in auto.get(lang, []) if f.get("ext") == "json3"), None)
    if not track:
        return []
    try:
        data = json.load(ydl.urlopen(track["url"]))
    except Exception as err:  # nice to have, not worth failing over
        print("automatic captions failed:", err)
        return []
    out = []
    for event in data.get("events", []):
        for seg in event.get("segs") or []:
            word = seg.get("utf8", "").strip()
            if word and not word.startswith("["):
                out.append([(event.get("tStartMs", 0) + seg.get("tOffsetMs", 0)) / 1000, word, "tOffsetMs" not in seg])
    return out


def stamp(seconds):
    return f"[{int(seconds // 60):02d}:{seconds % 60:05.2f}]"


# ---- songs ----------------------------------------------------------------

LABEL = r"\b(series|records?|music|entertainment|films?|movies|studios?|official|label|hits|songs?|vevo|tv|channel)\b"


def guess_names(info):
    """
    Work out title and artist, and who else is mentioned. YouTube only tells us properly for some music.
      "Artist - Song (Official Video) [4K]"                     what most uploads look like
      "FILM: Song (Full Video) Song | Actor | Composer | ..."   what Indian labels do
    """
    title, artist, uploader = info.get("track"), info.get("artist"), info.get("uploader") or ""
    raw = re.sub(r"[(\[][^)\]]*(official|video|audio|lyric|visuali|remaster|4k|hd|h\.?q)[^)\]]*[)\]]", "", info.get("title", ""), flags=re.I)
    first, *others = [p.strip() for p in re.split(r"\s*[|｜]\s*", raw) if p.strip()] or [""]
    if not title:
        left, dash, right = first.partition(" - ")
        film, colon, song = first.partition(":")
        if dash and others and re.search(LABEL, uploader, re.I):
            title = left  # "Song - Film | Actor | Singer"
            others.insert(0, right)
        elif dash:
            title, artist = right, left
        elif colon and others and song.strip():
            title = song
            others.append(film)
        else:
            title = first
        title = re.sub(r"\s*\b(full |lyrical |official )*(video |audio )*(song|video|lyrics?|lyrical)\s*:?\s*$", "", title, flags=re.I) or title
        if not artist and re.search(LABEL, uploader, re.I) and others:
            artist = ""  # that's the label, not the singer. find_lyrics() may know better
        artist = artist if artist is not None else uploader
    artist = re.sub(r"( - Topic|VEVO)$", "", (artist or "").split(",")[0])
    title = re.sub(r"\s*([(\[](feat|ft)\b|\b(feat|ft)\.).*$", "", title, flags=re.I) or title  # nobody wants that on the title card
    return title.strip(" \"'"), artist.strip(), others


def find_deno():
    """yt-dlp needs Deno for YouTube. Right after winget installs it, programs that were
    already open can't see it on the PATH, so look where winget puts things too."""
    packages = Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft/WinGet/Packages"
    return shutil.which("deno") or next(map(str, packages.glob("DenoLand.Deno_*/deno.exe")), None)


def ytdlp(options):
    try:
        import yt_dlp
    except ImportError:
        # Easy to hit when there are a few Pythons around, so say which one this is
        raise Oops(f'This Python has no yt-dlp. Run: "{sys.executable}" -m pip install -U "yt-dlp[default]"')
    options = {"noplaylist": True, "quiet": True, "fixup": "never", **options}  # fixing up needs ffmpeg, and browsers read the files fine without it
    if deno := find_deno():
        options["js_runtimes"] = {"deno": {"path": deno}}
    return yt_dlp.YoutubeDL(options)


def get_footage(song_id):
    """The picture that goes with a song we already have. 720p is plenty behind words."""
    if not re.fullmatch(r"[\w-]{11}", song_id):
        raise Oops("Only songs from YouTube have a video to fetch. Open a clip from your computer instead.")
    target = SONGS / song_id / "video.mp4"
    if not target.exists():
        part = SONGS / song_id / "video.part.mp4"
        with ytdlp({"format": "bv[ext=mp4][vcodec^=avc1][height<=720][protocol=https]/b[ext=mp4][height<=720]", "outtmpl": str(part), "overwrites": True}) as ydl:
            try:
                ydl.download([f"https://www.youtube.com/watch?v={song_id}"])
            except Exception as err:
                raise Oops("Couldn't get the video: " + re.sub(r"\x1b\[[\d;]*m", "", str(err)).removeprefix("ERROR: "))
        part.replace(target)
    return {"video": "/" + urllib.parse.quote(target.relative_to(ROOT).as_posix())}


def get_song(url):
    if not re.match(r"https?://", url):
        raise Oops("That doesn't look like a link.")
    with ytdlp({"format": "bestaudio[ext=m4a]/bestaudio/best", "outtmpl": str(SONGS / "%(id)s" / "audio.%(ext)s")}) as ydl:
        import yt_dlp
        try:
            info = ydl.extract_info(url, download=True)
        except yt_dlp.utils.DownloadError as err:
            message = re.sub(r"\x1b\[[\d;]*m", "", str(err)).removeprefix("ERROR: ")
            if re.search("format is not available|JavaScript|Sign in|403", message):
                message += " (Usually this means yt-dlp is out of date or Deno is missing. See the README.)"
            raise Oops(message)

        audio = next(Path(d["filepath"]) for d in info["requested_downloads"])
        title, artist, others = guess_names(info)
        duration = info.get("duration") or 0
        versions = find_lyrics(title, artist, duration, others)
        lyrics, source = (versions[0]["lyrics"], versions[0]["source"]) if versions else ("", "")
        artist = artist or (versions[0]["artist"] if versions else next(iter(others), ""))

        # Captions someone typed by hand are the next best thing. The automatic
        # ones are hopeless on singing, so those are skipped on purpose.
        if "[" not in lyrics[:1]:
            subs = {k: v for k, v in (info.get("subtitles") or {}).items() if k != "live_chat"}
            lang = next((k for k in (info.get("language"), "en", *subs) if k in subs), None)
            track = next((f for f in subs.get(lang, []) if f.get("ext") == "json3"), None)
            if track:
                try:
                    lrc = captions_to_lrc(json.load(ydl.urlopen(track["url"])))
                    if lrc:
                        lyrics, source = lrc, f"YouTube captions ({lang})"
                except Exception as err:  # captions are a bonus, never worth failing over
                    print("captions failed:", err)

        heard = heard_words(ydl, info)

    return {
        "id": info["id"], "heard": heard, "title": title, "artist": artist, "duration": duration,
        "audio": "/" + urllib.parse.quote(audio.relative_to(ROOT).as_posix()),
        "lyrics": lyrics, "source": source, "versions": versions,
    }


# ---- http -----------------------------------------------------------------

class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".m4a": "audio/mp4"}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")  # so edits show up on refresh
        super().end_headers()

    def reply(self, status, data):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_numbers(self, array):
        body = b"" if array is None else array.tobytes()
        self.send_response(200)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        # Only our own page may ask for things. Without this, any site open in
        # another tab could make this machine download stuff.
        origin = urllib.parse.urlsplit(self.headers.get("Origin", "")).netloc
        if self.headers.get("Host") not in HOSTS or origin not in HOSTS:
            return self.reply(403, {"error": "Not from here."})

        path = urllib.parse.urlsplit(self.path)
        size = int(self.headers.get("Content-Length", 0))
        try:
            if path.path == "/api/song":
                self.reply(200, get_song(json.loads(self.rfile.read(size))["url"].strip()))
            elif path.path == "/api/footage":
                self.reply(200, get_footage(str(json.loads(self.rfile.read(size))["id"])))
            elif path.path == "/api/lyrics":
                ask = json.loads(self.rfile.read(size))
                versions = find_lyrics(ask["title"], ask["artist"], ask.get("duration", 0))
                self.reply(200, {**(versions[0] if versions else {"lyrics": "", "source": ""}), "versions": versions})
            elif path.path == "/api/align":
                # one line of JSON with the lyrics, then the sound itself
                ask = json.loads(self.rfile.readline())
                pcm = self.rfile.read(ask["bytes"])
                if not align.ready():
                    raise Oops("The voice aligner isn't installed.")
                self.reply(200, align.align(pcm, ask["lines"]) or {"words": None})
            elif path.path == "/api/speech":  # the recording's speech sounds, for live mode
                found = align.speech_of(json.loads(self.rfile.read(size))["key"]) if align.ready() else None
                self.send_numbers(found)
            elif path.path == "/api/hear":    # what's being sung right now
                self.send_numbers(align.hear_now(self.rfile.read(min(size, 16000 * 2 * 10))) if align.ready() else None)
            elif path.path == "/api/progress":
                self.rfile.read(size)
                self.reply(200, {"ready": align.ready(), "progress": max(align.progress.values(), default=None)})
            elif path.path == "/api/chat":
                if size > 500_000:
                    raise Oops("That's too much to send in one go.")
                said = json.loads(self.rfile.read(size))
                self.reply(200, chat.ask(said["talk"], said["state"], said["names"], bool(said.get("plan"))))
            elif path.path == "/api/render":
                name = urllib.parse.parse_qs(path.query).get("name", ["video"])[0]
                self.reply(200, {"file": self.save_render(name, size)})
            else:
                self.reply(404, {"error": "No such thing."})
        except (Oops, chat.ChatError) as err:
            self.reply(400, {"error": str(err)})
        except Exception as err:
            self.log_error("%r", err)
            self.reply(500, {"error": f"{type(err).__name__}: {err}"})

    def save_render(self, name, size):
        RENDERS.mkdir(exist_ok=True)
        name = re.sub(r"[^\w\- ]+", "", name).strip() or "video"
        target, n = RENDERS / f"{name}.mp4", 2
        while target.exists():  # never write over an older render
            target, n = RENDERS / f"{name} {n}.mp4", n + 1
        with target.open("wb") as f:
            while size > 0:
                chunk = self.rfile.read(min(size, 1 << 20))
                if not chunk:
                    break
                f.write(chunk)
                size -= len(chunk)
        return target.relative_to(ROOT).as_posix()

    def log_message(self, fmt, *args):
        if "/api/" in (self.path if hasattr(self, "path") else ""):
            super().log_message(fmt, *args)


if __name__ == "__main__":
    print(f"Studio is up at http://localhost:{PORT}")
    try:
        ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
    except KeyboardInterrupt:
        sys.exit()
