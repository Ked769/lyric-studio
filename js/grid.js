// The cell background. Same scenes as the typing canvas, but drawn for an exact
// moment instead of "whenever the browser felt like it", so renders come out identical.
import { SCENES } from './scenes.js';
import { hash, mix } from './paint.js';

const STEPS = 24;

// What one cell looks like. Anything made of rectangles is filled on the spot, which is a lot
// quicker than one path with ten thousand corners. The others join the current path.
const MARKS = {
  square: (ctx, x, y, s) => ctx.fillRect(x - s / 2, y - s / 2, s, s),
  round: (ctx, x, y, s) => { ctx.moveTo(x + s * .56, y); ctx.arc(x, y, s * .56, 0, 7); },
  diamond: (ctx, x, y, s) => { const r = s * .68; ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); },
  plus: (ctx, x, y, s) => { const t = s * .34; ctx.fillRect(x - s / 2, y - t / 2, s, t); ctx.fillRect(x - t / 2, y - s / 2, t, s); },
  dash: (ctx, x, y, s) => ctx.fillRect(x - s * .6, y - s * .2, s * 1.2, s * .4),
};
const ramps = new Map();

function ramp(mark, bg, color) {
  const key = mark + bg + color;
  if (!ramps.has(key)) ramps.set(key, Array.from({ length: STEPS }, (_, i) => {
    const v = i / (STEPS - 1);
    return mix(bg, color, mark === 'bar' ? .06 + .8 * v : .22 + .66 * v);
  }));
  return ramps.get(key);
}

/**
 * now / before: { scene, color }. progress 0..1 wipes from one to the other.
 * flow is the music-driven clock, rings are seconds since the latest beats.
 */
export function drawGrid(ctx, W, H, { now, before, progress = 1, bg, flow, rings = [], bass = 0, dim = 1, count = 76, look = 'square' }) {
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const cell = Math.min(W, H) / count, cols = Math.ceil(W / cell), rows = Math.ceil(H / cell);
  const A = SCENES[now.scene], rampA = ramp(A.mark, bg, now.color);
  const B = before && progress < 1 ? SCENES[before.scene] : null, rampB = B && ramp(B.mark, bg, before.color);
  const cx = cols / 2, cy = rows / 2, reach = Math.hypot(cx, cy);

  const groups = new Map(); // colour -> rectangles, because changing fillStyle is the slow bit
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const d = Math.hypot(c - cx, r - cy);
    const old = B && d / reach * .7 + hash(c, r) * .3 > progress;
    const s = old ? B : A, colors = old ? rampB : rampA;
    let v = s.field(c, r, cols, rows, flow) * (.75 + bass * .4) * dim;
    for (const age of rings) { // a ripple leaves the middle on every beat
      const edge = Math.abs(d - age * 62);
      if (edge < 3) v += (1 - edge / 3) * Math.exp(-age * 2.6) * .45;
    }
    v = v > 1 ? 1 : v;
    if (v < .03) continue;
    const color = colors[Math.round(v * (STEPS - 1))];
    let list = groups.get(color);
    if (!list) groups.set(color, list = []);
    list.push((c + .5) * cell, (r + .5) * cell, s.mark === 'bar' ? 0 : cell * .92 * (.2 + .8 * v)); // 0 means a full bar
  }
  const mark = MARKS[look];
  for (const [color, list] of groups) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < list.length; i += 3) {
      if (list[i + 2]) mark(ctx, list[i], list[i + 1], list[i + 2]);
      else ctx.fillRect(list[i] - cell * .41, list[i + 1] - cell * .46, cell * .82, cell * .92);
    }
    ctx.fill();
  }
}
