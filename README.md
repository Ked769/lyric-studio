# Lyric studio

## Try it in your browser

### https://ked769.github.io/lyric-studio/

Nothing to install. Use Chrome or Edge on a computer, press "try the demo song" or open a song of your own.
Your song is never uploaded. Only its title is sent, when you look for lyrics.

**This web version is an early one. It hasn't been tested thoroughly, and it doesn't have every feature:**

| | web version | full version |
| --- | --- | --- |
| letterings, moods, visuals, sections, undo | yes | yes |
| export to MP4, whole or a part | yes | yes |
| find lyrics | yes, fewer spellings | yes |
| songs from your computer, your own clips as a background | yes | yes |
| songs and the original video from a link | no | yes |
| timing the words | a rough guess, or tap along | every word placed on the voice with AI |
| noticing dialogue and long solos | no | yes |
| Claude: planning the look, asking for changes | no | yes, with your own account |

Something broken? [Open an issue](https://github.com/Ked769/lyric-studio/issues) and say which browser and what you did.

## How it's made, and what's planned

The code so far was written by Claude (Claude Code). The idea, the design direction and the testing on real songs are mine.

Planned next, to be written by hand:

- [ ] fixing the timing of a single word by dragging it
- [ ] automated tests, starting with the lyrics, the sections and the MP4 writer

## The full version

Paste a link, get a lyric video. The lettering and visuals are all drawn by code. AI listens for when each
word is sung, and Claude can plan the look if you want. It runs on your own computer:

    python server.py

Then open http://localhost:5173 in Chrome or Edge (they can encode video, which is
how rendering works without ffmpeg). Finished videos land in `renders/`.

## YouTube links

YouTube changes things constantly, so yt-dlp has to be recent, and it needs Deno to
run YouTube's scripts:

    python -m pip install -U "yt-dlp[default]"
    winget install DenoLand.Deno

Restart the server afterwards. If a link still won't work, "open a file" does
the same job with a file you already have.

## Timing

Lyrics come from LRCLIB, or from hand-made YouTube captions. Different spellings of the title are
fine, and if there are more versions (Hindi in Hindi or in English letters, say) you can pick one next to "lyrics". The studio's own
letterings only cover A to Z, other alphabets use the computer's font. Then every word gets placed on
the voice by two small AI models that run on this computer (nothing is uploaded): one takes
the band away, the other hears which speech sound is where. It takes a few minutes the first
time you open a song, and the result is kept in `songs/heard/`. You can use the page meanwhile.
Lyrics without any timestamps work too.

Setting it up, about 400 MB:

    python -m pip install onnxruntime

and three files in `models/`:

- `Kim_Vocal_2.onnx` from github.com/TRvlvr/model_repo (release all_public_uvr_models)
- `aligner.onnx`: `onnx/model_int8.onnx` from huggingface.co/onnx-community/mms-300m-1130-forced-aligner-ONNX
- `vocab.json` from the same place

The aligner's licence (CC BY-NC 4.0) doesn't allow commercial use.

Without those files the studio falls back to YouTube's automatic captions, and then to
guessing, which is rougher.

Still off? The − and + buttons move everything by 0.05s, or press "tap timing" and hit space
as each line starts.

## What it moves to

Everything that moves follows one slice of the sound and ignores the rest. "Moves to" picks
which: bass and kick (30 to 140 Hz) unless you change it, or type your own range in Hz. The
whole song still decides the lettering, colours and visuals.

## The look

Every song gets a mood first: heavy, sad, tender, dreamy, bold or party. It's worked out from
the words, the title, the key, and how loud and distorted it is. The mood leans on the look: which
letterings and colours come first, what moves behind the words, how hard things hit. Heavy songs
get throats, teeth and veins, and their breakdowns go dark. Sad ones get rain and open water, and neither gets bubble letters.
Wrong guess? Pick another one under "mood".

