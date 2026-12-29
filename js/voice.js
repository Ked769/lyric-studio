// Finds where the singing actually happens, so words can land on it.
//
// No AI here, just things that are true of most songs:
//   - the voice sits in the middle of the stereo picture, a lot of the band doesn't
//   - the band repeats itself, the singer mostly doesn't
//   - a new syllable makes the voice jump up and STAY up. Drums jump and vanish
//   - words come in order, and "the" is quicker to sing than "beautiful"
import { fft, hann } from './fft.js';
import { clamp } from './paint.js';

const RATE = 100;   // looks per second
const SIZE = 1024;
const BANDS = 32;

/** One pass over the song. Gives back two curves: how "syllable-like" each moment is, and how loud the voice is. */
export async function hearVoice(buffer, onProgress = () => {}) {
  const { sampleRate, length, duration } = buffer;
  const L = buffer.getChannelData(0), R = buffer.getChannelData(buffer.numberOfChannels > 1 ? 1 : 0);
  const frames = Math.ceil(duration * RATE) + 1, window = hann(SIZE);
  const re = new Float32Array(SIZE), im = new Float32Array(SIZE);
  const map = new Float32Array(frames * BANDS);
  const edges = Array.from({ length: BANDS + 1 }, (_, i) => Math.round(180 * (5200 / 180) ** (i / BANDS) * SIZE / sampleRate));

  for (let f = 0; f < frames; f++) {
    const at = Math.round(f / RATE * sampleRate) - SIZE / 2;
    for (let i = 0; i < SIZE; i++) {
      const s = at + i, ok = s >= 0 && s < length;
      // left goes in the real half, right in the imaginary: two spectra for the price of one
      re[i] = ok ? L[s] * window[i] : 0;
      im[i] = ok ? R[s] * window[i] : 0;
    }
    fft(re, im);
    for (let b = 0; b < BANDS; b++) {
      const lo = edges[b], hi = Math.max(lo + 1, edges[b + 1]);
      let sum = 0;
      for (let k = lo; k < hi; k++) {
        const m = SIZE - k;
        const lr = (re[k] + re[m]) / 2, li = (im[k] - im[m]) / 2, rr = (im[k] + im[m]) / 2, ri = (re[m] - re[k]) / 2;
        const el = lr * lr + li * li, er = rr * rr + ri * ri;
        const same = Math.max(0, 2 * (lr * rr + li * ri) / (el + er + 1e-9)); // 1 = dead centre
        sum += Math.sqrt(el + er) * same * same;
      }
      map[f * BANDS + b] = Math.log1p(sum / (hi - lo) * 6);
    }
    if (f % 1500 === 0) { onProgress(f / frames); await new Promise(r => setTimeout(r)); }
  }

  onProgress(.6);
  const alone = await withoutTheBand(map, frames);
  onProgress(.95);
  const a = onsets(map, frames), v = onsets(alone, frames), strength = new Float32Array(frames);
  // The untouched mix is better at "when", the cleaned one at "is it the singer". Use both.
  for (let f = 0; f < frames; f++) strength[f] = (a[f] + v[f]) * .6;
  return { strength, sung: singing(map, alone, frames), frames, duration };
}

/**
 * For every moment, find the few other moments in the song that sound most like it and take
 * their middle value. That's the band. Whatever sticks out above it is probably the singer.
 * (It's a known trick, look up REPET-SIM.)
 */
