// Breakdown visuals made of maths. Curves, fractals, fields, four-dimensional cubes.
//
// Same deal as breaks.js: (ctx, W, H, f), and the picture may only depend on f. The useful bits:
//   f.t, f.flow      seconds, and seconds that run faster when it's loud
//   f.kick/snare/hat 1 on the hit, fading to 0
//   f.tune           how high the melody sits, 0..1
//   f.drive          how full-on this part of the song is, 0..1
//   f.band(0..1)     loudness of one slice of the sound, low to high
//   f.beats, f.snares  how many so far, for things that should change on a hit
//   f.pal, f.seed
import { clamp, easeOut, fract, hash, lerp, mix, noise, TAU } from './paint.js';

const PHI = Math.PI * (3 - Math.sqrt(5));
const cols3 = pal => [pal.a, pal.b, pal.c];
const centre = (ctx, W, H) => ctx.translate(W / 2, H / 2);

/** Fill lots of little squares, sorted by colour first because switching colour is slow. */
function cells(ctx, W, H, rows, colors, at) {
  const size = H / rows, cols = Math.ceil(W / size), piles = colors.map(() => []);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const [v, color] = at((c + .5 - cols / 2) * size / H, (r + .5) / rows - .5, c, r);
    if (v > .04) piles[color].push(c, r, Math.min(1, v));
  }
  piles.forEach((list, i) => {
    ctx.fillStyle = colors[i];
    for (let k = 0; k < list.length; k += 3) { const s = size * .94 * Math.sqrt(list[k + 2]); ctx.fillRect((list[k] + .5) * size - s / 2, (list[k + 1] + .5) * size - s / 2, s, s); }
  });
}
const project = (x, y, z, S, away = 3.2) => { const k = S * 1.1 / (away + z); return [x * k, y * k, k / S]; };
const spin = (p, a, b) => {
  let [x, y, z] = p;
  [x, z] = [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)];
  [y, z] = [y * Math.cos(b) - z * Math.sin(b), y * Math.sin(b) + z * Math.cos(b)];
  return [x, y, z];
};

/** Four pendulums holding one pen. */
function harmonograph(ctx, W, H, f) {
  const S = Math.min(W, H) * .46, n = 1500, r = [2, 3, 3, 4, 5][f.seed % 5], q = [3, 2, 4, 3, 4][f.seed % 5];
  centre(ctx, W, H);
  ctx.lineWidth = S * .005 * (1 + f.kick); ctx.lineJoin = 'round';
  const point = i => {
    const u = i / 24, fade = Math.exp(-u * .018);
    return [S * fade * (.62 * Math.sin(u * r + f.flow * .5) + .38 * Math.sin(u * (q + .006) + f.tune * 2)) * W / H * .7, S * fade * (.62 * Math.sin(u * q + f.flow * .3) + .38 * Math.cos(u * (r + .009)))];
  };
  for (let k = 0; k < 12; k++) {
    ctx.strokeStyle = mix(f.pal.bg, cols3(f.pal)[k % 3], .35 + f.band(k / 12) * .65);
    ctx.beginPath();
    for (let i = k * n / 12; i <= (k + 1) * n / 12; i++) ctx.lineTo(...point(i));
    ctx.stroke();
  }
}

