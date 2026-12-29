// Small helpers everything else leans on.
export { hash, noise } from './scenes.js';

export const TAU = Math.PI * 2;
export const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const lerp = (a, b, k) => a + (b - a) * k;
export const fract = x => x - Math.floor(x);

export const easeOut = x => 1 - (1 - x) ** 3;
// overshoots a little, then settles
export const spring = x => { const y = x - 1; return 1 + 2.7 * y ** 3 + 1.7 * y ** 2; };

export const toRgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
export const mix = (a, b, k) =>
  '#' + toRgb(a).map((v, i) => Math.round(lerp(v, toRgb(b)[i], clamp(k))).toString(16).padStart(2, '0')).join('');

// Turns any text into a stable number, so the same line always looks the same.
export function seedOf(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return (h ^ (h >>> 13)) >>> 0;
}
export const pick = (list, seed) => list[seed % list.length];
