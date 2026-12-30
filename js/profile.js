// Decides what a song should look like, from how it sounds and what it's about.
//
// You get a small cast of letterings, some colours, some layouts and a set of visuals. One song
// sticks to its own set, so it feels designed, and the next song gets something else entirely.
// Every number here comes from the song or the shuffle count: same song, same look, every time.
import { SLOW } from './air.js';
import { BREAKS } from './breaks.js';
import { STYLES } from './fonts.js';
import { GUTS } from './guts.js';
import { meaningOf } from './meaning.js';
import { clamp, fract, hash, seedOf } from './paint.js';
import { clashes, TONES, toneOf } from './tone.js';

const HUES = { heavy: 20, soft: 330, retro: 45, digital: 165, hand: 60, dark: 310, sweet: 355, elegant: 85, wild: 25, nature: 140, heat: 35, cold: 220, space: 285, party: 320, water: 230, sad: 255, calm: 200 };
export const LAYOUTS = ['stack', 'big', 'echo', 'centre', 'drift', 'left', 'tower', 'stairs', 'tilt', 'arc', 'wave', 'hero', 'ring', 'crawl', 'zigzag', 'corner', 'wall', 'overprint', 'column'];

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

// Each mood has its own drawer of hues, and every verse takes the next one. Strong enough to
// feel like colour, dark or dusty enough to not feel like a disco.
//   hues, bg [lightness, strength], a / b / c [lightness, strength, how far from the hue]
//   A hue can be a pair, then b takes the second one. No greens in heavy: dark green looks ill, not evil.
const DRAWERS = {
  heavy: { hues: [[25, 230], [300, 45], [262, 20], [42, 300], [350, 75], [236, 28], [280, 350], [20, 60]], bg: [.12, .05], fg: [.94, .025, 80], a: [.58, .21, 0], b: [.63, .16, 0], c: [.38, .14, -8] },
  sad: { hues: [250, 285, 215, 335, 190, 265, 40], bg: [.17, .05], fg: [.94, .02, 80], a: [.74, .105, 0], b: [.8, .085, 150], c: [.54, .1, -30] },
  tender: { hues: [30, 350, 75, 145, 15, 310], bg: [.2, .05], fg: [.965, .025, 80], a: [.78, .13, 0], b: [.84, .11, 55], c: [.66, .11, -70] },
  cinema: { hues: [[230, 25], [10, 85], [310, 95], [25, 230], [265, 60], [60, 60], [345, 200]], bg: [.115, .045], fg: [.965, .02, 85], a: [.66, .2, 0], b: [.86, .09, 0], c: [.34, .1, 0] },
  dreamy: { hues: [285, 320, 200, 255, 170, 345], bg: [.165, .075], fg: [.965, .02, 300], a: [.76, .14, 0], b: [.84, .11, -75], c: [.62, .15, 45] },
};
function drawer({ hues, bg, fg, a, b, c }, roll, n) {
  const [first, second] = [hues[(Math.floor(roll(1) * hues.length) + n) % hues.length]].flat(), hue = first + (roll(30 + n) - .5) * 14, tint = ([l, much, by], from = hue) => oklch(l, much, from + by);
  return { bg: oklch(bg[0] + n % 2 * .025, bg[1], hue), ink: oklch(.07, .02, hue), fg: oklch(...fg), a: tint(a), b: tint(b, second ?? hue), c: tint(c) };
}

/** want: one of the names in tone.js, or 'auto' to let the song say. tweak: { size, motion, paint }, what people asked for on top. */
export function profileOf(audio, lines, title = '', shuffle = 0, want = 'auto', tweak = null) {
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
  const ranked = Object.entries(STYLES).map(([name, s], i) => [name, s.family || s.kind, s.moods.reduce((sum, m) => sum + moods[m], 0) / Math.sqrt(s.moods.length) + roll(i + 100) * 1.5 + (tone.likes.includes(name) ? .9 : 0) + (s.family === 'shadow' ? .8 : 0)]).sort((x, y) => y[2] - x[2]);
  for (const [font, kind] of ranked) {
    if (clashes(tone, STYLES[font].moods) && !tone.likes.includes(font) || tone.strict && !tone.likes.includes(font)) continue;
    if ((used[kind] || 0) >= (tone.strict ? 5 : kind === 'shadow' ? 3 : 2) || cast.length >= tone.cast) continue;
    used[kind] = (used[kind] || 0) + 1;
    cast.push(font);
  }

  const top = Object.entries(moods).sort((x, y) => y[1] - x[1]).slice(0, 3).map(m => m[0]);
  const base = HUES[top[0]] + (roll(1) - .5) * 70, scheme = Math.floor(roll(2) * 5), strength = .12 + .07 * clamp(busy + quick * .5) + roll(3) * .03;
  const papery = moods.sweet + moods.hand + moods.elegant + moods.retro > moods.dark + moods.heavy + moods.space ? .45 : .15;
  const palettes = Array.from({ length: DRAWERS[name] ? 8 : 6 }, (_, n) => DRAWERS[name] ? drawer(DRAWERS[name], roll, n) : palette(base + [0, 25, -40, 160, 60, 200][n] + (n > 2 ? HUES[top[1]] - HUES[top[0]] : 0) * .5, (scheme + (n > 3)) % 5, strength, roll(20 + n) < papery && n > 0, n));

  const visuals = Object.keys(BREAKS).map((v, i) => [v, roll(i + 400) + (tone.love.includes(v) ? .6 : 0)]).filter(([v]) => tone.visuals ? tone.visuals.includes(v) : !SLOW[v] && !GUTS[v]);
  const layouts = LAYOUTS.filter(l => !tone.layouts || tone.layouts.includes(l)).map((l, i) => [l, roll(i + 300) * (l === 'ring' ? .55 : 1)]) // ring is pretty but slow to read
    .sort((x, y) => y[1] - x[1]).slice(0, 9).map(l => l[0]);
  if (!layouts.some(l => ['stack', 'centre', 'left', 'tower'].includes(l))) layouts.push('stack');

  return {
    tone: name, tweak, seed, moods, top, cast, palettes, layouts, bpm,
    rows: 58 + Math.floor(roll(6) * 44),
    mark: ['square', 'square', 'round', 'diamond', 'plus', 'dash'][Math.floor(roll(7) * 6)],
    scenes: (tone.scenes || ['fog', 'waves', 'sheen', 'wind', 'pulse', 'bloom', 'idle', 'stars', 'snow']).map((s, i) => [s, roll(i + 50)]).sort((x, y) => y[1] - x[1]).slice(0, 5).map(s => s[0]),
    /** Visuals ordered by how well they fit this much energy. Changes with the song and the shuffle. */
    visualsFor: energy => visuals.map(([v, luck]) => [v, Math.abs(BREAKS[v][1] - energy) * 1.5 - luck * .9]).sort((x, y) => x[1] - y[1]).map(v => v[0]),
    roll: n => fract(roll(n) + .0001),
  };
}