/** Maurer rose: walk round a flower in steps that are slightly too big. */
function rose(ctx, W, H, f) {
  const S = Math.min(W, H) * .47, step = Math.floor(f.beats / 4), petals = 2 + Math.floor(hash(step, f.seed) * 6), jump = 29 + Math.floor(hash(f.seed, step) * 60) + f.tune * .8;
  centre(ctx, W, H);
  ctx.rotate(f.flow * .1);
  ctx.lineJoin = 'round';
  [[f.pal.a, 1, S * .0045, jump], [f.pal.fg, .9 + f.kick * .1, S * .009, 1]].forEach(([color, size, width, d]) => {
    ctx.strokeStyle = color; ctx.lineWidth = width * (1 + f.snare);
    ctx.beginPath();
    for (let i = 0; i <= 360; i++) { const a = i * d * TAU / 360, r = S * size * Math.sin(petals * a) * (.8 + f.band(i / 360) * .25); ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    ctx.stroke();
  });
}

/** Seeds packed the way a sunflower does it. Nudge the angle a hair and everything unravels. */
function sunflower(ctx, W, H, f) {
  const n = 900, R = Math.hypot(W, H) * .5, angle = PHI + Math.sin(f.flow * .16) * .012 + (f.tune - .5) * .004;
  centre(ctx, W, H);
  ctx.rotate(f.flow * .08);
  cols3(f.pal).concat(f.pal.fg).forEach((color, k) => {
    ctx.fillStyle = color; ctx.beginPath();
    for (let i = k; i < n; i += 4) {
      const u = i / n, r = R * Math.sqrt(u), a = i * angle, ring = Math.exp(-(((u - (1 - f.kick) * 1.1) * 8) ** 2));
      const s = R * (.006 + f.band(u) * .02 + ring * .012) * (.5 + u);
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      ctx.moveTo(x + s, y); ctx.arc(x, y, s, 0, TAU);
    }
    ctx.fill();
  });
}

/** Ink dropped into moving water. */
function currents(ctx, W, H, f) {
  const n = 420, zoom = 2.4 / H, len = H * .012 * (1 + f.drive);
  ctx.lineCap = 'round';
  for (let k = 0; k < 4; k++) {
    ctx.strokeStyle = [f.pal.a, f.pal.b, f.pal.c, f.pal.fg][k];
    ctx.lineWidth = H * (.0022 + f.band(k / 4 + .1) * .006);
    ctx.beginPath();
    for (let i = k; i < n; i += 4) {
      const life = fract(hash(i, 5) + f.flow * .13);
      let x = hash(i, f.seed % 99) * W, y = hash(i + 700, f.seed % 99) * H;
      const steps = Math.floor(26 * Math.sin(life * Math.PI));
      ctx.moveTo(x, y);
      for (let s = 0; s < steps; s++) {
        const a = noise(x * zoom + 20, y * zoom + f.flow * .12 + 20) * TAU * 1.9 + f.snare * .5;
        x += Math.cos(a) * len; y += Math.sin(a) * len;
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
  }
}

/** Peter de Jong's attractor: one point bouncing around a formula ten thousand times. */
function attractor(ctx, W, H, f) {
  const p = [1.4, -2.3, 2.4, -2.1].map((v, i) => v + Math.sin(f.flow * (.11 + i * .03) + f.seed % 7 + i) * .55), S = H * .235 * (1 + f.kick * .06);
  centre(ctx, W, H);
  const dot = Math.max(1, H / 330), piles = [[], [], []];
  let x = .1, y = .1;
  for (let i = 0; i < 15000; i++) {
    const nx = Math.sin(p[0] * y) - Math.cos(p[1] * x), ny = Math.sin(p[2] * x) - Math.cos(p[3] * y);
    piles[Math.hypot(nx - x, ny - y) < 1.3 ? 0 : nx * ny > 0 ? 1 : 2].push(nx, ny);
    x = nx; y = ny;
  }
  piles.forEach((list, k) => {
    ctx.fillStyle = [f.pal.a, f.pal.fg, f.pal.b][k]; ctx.globalAlpha = Math.min(1, .75 + .2 * f.band(k / 3 + .15));
    ctx.beginPath();
    for (let i = 0; i < list.length; i += 2) ctx.rect(list[i] * S * 1.35, list[i + 1] * S, dot, dot);
    ctx.fill();
  });
}

/** Lorenz's butterfly, the one that started chaos theory. */
function butterfly(ctx, W, H, f) {
  let x = .1 + hash(f.seed, 1), y = 0, z = 20;
  const dt = .007, n = 3000, rho = 26 + f.tune * 5, pts = [];
  for (let i = 0; i < n; i++) {
    const dx = 10 * (y - x), dy = x * (rho - z) - y, dz = x * y - 8 / 3 * z;
    x += dx * dt; y += dy * dt; z += dz * dt;
    if (i > 100) { const [a, b, c] = spin([x / 18, (z - 25) / 18, y / 18], f.flow * .35, .2); pts.push(project(a, -b, c, H * .85)); }
  }
  centre(ctx, W, H);
  ctx.lineJoin = 'round';
  const head = fract(f.flow * .12);
  for (let k = 0; k < 40; k++) {
    const u = k / 40, near = Math.exp(-(((fract(u - head + .5) - .5) * 9) ** 2));
    ctx.strokeStyle = mix(mix(f.pal.bg, cols3(f.pal)[k % 3], .3 + f.band(u) * .6), f.pal.fg, near);
    ctx.lineWidth = H * (.002 + near * .007 + f.kick * .002);
    ctx.beginPath();
    for (let i = Math.floor(u * pts.length); i <= Math.min(pts.length - 1, (u + 1 / 40) * pts.length); i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.stroke();
  }
}

/** One branch, copied onto itself nine times, then mirrored round a circle. */
function tree(ctx, W, H, f) {
  const lean = .32 + f.tune * .45 + Math.sin(f.flow * .5) * .1, arms = 3 + f.seed % 4, S = Math.min(W, H);
  const levels = Array.from({ length: 9 }, () => new Path2D());
  const grow = (x, y, a, len, d) => {
    if (d >= 9) return;
    const nx = x + Math.cos(a) * len, ny = y + Math.sin(a) * len;
    levels[d].moveTo(x, y); levels[d].lineTo(nx, ny);
    const sway = Math.sin(f.flow * 1.6 + d) * .05 + f.snare * .06 * (d % 2 ? 1 : -1);
    grow(nx, ny, a - lean + sway, len * .74, d + 1);
    grow(nx, ny, a + lean * .85 + sway, len * .7, d + 1);
  };
  grow(0, 0, 0, S * .15 * (1 + f.kick * .08), 0);
  centre(ctx, W, H);
  ctx.lineCap = 'round';
  for (let n = 0; n < arms; n++) {
    ctx.save(); ctx.rotate(n / arms * TAU + f.flow * .07);
    levels.forEach((path, d) => { ctx.strokeStyle = d > 6 ? f.pal.fg : mix(f.pal.a, f.pal.b, d / 7); ctx.lineWidth = S * .014 * .72 ** d * (1 + f.band(d / 9)); ctx.stroke(path); });
    ctx.restore();
  }
}

/** Hilbert's curve: one line that visits every square. The song runs along it. */
function hilbert(ctx, W, H, f) {
  const order = 32, S = Math.max(W, H) * 1.02, size = S / order, total = order * order;
  const place = d => {
    let x = 0, y = 0;
    for (let s = 1, t = d; s < order; s *= 2) {
      const rx = 1 & (t / 2), ry = 1 & (t ^ rx);
      if (!ry) { if (rx) { x = s - 1 - x; y = s - 1 - y; } [x, y] = [y, x]; }
      x += s * rx; y += s * ry; t = Math.floor(t / 4);
    }
    return [(x + .5) * size, (y + .5) * size];
  };
  ctx.translate(W / 2 - S / 2, H / 2 - S / 2);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const at = fract(f.flow * .05), parts = 128;
  for (let k = 0; k < parts; k++) {
    const u = k / parts, wave = f.bandAgo(fract(u * 3), fract(at - u) * 1.5), lit = Math.exp(-(((fract(u - at + .5) - .5) * 12) ** 2));
    ctx.strokeStyle = mix(mix(f.pal.bg, cols3(f.pal)[Math.floor(u * 9) % 3], .25 + wave * .7), f.pal.fg, lit);
    ctx.lineWidth = size * (.12 + wave * .42 + lit * .2);
    ctx.beginPath();
    for (let i = k * total / parts; i <= Math.min(total - 1, (k + 1) * total / parts); i++) ctx.lineTo(...place(i));
    ctx.stroke();
  }
}

/** Truchet tiles: a single quarter-circle tile, turned at random. Snares turn a few more. */
function truchet(ctx, W, H, f) {
  const size = H / 7, cols = Math.ceil(W / size) + 1;
  for (const [width, color] of [[.44, f.pal.b], [.3, f.pal.bg], [.18, f.pal.a], [.06, f.pal.fg]]) {
    ctx.strokeStyle = color; ctx.lineWidth = size * width * (.85 + f.bass * .25);
    ctx.beginPath();
    for (let y = -1; y < 8; y++) for (let x = -1; x < cols; x++) {
      const moved = f.snares + Math.floor(hash(x, y) * 7), since = moved % 7 === 0 ? easeOut(1 - f.snare) : 1;
      const turn = Math.floor(hash(x + Math.floor(moved / 7) * 13, y + f.seed % 77) * 4) + since;
      const cx = (x + .5) * size, cy = (y + .5) * size, a = turn * Math.PI / 2;
      for (const s of [1, -1]) {
        const ox = cx + s * (Math.cos(a) - Math.sin(a)) * size / 2, oy = cy + s * (Math.sin(a) + Math.cos(a)) * size / 2, from = a + Math.PI + (s < 0 ? Math.PI : 0);
        ctx.moveTo(ox + Math.cos(from) * size / 2, oy + Math.sin(from) * size / 2);
        ctx.arc(ox, oy, size / 2, from, from + Math.PI / 2);
      }
    }
    ctx.stroke();
  }
}

/** Stained glass. Every pane belongs to the nearest of a few drifting points. */
function glass(ctx, W, H, f) {
  const n = 22, pts = Array.from({ length: n }, (_, i) => [(noise(i * 7.3, f.flow * .16 + 9) - .5) * 2.6, (noise(i * 3.1 + 50, f.flow * .16) - .5) * 1.7]);
  const shades = [f.pal.fg, ...cols3(f.pal), ...cols3(f.pal).map(c => mix(f.pal.bg, c, .55))];
  cells(ctx, W, H, 78, shades, (x, y) => {
    let one = 9, two = 9, who = 0;
    for (let i = 0; i < n; i++) { const d = Math.hypot(x - pts[i][0], y - pts[i][1]); if (d < one) { two = one; one = d; who = i; } else if (d < two) two = d; }
    const edge = two - one;
    if (edge < .012 + f.kick * .02) return [1, 0];
    return [clamp(.25 + f.band(who / n) * .9) * (.55 + Math.min(.45, edge * 3)), 1 + (who + (f.band(who / n) > .6 ? 0 : 3)) % 6];
  });
}

/** Blobs that merge when they get close. */
function blobs(ctx, W, H, f) {
  const n = 9, balls = Array.from({ length: n }, (_, i) => [Math.sin(f.flow * (.3 + hash(i, 3) * .5) + i * 2) * .72, Math.cos(f.flow * (.25 + hash(i, 8) * .5) + i) * .4, .1 + f.band(i / n) * .012]);
  const shades = [f.pal.fg, f.pal.a, f.pal.b, mix(f.pal.bg, f.pal.c, .6), mix(f.pal.bg, f.pal.c, .28)];
  cells(ctx, W, H, 84, shades, (x, y) => {
    let sum = 0;
    for (const [bx, by, r] of balls) sum += r * r / ((x - bx) ** 2 + (y - by) ** 2 + .0008);
    sum *= 1 + f.kick * .06; // any more and the whole screen flashes
    return sum > 2.6 ? [1, 0] : sum > 1.2 ? [1, 1] : sum > .8 ? [.9, 2] : sum > .5 ? [.6, 3] : [sum, 4];
  });
}

/** A map of hills that don't exist. The melody raises the sea. */
function contours(ctx, W, H, f) {
  const cols = 72, rows = 42, w = W / cols, h = H / rows, v = new Float32Array((cols + 1) * (rows + 1));
  for (let y = 0; y <= rows; y++) for (let x = 0; x <= cols; x++) v[y * (cols + 1) + x] = noise(x * .085 + f.flow * .12, y * .1 + 7) * .7 + noise(x * .2, y * .22 - f.flow * .2) * .3;
  ctx.lineCap = 'round';
  for (let k = 0; k < 13; k++) {
    const level = .14 + (k + fract(f.flow * .25)) * .056;
    ctx.strokeStyle = k % 4 === 0 ? f.pal.fg : cols3(f.pal)[k % 3];
    ctx.lineWidth = H * (.0016 + f.band(k / 13) * .008);
    ctx.beginPath();
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const i = y * (cols + 1) + x, a = v[i] - level, b = v[i + 1] - level, c = v[i + cols + 2] - level, d = v[i + cols + 1] - level, hit = [];
      if (a * b < 0) hit.push([x + a / (a - b), y]); if (b * c < 0) hit.push([x + 1, y + b / (b - c)]);
      if (d * c < 0) hit.push([x + d / (d - c), y + 1]); if (a * d < 0) hit.push([x, y + a / (a - d)]);
      for (let n = 0; n + 1 < hit.length; n += 2) { ctx.moveTo(hit[n][0] * w, hit[n][1] * h); ctx.lineTo(hit[n + 1][0] * w, hit[n + 1][1] * h); }
    }
    ctx.stroke();
  }
}

/** Julia sets. The number that shapes it follows the tune. */
function julia(ctx, W, H, f) {
  const a = f.flow * .22 + f.seed % 6, r = .7885 - .02 * f.kick, cx = r * Math.cos(a) * (.96 + f.tune * .06), cy = r * Math.sin(a);
  const shades = [f.pal.fg, f.pal.b, f.pal.a, f.pal.c, mix(f.pal.bg, f.pal.c, .5), mix(f.pal.bg, f.pal.c, .25)], zoom = 2.5 - f.bass * .2;
  cells(ctx, W, H, 100, shades, (u, v) => {
    let x = u * zoom, y = v * zoom, i = 0;
    for (; i < 36 && x * x + y * y < 6; i++) [x, y] = [x * x - y * y + cx, 2 * x * y + cy];
    return i === 36 ? [.2, 4] : i > 20 ? [1, 0] : i > 13 ? [1, 1] : i > 8 ? [.95, 2] : i > 5 ? [.8, 3] : i > 3 ? [.6, 4] : [.35, 5];
  });
}

/** One row of cells, one tiny rule, applied over and over. */
function automaton(ctx, W, H, f) {
  const rows = 60, size = H / rows, cols = Math.ceil(W / size), scroll = f.flow * 6, top = Math.floor(scroll), rule = [30, 90, 110, 150, 45, 105, 73][(f.seed + Math.floor(top / 120)) % 7];
  const block = Math.floor(top / 60) * 60;
  let row = Uint8Array.from({ length: cols }, (_, i) => rule === 90 || rule === 150 ? i === cols >> 1 ? 1 : 0 : hash(i, block + f.seed % 91) > .5 ? 1 : 0);
  const piles = new Map();
  for (let y = block; y <= top + rows; y++) {
    if (y >= top) for (let x = 0; x < cols; x++) if (row[x]) {
      const v = f.band(Math.abs(x / cols - .5) * 1.9), color = v > .75 ? f.pal.fg : v > .45 ? f.pal.a : v > .22 ? f.pal.b : mix(f.pal.bg, f.pal.c, .5);
      if (!piles.has(color)) piles.set(color, []);
      piles.get(color).push(x * size, (y - scroll) * size, size * Math.min(1, .5 + v * .26 + f.kick * .22)); // the whole wall swells on a hit
    }
    row = row.map((v, x) => rule >> (row[(x + cols - 1) % cols] << 2 | v << 1 | row[(x + 1) % cols]) & 1);
  }
  for (const [color, list] of piles) { ctx.fillStyle = color; for (let i = 0; i < list.length; i += 3) ctx.fillRect(list[i], list[i + 1], list[i + 2], list[i + 2]); }
}

/** Sand on a metal plate that's being played like a violin. The pattern is the note. */
function chladni(ctx, W, H, f) {
  const step = Math.floor(f.beats / 2), pickOne = s => [1 + Math.floor(hash(s, f.seed) * 6 + f.tune * 2), 2 + Math.floor(hash(f.seed, s + 40) * 7)];
  const [n, m] = pickOne(step), k = Math.PI * 1.15, wide = .16 + f.kick * .2;
  cells(ctx, W, H, 104, [f.pal.fg, f.pal.a, mix(f.pal.bg, f.pal.b, .4)], (x, y, c, r) => {
    const v = Math.cos(n * k * x) * Math.cos(m * k * y) - Math.cos(m * k * x) * Math.cos(n * k * y) + (n === m ? Math.sin(n * k * x) : 0);
    const near = Math.abs(v) / wide, grain = hash(c + Math.floor(f.t * 12), r);
    return near < 1 && grain > near * .8 ? [1 - near * .5, near < .45 ? 0 : 1] : [.05 + grain * .1 * f.high, 2];
  });
}

/** Five stones in a pond, each tuned to its own part of the music. */
function pond(ctx, W, H, f) {
  const src = Array.from({ length: 5 }, (_, i) => [Math.cos(i * 1.257 + f.flow * .1) * .6, Math.sin(i * 1.257 + f.flow * .1) * .34, .2 + f.band(i / 5 + .05), 34 + i * 9]);
  const up = [f.pal.fg, f.pal.a, mix(f.pal.bg, f.pal.a, .5), mix(f.pal.bg, f.pal.c, .7), mix(f.pal.bg, f.pal.c, .35)];
  cells(ctx, W, H, 88, up, (x, y) => {
    let sum = 0;
    for (const [sx, sy, loud, pitch] of src) { const d = Math.hypot(x - sx, y - sy); sum += Math.sin(d * pitch - f.flow * 5) * loud / (1 + d * 3); }
    return sum > 1.1 ? [1, 0] : sum > .5 ? [.9, 1] : sum > 0 ? [.6, 2] : sum > -.6 ? [.55, 4] : [.8, 3];
  });
}

/** A knot tied round a doughnut. */
function knot(ctx, W, H, f) {
  const [p, q] = [[2, 3], [3, 5], [2, 7], [5, 3], [4, 7]][(f.seed + Math.floor(f.beats / 32)) % 5], n = 460, S = Math.min(W, H) * .95;
  const pts = Array.from({ length: n }, (_, i) => {
    const a = i / n * TAU, r = 1 + .42 * Math.cos(q * a) * (1 + f.bass * .15);
    return [...project(...spin([r * Math.cos(p * a), r * Math.sin(p * a), .42 * Math.sin(q * a)], f.flow * .5, .6 + Math.sin(f.flow * .3) * .5), S), i];
  }).sort((a, b) => a[2] - b[2]);
  centre(ctx, W, H);
  for (const [x, y, k, i] of pts) {
    const loud = f.band(fract(i / n * 4)), r = S * .07 * k * (1 + loud * .35 + f.kick * .15);
    ctx.fillStyle = f.pal.ink; ctx.beginPath(); ctx.arc(x, y, r * 1.18, 0, TAU); ctx.fill();
    ctx.fillStyle = mix(mix(f.pal.bg, cols3(f.pal)[Math.floor(i / n * 12) % 3], clamp(k * 2.6 - .1)), f.pal.fg, clamp(loud - .5) * .8); ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }
}

/** A cube with one dimension too many. */
function hypercube(ctx, W, H, f) {
  const S = Math.min(W, H) * 1.05;
  centre(ctx, W, H);
  ctx.lineCap = 'round';
  for (let copy = 3; copy >= 0; copy--) {
    const time = f.flow * .5 - copy * .1, size = (.62 + copy * .3) * (1 + f.kick * .1 * (copy ? 1 : 1.6));
    const pts = Array.from({ length: 16 }, (_, i) => {
      let [x, y, z, w] = [1, 2, 4, 8].map(b => i & b ? 1 : -1);
      [x, w] = [x * Math.cos(time) - w * Math.sin(time), x * Math.sin(time) + w * Math.cos(time)];
      [y, z] = [y * Math.cos(time * .7 + f.tune) - z * Math.sin(time * .7 + f.tune), y * Math.sin(time * .7 + f.tune) + z * Math.cos(time * .7 + f.tune)];
      const k = size / (2.6 - w * .7);
      return project(x * k * 1.5, y * k * 1.5, z * k, S);
    });
    ctx.strokeStyle = copy ? mix(f.pal.bg, cols3(f.pal)[copy - 1], .75 - copy * .12) : f.pal.fg;
    ctx.lineWidth = S * (copy ? .004 : .009) * (1 + f.snare * .6);
    ctx.beginPath();
    for (let i = 0; i < 16; i++) for (const b of [1, 2, 4, 8]) if (!(i & b)) { ctx.moveTo(pts[i][0], pts[i][1]); ctx.lineTo(pts[i | b][0], pts[i | b][1]); }
    ctx.stroke();
    if (!copy) pts.forEach(([x, y, k], i) => { ctx.fillStyle = cols3(f.pal)[i % 3]; ctx.beginPath(); ctx.arc(x, y, S * .05 * k * (1 + f.band(i / 16)), 0, TAU); ctx.fill(); });
  }
}

/** Punch it. */
function warp(ctx, W, H, f) {
  const R = Math.hypot(W, H) * .55, z = f.flow * .55;
  centre(ctx, W, H);
  ctx.rotate(Math.sin(f.flow * .2) * .3);
  ctx.lineCap = 'round';
  for (let k = 0; k < 4; k++) {
    ctx.strokeStyle = [f.pal.fg, f.pal.a, f.pal.b, f.pal.c][k];
    for (let layer = 0; layer < 3; layer++) {
      ctx.lineWidth = R * .003 * (layer + 1) * (1 + f.band(k / 4)); ctx.beginPath();
      for (let i = k * 60 + layer * 20; i < k * 60 + layer * 20 + 20; i++) for (let copy = 0; copy < 3; copy++) {
        const depth = fract(hash(i, copy + 3) + z * (.5 + hash(i, copy) * .5));
        if (Math.floor(depth * 3) !== layer) continue;
        const a = hash(i + 200, copy) * TAU + (hash(i, 77) - .5) * f.flow * .1, r = R * depth ** 2.4 + R * .03, tail = r * (.06 + f.drive * .22 + f.kick * .2) * depth;
        ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); ctx.lineTo(Math.cos(a) * (r + tail), Math.sin(a) * (r + tail));
      }
      ctx.stroke();
    }
  }
}

/** Stars wound up into arms. */
function galaxy(ctx, W, H, f) {
  const R = Math.hypot(W, H) * .48, arms = 2 + f.seed % 3, tilt = .52 + Math.sin(f.flow * .15) * .2;
  centre(ctx, W, H);
  ctx.rotate(-.35);
  [f.pal.fg, f.pal.a, f.pal.b, mix(f.pal.bg, f.pal.c, .8)].forEach((color, k) => {
    ctx.fillStyle = color; ctx.beginPath();
    for (let i = k; i < 2600; i += 4) {
      const u = Math.sqrt(hash(i, 3)), arm = i % arms / arms * TAU, spread = (hash(i, 9) - .5) * (hash(i, 12)) * 1.7 * (1.1 - u);
      const a = arm + u * 5.2 + spread - f.flow * (.5 - u * .28), r = u * R * (1 + f.kick * .05 * (1 - u));
      const s = R * (.0016 + hash(i, 31) * .0035) * (1 + f.band(u) * 1.8);
      ctx.rect(Math.cos(a) * r, Math.sin(a) * r * tilt, s, s);
    }
    ctx.fill();
  });
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, R * (.16 + f.bass * .08));
  glow.addColorStop(0, f.pal.fg); glow.addColorStop(.35, f.pal.b + '88'); glow.addColorStop(1, f.pal.b + '00');
  ctx.fillStyle = glow; ctx.scale(1, tilt + .15); ctx.beginPath(); ctx.arc(0, 0, R * .3, 0, TAU); ctx.fill();
}

/** One formula for starfish, triangles, flowers and everything in between. */
function supershape(ctx, W, H, f) {
  const S = Math.hypot(W, H) * .5, now = Math.floor(f.beats / 4), k = easeOut(clamp(f.sinceBeat * (f.beats % 4 ? 9 : 2.2)));
  const params = s => [2 + Math.floor(hash(s, f.seed) * 10), .3 + hash(s, 5) * 1.6, .4 + hash(s, 9) * 1.6, .4 + hash(s, 13) * 1.6];
  const [m, n1, n2, n3] = params(now).map((v, i) => lerp(params(now - 1)[i], v, k));
  centre(ctx, W, H);
  ctx.lineJoin = 'round';
  for (let ring = 22; ring > 0; ring--) {
    const u = ring / 22, loud = f.bandAgo(u * .8, u * .5);
    ctx.beginPath();
    for (let i = 0; i <= 200; i++) {
      const a = i / 200 * TAU, r = Math.pow(Math.pow(Math.abs(Math.cos(m * a / 4)), n2) + Math.pow(Math.abs(Math.sin(m * a / 4)), n3), -1 / n1 / 1.6);
      const R = S * u ** 1.2 * Math.min(1.6, r) * (.8 + loud * .22), turn = a + f.flow * .12 + u * Math.sin(f.flow * .3) * 1.1;
      ctx.lineTo(Math.cos(turn) * R, Math.sin(turn) * R);
    }
    ctx.closePath();
    ctx.fillStyle = [f.pal.bg, f.pal.a, f.pal.bg, f.pal.b, f.pal.bg, f.pal.c][(ring + Math.floor(f.beats / 4)) % 6];
    ctx.fill();
  }
}

/** Nails and thread. Two points race round a shape with a string between them. */
function threads(ctx, W, H, f) {
  const S = Math.min(W, H) * .47, n = 220, times = 2 + (f.flow * .09 + f.seed) % 7;
  centre(ctx, W, H);
  ctx.rotate(f.flow * .05);
  for (let k = 0; k < 3; k++) {
    ctx.strokeStyle = cols3(f.pal)[k]; ctx.globalAlpha = .45 + f.band(k / 3 + .1) * .5; ctx.lineWidth = S * .0035 * (1 + f.kick);
    ctx.beginPath();
    for (let i = k; i < n; i += 3) {
      const a = i / n * TAU, b = a * times, r = S * (1 + f.band(i / n) * .1);
      ctx.moveTo(Math.cos(a) * r * 1.25, Math.sin(a) * r); ctx.lineTo(Math.cos(b) * r * 1.25, Math.sin(b) * r);
    }
    ctx.stroke();
  }
}

/** The chaos game: jump part way to a random corner, seven thousand times. Order appears anyway. */
function chaos(ctx, W, H, f) {
  const corners = 3 + (f.seed + Math.floor(f.beats / 16)) % 4, S = Math.min(W, H) * .5, hop = [.5, .58, .618, .667][corners - 3] - f.kick * .03 + (f.tune - .5) * .04;
  centre(ctx, W, H);
  ctx.rotate(f.flow * .12 - Math.PI / 2);
  const piles = [[], [], []], dot = H / 380;
  let x = 0, y = 0;
  for (let i = 0; i < 9000; i++) {
    const c = Math.floor(hash(i, 1234) * corners), a = c / corners * TAU + Math.hypot(x, y) * Math.sin(f.flow * .3) * .5;
    x += (Math.cos(a) - x) * hop; y += (Math.sin(a) - y) * hop;
    if (i > 10) piles[c % 3].push(x, y);
  }
  piles.forEach((list, k) => { ctx.fillStyle = [f.pal.a, f.pal.fg, f.pal.b][k]; ctx.beginPath(); for (let i = 0; i < list.length; i += 2) ctx.rect(list[i] * S * 1.15, list[i + 1] * S * 1.15, dot, dot); ctx.fill(); });
}

/** Look down the tube, turn slowly. */
function kaleidoscope(ctx, W, H, f) {
  const n = 6 + f.seed % 3 * 2, R = Math.hypot(W, H) * .52, wedge = TAU / n;
  const bits = Array.from({ length: 13 }, (_, i) => {
    const r = R * (.08 + hash(i, f.seed % 50) * .85), a = wedge * hash(i + 30, f.seed % 50) * .5 + Math.sin(f.flow * .4 + i) * .12, s = R * (.05 + hash(i, 60) * .13) * (.85 + f.band(i / 13) * .4);
    const path = new Path2D(), sides = 3 + i % 3;
    for (let k = 0; k < sides; k++) { const t = k / sides * TAU + f.flow * (hash(i, 61) - .5) * 2 + f.snare * .4; path.lineTo(Math.cos(a) * r + Math.cos(t) * s, Math.sin(a) * r + Math.sin(t) * s); }
    path.closePath();
    return [path, [f.pal.a, f.pal.b, f.pal.c, f.pal.fg][i % 4]];
  });
  centre(ctx, W, H);
  ctx.rotate(f.flow * .1);
  for (let k = 0; k < n; k++) for (const flip of [1, -1]) { ctx.save(); ctx.rotate(k * wedge); ctx.scale(1, flip); for (const [path, color] of bits) { ctx.fillStyle = color; ctx.fill(path); } ctx.restore(); }
}

/** A city whose skyline is the equaliser. */
function city(ctx, W, H, f) {
  const n = 13, w = Math.max(W / 21, H / 15), h = w * .5;
  ctx.translate(W / 2, H * .44 - n * h * .42);
  for (let sum = 0; sum < n * 2 - 1; sum++) for (let x = Math.max(0, sum - n + 1); x <= Math.min(n - 1, sum); x++) {
    const y = sum - x, d = Math.hypot(x - 6, y - 6), v = f.bandAgo(hash(x, y) * .9, d * .045), tall = w * (.15 + v * 1.5 + hash(x, y + f.seed % 60) * .5 + f.kick * 1.3 * Math.max(0, 1 - d * .07));
    const px = (x - y) * w * .8, py = (x + y) * h * .8, s = w * .74, top = mix(cols3(f.pal)[(x * 3 + y * 5 + f.seed) % 3], f.pal.fg, clamp(v - .55) * 1.4), t = h * .74;
    const face = (color, ...pts) => { ctx.fillStyle = color; ctx.beginPath(); pts.forEach(p => ctx.lineTo(px + p[0], py + p[1])); ctx.fill(); };
    face(mix(f.pal.bg, top, .32), [-s, -tall], [0, t - tall], [0, t], [-s, 0]);
    face(mix(f.pal.bg, top, .58), [s, -tall], [0, t - tall], [0, t], [s, 0]);
    face(top, [0, -t - tall], [s, -tall], [0, t - tall], [-s, -tall]);
  }
}

/** The sound itself, bent into a sun, with the last second trailing outwards. */
function corona(ctx, W, H, f) {
  const S = Math.min(W, H), n = 96, r0 = S * (.15 + f.bass * .03);
  centre(ctx, W, H);
  ctx.rotate(f.flow * .1);
  ctx.lineCap = 'round';
  for (let ring = 7; ring >= 0; ring--) {
    ctx.strokeStyle = ring ? mix(f.pal.bg, mix(f.pal.a, f.pal.c, ring / 7), 1 - ring * .11) : f.pal.fg;
    ctx.lineWidth = S * (.011 - ring * .0009);
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const v = f.bandAgo(Math.abs(i / n * 2 - 1) * .92, ring * .075), a = i / n * TAU + Math.PI / 2 + ring * .02, from = r0 * (1 + ring * .3), to = from + S * (.01 + v * .16);
      ctx.moveTo(Math.cos(a) * from, Math.sin(a) * from); ctx.lineTo(Math.cos(a) * to, Math.sin(a) * to);
    }
    ctx.stroke();
  }
  ctx.fillStyle = f.pal.b; ctx.beginPath(); ctx.arc(0, 0, r0 * .82 * (1 + f.kick * .1), 0, TAU); ctx.fill();
}

