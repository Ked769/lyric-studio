// Follows a performance of a song we already have a recording of.
//
// Twenty times a second it compares what's ringing right now with every moment of the
// recording, and keeps a probability for every (place in the song, speed). Bands move forwards
// at a fairly steady speed, which rules out nearly everything. experiments/follow.py is where
// this was tried out, with the numbers.
import { fft } from './fft.js';

export const STEP = .05;
const SIZE = 16384; // a third of a second at 48 kHz, enough to tell low notes apart
const SPEEDS = Array.from({ length: 25 }, (_, i) => .65 + i * .85 / 24); // live bands rush, drag and slow down on purpose
const CHANGE = .03;  // chance of nudging the speed, every slice
const LEAP = 1e-3;   // chance of leaving for the start of some other line. Bands skip and repeat whole parts
const TRUST = 15;    // seconds before we start doubting whoever pressed the key
const WIDTH = 24;   // 12 notes that are sounding, 12 that just started

/** Turns sound into notes, one slice at a time. Never looks ahead. */
export class Listener {
  constructor(rate) {
    this.sound = new Float32Array(SIZE);
    this.last = new Float32Array(12);
    this.loudest = .02;
    this.level = 0;
    this.re = new Float32Array(SIZE); this.im = new Float32Array(SIZE);
    // leans towards what's newest
    this.window = Float32Array.from({ length: SIZE }, (_, i) => Math.sin(Math.PI / 2 * i / SIZE) * (.3 + .7 * i / SIZE));
    this.bins = [];
    for (let k = 1; k < SIZE / 2; k++) {
      const hz = k * rate / SIZE;
      if (hz > 80 && hz < 2500) this.bins.push([k, ((Math.round(12 * Math.log2(hz / 440)) % 12) + 12) % 12]);
    }
  }
  hear(slice) {
    this.sound.copyWithin(0, slice.length);
    this.sound.set(slice, SIZE - slice.length);
    let sum = 0;
    for (const v of slice) sum += v * v;
    this.level = Math.sqrt(sum / slice.length);
    // every microphone is set differently, so measure against the loudest it's been lately
    this.loudest = Math.max(.002, this.loudest * .9985, this.level);
    const gain = .12 / this.loudest;
    for (let i = 0; i < SIZE; i++) { this.re[i] = this.sound[i] * this.window[i] * gain; this.im[i] = 0; }
    fft(this.re, this.im);
    const tones = new Float32Array(12), out = new Float32Array(WIDTH);
    for (const [k, note] of this.bins) tones[note] += Math.log1p(Math.hypot(this.re[k], this.im[k]) * 1.5);
    const low = Math.min(...tones);
    let a = 1e-6, b = 1e-6;
    for (let n = 0; n < 12; n++) {
      out[n] = tones[n] - low;
      out[n + 12] = Math.max(0, tones[n] - this.last[n]);
      a += out[n] ** 2; b += out[n + 12] ** 2;
      this.last[n] = this.last[n] * .6 + tones[n] * .4;
    }
    a = Math.sqrt(a); b = Math.sqrt(b);
    for (let n = 0; n < 12; n++) { out[n] /= a; out[n + 12] *= .6 / b; }
    return out;
  }
}

const SOUNDS = 27; // speech sounds per row, ten rows a second. See speech() in align.py
const VOICE = .7;  // how much the singing counts. More than this and the music's good timing drowns

const level = (rows, middle) => { // compare shapes, not amounts
  for (let r = 0; r < rows.length; r += SOUNDS) {
    let size = 1e-6;
    for (let k = 0; k < SOUNDS; k++) { rows[r + k] -= middle[k]; size += rows[r + k] ** 2; }
    size = Math.sqrt(size);
    for (let k = 0; k < SOUNDS; k++) rows[r + k] /= size;
  }
  return rows;
};
const average = rows => { const m = new Float32Array(SOUNDS), n = rows.length / SOUNDS; for (let i = 0; i < rows.length; i++) m[i % SOUNDS] += rows[i] / n; return m; };

/** The whole recording as notes, to compare against. */
export async function learn(buffer, onProgress = () => {}) {
  const hop = Math.round(buffer.sampleRate * STEP), n = Math.floor(buffer.length / hop), ears = new Listener(buffer.sampleRate);
  const L = buffer.getChannelData(0), R = buffer.getChannelData(buffer.numberOfChannels > 1 ? 1 : 0), slice = new Float32Array(hop), song = new Float32Array(n * WIDTH);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < hop; k++) slice[k] = (L[i * hop + k] + R[i * hop + k]) / 2;
    song.set(ears.hear(slice), i * WIDTH);
    if (i % 100 === 0) { onProgress(i / n); await new Promise(r => setTimeout(r)); }
  }
  return song;
}