async function withoutTheBand(map, frames) {
  const D = Math.max(10, Math.ceil(frames / 2400)), C = Math.floor(frames / D), out = map.slice();
  if (C < 60) return out; // nothing to compare with in a short clip
  const print = new Float32Array(C * BANDS);
  for (let c = 0; c < C; c++) {
    let size = 0;
    for (let b = 0; b < BANDS; b++) {
      let sum = 0;
      for (let i = 0; i < D; i++) sum += map[(c * D + i) * BANDS + b];
      print[c * BANDS + b] = sum; size += sum * sum;
    }
    size = Math.sqrt(size) || 1;
    for (let b = 0; b < BANDS; b++) print[c * BANDS + b] /= size;
  }
  const alike = new Float32Array(C * C);
  for (let a = 0; a < C; a++) {
    for (let d = a; d < C; d++) {
      let sum = 0;
      for (let b = 0; b < BANDS; b++) sum += print[a * BANDS + b] * print[d * BANDS + b];
      alike[a * C + d] = alike[d * C + a] = sum;
    }
    if (a % 200 === 0) await new Promise(r => setTimeout(r));
  }
  const score = new Float32Array(C), row = new Float32Array(7);
  for (let c = 0; c < C; c++) {
    score.fill(0); // compare a stretch of time, not a single instant
    for (let o = -3; o <= 3; o++) if (c + o >= 0 && c + o < C)
      for (let d = Math.max(0, -o); d < Math.min(C, C - o); d++) score[d] += alike[(c + o) * C + d + o];
    const twins = [];
    while (twins.length < 7) {
      let who = -1, top = -1;
      for (let d = 0; d < C; d++) if (score[d] > top && Math.abs(d - c) > 12) { top = score[d]; who = d; }
      if (who < 0) break;
      for (let d = Math.max(0, who - 7); d <= Math.min(C - 1, who + 7); d++) score[d] = -2;
      // the match is only good to a tenth of a second, so nudge it until it fits properly
      let shift = 0, least = Infinity;
      for (let s = -6; s <= 6; s++) {
        let off = 0;
        for (let i = -8; i < 18; i += 2) {
          const f = clamp(c * D + i, 0, frames - 1) * BANDS, g = clamp(who * D + i + s, 0, frames - 1) * BANDS;
          for (let b = 0; b < BANDS; b += 2) off += Math.abs(map[f + b] - map[g + b]);
        }
        if (off < least) { least = off; shift = s; }
      }
      twins.push(who * D + shift);
    }
    if (twins.length === 7) for (let i = 0; i < D; i++) for (let b = 0; b < BANDS; b++) {
      for (let n = 0; n < 7; n++) row[n] = map[clamp(twins[n] + i, 0, frames - 1) * BANDS + b];
      row.sort();
      const at = (c * D + i) * BANDS + b;
      out[at] = Math.max(0, map[at] - row[3]);
    }
    if (c % 150 === 0) await new Promise(r => setTimeout(r));
  }
  return out;
}

/**
 * A running total of "is somebody singing", going up through sung parts and down through gaps.
 * Subtract two points of it and you know how sung the stretch between them is.
 */
function singing(map, alone, frames) {
  const level = new Float32Array(frames), smooth = new Float32Array(frames), total = new Float32Array(frames + 1);
  for (let f = 0; f < frames; f++) for (let b = 4; b < 27; b++) level[f] += alone[f * BANDS + b] + map[f * BANDS + b] * .5;
  let sum = 0;
  for (let f = -8; f < frames; f++) {
    if (f + 8 < frames) sum += level[f + 8];
    if (f - 9 >= 0) sum -= level[f - 9];
    if (f >= 0) smooth[f] = sum;
  }
  const sorted = Float32Array.from(smooth).sort(), at = p => sorted[Math.floor(p * (frames - 1))];
  const middle = at(.45), spread = Math.max(1e-6, at(.8) - at(.15));
  for (let f = 0; f < frames; f++) total[f + 1] = total[f] + clamp((smooth[f] - middle) / spread * 2, -1, 1) / RATE;
  return total;
}

