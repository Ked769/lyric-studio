// Listens to one slice of the sound and ignores the rest.
//
// audio.js hears everything at once, which is right for working out what kind of song it is.
// But when guitars, voice and drums all push the picture around, it looks like it's reacting
// to nothing in particular. So everything that MOVES in the video follows this instead.
import { BANDS, createAudio } from './audio.js';
import { fft, hann } from './fft.js';
import { clamp } from './paint.js';

export const RANGES = {
  bass: ['bass and kick', 30, 140],
  snare: ['snare and toms', 150, 900],
  voice: ['voice', 250, 3500],
  melody: ['guitar and melody', 500, 5000],
  treble: ['cymbals', 6000, 14000],
  all: ['everything', 30, 14000],
};
const RATE = 60;   // measurements a second
const FINE = 400;  // for finding hits, where a sixtieth of a second is too blunt

const sortedAt = (list, p) => Float32Array.from(list).sort()[Math.floor((list.length - 1) * p)];

/** The song with everything outside low..high taken out. Mono. */
async function filtered(buffer, low, high) {
  const ctx = new OfflineAudioContext(1, buffer.length, buffer.sampleRate);
  let node = new AudioBufferSourceNode(ctx, { buffer });
  const source = node;
  // two of each, because one filter alone lets a lot of the neighbours through
  for (const [type, frequency] of [['highpass', low], ['highpass', low], ['lowpass', high], ['lowpass', high]])
    node = node.connect(new BiquadFilterNode(ctx, { type, frequency, Q: .7 }));
  node.connect(ctx.destination);
  source.start();
  return (await ctx.startRendering()).getChannelData(0);
}

/** When something in this range gets struck, and how hard (0..1). */
export function findHits(sound, sampleRate, low) {
  const hop = Math.round(sampleRate / FINE), n = Math.floor(sound.length / hop);
  // A 40 Hz wave takes 25 ms to go round, so low notes need a longer look to have a volume at all
  const reach = Math.max(1, Math.round(FINE * Math.min(.02, .5 / low)));
  const power = new Float32Array(n), loud = new Float32Array(n);
  for (let i = 0; i < n; i++) for (let k = i * hop; k < (i + 1) * hop; k++) power[i] += sound[k] ** 2 / hop;
  let sum = 0;
  for (let i = -reach; i < n; i++) {
    if (i + reach < n) sum += power[i + reach];
    if (i - reach - 1 >= 0) sum -= power[i - reach - 1];
    if (i >= 0) loud[i] = Math.sqrt(Math.max(0, sum) / (reach * 2 + 1));
  }
  const top = sortedAt(loud, .97) || 1;
  for (let i = 0; i < n; i++) loud[i] /= top;

  // A hit is a quick climb. Compare now with the quietest moment just before.
  const back = Math.round(FINE * .06), climb = new Float32Array(n);
  for (let i = back; i < n; i++) {
    let least = Infinity;
    for (let k = i - back; k < i; k++) if (loud[k] < least) least = loud[k];
    climb[i] = Math.max(0, loud[i] - least);
  }
  const hits = [], near = Math.round(FINE * .05), wait = .11;
  for (let i = near; i < n - near; i++) {
    if (climb[i] < .16) continue;
    let peak = true;
    for (let k = i - near; k <= i + near; k++) if (climb[k] > climb[i]) { peak = false; break; }
    if (!peak) continue;
    // walk back down to where the climb started, that's when you hear it
    let start = i;
    const floor = loud[i] - climb[i];
    while (start > 0 && i - start < back && loud[start] > floor + climb[i] * .3) start--;
    const time = (start + .5) * hop / sampleRate;
    if (hits.length && time - hits.at(-1).time < wait) { if (climb[i] > hits.at(-1).force) hits.at(-1).force = Math.min(1, climb[i]); continue; }
    hits.push({ time, force: Math.min(1, climb[i]) });
  }
  return { hits, loud };
}

