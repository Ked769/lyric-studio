// Decides what a song should look like, from how it sounds and what it's about.
//
// You get a small cast of letterings, some colours, some layouts and a set of visuals. One song
// sticks to its own set, so it feels designed, and the next song gets something else entirely.
// Every number here comes from the song or the shuffle count: same song, same look, every time.
import { SLOW } from './air.js';
import { BREAKS } from './breaks.js';
import { STYLES } from './fonts.js';
import { meaningOf } from './meaning.js';
import { clamp, fract, hash, seedOf } from './paint.js';
import { TONES, toneOf } from './tone.js';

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

/**
 * Colours for the serious tones. The rule for all of them: one idea. A song about loss gets
 * one tired colour in five shades, not five colours.
 */
const QUIET = {
  heavy(roll, n) {
    const [hue, much] = [[25, .19], [25, .17], [18, .15], [250, .05], [55, .09], [145, .06]][Math.floor(roll(1) * 6)];
    return { bg: oklch(.1 + n % 2 * .025, .012, hue), ink: oklch(.045, .006, hue), fg: oklch(.9, .016, 80), a: oklch(.55, much, hue), b: oklch(.5, .02, hue + 20), c: oklch(.33, much * .6, hue) };
  },
  sad(roll, n) {
    const hue = [245, 255, 230, 275, 205, 60][Math.floor(roll(1) * 6)] + n * 3, l = .165 + (n % 3) * .018;
    return { bg: oklch(l, .022, hue), ink: oklch(.08, .012, hue), fg: oklch(.88, .012, hue + 20), a: oklch(.7, .05, hue), b: oklch(.56, .035, hue + 12), c: oklch(.4, .04, hue - 10) };
  },
  tender(roll, n) {
    const hue = [45, 25, 70, 350, 110][Math.floor(roll(1) * 5)] + n * 5;
    return { bg: oklch(.2 + n % 2 * .02, .03, hue), ink: oklch(.1, .02, hue), fg: oklch(.94, .022, 75), a: oklch(.78, .085, hue + 15), b: oklch(.68, .065, hue - 15), c: oklch(.47, .06, hue) };
  },
  dreamy(roll, n) {
    const hue = [285, 265, 300, 200, 320][Math.floor(roll(1) * 5)] + n * 7;
    return { bg: oklch(.155, .05, hue), ink: oklch(.08, .03, hue), fg: oklch(.95, .02, hue + 40), a: oklch(.74, .1, hue + 15), b: oklch(.78, .085, hue - 60), c: oklch(.5, .1, hue + 40) };
  },
  bold(roll, n) { // two colours and black, like a poster that had to be cheap
    const hue = roll(1) * 360, second = hue + [30, 180, 150][Math.floor(roll(2) * 3)];
    return n === 3 || n === 5 ? { bg: oklch(.92, .02, hue), ink: oklch(.975, .01, hue), fg: oklch(.19, .02, hue), a: oklch(.55, .17, hue), b: oklch(.42, .08, second), c: oklch(.68, .05, hue), paper: true }
      : { bg: oklch(.14 + n % 2 * .02, .018, hue), ink: oklch(.07, .012, hue), fg: oklch(.95, .012, hue), a: oklch(.68, .165, hue), b: oklch(.72, .09, second), c: oklch(.45, .08, hue) };
  },
};

/** tone: one of the names in tone.js, or 'auto' to let the song say. */
export function profileOf(audio, lines, title = '', shuffle = 0, want = 'auto') {
  const name = TONES[want] ? want : toneOf(audio, lines, title), tone = TONES[name];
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
  for (const [font, kind] of ranked) {
    if (tone.fonts && !tone.fonts.includes(font)) continue;
    if ((used[kind] || 0) >= 2 || cast.length >= tone.cast) continue;
    used[kind] = (used[kind] || 0) + 1;
    cast.push(font);
  }

  const top = Object.entries(moods).sort((x, y) => y[1] - x[1]).slice(0, 3).map(m => m[0]);
  const base = HUES[top[0]] + (roll(1) - .5) * 70, scheme = Math.floor(roll(2) * 5), strength = .12 + .07 * clamp(busy + quick * .5) + roll(3) * .03;
  const papery = moods.sweet + moods.hand + moods.elegant + moods.retro > moods.dark + moods.heavy + moods.space ? .45 : .15;
  const palettes = Array.from({ length: 6 }, (_, n) => QUIET[name] ? QUIET[name](roll, n) : palette(base + [0, 25, -40, 160, 60, 200][n] + (n > 2 ? HUES[top[1]] - HUES[top[0]] : 0) * .5, (scheme + (n > 3)) % 5, strength, roll(20 + n) < papery && n > 0, n));

  const visuals = Object.keys(BREAKS).map((v, i) => [v, roll(i + 400)]).filter(([v]) => tone.visuals ? tone.visuals.includes(v) : !SLOW[v]);
  const layouts = LAYOUTS.filter(l => !tone.layouts || tone.layouts.includes(l)).map((l, i) => [l, roll(i + 300) * (l === 'ring' ? .55 : 1)]) // ring is pretty but slow to read
    .sort((x, y) => y[1] - x[1]).slice(0, 9).map(l => l[0]);
  if (!layouts.some(l => ['stack', 'centre', 'left', 'tower'].includes(l))) layouts.push('stack');

  return {
    tone: name, seed, moods, top, cast, palettes, layouts, bpm,
    rows: 58 + Math.floor(roll(6) * 44),
    mark: ['square', 'square', 'round', 'diamond', 'plus', 'dash'][Math.floor(roll(7) * 6)],
    scenes: ['fog', 'waves', 'sheen', 'wind', 'pulse', 'bloom', 'idle', 'stars', 'snow'].map((s, i) => [s, roll(i + 50)]).sort((x, y) => y[1] - x[1]).slice(0, 5).map(s => s[0]),
    /** Visuals ordered by how well they fit this much energy. Changes with the song and the shuffle. */
    visualsFor: energy => visuals.map(([v, luck]) => [v, Math.abs(BREAKS[v][1] - energy) * 1.5 - luck * .9]).sort((x, y) => x[1] - y[1]).map(v => v[0]),
    roll: n => fract(roll(n) + .0001),
  };
}