export class Follower {
  /** starts: where the lines begin in the recording, in seconds. That's where a band could jump to. */
  constructor(song, starts = []) {
    this.song = song;
    this.n = song.length / WIDTH;
    this.doors = new Float64Array(this.n);
    for (const t of starts) for (let i = Math.max(0, Math.round((t - 1.5) / STEP)); i < Math.min(this.n, (t + 1) / STEP); i++) this.doors[i] += Math.exp(-.5 * ((i * STEP - t + .3) / .4) ** 2);
    const all = this.doors.reduce((a, b) => a + b, 0) || 1;
    for (let i = 0; i < this.n; i++) this.doors[i] /= all;
    this.usual = SPEEDS.map(v => Math.exp(-.5 * ((v - 1) / .12) ** 2));
    const sum = this.usual.reduce((a, b) => a + b, 0);
    this.usual = this.usual.map(v => v / sum);
    this.p = SPEEDS.map(() => new Float64Array(this.n));
    this.next = SPEEDS.map(() => new Float64Array(this.n));
    this.like = new Float64Array(this.n);
    this.here = new Float64Array(this.n);
    this.start(0);
  }
  /** We're about here, give or take. With place = null: no idea, could be anywhere. */
  start(place, doubt = 1.5) {
    this.p.forEach((row, s) => {
      const speed = Math.exp(-.5 * ((SPEEDS[s] - 1) / .08) ** 2);
      for (let i = 0; i < this.n; i++) row[i] = speed * (place === null ? 1 : Math.exp(-.5 * ((i * STEP - place) / doubt) ** 2) + 1e-14);
    });
    this.trust = place === null ? 0 : TRUST; // a person said so, and people can hear the difference between verses
  }
  /** How the recording is sung. Verses often share their chords, and then only this can tell them apart. */
  learnVoice(rows) { if (rows.length) { this.voice = level(rows.slice(), average(rows)); this.usualVoice = null; this.heard = 0; } }
  /** New rows of singing, oldest first. The last one ended this many seconds ago. */
  hearVoice(rows, ago) {
    if (!this.voice || !rows.length) return;
    const count = rows.length / SOUNDS, total = this.voice.length / SOUNDS, { n, p } = this, now = average(rows);
    // every microphone and singer has a colour of its own, so get used to it over 20 seconds or so
    this.heard += 1;
    this.usualVoice ||= new Float32Array(SOUNDS);
    for (let k = 0; k < SOUNDS; k++) this.usualVoice[k] += (now[k] - this.usualVoice[k]) / Math.min(this.heard, 40);
    level(rows, this.usualVoice);
    const like = [];
    for (let r = 0; r < count; r++) {
      const row = like[r] = new Float32Array(total);
      for (let i = 0; i < total; i++) { let dot = 0; for (let k = 0; k < SOUNDS; k++) dot += rows[r * SOUNDS + k] * this.voice[i * SOUNDS + k]; row[i] = dot; }
    }
    p.forEach((from, s) => {
      const back = like.map((_, r) => Math.round((ago + (count - 1 - r) * .1 + .05) * SPEEDS[s] / STEP));
      for (let i = 0; i < n; i++) {
        let sum = 0;
        for (let r = 0; r < count; r++) { const at = (i - back[r]) >> 1; if (at >= 0 && at < total) sum += like[r][at]; }
        from[i] *= Math.exp(sum * VOICE);
      }
    });
  }
  /** One slice of notes in. Out: seconds into the song, speed, and how sure we are, 0 to 1. */
  listen(notes) {
    const { n, song, like, here, p, next } = this;
    for (let i = 0; i < n; i++) {
      let dot = 0;
      for (let k = 0, at = i * WIDTH; k < WIDTH; k++) dot += song[at + k] * notes[k];
      like[i] = Math.exp(dot * 2.6);
    }
    let total = 0;
    for (const row of p) for (let i = 0; i < n; i++) total += row[i];
    this.trust = Math.max(0, this.trust - STEP);
    const free = (1 - this.trust / TRUST) ** 4; // leaving is out of the question at first, then slowly less so
    const leap = LEAP * total * free;
    const lost = 1e-6 * free * total / (n * SPEEDS.length); // it could all be wrong, and we're somewhere else
    SPEEDS.forEach((speed, s) => { // everybody walks on at their own speed
      const whole = Math.floor(speed), part = speed - whole, from = p[s], to = next[s];
      for (let i = 0; i < n; i++) to[i] = (i >= whole ? from[i - whole] * (1 - part) : 0) + (i > whole ? from[i - whole - 1] * part : 0);
    });
    here.fill(0);
    total = 0;
    for (let s = 0; s < SPEEDS.length; s++) for (let i = 0; i < n; i++) { // and now and then changes it a little
      const v = (next[s][i] * (1 - 2 * CHANGE) + ((next[s - 1]?.[i] || 0) + (next[s + 1]?.[i] || 0)) * CHANGE + lost + leap * this.usual[s] * this.doors[i]) * like[i];
      p[s][i] = v; here[i] += v; total += v;
    }
    let top = 0;
    for (let i = 0; i < n; i++) if (here[i] > here[top]) top = i;
    let mass = 0, place = 0, speed = 0, sure = 0;
    for (let i = Math.max(0, top - 6); i < Math.min(n, top + 7); i++) {
      mass += here[i]; place += here[i] * i;
      for (let s = 0; s < SPEEDS.length; s++) speed += p[s][i] * SPEEDS[s];
    }
    for (let i = Math.max(0, top - 20); i < Math.min(n, top + 21); i++) sure += here[i];
    for (const row of p) for (let i = 0; i < n; i++) row[i] /= total;
    return { place: (place / mass + 1) * STEP, speed: speed / mass, sure: sure / total };
  }
}
