// Quiet backgrounds and slow breakdowns, for songs that shouldn't sparkle.
//
// Same deal as maths.js: (ctx, W, H, f), and only f decides the picture. These avoid hard
// little squares and quick changes. Light comes and goes, things fall, nothing bounces.
import { clamp, fract, hash, lerp, mix, noise, TAU, toRgb } from './paint.js';

const small = new Map();
/** Paint a tiny picture and blow it up, so it comes out as soft as fog. at(x, y) gives 0..1 and 0..1 between two colours. */
function soft(ctx, W, H, f, one, two, at, cols = 72) {
  const rows = Math.max(8, Math.round(cols * H / W)), key = `${cols}x${rows}`;
  if (!small.has(key)) { const c = new OffscreenCanvas(cols, rows), x = c.getContext('2d', { willReadFrequently: true }); small.set(key, [c, x, x.createImageData(cols, rows)]); }
  const [canvas, x, image] = small.get(key), bg = toRgb(f.pal.bg), a = toRgb(one), b = toRgb(two);
  for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i += 4) {
    const [v, k] = at((c / (cols - 1) - .5) * W / H, r / (rows - 1) - .5), amount = clamp(v), which = clamp(k);
    for (let n = 0; n < 3; n++) image.data[i + n] = lerp(bg[n], lerp(a[n], b[n], which), amount);
    image.data[i + 3] = 255;
  }
  x.putImageData(image, 0, 0);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(canvas, 0, 0, W, H);
}
const drift = (x, y, t) => noise(x + 40 + t, y + 40) * .6 + noise(x * 2.1 + 9 - t * .6, y * 2.1 + 70 + t * .3) * .28 + noise(x * 4.3 + 3, y * 4.3 + 20 - t) * .12;

/** Smoke turning over itself. */
function smoke(ctx, W, H, f) {
  const t = f.flow * .16;
  soft(ctx, W, H, f, f.pal.c, f.pal.a, (x, y) => {
    const w = drift(x * 1.4, y * 1.4, t * .7), v = drift(x * 1.7 + w * 1.6, y * 1.7 - w, t);
    return [clamp((v - .4) * 2.6) * (.48 + f.level * .45 + f.kick * .25), (v - .55) * 3];
  });
}
/** Light from somewhere above, through fog. */
function fogbank(ctx, W, H, f) {
  const t = f.flow * .1;
  soft(ctx, W, H, f, f.pal.c, f.pal.b, (x, y) => [clamp(.62 - y * .95 - Math.abs(x + Math.sin(t) * .3) * .4) * drift(x * 1.1, y * 2.2, t) * 1.35, drift(x * .8 + 9, y, t)]);
}
/** Things coming down: ash, snow, dust. size, speed and sway make them which. */
const falling = (count, size, speed, sway, up = 1) => (ctx, W, H, f) => {
  [f.pal.b, f.pal.fg, f.pal.a].forEach((color, k) => {
    ctx.fillStyle = color; ctx.beginPath();
    for (let i = k; i < count; i += 3) {
      const near = .3 + hash(i, 4) * .7, y = fract(hash(i, 1) + up * f.flow * speed * near), x = fract(hash(i, 2) + Math.sin(f.flow * .3 * near + i) * sway + f.flow * .004), r = H * size * near;
      ctx.moveTo(x * W + r, y * H * 1.06); ctx.arc(x * W, (y * 1.06 - .03) * H, r, 0, TAU);
    }
    ctx.globalAlpha = [.35, .5, .4][k]; ctx.fill();
  });
  ctx.globalAlpha = 1;
};
const ash = falling(130, .0032, .035, .02), motes = falling(70, .0035, .012, .05, -1), snowing = falling(170, .004, .045, .03);

