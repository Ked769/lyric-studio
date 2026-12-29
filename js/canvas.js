import { SCENES, hash } from './scenes.js';

const CELL = 10.6, BG = [10, 10, 10], LEVELS = 32, HUES = 48;
const IDLE = { scene: 'idle', color: '#5a584e' };
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const css = c => `rgb(${c.map(Math.round).join()})`;

// Colours of the pointer trail.
const TRAIL = Array.from({ length: HUES }, (_, i) =>
  [0, 2.1, 4.2].map(o => 178 + 72 * Math.cos(i / HUES * Math.PI * 2 + o)));

export function createCanvas(el) {
  const ctx = el.getContext('2d');
  const slow = matchMedia('(prefers-reduced-motion: reduce)');
  let cols, rows, heat, hue, time = 0, last = 0;
  let current = prepare(IDLE), previous = null, progress = 1, origin = [0, 0];

  function prepare({ scene, color }) {
    const c = rgb(color), s = SCENES[scene];
    const ramp = Array.from({ length: LEVELS }, (_, i) => {
      const v = i / (LEVELS - 1);
      return mix(BG, c, s.mark === 'bar' ? .1 + .9 * v : .35 + .65 * v);
    });
    return { ...s, scene, color, ramp, styles: ramp.map(css) };
  }

  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    el.width = innerWidth * dpr; el.height = innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cols = Math.ceil(innerWidth / CELL); rows = Math.ceil(innerHeight / CELL);
    heat = new Float32Array(cols * rows); hue = new Uint8Array(cols * rows);
    draw();
  }

  function draw() {
    ctx.fillStyle = css(BG);
    ctx.fillRect(0, 0, innerWidth, innerHeight);
    const reach = Math.hypot(cols, rows);
    // Cells are grouped by colour so the fill style changes only a few dozen times a frame.
    const groups = new Map();
    const put = (style, x, y, w, h) => {
      let g = groups.get(style);
      if (!g) groups.set(style, g = []);
      g.push(x, y, w, h);
    };
    for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) {
      let s = current;
      // A new scene spreads outwards from the word that was clicked.
      if (previous && Math.hypot(c - origin[0], r - origin[1]) / reach * .75 + hash(c, r) * .25 > progress) s = previous;
      let v = s.field(c, r, cols, rows, time);
      const h = heat[i];
      v = Math.min(1, Math.max(v, h, 0));
      const level = Math.round(v * (LEVELS - 1));
      const style = h > .04 ? css(mix(s.ramp[level], TRAIL[hue[i]], Math.min(1, h * 1.3))) : s.styles[level];
      if (s.mark === 'bar') put(style, c * CELL, r * CELL, CELL - 2, CELL - 1);
      else {
        const size = (CELL - 1) * (.25 + .75 * v), pad = (CELL - size) / 2;
        put(style, c * CELL + pad, r * CELL + pad, size, size);
      }
    }
    for (const [style, g] of groups) {
      ctx.fillStyle = style;
      for (let i = 0; i < g.length; i += 4) ctx.fillRect(g[i], g[i + 1], g[i + 2], g[i + 3]);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (now - last < 30) return; // about 30 frames a second suits the chunky grid
    const dt = Math.min((now - last) / 1000, .1);
    last = now;
    time += dt * (slow.matches ? .15 : 1);
    if (previous && (progress += dt / 1.1) >= 1) previous = null;
    const cool = Math.exp(-dt * 1.1);
    for (let i = 0; i < heat.length; i++) heat[i] *= cool;
    draw();
  }

  /** Paint with a scene, or pass null to go back to the idle canvas. */
  function show(picture, x = innerWidth / 2, y = innerHeight / 2) {
    const next = picture || IDLE;
    if (next.scene === current.scene && next.color === current.color) return;
    previous = current; current = prepare(next);
    progress = 0; origin = [x / CELL, y / CELL];
  }

  /** Leave a trail between two points in pixels. */
  function trail(x0, y0, x1, y1) {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (CELL * 2))), R = 8;
    for (let s = 1; s <= steps; s++) {
      const cx = (x0 + (x1 - x0) * s / steps) / CELL, cy = (y0 + (y1 - y0) * s / steps) / CELL;
      for (let r = Math.max(0, Math.floor(cy - R)); r < Math.min(rows, cy + R); r++)
        for (let c = Math.max(0, Math.floor(cx - R)); c < Math.min(cols, cx + R); c++) {
          const a = Math.atan2(r - cy, c - cx), d = Math.hypot(r - cy, c - cx);
          const h = 1 - d / (R * (.7 + .3 * Math.cos(a * 4 + time)));
          const i = r * cols + c;
          if (h > heat[i]) {
            heat[i] = h;
            hue[i] = Math.floor((a / 6.283 + .5 + d * .05 + time * .1) * HUES) % HUES;
          }
        }
    }
  }

  addEventListener('resize', resize);
  resize();
  requestAnimationFrame(frame);
  return { show, trail, get scene() { return current.scene; } };
}