/** Honeycomb with something moving underneath. */
function hive(ctx, W, H, f) {
  const r = H / 19, dx = r * 1.732, piles = new Map();
  for (let y = -1; y < H / r / 1.5 + 1; y++) for (let x = -1; x < W / dx + 1; x++) {
    const cx = (x + (y & 1) / 2) * dx, cy = y * r * 1.5, d = Math.hypot(cx - W / 2, cy - H / 2) / H;
    const v = clamp(f.bandAgo(hash(x, y) * .85, d * .9) * .16 + .42 + Math.exp(-(((d - (1 - f.kick) * 1.3) * 8) ** 2)) * .3), color = v > .84 ? f.pal.fg : cols3(f.pal)[Math.floor(noise(x * .23 + f.flow * .2, y * .23) * 5.9) % 3];
    if (!piles.has(color)) piles.set(color, new Path2D());
    for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + Math.PI / 6, s = r * (.16 + v * .78); piles.get(color)[k ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * s, cy + Math.sin(a) * s); }
    piles.get(color).closePath();
  }
  for (const [color, path] of piles) { ctx.fillStyle = color; ctx.fill(path); }
}

const packs = new Map();
/** Circles, each as big as it could be without touching the others. */
function pebbles(ctx, W, H, f) {
  const key = `${Math.round(W / H * 100)}/${f.seed % 9}`;
  if (!packs.has(key)) {
    const list = [], wide = W / H;
    for (let i = 0; i < 5200; i++) {
      const x = hash(i, f.seed % 9 + 400) * wide, y = hash(i + 6000, f.seed % 9 + 400);
      let r = .13;
      for (const c of list) { r = Math.min(r, Math.hypot(c[0] - x, c[1] - y) - c[2] - .004); if (r < .008) break; }
      if (r > .008) list.push([x, y, r]);
    }
    packs.set(key, list);
  }
  packs.get(key).forEach(([x, y, r], i) => {
    const v = f.band(1 - r / .13), R = r * H * (.55 + v * .5);
    ctx.fillStyle = cols3(f.pal)[i % 3]; ctx.beginPath(); ctx.arc(x * H, y * H, Math.min(R, r * H * 1.02), 0, TAU); ctx.fill();
    if (r > .025) { ctx.fillStyle = i % 2 ? f.pal.bg : f.pal.fg; const a = f.flow * (i % 2 ? 1 : -1) + i; ctx.beginPath(); ctx.arc(x * H + Math.cos(a) * R * .35, y * H + Math.sin(a) * R * .35, R * (.25 + f.snare * .2), 0, TAU); ctx.fill(); }
  });
}

