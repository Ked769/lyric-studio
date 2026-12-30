// Each scene gives a brightness (0..1) for a grid cell at a moment in time.
//   field(c, r, cols, rows, t): column, row, grid size, seconds
//   mark: 'dot' = squares that grow with brightness, 'bar' = full cells that only change colour
//   sound: a filtered-noise recipe used by sound.js
const PERM = new Float32Array(65536);
let seed = 1234567;
for (let i = 0; i < PERM.length; i++) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  PERM[i] = seed / 4294967296;
}
/** Repeatable random number for a pair of integers. */
export const hash = (x, y = 0) => PERM[(Math.imul(x, 374761) ^ Math.imul(y, 668265)) & 65535];
const fract = x => x - Math.floor(x);
const clamp = x => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };

export function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let u = x - xi, v = y - yi;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const cloud = (x, y, t) => noise(x + t, y) * .65 + noise(x * 2.1 - t * .7, y * 2.1 + t * .4) * .35;
const grain = (c, r, t) => hash(c + Math.floor(t * 3 + hash(c, r) * 9) * 31, r);

function streaks(c, r, rows, t, speed, density) {
  let v = 0;
  for (let k = 0; k < 2; k++) {
    if (hash(c, k + 7) > density) continue;
    const len = 5 + hash(c, k + 20) * 12, span = rows * 1.6 + len;
    const head = fract(t * speed * (.6 + hash(c, k + 40) * .8) / span + hash(c, k + 60)) * span;
    const d = head - r;
    if (d >= 0 && d < len) v = Math.max(v, 1 - d / len);
  }
  return v;
}

