# Live following: where this stands

Goal: follow a band through skipped parts, repeats and tempo changes, relying on the singing
more than on the studio recording's timing.

Test material (in songs/test, not in git): nine concerts of one song, lined up offline, and a
concert cut up on purpose: a skip, a repeat at .85 speed, then a faster part at 1.2.

## Found so far

- Music only, settings before this: right place 62% of the time on the cut-up one, and
  9 / 14 / 25 seconds to recover after the three cuts.
- Letting it jump to line starts (1e-3), tempo .65 to 1.5, trusting the sound more (2.6 instead
  of 1.8): 74%, and 5 / 8 / 20 seconds. Uncut concerts got slightly better too (75 to 78%, 73 to 75%).
- Finding the sung words in any order, from the full band mix: right line only 20% of the time
  (guessing is 2%). When it's sure it's right about 60%. Adding it to the music barely helped.

## Then

- Same word finder on an isolated voice (90% voice, 10% band, like a stage mic): when it's sure,
  it's in the right place about 90% of the time, against about 60% from the full mix. It's only
  sure a quarter of the time. So: ignore it when unsure, believe it when sure.

- Why it takes so long after some cuts: the verses share the same chords, so the music at the
  wrong verse matches almost as well (1.01 against 1.05). Only the singing can tell.
- Much better than spelling out words: compare the speech sounds the live singer makes with the
  speech sounds in the studio vocal (letters.npz from align.py, "nothing" removed, softened).
  Starting from scratch with the last 4 seconds, it finds the right place 66% of the time on the
  mic and 54% from the full mix. Spelled-out words: 29% and 20%.
- The scripts here (prep, cut, hear, words, join, mic, phon) expect recordings in songs/test.
- Fused into the follower (fuse.py), voice weight 1: cuts recover in 2.7 / 12 / 2.2 s on the mic
  (music alone 4.8 / 8.1 / 19.7), 80% within half a second. Uncut concerts: 80% and 80%.
  Heavier weights are worse. Next: gentler weights, unseen concerts, then into js/follow.js
  with a server call that returns speech sounds for the last 4 seconds.

- In live mode now: /api/speech and /api/hear on the server, hearVoice() in js/follow.js.
  In real time on a cut-up concert with a stand-in for a vocal mic: words .08 s off when it's in
  the right place, each voice check .3 s, no backlog.
- When to jump (rules.py): 95% sure for .3 s beats 90% for 1.5 s on every cut.
- Don't run it while words are being placed, it starves and runs seconds behind.
- Still slow after a jump into a part played much faster (about 14 s).
- Unseen concert, cut up, full band mix: right place 36% before, 54% with music alone, 57% with
  the singing too. Recovers in 2 / 23 / 17 s. So repeats of similar verses are still the weak spot.
- The page only got 33% there: it began 2.5 s out and never fixed it. Small gaps now get
  corrected at 60% sure.
- That wasn't why. Even started exactly right, it got pulled to another verse within 3 seconds.
  Now a key press is trusted: no jumping at first, slowly allowed over 15 seconds.
- The page on the unseen, cut-up concert, in real time, full band mix, no vocal mic:
  within 2 s half the time, and the three cuts take 66 / 33 / 23 s. On the practice concert with
  a stand-in for a vocal mic: 73% right, 6 / 11 / 15 s (before the last three changes).

## Next

- Run the practice concert again with the current rules, and an unseen one with the stand-in mic.
- The page does worse than fuse.py on the same concert (35-50% against 57%). Find out why.
- Verses with the same chords and tune are the hard part. A real vocal mic should help most.