/** Thin rain, and the ground it lands on. */
function rain(ctx, W, H, f) {
  fogbank(ctx, W, H, f);
  ctx.lineCap = 'round';
  for (let k = 0; k < 3; k++) {
    ctx.strokeStyle = f.pal[['b', 'a', 'fg'][k]]; ctx.globalAlpha = .16 + k * .07; ctx.lineWidth = H * (.0011 + k * .0006); ctx.beginPath();
    for (let i = 0; i < 46; i++) { const y = fract(hash(i, k + 3) + f.flow * (.55 + k * .22 + hash(i, 8) * .2)) * 1.2 - .1, x = hash(i + k * 60, 5) * 1.1 - .05, l = .05 + k * .03; ctx.moveTo(x * W - y * H * .06, y * H); ctx.lineTo(x * W - (y + l) * H * .06, (y + l) * H); }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
/** Open water at night, and one light. */
function sea(ctx, W, H, f) {
  const line = H * .52, lx = W * (.5 + Math.sin(f.seed) * .22), r = H * .055;
  soft(ctx, W, H, f, f.pal.c, f.pal.a, (x, y) => { const d = Math.hypot(x - (lx / W - .5) * W / H, y + .2); return [Math.exp(-d * 3.2) * .55 + (y < .02 ? drift(x * .9, y * 3, f.flow * .06) * .2 : 0), .4]; });
  ctx.fillStyle = f.pal.fg; ctx.globalAlpha = .85; ctx.beginPath(); ctx.arc(lx, H * .3, r, 0, TAU); ctx.fill();
  ctx.globalAlpha = 1; ctx.fillStyle = mix(f.pal.bg, f.pal.ink, .55); ctx.fillRect(0, line, W, H - line);
  ctx.lineCap = 'round';
  for (let i = 0; i < 46; i++) {
    const u = i / 46, y = line + (H - line) * u ** 1.7, wide = W * (.02 + u * .16) * (.6 + noise(i * 3.1, f.flow * .5) * .9), off = Math.sin(f.flow * .5 + i * 1.9) * W * .02 * (1 + u * 2);
    ctx.strokeStyle = mix(f.pal.b, f.pal.fg, 1 - u); ctx.globalAlpha = (.55 - u * .4) * (.7 + f.level * .5); ctx.lineWidth = H * (.0014 + u * .003);
    ctx.beginPath(); ctx.moveTo(lx + off - wide / 2, y); ctx.lineTo(lx + off + wide / 2, y); ctx.stroke();
    const x = hash(i, 7) * W, w = W * (.03 + hash(i, 9) * .1) * (.4 + u);
    ctx.globalAlpha = .14; ctx.beginPath(); ctx.moveTo(fract((x + f.flow * W * .006 * (1 + u)) / W) * W, y); ctx.lineTo(fract((x + f.flow * W * .006 * (1 + u)) / W) * W + w, y); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
/** One bare tree in the wind, letting go of what it has left. */
function willow(ctx, W, H, f) {
  fogbank(ctx, W, H, f);
  const levels = Array.from({ length: 9 }, () => new Path2D()), tips = [], ground = H * .88;
  const grow = (x, y, a, len, d, id) => {
    if (d >= 9) { if (id % 7 === 0) tips.push([x, y]); return; }
    const nx = x + Math.cos(a) * len, ny = y + Math.sin(a) * len, wind = Math.sin(f.flow * .55 + d * .5 + x / W * 3) * .016 * d;
    levels[d].moveTo(x, y); levels[d].lineTo(nx, ny);
    grow(nx, ny, a - .2 - hash(id, 3) * .3 + wind, len * (.7 + hash(id, 5) * .13), d + 1, id * 2);
    grow(nx, ny, a + .18 + hash(id, 7) * .32 + wind, len * (.68 + hash(id, 9) * .13), d + 1, id * 2 + 1);
  };
  const x = W * (.36 + hash(f.seed & 255, 2) * .28);
  grow(x, ground, -Math.PI / 2 + .04, H * .2, 0, 1);
  ctx.lineCap = 'round'; ctx.strokeStyle = mix(f.pal.ink, f.pal.b, .25);
  levels.forEach((p, d) => { ctx.lineWidth = H * .016 * .66 ** d; ctx.stroke(p); });
  ctx.fillStyle = mix(f.pal.ink, f.pal.b, .18); ctx.fillRect(0, ground, W, H - ground);
  ctx.fillStyle = f.pal.a;
  for (let i = 0; i < 26 && tips.length; i++) {
    const u = fract(hash(i, 21) + f.flow * .045), [tx, ty] = tips[Math.floor(hash(i, 23) * tips.length)], s = H * .0065;
    ctx.globalAlpha = Math.min(1, u * 12) * (1 - u ** 4);
    ctx.save(); ctx.translate(tx + u * W * .2 + Math.sin(u * 14 + i) * W * .012, Math.min(ground - s, ty + u * u * H * .75)); ctx.rotate(u * 9 + i); ctx.beginPath(); ctx.ellipse(0, 0, s, s * .5, 0, 0, TAU); ctx.fill(); ctx.restore();
  }
  ctx.globalAlpha = 1;
}
/** Long threads, one per voice in the music, hardly moving. */
function strings(ctx, W, H, f) {
  fogbank(ctx, W, H, f);
  ctx.lineJoin = 'round';
  for (let k = 0; k < 15; k++) {
    const u = k / 14, loud = f.band(u * .85), y0 = H * (.2 + u * .6);
    ctx.strokeStyle = mix(f.pal.b, f.pal.fg, loud * .8); ctx.globalAlpha = .3 + loud * .6; ctx.lineWidth = H * (.0012 + loud * .0022); ctx.beginPath();
    for (let i = 0; i <= 60; i++) { const x = i / 60, arch = Math.sin(x * Math.PI); ctx.lineTo(x * W, y0 + arch * (Math.sin(x * (4 + k % 4 * 2) + f.flow * .5 + k) * H * .02 + Math.sin(x * 40 + f.t * 20) * loud ** 2 * H * .011)); }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
/** Black slabs in the dark, light leaking out from between them when the low end hits. */
function monolith(ctx, W, H, f) {
  smoke(ctx, W, H, f);
  const n = 9, w = W / n, glow = .12 + f.bass * .3 + f.kick * .58;
  for (let i = -1; i <= n; i++) {
    const lift = (noise(i * 2.3 + f.seed % 50, f.flow * .1) - .5) * H * .5, gap = w * (.03 + .1 * hash(i + 3, f.seed & 127) * (.4 + f.kick)), x = i * w + gap / 2, y = H * .16 + lift + hash(i + 9, 5) * H * .22;
    const beam = ctx.createLinearGradient(0, y, 0, H); beam.addColorStop(0, f.pal.a); beam.addColorStop(1, f.pal.c);
    ctx.globalAlpha = clamp(glow * (.5 + hash(i + 2, Math.floor(f.beats / 2)) * .7)); ctx.fillStyle = beam; ctx.fillRect(x - gap, y, w + gap, H);
    ctx.globalAlpha = 1; ctx.fillStyle = mix(f.pal.ink, f.pal.bg, .5); ctx.fillRect(x, y + H * .004, w - gap, H);
    ctx.fillStyle = f.pal.fg; ctx.globalAlpha = .1 + f.kick * .25; ctx.fillRect(x, y, w - gap, H * .0025); ctx.globalAlpha = 1;
  }
}
/** A pane of dark glass that has already been hit once. */
function shards(ctx, W, H, f) {
  ctx.translate(W / 2, H / 2);
  const cx = Math.sin(f.seed) * W * .16, cy = Math.cos(f.seed * 1.3) * H * .12, rays = 17, rings = [0, .1, .24, .44, .74, 1.3], R = Math.hypot(W, H) * .62;
  const at = (i, r) => { const a = (((i % rays) + rays) % rays + (hash((i % rays + rays) % rays, 31) - .5) * .8) / rays * TAU, d = rings[r] * R * (1 + (hash((i % rays + rays) % rays, r + 40) - .5) * .4) * (r === 5 ? 1.4 : 1); return [cx + Math.cos(a) * d, cy + Math.sin(a) * d]; };
  for (let r = 0; r < 5; r++) for (let i = 0; i < rays; i++) {
    const pts = [at(i, r), at(i, r + 1), at(i + 1, r + 1), at(i + 1, r)], mx = pts.reduce((s, p) => s + p[0], 0) / 4 - cx, my = pts.reduce((s, p) => s + p[1], 0) / 4 - cy, push = (f.kick * .035 + .012) * (.4 + hash(i, r + 60)), glint = Math.max(0, Math.sin(i * 2.1 + r * 1.7 + f.flow * .7)) ** 6;
    ctx.fillStyle = mix(mix(f.pal.ink, f.pal.c, .18 + hash(i, r) * .4), f.pal.fg, glint * .28 + f.kick * .12 * hash(r, i));
    ctx.beginPath(); pts.forEach(p => ctx.lineTo(p[0] + mx * push, p[1] + my * push)); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = mix(f.pal.bg, f.pal.a, .25 + f.bass * .4 + f.kick * .35); ctx.lineWidth = H * .0016; ctx.stroke();
  }
}
/** Ink folded in half. Everybody sees something else in it. */
function inkblot(ctx, W, H, f) {
  const t = f.flow * .13 + f.seed % 40;
  soft(ctx, W, H, f, f.pal.c, f.pal.fg, (x, y) => {
    const m = Math.abs(x), v = drift(m * 2.1 + drift(m * 3, y * 3, t) * .9, y * 2.3, t) - m * .28 - Math.abs(y) * .32 + f.bass * .012 + f.kick * .012;
    return [clamp((v - .4) * 16) * .85, clamp((v - .47) * 9) * .75];
  }, 150);
}
/** Curtains of light a long way up. */
function aurora(ctx, W, H, f) {
  const t = f.flow * .13;
  soft(ctx, W, H, f, f.pal.a, f.pal.b, (x, y) => {
    let v = 0;
    for (let k = 0; k < 3; k++) { const mid = -.12 + k * .15 + Math.sin(x * (1.6 + k * .7) + t * (1 + k * .3) + k * 2) * .13, d = y - mid; v += (d < 0 ? Math.exp(d * 7) : Math.exp(-d * 26)) * (.35 + noise(x * 5 + k * 9 + t * 2, k) * .65) * .62; }
    return [v * (.6 + f.level * .35), noise(x * 1.3 + t, y + 5)];
  }, 110);
  motes(ctx, W, H, f);
}
const over = (a, b) => (ctx, W, H, f) => { a(ctx, W, H, f); b(ctx, W, H, f); };

// behind the words
export const AIR = { smoke, fogbank, ash: over(smoke, ash), snowing: over(fogbank, snowing), motes: over(fogbank, motes), rain, aurora, strings };
// for the breakdowns, with how lively they are
export const SLOW = {
  sea: [sea, .1], willow: [willow, .15], downpour: [rain, .3], threadbare: [strings, .25], embers: [over(smoke, ash), .4],
  monolith: [monolith, .85], shards: [shards, .75], inkblot: [inkblot, .5], aurora: [aurora, .2],
};
