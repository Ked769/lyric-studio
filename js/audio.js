// Listens to the whole song once, up front, and answers "what's happening at time t?".
// Rendering doesn't run in real time, so a live AnalyserNode would be no use here.
import { fft } from './fft.js';
import { clamp } from './paint.js';

const RATE = 30;      // measurements per second
const SIZE = 2048;    // fft window
export const BANDS = 48;

// Scale so the loud parts sit near 1, whatever the mastering was like.
function normalise(track) {
  const top = Float32Array.from(track).sort()[Math.floor(track.length * .95)] || 1;
  return track.map(v => Math.min(1.2, v / top));
}

export async function listen(buffer, onProgress = () => {}) {
  const { sampleRate, length, duration } = buffer;
  const left = buffer.getChannelData(0), right = buffer.getChannelData(buffer.numberOfChannels > 1 ? 1 : 0);
  const frames = Math.ceil(duration * RATE) + 1;
  const spectrum = new Float32Array(frames * BANDS);
  const re = new Float32Array(SIZE), im = new Float32Array(SIZE);
  const notes = new Float64Array(12), hz = k => k * sampleRate / SIZE;
  let grit = 0, loudSum = 0, power = 0;
  for (let i = 0; i < length; i += 16) power += left[i] ** 2;

  // band edges spaced like an ear hears them, 40 Hz up to 12 kHz
  const edge = i => Math.max(1, Math.round(40 * 300 ** (i / BANDS) * SIZE / sampleRate));

  for (let f = 0; f < frames; f++) {
    const at = Math.round(f / RATE * sampleRate) - SIZE / 2;
    for (let i = 0; i < SIZE; i++) {
      const s = at + i;
      const v = s >= 0 && s < length ? (left[s] + right[s]) / 2 : 0;
      re[i] = v * (.5 - .5 * Math.cos(2 * Math.PI * i / SIZE));
      im[i] = 0;
    }
    fft(re, im);
    for (let b = 0; b < BANDS; b++) {
      const lo = edge(b), hi = Math.max(lo + 1, edge(b + 1));
      let sum = 0;
      for (let i = lo; i < hi; i++) sum += Math.hypot(re[i], im[i]);
      spectrum[f * BANDS + b] = Math.sqrt(sum / (hi - lo));
    }
    // For the mood: which notes get played overall, and how much the sound is hiss rather than
    // notes. Distorted guitars and screaming fill in every gap between the notes.
    let logs = 0, plain = 0, n = 0;
    for (let k = Math.ceil(200 / hz(1)); hz(k) < 5000; k++) {
      const v = Math.hypot(re[k], im[k]);
      if (hz(k) < 2000) notes[((Math.round(12 * Math.log2(hz(k) / 440)) % 12) + 12) % 12] += Math.sqrt(v);
      if (hz(k) > 800) { logs += Math.log(v + 1e-7); plain += v; n++; }
    }
    grit += plain * Math.exp(logs / n) / (plain / n + 1e-7); loudSum += plain;
    if (f % 600 === 0) { onProgress(f / frames); await new Promise(r => setTimeout(r)); }
  }

  const average = (from, to) => normalise(Float32Array.from({ length: frames }, (_, f) => {
    let sum = 0;
    for (let b = from; b < to; b++) sum += spectrum[f * BANDS + b];
    return sum / (to - from);
  }));
  const bass = average(0, 11), mid = average(11, 32), high = average(32, BANDS), level = average(0, BANDS);

  // even the bands out, otherwise treble never shows up in the visuals
  for (let b = 0; b < BANDS; b++) {
    const track = normalise(Float32Array.from({ length: frames }, (_, f) => spectrum[f * BANDS + b]));
    for (let f = 0; f < frames; f++) spectrum[f * BANDS + b] = track[f];
  }

  // A beat is wherever the low end (and a bit of everything else) jumps up
  // clearly more than it has been doing around that moment.
  const jump = Float32Array.from({ length: frames }, (_, f) => !f ? 0 :
    Math.max(0, bass[f] - bass[f - 1]) + .4 * Math.max(0, level[f] - level[f - 1]));
  const beats = [];
  for (let f = 1; f < frames - 1; f++) {
    let sum = 0, n = 0;
    for (let i = Math.max(0, f - RATE); i < Math.min(frames, f + RATE); i++) { sum += jump[i]; n++; }
    const isPeak = jump[f] >= jump[f - 1] && jump[f] > jump[f + 1];
    if (isPeak && jump[f] > .08 + sum / n * 1.7 && f / RATE - (beats.at(-1) ?? -1) > .24) beats.push(f / RATE);
  }

  // Same idea per instrument, more or less: kicks live at the bottom, snares crack in
  // the upper middle, hi-hats are all the way up.
  const hits = (from, to, need, apart) => {
    const jumps = new Float32Array(frames), found = [];
    for (let f = 1; f < frames; f++) for (let b = from; b < to; b++) jumps[f] += Math.max(0, spectrum[f * BANDS + b] - spectrum[(f - 1) * BANDS + b]) / (to - from);
    let sum = 0;
    for (let f = 1; f < frames - 1; f++) {
      sum += (jumps[Math.min(frames - 1, f + RATE)] || 0) - (jumps[f - RATE] || 0);
      if (jumps[f] >= jumps[f - 1] && jumps[f] > jumps[f + 1] && jumps[f] > .06 + sum / (RATE * 2) * need && f / RATE - (found.at(-1) ?? -1) > apart) found.push(f / RATE);
    }
    return found;
  };
  const kicks = hits(0, 9, 1.8, .2), snares = hits(24, 38, 2, .2), hats = hits(40, BANDS, 1.6, .09);

  // Where the tune is sitting, 0 low to 1 high. Loudest part of the middle, smoothed a bit.
  const tune = new Float32Array(frames), drive = new Float32Array(frames);
  let where = .5, push = 0;
  for (let f = 0; f < frames; f++) {
    let sum = 0, weight = 0;
    for (let b = 13; b < 36; b++) { const v = spectrum[f * BANDS + b] ** 3; sum += v * (b - 13) / 22; weight += v; }
    if (weight > .05) where += (sum / weight - where) * .22;
    push += (level[f] - push) * .025; // slow, so it follows verses and choruses, not beats
    tune[f] = where; drive[f] = push;
  }
  const range = Float32Array.from(tune).sort(), low = range[Math.floor(frames * .05)], high5 = range[Math.floor(frames * .95)];
  for (let f = 0; f < frames; f++) tune[f] = clamp((tune[f] - low) / (high5 - low || 1));
  const hardest = Float32Array.from(drive).sort()[Math.floor(frames * .97)] || 1;
  for (let f = 0; f < frames; f++) drive[f] = clamp(drive[f] / hardest);

  // Scenes run on "flow" instead of the clock: it moves faster when the song is loud.
  const flowed = new Float32Array(frames);
  for (let f = 1; f < frames; f++) flowed[f] = flowed[f - 1] + (.5 + level[f] * .9) / RATE;

  // What the visuals see is more like the needle of an old meter: jumps up at once, falls
  // back slowly. The raw numbers flicker thirty times a second, and so did everything on screen.
  const needle = spectrum.slice();
  for (let f = 1; f < frames; f++) for (let b = 0; b < BANDS; b++) {
    const i = f * BANDS + b;
    needle[i] = Math.max(spectrum[i], needle[i - BANDS] * .9);
  }

  // Tempo: which spacing between beats comes up most, give or take double and half
  const votes = new Map();
  for (let i = 1; i < beats.length; i++) for (const k of [1, 2]) {
    let gap = (beats[i] - (beats[i - k] ?? -9)) / k;
    if (gap > 2) continue;
    while (gap < .36) gap *= 2;
    while (gap > .8) gap /= 2;
    const bpm = Math.round(60 / gap);
    for (let d = -2; d <= 2; d++) votes.set(bpm + d, (votes.get(bpm + d) || 0) + 3 - Math.abs(d));
  }
  const bpm = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] || 0;

  // Major or minor? Compare the notes with how often each one turns up in either (Krumhansl's
  // numbers). Above 0 is minor.
  const major = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], minor = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  const alike = (shape, turn) => {
    const mean = a => a.reduce((x, y) => x + y, 0) / 12, ms = mean(shape), mn = mean(notes);
    let ab = 0, aa = 0, bb = 0;
    for (let i = 0; i < 12; i++) { const a = shape[i] - ms, b = notes[(i + turn) % 12] - mn; ab += a * b; aa += a * a; bb += b * b; }
    return ab / Math.sqrt(aa * bb || 1);
  };
  const best = shape => Math.max(...Array.from({ length: 12 }, (_, i) => alike(shape, i)));

  return createAudio({
    minor: best(minor) - best(major), grit: grit / (loudSum || 1), loud: Math.sqrt(power / Math.max(1, length / 16)),
    duration, frames, bpm, beats, kicks, snares, hats, bass, mid, high, level, tune, drive, flowed, spectrum, needle,
    brightness: average(30, BANDS).reduce((a, b) => a + b, 0) / frames, punch: kicks.length / duration, fizz: hats.length / duration,
  });
}

