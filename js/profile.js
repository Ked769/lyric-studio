// Decides what a song should look like, from how it sounds and what it's about.
//
// You get a small cast of letterings, some colours, some layouts and a set of visuals. One song
// sticks to its own set, so it feels designed, and the next song gets something else entirely.
// Every number here comes from the song or the shuffle count: same song, same look, every time.
import { BREAKS } from './breaks.js';
import { STYLES } from './fonts.js';
import { meaningOf } from './meaning.js';
import { clamp, fract, hash, seedOf } from './paint.js';

const HUES = { heavy: 20, soft: 330, retro: 45, digital: 165, hand: 60, dark: 310, sweet: 355, elegant: 85, wild: 25, nature: 140, heat: 35, cold: 220, space: 285, party: 320, water: 230, sad: 255, calm: 200 };
export const LAYOUTS = ['stack', 'big', 'echo', 'centre', 'drift', 'left', 'tower', 'stairs', 'tilt', 'arc', 'wave', 'hero', 'ring', 'crawl', 'zigzag', 'corner', 'wall'];

/** Colours the way eyes see them: l is lightness 0..1, c is strength, h is the hue in degrees. */
export function oklch(l, c, h) {
  const a = Math.cos(h * Math.PI / 180), b = Math.sin(h * Math.PI / 180);
  for (; ; c *= .92) { // too strong for a screen? back off until it fits
    const L = (l + .3963377774 * a * c + .2158037573 * b * c) ** 3, M = (l - .1055613458 * a * c - .0638541728 * b * c) ** 3, S = (l - .0894841775 * a * c - 1.291485548 * b * c) ** 3;
    const rgb = [4.0767416621 * L - 3.3077115913 * M + .2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - .3413193965 * S, -.0041960863 * L - .7034186147 * M + 1.707614701 * S];
    if (c > .005 && rgb.some(v => v < -.002 || v > 1.002)) continue;
    return '#' + rgb.map(v => { v = clamp(v); return Math.round(255 * (v < .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055)).toString(16).padStart(2, '0'); }).join('');
  }
}

function palette(hue, scheme, strength, paper, n) {
  const spread = [[0, 45, 190], [0, 120, 240], [0, 150, 210], [0, 30, 65], [0, 90, 180]][scheme];
  const [a, b, c] = spread.map((s, i) => oklch(paper ? .56 - i * .03 : [.7, .82, .75][i], strength * (paper ? .95 : 1), hue + s + n * 7));
  return paper
    ? { bg: oklch(.94, .025, hue + 40), ink: oklch(.985, .012, hue + 40), fg: oklch(.24, .05, hue + 200), a, b, c, paper }
    : { bg: oklch(.155 + n % 2 * .03, .03 + strength * .12, hue + 180 * (n % 2)), ink: oklch(.08, .02, hue), fg: oklch(.965, .02, hue + 60), a, b, c };
}

export function profileOf(audio, lines, title = '', shuffle = 0) {
  const words = lines.flatMap(l => l.words.map(w => w.text)), seed = seedOf(`${title}|${words.slice(0, 40).join(' ')}|${shuffle}`);
  const roll = n => hash(seed & 0xffff, n);
  const moods = Object.fromEntries(Object.keys(HUES).map(m => [m, 0]));

  // What it's about. Repeated words count, but less each time.
  const counts = new Map();
  for (const w of words) {
    const meaning = meaningOf(w), key = w.toLowerCase();
    if (!meaning) continue;
    const times = (counts.get(key) || 0) + 1;
    counts.set(key, times);
    for (const m of meaning.moods) moods[m] += 1 / times;
  }
  const most = Math.max(1, ...Object.values(moods));
  for (const m in moods) moods[m] = moods[m] / most * 1.3;

  // How it sounds
  const { bpm, punch, fizz } = audio, busy = clamp(punch / 2.2), quick = clamp((bpm - 80) / 70), airy = clamp(fizz / 5);
  let quiet = 0;
  for (let t = 0; t < audio.duration; t += 2) quiet += audio.level(t) < .38 ? 1 : 0;
  const gentle = clamp(quiet / (audio.duration / 2) * 1.8);
  moods.heavy += busy * .9; moods.party += quick * .6 + busy * .3; moods.wild += quick * busy * .7;
  moods.digital += airy * .5; moods.calm += gentle; moods.soft += gentle * .7; moods.elegant += gentle * .5 + (1 - busy) * .3;
  moods.hand += .35; moods.retro += .3;

  // The cast: suits the mood, plus some luck, and never too many built the same way
  const used = {}, cast = [];
  const ranked = Object.entries(STYLES).map(([name, s], i) => [name, s.kind, s.moods.reduce((sum, m) => sum + moods[m], 0) / Math.sqrt(s.moods.length) + roll(i + 100) * 1.5]).sort((x, y) => y[2] - x[2]);
  for (const [name, kind] of ranked) {
    if ((used[kind] || 0) >= 2 || cast.length >= 10) continue;
    used[kind] = (used[kind] || 0) + 1;
    cast.push(name);
  }

  const top = Object.entries(moods).sort((x, y) => y[1] - x[1]).slice(0, 3).map(m => m[0]);
  const base = HUES[top[0]] + (roll(1) - .5) * 70, scheme = Math.floor(roll(2) * 5), strength = .12 + .07 * clamp(busy + quick * .5) + roll(3) * .03;
  const papery = moods.sweet + moods.hand + moods.elegant + moods.retro > moods.dark + moods.heavy + moods.space ? .45 : .15;
  const palettes = Array.from({ length: 6 }, (_, n) => palette(base + [0, 25, -40, 160, 60, 200][n] + (n > 2 ? HUES[top[1]] - HUES[top[0]] : 0) * .5, (scheme + (n > 3)) % 5, strength, roll(20 + n) < papery && n > 0, n));

  const visuals = Object.keys(BREAKS).map((name, i) => [name, roll(i + 400)]);
  const layouts = LAYOUTS.map((name, i) => [name, roll(i + 300) * (name === 'ring' ? .55 : 1)]) // ring is pretty but slow to read
    .sort((x, y) => y[1] - x[1]).slice(0, 9).map(l => l[0]);
  if (!layouts.some(l => ['stack', 'centre', 'left', 'tower'].includes(l))) layouts.push('stack');

  return {
    seed, moods, top, cast, palettes, layouts, bpm,
    rows: 58 + Math.floor(roll(6) * 44),
    mark: ['square', 'square', 'round', 'diamond', 'plus', 'dash'][Math.floor(roll(7) * 6)],
    scenes: ['fog', 'waves', 'sheen', 'wind', 'pulse', 'bloom', 'idle', 'stars', 'snow'].map((s, i) => [s, roll(i + 50)]).sort((x, y) => y[1] - x[1]).slice(0, 5).map(s => s[0]),
    /** Visuals ordered by how well they fit this much energy. Changes with the song and the shuffle. */
    visualsFor: energy => visuals.map(([name, luck]) => [name, Math.abs(BREAKS[name][1] - energy) * 1.5 - luck * .9]).sort((x, y) => x[1] - y[1]).map(v => v[0]),
    roll: n => fract(roll(n) + .0001),
  };
}