/** Pendulums of slightly different lengths. They fall out of step, and then back in. */
function pendulums(ctx, W, H, f) {
  const n = 30;
  for (let trail = 6; trail >= 0; trail--) for (let i = 0; i < n; i++) {
    const u = i / (n - 1), a = Math.sin((f.flow - trail * .035) * (1.1 + u * 1.1)) * (.8 + f.drive * .2), v = f.band(u);
    const x = W * (.05 + u * .9), y = H / 2 + a * H * .36, r = H * (.009 + v * .024) * (1 - trail * .09);
    ctx.fillStyle = trail ? mix(f.pal.bg, cols3(f.pal)[i % 3], .6 - trail * .08) : v > .75 ? f.pal.fg : cols3(f.pal)[i % 3];
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    if (!trail) { ctx.strokeStyle = mix(f.pal.bg, f.pal.fg, .3); ctx.lineWidth = H * .0015; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, y - r); ctx.stroke(); }
  }
}

/** A sheet of dots with the song running underneath it. */
function carpet(ctx, W, H, f) {
  const piles = new Map();
  for (let r = 0; r < 34; r++) for (let c = 0; c < 60; c++) {
    const z = 1 - r / 34, x = (c / 59 - .5) * 2, wave = f.bandAgo(Math.abs(x) * .85, z * 1.5) * .34 + Math.sin(x * 4 + z * 7 - f.flow * 2) * .05;
    const k = 1 / (.42 + z * 1.9), px = W / 2 + x * W * .42 * k, py = H * (.26 + (.36 - wave) * k * .72), s = H * .0042 * k * (1 + wave * 3), color = wave > .24 ? f.pal.fg : wave > .13 ? f.pal.a : wave > .06 ? f.pal.b : mix(f.pal.bg, f.pal.c, .75);
    if (!piles.has(color)) piles.set(color, new Path2D());
    piles.get(color).moveTo(px + s, py); piles.get(color).arc(px, py, s, 0, TAU);
  }
  for (const [color, path] of piles) { ctx.fillStyle = color; ctx.fill(path); }
}