/** Everything listen() found out, ready to be asked about. The data is plain numbers, so it can be sent to a worker. */
export function createAudio(data) {
  const { duration, frames, bpm, beats, kicks, snares, hats, bass, mid, high, level, tune, drive, flowed, spectrum, needle, brightness, punch, fizz, forces, minor = 0, grit = 0, loud = .2, rate = RATE } = data;

  const read = (track, t) => {
    const x = clamp(t * rate, 0, frames - 1), i = Math.floor(x), j = Math.min(frames - 1, i + 1);
    return track[i] + (track[j] - track[i]) * (x - i);
  };
  const countOf = list => t => {
    let lo = 0, hi = list.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (list[m] <= t) lo = m + 1; else hi = m; }
    return lo; // how many have already happened
  };
  const beatIndex = countOf(beats);
  /** 1 right on a hit, then gone at the given speed */
  const thump = (list, speed, force) => { const count = countOf(list); return t => { const n = count(t); return n ? Math.exp(-(t - list[n - 1]) * speed) * (force ? .45 + force[n - 1] * .55 : 1) : 0; }; };

  /** How different the next two seconds sound from the last two. Peaks are where a song changes. */
  const change = t => {
    let sum = 0;
    const f = Math.round(t * rate);
    for (let b = 0; b < BANDS; b += 2) {
      let a = 0, z = 0;
      for (let k = 1; k < rate * 2; k += 4) { a += spectrum[clamp(f - k, 0, frames - 1) * BANDS + b]; z += spectrum[clamp(f + k, 0, frames - 1) * BANDS + b]; }
      sum += Math.abs(z - a);
    }
    return sum;
  };

  return {
    data, duration, beats, beatIndex, bpm, change, brightness, punch, fizz, minor, grit, loud,
    kick: thump(kicks, 7, forces), snare: thump(snares, 9), hat: thump(hats, 14), snareCount: countOf(snares),
    tune: t => read(tune, t), drive: t => read(drive, t),
    bass: t => read(bass, t), mid: t => read(mid, t), high: t => read(high, t),
    level: t => read(level, t), flow: t => read(flowed, t),
    band(t, b) {
      const x = clamp(t * rate, 0, frames - 1), f = Math.floor(x), i = f * BANDS + clamp(b, 0, BANDS - 1);
      return needle[i] + (needle[Math.min(frames - 1, f + 1) * BANDS + i % BANDS] - needle[i]) * (x - f);
    },
    /** 1 right on a beat, fading to 0 before the next */
    pulse(t) { const n = beatIndex(t); return n ? Math.exp(-(t - beats[n - 1]) * 6) : 0; },
    /** seconds since each of the last few beats, newest first */
    recentBeats(t, count = 4) { const n = beatIndex(t); return beats.slice(Math.max(0, n - count), n).reverse().map(b => t - b); },
  };
}
