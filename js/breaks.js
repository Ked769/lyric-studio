// What plays when nobody is singing.
//
// Each one gets (ctx, W, H, f) and has to draw the same picture for the same moment every
// time. maths.js has the list of what's in f, and most of the visuals. To add one, write the
// function, put it in the list at the bottom, and use it from the lyrics with {itsname}.
import { BANDS } from './audio.js';
import { SLOW } from './air.js';
import { PEOPLE } from './figures.js';
import { MATHS } from './maths.js';
import { thorn } from './bones.js';
import { clamp, easeOut, fract, hash, lerp, mix, noise, TAU } from './paint.js';

/** Flying down a hallway of shapes. Every eight beats the walls change shape. */
function tunnel(ctx, W, H, { t, flow, audio, pal, beats }) {
  const N = 20, z = flow * 1.5, R = Math.hypot(W, H) * .62;
  const colors = [pal.a, pal.b, pal.c, pal.fg];
  const push = audio.pulse(t);
  ctx.translate(W / 2 + Math.sin(flow * .7) * W * .03, H / 2 + Math.cos(flow * .5) * H * .04);
  ctx.lineJoin = 'miter';
  for (let i = N; i > 0; i--) {
    const depth = (i - fract(z)) / N, id = Math.floor(z) + i;
    if (depth <= 0) continue;
    const size = R * Math.pow(1 - depth, 2.6) * (1.05 + push * .06) + 2;
    const sides = [4, 3, 6, 40][Math.floor(beats / 8) % 4];
    const turn = flow * .12 + depth * 2.4 * Math.sin(flow * .23) + (sides === 4 ? Math.PI / 4 : -Math.PI / 2);
    ctx.beginPath();
    for (let s = 0; s < sides; s++) ctx.lineTo(Math.cos(turn + s / sides * TAU) * size, Math.sin(turn + s / sides * TAU) * size);
    ctx.closePath();
    const band = audio.band(t, Math.floor(depth * BANDS * .8));
    ctx.strokeStyle = mix(pal.bg, colors[id % 4], clamp((1 - depth) * 1.5));
    ctx.lineWidth = size * (.03 + band * .1);
    ctx.stroke();
  }
}