/** Epicycles: circles riding on circles, drawing whatever they end up drawing. */
function clockwork(ctx, W, H, f) {
  const S = Math.min(W, H) * .25, wheels = Array.from({ length: 5 }, (_, i) => [S / (i * .9 + 1), (i % 2 ? -1 : 1) * (1 + i * (1 + f.seed % 3)), f.band(i / 5)]);
  const point = a => wheels.reduce(([x, y], [r, s, v]) => [x + Math.cos(a * s) * r * (1 + v * .12), y + Math.sin(a * s) * r * (1 + v * .12)], [0, 0]);
  centre(ctx, W, H);
  ctx.lineJoin = 'round';
  for (let k = 0; k < 30; k++) {
    ctx.strokeStyle = mix(f.pal.bg, cols3(f.pal)[Math.floor(k / 10)], .5 + k / 60); ctx.lineWidth = S * (.016 + k * .0014) * (1 + f.kick * .6);
    ctx.beginPath(); for (let i = 0; i <= 26; i++) ctx.lineTo(...point(f.flow * .9 - (30 - k - i / 26) * TAU / 30)); ctx.stroke();
  }
  let x = 0, y = 0;
  ctx.lineWidth = S * .008;
  for (const [r, s, v] of wheels) {
    const R = r * (1 + v * .12);
    ctx.strokeStyle = mix(f.pal.bg, f.pal.fg, .4); ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.stroke();
    const nx = x + Math.cos(f.flow * .9 * s) * R, ny = y + Math.sin(f.flow * .9 * s) * R;
    ctx.strokeStyle = f.pal.fg; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(nx, ny); ctx.stroke();
    x = nx; y = ny;
  }
  ctx.fillStyle = f.pal.fg; ctx.beginPath(); ctx.arc(x, y, S * .05 * (1 + f.snare), 0, TAU); ctx.fill();
}

