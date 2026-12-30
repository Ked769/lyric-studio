# Lyric Studio

*Items marked (assumed) are not confirmed yet.*

## Problem

Small artists need a video for every song they release, because YouTube and Reels are video-first. A custom lyric video means paying an editor or spending hours timing words by hand.

Tools such as CapCut and Canva can already make lyric videos. The gap is narrower: their captions often mishear singing, and their templates look the same for every song.

**Our bet:** paste a song and get a video that is in time with the voice and looks designed for that song.

## Users

- **Main:** student musicians and college bands releasing their own songs, starting at BITS Pilani (assumed). They own their music, so they can post the result.
- **Later:** campus clubs and fans making edits.

## Solution (MVP)

One web page that runs on a laptop:

1. Open an audio file or paste a link.
2. Find the lyrics online or paste them in.
3. Each word is placed on the voice automatically.
4. The song gets its own lettering, colours and visuals. Shuffle for another look.
5. Movement follows one frequency range, such as the bass.
6. Export an MP4 in wide, tall or square.

**Already working:** all six steps, with 178 letterings and 53 breakdown visuals.

**Also built:** a section editor, the original video as a background, smaller files, and a chat box where Claude makes the changes you ask for.

**Still to build:** easy setup, a way to fix single words, and Claude planning the first look of a song.

## Out of scope

- Accounts, cloud hosting and a phone app
- Payments (the word aligner's licence is non-commercial)
- AI-generated images or video
- A full video editor (sections can be changed one by one, but there are no layers or free cutting)
- Clearing rights to other people's songs

## How it works

- **Page:** plain JavaScript. Canvas draws every frame and the browser encodes the video.
- **Local server:** Python, with yt-dlp for links and LRCLIB for lyrics.
- **Timing:** two small AI models on the laptop. One isolates the singer, the other finds each word. Audio is not uploaded.
- **Claude today:** a chat box in the studio. You ask for a change and Claude answers with a list of the studio's own controls to move. The page checks each one, and every answer can be undone. Claude writes no code.
- **Claude in the MVP:** reads the lyrics once and returns a short plan with the mood, key words and a visual idea for each section. Today a fixed English word list does this, so it misses metaphors and other languages. If Claude is unavailable, the word list takes over.
- **Data:** lyrics, audio and results stay on the laptop. Only the title, artist, lyrics, settings and chat messages go to Claude.

## Milestones (week by week)

Plan: one person, 8 hours a week, 8 weeks (64 hours in total).

1. Interview 5 student musicians. Watch how they make videos now.
2. Make setup one step. Test it on 2 other laptops.
3. Add single-word timing fixes.
4. Add Claude as art director, with the word list as backup.
5. Compare Claude's choices with the word list on 10 songs.
6. Test with 5 musicians using their own songs. No help given.
7. Fix the top 3 problems. Remove unsafe flashing.
8. Demo day: 3 published videos and a short write-up.

If week 1 shows that nobody needs this, change the user before building more.

## Success metrics

- 4 of 5 testers export a video without help.
- Time from song to finished video is under 10 minutes.
- On 10 test songs, 90% of words are within 0.15 seconds of a hand-timed reference.
- At least 3 testers publish their video.
- In a blind comparison, testers prefer Claude's look to the word list's in 6 of 10 songs.
- No video flashes more than 3 times in any second.

## Risks and open questions

- **Already solved?** Existing tools may be good enough. Week 1 must test this.
- **Timing:** on one hard test song, two separate checks agreed on only about two thirds of the words. We need hand-timed songs to know the real accuracy.
- **Copyright:** downloading from YouTube can break its terms, and other people's songs can be claimed. Lead with "open your own audio file".
- **Licence:** charging money means replacing the word aligner.
- **Setup:** the models take about 700 MB, and the first run on a song takes 2 to 3 minutes. Many people will give up there.
- **Safety:** some visuals flash too fast today.
- **Scope:** more fonts and effects are fun to add but do not prove the idea. Freeze them until week 7.
- **Open:** Who pays for Claude usage?