/** The last few seconds of the song as a mountain range. */
function ridges(ctx, W, H, { t, audio, pal, seed }) {
  const N = 34, STEP = 90;
  const base = Float32Array.from({ length: STEP + 1 }, (_, i) => Math.pow(Math.sin(i / STEP * Math.PI), 2.2));
  for (let r = 0; r < N; r++) {
    const near = r / (N - 1), then = t - (N - 1 - r) * .055;
    const y = H * lerp(.24, .97, near ** 1.25), half = W * lerp(.27, .56, near), tall = H * lerp(.12, .3, near);
    ctx.beginPath();
    for (let i = 0; i <= STEP; i++) {
      const u = i / STEP, b = Math.abs(u - .5) * 2 * (BANDS - 6), k = Math.floor(b);
      const loud = lerp(audio.band(then, k), audio.band(then, k + 1), b - k);
      const rough = noise(i * .55, r * 3.1 + seed % 50);
      const px = W / 2 + (u - .5) * 2 * half, py = y - base[i] * tall * (loud * (.45 + rough * .75) + rough * .06);
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.fillStyle = pal.bg;
    ctx.fill();
    ctx.lineWidth = Math.max(1, H * lerp(.0014, .0046, near));
    ctx.strokeStyle = near > .96 ? pal.fg : mix(mix(pal.bg, pal.b, .5), pal.a, near);
    ctx.stroke();
  }
}

/** A chrome tattoo that keeps growing out of itself. Same blades as the thorn lettering. */
function sigil(ctx, W, H, { t, flow, audio, pal, seed, beats }) {
  const S = Math.min(W, H), folds = [6, 8, 5, 10][(Math.floor(beats / 16) + seed) % 4];
  const kick = audio.pulse(t);
  ctx.translate(W / 2, H / 2);
  ctx.rotate(flow * .09 + easeOut(clamp(1 - kick)) * .1);
  ctx.scale(1 + kick * .05, 1 + kick * .05);
  const shine = ctx.createRadialGradient(0, 0, S * .04, 0, 0, S * .6);
  [[0, pal.fg], [.2, pal.a], [.34, pal.fg], [.4, pal.ink], [.55, pal.b], [.75, pal.fg], [1, pal.a]].forEach(s => shine.addColorStop(...s));
  ctx.fillStyle = shine;
  for (let layer = 0; layer < 4; layer++) {
    const loud = audio.band(t, 3 + layer * 11);
    const r0 = S * (.03 + layer * .07), r1 = S * (.17 + layer * .115 + loud * .09);
    const bend = Math.sin(flow * .5 + layer * 1.7 + seed) * .7 + .35;
    for (let n = 0; n < folds; n++) for (const flip of [1, -1]) {
      ctx.save();
      ctx.rotate((n + (layer % 2) / 2) / folds * TAU);
      ctx.scale(1, flip);
      const pts = Array.from({ length: 9 }, (_, i) => {
        const k = i / 8, a = bend * Math.sin(k * Math.PI) * .55 + k * .16 * (1 + layer * .3);
        return [Math.cos(a) * lerp(r0, r1, k), Math.sin(a) * lerp(r0, r1, k)];
      });
      thorn(ctx, pts, S * (.016 + loud * .016), { barbs: 2, seed: layer * 7 + seed % 13 });
      ctx.restore();
    }
  }
}

/** Two sets of rings sliding over each other. The pattern isn't drawn, it just happens. */
function moire(ctx, W, H, { t, flow, audio, pal, beats }) {
  const S = Math.hypot(W, H), gap = S * .0145, kick = audio.pulse(t);
  const paint = [pal.a, pal.b, pal.c][Math.floor(beats / 8) % 3];
  ctx.lineWidth = gap * (.42 + kick * .16);
  [[pal.fg, 0], [paint, Math.PI]].forEach(([color, side]) => {
    const x = W / 2 + Math.cos(flow * .42 + side) * W * .12, y = H / 2 + Math.sin(flow * .63 + side) * H * .14;
    ctx.strokeStyle = color;
    ctx.globalCompositeOperation = side ? 'difference' : 'source-over';
    ctx.beginPath();
    for (let r = fract(flow * .8) * gap; r < S * .75; r += gap) {
      const squash = 1 + .16 * Math.sin(r / S * 9 - flow * 1.4 + side) * (.5 + audio.bass(t));
      ctx.moveTo(x + r * squash, y);
      ctx.ellipse(x, y, r * squash, r / squash, 0, 0, TAU);
    }
    ctx.stroke();
  });
  ctx.globalCompositeOperation = 'source-over';
}

/** A lumpy planet made of dots, throwing off a ring for every beat. */
function orb(ctx, W, H, { t, flow, audio, pal }) {
  const S = Math.min(W, H), cell = S / 62, R = S * (.27 + audio.bass(t) * .035);
  const cols = Math.ceil(W / cell / 2), rows = Math.ceil(H / cell / 2), rings = audio.recentBeats(t, 6);
  const lx = Math.cos(flow * .5) * .7, ly = -.45, lz = .62;
  const groups = new Map([[pal.a, []], [pal.b, []], [pal.fg, []], [mix(pal.bg, pal.c, .75), []]]);
  const dim = mix(pal.bg, pal.c, .75);
  ctx.translate(W / 2, H / 2);
  for (let r = -rows; r <= rows; r++) for (let c = -cols; c <= cols; c++) {
    const x = c * cell, y = r * cell, d = Math.hypot(x, y);
    const bump = 1 + (noise(Math.atan2(y, x) * 1.6 + 9, flow * .9) - .5) * .35 * (.4 + audio.mid(t));
    const k = d / (R * bump);
    let v = 0, color;
    if (k < 1) {
      const nx = x / R, ny = y / R, nz = Math.sqrt(1 - k * k);
      const land = noise(nx * 3 + flow * .8 + 40, ny * 3 + 40);
      v = clamp(.16 + (nx * lx + ny * ly + nz * lz) * .85) * (.65 + land * .6);
      color = land > .56 ? pal.b : v > .82 ? pal.fg : pal.a;
    } else {
      for (const age of rings) {
        const edge = Math.abs(d - R - age * S * .62) / (cell * 2.2);
        if (edge < 1) v = Math.max(v, (1 - edge) * Math.exp(-age * 1.1) * .9);
      }
      if (hash(c + 300, r + 300) > .988) v = Math.max(v, .2 + .4 * audio.high(t));
      color = v > .55 ? pal.fg : dim;
    }
    if (v > .05) groups.get(color).push(x, y, cell * .5 * Math.sqrt(clamp(v)));
  }
  for (const [color, dots] of groups) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < dots.length; i += 3) { ctx.moveTo(dots[i] + dots[i + 2], dots[i + 1]); ctx.arc(dots[i], dots[i + 1], dots[i + 2], 0, TAU); }
    ctx.fill();
  }
}

// how lively each one is: 0 for the quiet bits, 1 for the drop
export const BREAKS = { tunnel: [tunnel, .95], ridges: [ridges, .45], sigil: [sigil, .7], moire: [moire, .85], orb: [orb, .4], ...MATHS, ...SLOW, ...PEOPLE };