/** Words from the song itself, pulled into orbit. */
function orbitals(ctx, W, H, f) {
  centre(ctx, W, H);
  const n = 26;
  for (const [i, u] of Array.from({ length: n }, (_, i) => [i, fract(hash(i, 8) + f.flow * .07)]).sort((a, b) => a[1] - b[1])) {
    const a = i * PHI + f.flow * .25 * (1 - u), r = Math.hypot(W, H) * .62 * u ** 1.7 + H * .02, size = H * (.015 + u ** 1.8 * .2) * (1 + f.band(i / n) * .3);
    ctx.save();
    ctx.translate(Math.cos(a) * r, Math.sin(a) * r * .8);
    ctx.rotate(Math.sin(a * 2) * .25 + f.snare * .06);
    ctx.globalAlpha = clamp(u * 5) * clamp((1 - u) * 6);
    f.word(ctx, i, size, [f.pal.fg, f.pal.a, f.pal.b, f.pal.c][i % 4]);
    ctx.restore();
  }
}

// how lively each one is: 0 for the quiet bits, 1 for the drop
export const MATHS = {
  harmonograph: [harmonograph, .1], rose: [rose, .5], sunflower: [sunflower, .4], currents: [currents, .2], attractor: [attractor, .3],
  butterfly: [butterfly, .3], tree: [tree, .35], hilbert: [hilbert, .6], truchet: [truchet, .7], glass: [glass, .5], blobs: [blobs, .45],
  contours: [contours, .15], julia: [julia, .55], automaton: [automaton, .85], chladni: [chladni, .6], pond: [pond, .3], knot: [knot, .55],
  hypercube: [hypercube, .7], warp: [warp, 1], galaxy: [galaxy, .2], supershape: [supershape, .9], threads: [threads, .4], chaos: [chaos, .6],
  kaleidoscope: [kaleidoscope, .8], city: [city, .8], corona: [corona, .75], hive: [hive, .75], pebbles: [pebbles, .55], pendulums: [pendulums, .15],
  carpet: [carpet, .5], clockwork: [clockwork, .35], orbitals: [orbitals, .5],
};