/** Same questions and answers as listen(), but deaf to anything outside low..high Hz. */
export async function focusOn(buffer, low, high, whole) {
  const { sampleRate, duration, length } = buffer, sound = await filtered(buffer, low, high);
  const frames = Math.ceil(duration * RATE) + 1, { hits, loud } = findHits(sound, sampleRate, low);

  // How loud the range is, measured finely and then read once per frame. Peaks survive that way.
  const level = new Float32Array(frames), step = FINE / RATE;
  for (let f = 0; f < frames; f++) for (let k = Math.floor(f * step); k < (f + 1) * step && k < loud.length; k++) level[f] = Math.max(level[f], Math.min(1.2, loud[k]));

  // The range spread out over all the bands the visuals ask for
  const SIZE = low < 200 ? 4096 : 2048, window = hann(SIZE), re = new Float32Array(SIZE), im = new Float32Array(SIZE);
  const spectrum = new Float32Array(frames * BANDS), bin = b => low * (high / low) ** (b / (BANDS - 1)) * SIZE / sampleRate;
  for (let f = 0; f < frames; f += 2) { // two frames in one go, one hides in the imaginary half
    for (let i = 0; i < SIZE; i++) {
      const a = Math.round(f / RATE * sampleRate) - SIZE / 2 + i, b = a + Math.round(sampleRate / RATE);
      re[i] = a >= 0 && a < length ? sound[a] * window[i] : 0;
      im[i] = b >= 0 && b < length ? sound[b] * window[i] : 0;
    }
    fft(re, im);
    const size = k => { const m = SIZE - k; return [Math.hypot(re[k] + re[m], im[k] - im[m]), Math.hypot(im[k] + im[m], re[m] - re[k])]; };
    for (let b = 0; b < BANDS; b++) {
      const x = bin(b), k = Math.max(1, Math.floor(x)), one = size(k), two = size(k + 1), u = x - k;
      spectrum[f * BANDS + b] = Math.sqrt(one[0] + (two[0] - one[0]) * u);
      if (f + 1 < frames) spectrum[(f + 1) * BANDS + b] = Math.sqrt(one[1] + (two[1] - one[1]) * u);
    }
    if (f % 1200 === 0) await new Promise(r => setTimeout(r));
  }
  const tune = new Float32Array(frames), drive = new Float32Array(frames), flowed = new Float32Array(frames), needle = new Float32Array(frames * BANDS);
  for (let b = 0; b < BANDS; b++) {
    const track = Float32Array.from({ length: frames }, (_, f) => spectrum[f * BANDS + b]), top = sortedAt(track, .96) || 1;
    // Tied to the loudness, so between hits the bars actually come down
    for (let f = 0; f < frames; f++) spectrum[f * BANDS + b] = Math.min(1.2, track[f] / top) * Math.min(1, .15 + level[f]);
  }
  let where = .5, push = 0;
  for (let f = 0; f < frames; f++) {
    let sum = 0, weight = 0;
    for (let b = 0; b < BANDS; b++) {
      const i = f * BANDS + b, v = spectrum[i] ** 3;
      sum += v * b / (BANDS - 1); weight += v;
      needle[i] = Math.max(spectrum[i], f ? needle[i - BANDS] * .93 : 0);
    }
    if (weight > .05) where += (sum / weight - where) * .12;
    push += (level[f] - push) * .012;
    tune[f] = where; drive[f] = push;
    if (f) flowed[f] = flowed[f - 1] + (.45 + level[f] * 1.1) / RATE;
  }
  const hardest = sortedAt(drive, .97) || 1;
  for (let f = 0; f < frames; f++) drive[f] = clamp(drive[f] / hardest);

  const times = hits.map(h => h.time), middling = sortedAt(hits.map(h => h.force), .6) || 0;
  return createAudio({
    rate: RATE, duration, frames, bpm: whole.bpm, beats: times, forces: hits.map(h => h.force),
    kicks: times, snares: hits.filter(h => h.force > middling).map(h => h.time), hats: times,
    bass: level, mid: level, high: level, level, tune, drive, flowed, spectrum, needle,
    brightness: whole.brightness, punch: times.length / duration, fizz: 0,
  });
}