/** How much each moment sounds like a syllable starting, compared with the few seconds around it. */
function onsets(map, frames) {
  const onset = new Float32Array(frames), strength = new Float32Array(frames), reach = RATE * 2;
  const at = (f, b) => map[(f < 0 ? 0 : f >= frames ? frames - 1 : f) * BANDS + b];
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    for (let b = 0; b < BANDS; b++) {
      const after = (at(f + 1, b) + at(f + 3, b) + at(f + 5, b) + at(f + 7, b) + at(f + 9, b)) / 5;
      sum += Math.max(0, after - (at(f - 1, b) + at(f - 3, b) + at(f - 5, b)) / 3);
    }
    onset[f] = sum;
  }
  // Judged against its own surroundings, because a quiet verse has syllables too
  let sum = 0, squares = 0, n = 0;
  for (let f = -reach; f < frames; f++) {
    const add = f + reach, drop = f - reach - 1;
    if (add < frames) { sum += onset[add]; squares += onset[add] ** 2; n++; }
    if (drop >= 0) { sum -= onset[drop]; squares -= onset[drop] ** 2; n--; }
    if (f >= 0) {
      const mean = sum / n, spread = Math.sqrt(Math.max(1e-9, squares / n - mean * mean));
      strength[f] = clamp((onset[f] - mean) / spread, -1, 4);
    }
  }
  return strength;
}

/** How many syllables, near enough. */
export function syllables(word) {
  const w = word.toLowerCase().normalize('NFD').replace(/[^\p{L}]/gu, '');
  if (!/^[a-z]*$/.test(w)) return Math.max(1, Math.round([...w].length / 2)); // not our alphabet, so guess by length
  const groups = w.replace(/(?:[^laeiouy]es|[^dt]ed|[^l]e)$/, m => m.length > 1 ? m[0] : '').match(/[aeiouy]+/g);
  return Math.max(1, groups?.length || 1);
}

/**
 * Lyrics files are often early or late by the same amount all the way through.
 * Slide them all together and see where the lines hit the singing best.
 */
export function findOffset(voice, times) {
  if (times.length < 4) return 0;
  const { strength, frames } = voice;
  const score = shift => {
    let sum = 0;
    for (const t of times) {
      const f = Math.round((t + shift) * RATE);
      if (f < 3 || f > frames - 4) continue;
      sum += Math.max(strength[f - 2], strength[f - 1], strength[f], strength[f + 1], strength[f + 2]);
    }
    return sum / times.length;
  };
  let best = 0, top = score(0) + .4; // a wrong guess here ruins every line, so it has to be a lot better
  for (let s = -40; s <= 40; s++) {
    const value = score(s / 100) - Math.abs(s) / 100 * .5;
    if (value > top) { top = value; best = s / 100; }
  }
  return best;
}

const QUICK = new Set('a an the to of in on at and or but if is it it\'s i i\'m me my you your we he she be so as for from with that this was are not do can when just all by'.split(' '));

/**
 * How long a word tends to be sung, compared with other words. The numbers were fitted to a
 * couple of thousand hand-timed words from LRCLIB.
 */
export function weightOf(word) {
  const w = word.toLowerCase(), letters = w.replace(/[^\p{L}']/gu, '');
  return .87 + .38 * (syllables(w) - 1) + .032 * Math.min(10, letters.length)
    - (QUICK.has(letters) ? .31 : 0) + (/[,.!?;]$/.test(w) ? .5 : 0);
}
export const USUAL = .465; // seconds for a word of weight 1, in a middling song

/** This singer's pace, going by the lines that follow each other closely. */
export function paceOf(lines) {
  const paces = lines.filter(l => l.words.length > 2 && l.gap < 7)
    .map(l => l.gap * .72 / l.words.slice(0, -1).reduce((sum, w) => sum + weightOf(w), 0)).sort((a, b) => a - b);
  return paces.length < 4 ? USUAL : clamp(paces[Math.floor(paces.length * .4)], .2, .8);
}

const plain = w => w.toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '');

/** 0..1, how much two words look alike. "gonna" and "going" are close enough to count. */
function likeness(a, b) {
  if (a === b) return 1;
  if (!a || !b || a[0] !== b[0] && a.at(-1) !== b.at(-1)) return 0;
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let corner = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const up = row[j];
      row[j] = Math.min(up + 1, row[j - 1] + 1, corner + (a[i - 1] === b[j - 1] ? 0 : 1));
      corner = up;
    }
  }
  return 1 - row[b.length] / Math.max(a.length, b.length);
}

