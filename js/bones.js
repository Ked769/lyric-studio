// Tools for turning centre lines (BONES in glyphs.js) into something you can draw with.
import { BONES } from './glyphs.js';
import { clamp, hash, lerp } from './paint.js';

export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const lengthOf = pts => pts.reduce((sum, p, i) => sum + (i ? dist(p, pts[i - 1]) : 0), 0);
const isLoop = pts => pts.length > 2 && dist(pts[0], pts.at(-1)) < .001;

const shapes = new Map();
/**
 * A letter's strokes, sized for a pen of this thickness.
 * wide stretches it sideways. waist moves the middle of the letter up (2) or down (4),
 * which does more for the character of a typeface than you'd expect.
 */
export function shape(ch, pen, wide = 1, waist = 3) {
  const key = ch + pen + '/' + wide + '/' + waist;
  if (!shapes.has(key)) {
    const k = (1 - pen) / 6, bend = y => waist === 3 || !/[A-Z0-9]/.test(ch) ? y : y < 3 ? y * waist / 3 : waist + (y - 3) * (6 - waist) / 3;
    const strokes = BONES[ch].strokes.map(s => {
      const pts = s.map(([x, y]) => [pen / 2 + x * k * wide, pen / 2 + bend(y) * k]);
      return { pts, len: lengthOf(pts), loop: isLoop(pts) };
    });
    shapes.set(key, { w: pen + BONES[ch].w * k * wide, strokes, tiny: strokes[0].len < .2 });
  }
  return shapes.get(key);
}

const paths = new Map();
/** The strokes as Path2D, corners rounded by radius. Kept around, since they never change. */
export function pathsOf(ch, pen, wide, waist, radius) {
  const key = [ch, pen, wide, waist, radius].join();
  if (!paths.has(key)) paths.set(key, shape(ch, pen, wide, waist).strokes.map(s => {
    const path = new Path2D();
    roundedPath(path, s.pts, radius);
    return { path, len: s.len };
  }));
  return paths.get(key);
}

export function roundedPath(ctx, pts, radius) {
  const loop = isLoop(pts), n = pts.length;
  if (loop) ctx.moveTo((pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2);
  else ctx.moveTo(...pts[0]);
  for (let i = 1; i < (loop ? n : n - 1); i++) {
    const p = pts[i], q = i === n - 1 ? pts[1] : pts[i + 1];
    // A sharp corner needs a much smaller circle than a wide one, or it eats the whole letter.
    const o = pts[i - 1], d1 = dist(o, p), d2 = dist(p, q);
    const angle = Math.acos(clamp(((o[0] - p[0]) * (q[0] - p[0]) + (o[1] - p[1]) * (q[1] - p[1])) / (d1 * d2), -1, 1));
    ctx.arcTo(...p, ...q, Math.min(radius, Math.tan(angle / 2) * Math.min(d1 / 2, d2 / 2, .2)));
  }
  if (loop) ctx.closePath(); else ctx.lineTo(...pts[n - 1]);
}

// Chaikin: keep cutting the corners off until it's a curve. The cut has a maximum size,
// otherwise the top of an A gets sanded down until it's shorter than its neighbours.
export function soften(pts, rounds = 2) {
  for (let cap = .11; rounds; rounds--, cap /= 2) {
    const out = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]], k = Math.min(.25, cap / (dist(a, b) || 1));
      out.push([lerp(a[0], b[0], k), lerp(a[1], b[1], k)], [lerp(b[0], a[0], k), lerp(b[1], a[1], k)]);
    }
    out.push(pts.at(-1));
    pts = out;
  }
  return pts;
}

/** Evenly spaced points with the direction of travel at each. */
export function walk(pts, count) {
  const total = lengthOf(pts), out = [];
  let i = 1, before = 0;
  for (let n = 0; n <= count; n++) {
    const want = total * n / count;
    while (i < pts.length - 1 && before + dist(pts[i - 1], pts[i]) < want) before += dist(pts[i - 1], pts[i++]);
    const a = pts[i - 1], b = pts[i], d = dist(a, b) || 1, k = clamp((want - before) / d);
    out.push({ x: lerp(a[0], b[0], k), y: lerp(a[1], b[1], k), dx: (b[0] - a[0]) / d, dy: (b[1] - a[1]) / d });
  }
  return out;
}

// Let strokes run on past where they stop. Closed letters get cut open and crossed over.
export function overshoot(pts, by) {
  const reach = (from, to) => {
    const d = dist(from, to) || 1;
    return [to[0] + (to[0] - from[0]) / d * by, to[1] + (to[1] - from[1]) / d * by];
  };
  return [reach(pts[1], pts[0]), ...pts, reach(pts.at(-2), pts.at(-1))];
}

/** A blade: sharp at both ends, fat in the middle, with a few barbs. Uses the current fill. */
export function thorn(ctx, pts, width, { grow = 1, barbs = 2, seed = 0 } = {}) {
  if (grow <= .02) return;
  const steps = 26, path = walk(pts, steps).slice(0, Math.max(3, Math.ceil(steps * grow) + 1));
  const last = path.length - 1;
  const side = sign => path.map((p, i) => {
    const s = i / last;
    const w = width * .5 * Math.pow(Math.sin(Math.PI * clamp(s, .001, .999)), .6) * (.8 + .35 * Math.sin(s * 9 + seed));
    return [p.x - p.dy * w * sign, p.y + p.dx * w * sign];
  });
  const [a, b] = [side(1), side(-1)];
  ctx.beginPath();
  a.forEach((p, i) => i ? ctx.lineTo(...p) : ctx.moveTo(...p));
  b.reverse().forEach(p => ctx.lineTo(...p));
  ctx.closePath();
  for (let n = 0; n < barbs; n++) {
    const i = Math.floor(last * (.22 + .56 * (n + hash(seed, n) * .6) / barbs)), p = path[i], q = path[Math.min(last, i + 3)];
    if (!p || !q) continue;
    const sign = hash(seed, n + 9) > .5 ? 1 : -1, reach = width * (.7 + hash(n, seed) * .6) * grow;
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x - p.dy * reach * sign - p.dx * reach * .9, p.y + p.dx * reach * sign - p.dy * reach * .9);
    ctx.lineTo(q.x, q.y);
    ctx.closePath();
  }
  ctx.fill();
}