"Shuffle" rolls again within the mood, "previous shuffle" goes back. "All letterings" lets you pick them
yourself. Words with a meaning act it out: fall falls over, broken cracks, fire throws sparks.

Some words also change what's behind them, right as they're sung. War drops bombs, break
shatters the background, drown floods it, fire burns through. They're kept well apart on
purpose, and "word transitions" turns them off.

There's one mood that is only used when you pick it: cinema. Narrow, plain letters with a soft glow on
a deep empty background, like film titles.

## Sections

The strip above the waveform shows the parts of the song. The studio guesses them from the lyrics:
lines that come back later are probably the chorus. Click one and everything under "sections" is about that part only.

- drag the left edge of a part to move where it begins, "split here" cuts it where the song is now
- background: let the song decide, a plain colour, moving cells, any visual, or the original video
- mood, layout, letterings, colours, word size, movement and transitions, or no words at all
- "use for every chorus" copies the look to all of them, "repeat this section" plays it in a loop

"Plan with Claude" reads the lyrics once, in any language, and sets up every section: a mood, a colour
story, backgrounds and letterings that follow what the song is about. It needs the same account as the chat below.
Without it, the studio uses a list of English words to guess, so it misses metaphors and other languages.

Every change can be undone with Ctrl+Z, redone with Ctrl+Shift+Z.

**Scenes.** Music videos often stop the song for some dialogue, or start with it. The studio hears the difference between
talking and singing, and notices when the music steps back. Those parts are called "Scene", stay calm, and get no lyrics.
Give them the original video as a background to show what happens. When a scene was put in the middle, every
line after it still finds its own place. A chant the video sings one time less than the lyrics say is left out once, not squeezed in. Long solos are found by listening for where the voice stops, not only by the lyrics.

**The original video.** "Get the video" downloads the picture that goes with a YouTube link, once, at
720p. "Open a clip" uses any MP4 from your computer. It's dimmed so the words stay readable, and has
filters: black and white, the section's colours, soft glow, gritty and mosaic. Untick "plays along with the song" to start at another moment
of the video, faster or slower. Clips from your computer have to be opened again after closing the page. The footage usually belongs to somebody, so ask
before you publish it.

## File size

Under "export" you can render a part of the song by giving a from and a to, like 1:33 and 2:10. "Here" takes
the time from where the song is now. Leave them empty for the whole song. Then pick the kind of file:

| file | picture | about, per minute | plays on |
| --- | --- | --- | --- |
| small file | 1080p, AV1 | 20 MB | YouTube, Discord, Chrome, VLC, phones from the last few years |
| small, plays anywhere | 720p, H.264 | 17 MB | everything |
| best quality | 1080p, H.264 | 75 MB | everything |

The small ones leave out the film grain. Noise that changes all the time is the one thing video can't compress.
`experiments/size.js` has the comparison.

## Asking for changes

Under the preview there's a box where you can ask Claude for a change: "make the chorus red", "calmer
in the second verse", "line 4 should say…". It moves the studio's own controls, so everything it does
shows up in the lyrics and the menus, and every answer has an undo. It can't add photos or new drawings.