/**
 * YouTube's automatic captions mishear plenty of words, but they do know WHEN each one was.
 * We already have the right words, so line the two up and keep the times of the ones that match.
 *
 * lines: [{ words, start, limit }], heard: [[seconds, word, isFirstOfCaption]]
 * Gives back a list per line with a time, or null, for every word.
 */
export function matchHeard(lines, heard) {
  const mine = lines.flatMap((l, line) => l.words.map((w, i) => ({ line, i, text: plain(w), start: l.start, limit: l.limit })));
  const theirs = heard.map(([time, word, vague]) => ({ time, text: plain(word), vague })).filter(h => h.text);
  const n = mine.length, m = theirs.length, wide = m + 1;
  const best = new Float32Array((n + 1) * wide), step = new Uint8Array((n + 1) * wide);
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
    const a = mine[i - 1], b = theirs[j - 1];
    let top = best[(i - 1) * wide + j], how = 1;
    if (best[i * wide + j - 1] > top) { top = best[i * wide + j - 1]; how = 2; }
    // has to be roughly inside its own line, choruses would get mixed up otherwise
    if (b.time > a.start - 1 && b.time < a.limit + .6) {
      const alike = likeness(a.text, b.text);
      if (alike > .55) {
        const value = best[(i - 1) * wide + j - 1] + alike * (a.text.length < 3 ? .6 : 1);
        if (value > top) { top = value; how = 3; }
      }
    }
    best[i * wide + j] = top; step[i * wide + j] = how;
  }
  const out = lines.map(l => l.words.map(() => null));
  for (let i = n, j = m; i > 0 && j > 0;) {
    const how = step[i * wide + j];
    // the first word of a caption gets the caption's own start, which is often way too early
    if (how === 3) { i--; j--; if (!theirs[j].vague) out[mine[i].line][mine[i].i] = theirs[j].time; }
    else if (how === 1) i--; else j--;
  }
  return out;
}

/**
 * Is the lyrics sheet for a different cut of the song? Every word that's in both lists votes for
 * how far apart they are. If plenty agree on something that isn't zero, that's the answer.
 */
export function introShift(lines, heard) {
  const votes = new Map(), theirs = new Map();
  for (const [time, word] of heard) { const w = plain(word); if (w.length > 3) theirs.set(w, [...(theirs.get(w) || []), time]); }
  let cast = 0;
  for (const l of lines) for (const w of l.words) for (const time of theirs.get(plain(w)) || []) {
    const bin = Math.round((time - l.time) / 2);
    if (Math.abs(bin) > 60) continue;
    cast++;
    for (const b of [bin - 1, bin, bin + 1]) votes.set(b, (votes.get(b) || 0) + (b === bin ? 1 : .5));
  }
  const [best, top] = [...votes].sort((a, b) => b[1] - a[1])[0] || [0, 0];
  if (Math.abs(best) < 2 || top < 8 || top < (votes.get(0) || 0) * 1.8) return 0;
  // the bins are coarse, so finish the job with the first words of lines
  const firsts = lines.flatMap(l => (theirs.get(plain(l.words.find(w => plain(w).length > 3) || '')) || []).map(t => t - l.time).filter(d => Math.abs(d - best * 2) < 3)).sort((a, b) => a - b);
  return firsts.length > 3 ? firsts[Math.floor(firsts.length * .3)] : best * 2;
}

/** Captions run a steady tenth of a second early or late, depending on the video. Find out how much. */
export function captionLag(voice, times) {
  if (times.length < 15) return 0;
  let lag = 0, top = -Infinity;
  for (let d = -24; d <= 24; d++) {
    let sum = 0;
    for (const t of times) {
      const f = Math.round(t * RATE) + d;
      let peak = -1;
      for (let q = -2; q <= 2; q++) peak = Math.max(peak, voice.strength[f + q] || 0);
      sum += peak;
    }
    const value = sum / times.length - Math.abs(d) * .004;
    if (value > top) { top = value; lag = d / RATE; }
  }
  return lag;
}