export const SCENES = {
  idle: { mark: 'dot', sound: ['lowpass', 220, .25, .1],
    field: (c, r, C, R, t) => smooth(.2, .85, cloud(c * .035, r * .035, t * .05)) },

  rain: { mark: 'bar', sound: ['highpass', 1800, .35, 3],
    field: (c, r, C, R, t) => .14 + grain(c, r, t) * .14 + streaks(c, r, R, t, 38, .55) },

  storm: { mark: 'bar', sound: ['lowpass', 700, .9, .4],
    field(c, r, C, R, t) {
      const n = Math.floor(t / 2.6), p = fract(t / 2.6) * 2.6;
      const flash = p < .7 ? (1 - p / .7) * (p > .1 && p < .18 ? .2 : 1) : 0;
      const path = hash(n, 3) * C + (noise(r * .22, n * 9) - .5) * 26;
      const bolt = Math.abs(c - path) < 1.2 ? flash : 0;
      return .08 + grain(c, r, t) * .1 + flash * .2 + Math.max(bolt, streaks(c, r, R, t, 60, .5) * .6);
    } },

  drip: { mark: 'bar', sound: ['lowpass', 260, .7, .3],
    field(c, r, C, R, t) {
      const p = fract(t * .045 * (.6 + hash(c, 1)) + hash(c, 2));
      const len = (.15 + hash(c, 3) * .95) * R * smooth(0, .75, p), fade = 1 - smooth(.8, 1, p);
      const body = r < len ? (.35 + .65 * smooth(len - 9, len, r)) * fade : 0;
      return Math.max(body, .16 + grain(c, r, t * .3) * .2);
    } },

  sheen: { mark: 'dot', sound: ['bandpass', 2400, .3, .2],
    field(c, r, C, R, t) {
      const x = (c + r * .8) * .045 + noise(c * .05, r * .05) * .9 - t * .45;
      return .12 + noise(c * .3, r * .3) * .2 + Math.pow(.5 + .5 * Math.sin(x), 5) * .9;
    } },

  waves: { mark: 'dot', sound: ['lowpass', 520, .8, .15],
    field(c, r, C, R, t) {
      const lift = Math.sin(c * .07 + t * .8) * 2.6 + Math.sin(c * .031 - t * .5) * 3.4;
      return .1 + Math.pow(.5 + .5 * Math.sin((r + lift) * .42 - t * .9), 2.2) * .7 + cloud(c * .08, r * .08, t * .2) * .25;
    } },

  flame: { mark: 'dot', sound: ['bandpass', 480, .8, 5],
    field(c, r, C, R, t) {
      const lick = noise(c * .13, r * .09 + t * 1.9) * .65 + noise(c * .3 + 40, r * .2 + t * 3.4) * .35;
      return clamp(r / R * 1.05 - .28 + (lick - .4) * 1.35);
    } },

  snow: { mark: 'dot', sound: ['lowpass', 380, .35, .12],
    field(c, r, C, R, t) {
      let v = 0;
      for (let k = 0; k < 3; k++) {
        const y = r - t * (3 + k * 2.4), row = Math.floor(y);
        const x = Math.floor(c + Math.sin(t * .6 + row * .4 + k) * 1.6);
        if (hash(x + k * 97, row) > .965) v = Math.max(v, .5 + k * .25);
      }
      return Math.max(v, smooth(.86, 1, r / R + noise(c * .1, 5) * .1) * .8, .06);
    } },

  stars: { mark: 'dot', sound: ['bandpass', 900, .25, .08],
    field(c, r, C, R, t) {
      const h = hash(c, r);
      const star = h > .955 ? .35 + .65 * Math.pow(.5 + .5 * Math.sin(t * (1 + h * 2) + h * 9000), 3) : 0;
      const milky = 1 - Math.abs(r / R - .75 + c / C * .55 + (noise(c * .06, r * .06) - .5) * .35) * 4;
      return Math.max(star, clamp(milky) * .38, .05);
    } },

  wind: { mark: 'bar', sound: ['bandpass', 640, .9, .25],
    field(c, r, C, R, t) {
      const y = r + Math.sin(c * .05 + t * .7) * 3, row = Math.floor(y);
      const n = noise(c * .06 - t * (2 + hash(row, 1) * 2.4), row * 7.3);
      return .06 + smooth(.55, .95, n) * .9;
    } },

  bloom: { mark: 'dot', sound: ['lowpass', 900, .3, .1],
    field(c, r, C, R, t) {
      const S = 24, gx = Math.floor(c / S), gy = Math.floor(r / S);
      const h = hash(gx, gy + 11), dx = c - (gx + .5) * S, dy = r - (gy + .5) * S;
      const open = .55 + .45 * Math.sin(t * .6 + h * 6.28);
      const petals = 5 + Math.floor(h * 3);
      const edge = S * .46 * open * (.62 + .38 * Math.cos(Math.atan2(dy, dx) * petals + t * .25 + h * 6));
      const d = Math.hypot(dx, dy);
      return d < edge ? .45 + .55 * (1 - d / edge) : .1 + noise(c * .2, r * .2 + t * .2) * .14;
    } },

  pulse: { mark: 'dot', sound: ['lowpass', 110, 1.4, 1.1],
    field(c, r, C, R, t) {
      const d = Math.hypot(c - C / 2, r - R / 2) * .11 - t * 1.1;
      const p = fract(-d / 2.2) * 2.2;
      return .1 + Math.exp(-p * 4) * .9 + (p > .45 ? Math.exp(-(p - .45) * 5) * .5 : 0);
    } },

  sun: { mark: 'dot', sound: ['lowpass', 320, .5, .1],
    field(c, r, C, R, t) {
      const dx = c - C * .16, dy = r - R * .14, d = Math.hypot(dx, dy) / Math.hypot(C, R);
      const a = Math.atan2(dy, dx);
      const rays = .5 + .5 * Math.sin(a * 16 + t * .35 + Math.sin(a * 5 - t * .2) * 1.5);
      return clamp(1.12 - d * 4.4) + clamp(1 - d) * (.14 + rays * .5);
    } },

  // three for heavy songs
  throat: { mark: 'dot', sound: ['lowpass', 90, 1.4, .6],
    field(c, r, C, R, t) {
      const dx = (c - C / 2) / R, dy = (r - R / 2) / R, a = Math.atan2(dy, dx), d = Math.hypot(dx, dy) * (1 + noise(Math.cos(a) * 2 + 9, Math.sin(a) * 2 + 9 + t * .15) * .7);
      return clamp(d * 1.7) * (.12 + Math.pow(.5 + .5 * Math.sin(Math.log(d + .04) * 7 + t * 1.5), 1.6) * .95);
    } },

  boil: { mark: 'dot', sound: ['lowpass', 140, 1.2, .8],
    field(c, r, C, R, t) {
      const w = noise(c * .05 + t * .2, r * .05) * 3, a = 1 - Math.abs(noise(c * .06 + w, r * .06 - t * .35) * 2 - 1);
      return .05 + smooth(.55, 1, a) * .95;
    } },

  veiny: { mark: 'dot', sound: ['lowpass', 110, 1.1, .9],
    field(c, r, C, R, t) {
      const w = noise(c * .04, r * .04 + 30) * 2.4, a = 1 - Math.abs(noise(c * .045 + w, r * .045 + w) * 2 - 1), pump = .5 + .5 * Math.sin((c + r) * .09 - t * 2.2);
      return smooth(.8, .97, a) * (.35 + pump * .65) + .05;
    } },

  fog: { mark: 'dot', sound: ['lowpass', 180, .6, .07],
    field: (c, r, C, R, t) => .06 + smooth(.25, .8, cloud(c * .022, r * .07, t * .16)) * .8 },
};