It needs one package and an account in the [Claude Console](https://platform.claude.com). That's
separate from claude.ai, and usage is billed to it:

    python -m pip install anthropic
    ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart

On Windows a new key works straight away, elsewhere restart `server.py`. The key stays with the server and never reaches the page.
Claude gets the title, artist, lyrics, settings and what you type. Never the sound. Everything else in the studio works without it.

## Tags

You can overrule any line by writing a tag in the lyrics:

    [00:12.40] a line of the song
    [00:15.00]                          empty line: the singing stops here
    [00:16.20] {thorn} a line           a lettering, any name from "all letterings"
    [00:16.20] {stairs} a line          a layout
    [00:16.20] {bombs} a line           a transition, on its first word
    [00:16.20] {snow} a line            a background, any name from js/scenes.js
    [00:40.00] {galaxy}                 a breakdown visual, starting right here

Layouts: stack big echo centre drift left tower stairs tilt arc wave hero ring crawl zigzag corner wall overprint column

Breakdowns: tunnel ridges sigil moire orb harmonograph rose sunflower currents attractor butterfly tree hilbert truchet glass blobs contours julia automaton chladni pond knot hypercube warp galaxy supershape threads chaos kaleidoscope city corona hive pebbles pendulums carpet clockwork orbitals

Slow ones: monolith shards inkblot embers sea willow downpour threadbare aurora

Heavy ones: gullet sinew maw veins rupture bowels clawed

Transitions: bombs shatter flood burn drop doors eyelids melt slash bolt bleed
scatter whip clock rise eclipse

Four seconds without singing turns into a breakdown on its own. Long ones get cut where the
music changes. Moire, tunnel, automaton and kaleidoscope are fast and high-contrast, so avoid them if
the video is for people sensitive to flicker.

## Live mode (early)

The lyrics follow a band playing the song. Load the studio recording first, since that's what
it compares the band with, then press "go live" and pick a sound input. A feed from the mixing
desk works far better than a laptop microphone. "Try with a recording" pretends an audio file
is the band.

| key | |
| --- | --- |
| space | the song starts now |
| ← → | previous / next line, when it's in the wrong place |
| h | hold still, and h again to go on |
| f | find the place, when you're somewhere in the middle |
| ↑ ↓ | words a bit earlier / later |
| esc | leave |

It listens to the music and to the singing, so wait until every word has been placed before
going live. A feed of just the singer's microphone helps it most.

It has to be a song played close to the recording. Loud crowds and skipped parts can throw it
off, so somebody should have a hand on the arrow keys.

## Where things are

| file | what's in it |
| --- | --- |
| `js/fonts.js` | the letterings, one line each. Start here to add one, and check it on `/letters.html` |
| `js/pens.js`, `js/glyphs.js` | the ways of building a letter, and the raw shapes |
| `js/meaning.js` | what words mean and how they move |
| `js/maths.js`, `js/breaks.js` | breakdown visuals |
| `chat.py`, `js/chat.js` | the chat box: asking Claude, and doing what it says |
| `js/sections.js`, `js/editor.js` | the parts of a song, and the panel that changes them |
| `js/footage.js` | reading, decoding and filtering the original video |
| `js/tone.js` | the moods: what each one prefers, and the words that give a mood away |
| `js/profile.js` | how a song picks its look within its mood |
| `js/cuts.js` | transitions, and which words call for them |
| `js/guts.js` | visuals for heavy songs |
| `js/air.js` | slow visuals for quiet ones |
| `js/layout.js` | where words go |
| `js/film.js` | what one frame looks like |
| `js/lyrics.js` | lyrics in, timeline out |
| `talking.py` | telling scenes and solos from singing, and finding where each line belongs |
| `align.py`, `unround.py` | placing words on the voice with the two models |
| `js/voice.js` | the same without them, by guessing |
| `js/focus.js` | listening to one frequency range, finding the hits |
| `js/audio.js` | beats, drums, melody, loudness |
| `js/scenes.js`, `js/words.js` | cell backgrounds, and which words bring them up |
| `js/alone.js` | what replaces the server on github.io. Add `?alone` to the address to try it locally |
| `js/live.js`, `js/follow.js`, `js/ears.js` | live mode: the screen and keys, finding the place, the microphone |
| `js/render.js`, `js/worker.js`, `js/mp4.js` | making the video file, on several cores at once |
| `js/studio.js` | the page |
| `server.py` | yt-dlp, lyric lookup, captions, saving renders |

The original typing canvas is still there at `/canvas.html`.

The typing canvas was inspired by [Word-to-Visual Canvas](https://defne.io/word2visual) by
defne.io. The code here was written from scratch.