/**
 * Place the words of one line. Weighs up every sensible set of start times (cheaply, with
 * dynamic programming) and keeps the one that lands on syllables without making any
 * word weirdly short or long.
 */
export function alignWords(voice, words, from, limit, pace = USUAL, { heard = [], trust = .4, stiff = 3, loose = .13, cover = 3, hold = 1 } = {}) {
  const { strength, sung, frames } = voice, n = words.length;
  const begin = Math.max(1, Math.round((from - .3) * RATE)), end = Math.min(frames - 2, Math.round((limit - .08) * RATE));
  if (end - begin < n * 7) return null;

  // Peaks are where words want to be. The coarse grid is there so they always have a way out.
  const spots = [];
  for (let f = begin; f <= end; f++) {
    const peak = strength[f] >= strength[f - 1] && strength[f] > strength[f + 1] && strength[f] > .2;
    if (peak || (f - begin) % 5 === 0) spots.push(f);
  }
  // Anchored words lean hard towards their time, but a clearly wrong one can still be overruled.
  const lean = (i, f) => heard[i] == null ? 0 : -hold * Math.min(14, ((f / RATE - heard[i]) / .09) ** 2);
  const N = spots.length, weights = words.map(weightOf), room = limit - from;
  const before = weights.slice(0, -1).reduce((a, b) => a + b, 0) || 1;
  const natural = Math.min(pace, room * .86 / before);
  let winner = null;

  for (const speed of [.62, .75, .88, 1, 1.15, 1.35]) {
    const unit = natural * speed;
    if (unit * before > room * .97) continue;
    const score = weights.map(() => new Float32Array(N).fill(-1e9)), back = weights.map(() => new Int16Array(N));
    for (let j = 0; j < N; j++) {
      const off = (spots[j] / RATE - from) / loose;
      score[0][j] = lean(0, spots[j]) + trust * strength[spots[j]] - off * off * .8 - cover * sung[spots[j]];
    }
    for (let i = 1; i < n; i++) {
      const want = weights[i - 1] * unit;
      for (let j = 1; j < N; j++) {
        let best = -1e9, who = 0;
        for (let k = j - 1; k >= 0; k--) {
          const gap = (spots[j] - spots[k]) / RATE;
          if (gap < .07) continue;
          if (gap > want * 4 + .3) break;
          const off = Math.log(gap / want);
          // a hole in the middle of a line should be a hole in the singing as well
          const hole = gap > want * 1.6 ? sung[spots[j]] - sung[Math.round(spots[k] + want * 1.6 * RATE)] : 0;
          const value = score[i - 1][k] - stiff * off * off - cover * hole;
          if (value > best) { best = value; who = k; }
        }
        score[i][j] = best + trust * strength[spots[j]] + lean(i, spots[j]);
        back[i][j] = who;
      }
    }
    const rush = Math.log(speed) ** 2 * n * stiff * .5; // changing pace is fine, but it isn't free
    let at = 0, top = -1e9;
    for (let j = 0; j < N; j++) {
      const short = Math.max(0, weights[n - 1] * unit * .6 - (limit - spots[j] / RATE)); // last word needs room too
      const stop = Math.min(frames, Math.round(spots[j] + weights[n - 1] * unit * 1.3 * RATE), Math.round(limit * RATE));
      const value = score[n - 1][j] - short * 12 - rush + cover * sung[stop];
      if (value > top) { top = value; at = j; }
    }
    if (top < -1e6 || (winner && top <= winner.top)) continue;
    const starts = new Array(n);
    for (let i = n - 1; i >= 0; i--) { starts[i] = spots[at] / RATE; at = back[i][at]; }
    winner = { top, starts, tail: Math.min(limit, starts[n - 1] + weights[n - 1] * unit * 1.5) };
  }
  return winner;
}
