// The ugly ones. Backgrounds and breakdowns for heavy songs: throats, muscle, teeth, veins.
//
// Same deal as maths.js: (ctx, W, H, f), and only f decides the picture. These are big, slow
// and wet. They clench on the kick instead of blinking, so they stay heavy without strobing.
import { soft } from './air.js';
import { clamp, fract, hash, mix, noise, TAU } from './paint.js';

const ridge = (x, y) => 1 - Math.abs(noise(x, y) * 2 - 1); // sharp creases instead of soft hills
const churn = (x, y, t) => ridge(x + t * .3, y) * .6 + ridge(x * 2.2 + 7, y * 2.2 - t * .5) * .3 + noise(x * 5, y * 5 + t) * .1;

/** Looking down something's throat while it swallows. */
function gullet(ctx, W, H, f) {
  ctx.fillStyle = f.pal.c; ctx.fillRect(0, 0, W, H);
  const rings = 12, R = Math.hypot(W, H) * .62, go = f.flow * .22;
  for (let i = 0; i < rings; i++) {
    const deep = (i + 1 - fract(go)) / rings, id = i + Math.floor(go); // 0 is at your face, 1 is the stomach
    const squeeze = 1 - (.05 + f.kick * .13) * Math.sin(deep * 9 - f.flow * 1.4) ** 2, r = R * (1 - deep) ** 1.55 * squeeze;
    const x = W / 2 + Math.sin(f.flow * .35 + deep * 2.4) * W * .07 * deep, y = H / 2 + Math.cos(f.flow * .27 + deep * 2) * H * .1 * deep, path = new Path2D();
    for (let k = 0; k <= 54; k++) {
      const a = k / 54 * TAU, fold = 1 - .2 * ridge(Math.cos(a) * 3 + 20 + id * 1.7, Math.sin(a) * 3 + 20) - .05 * Math.sin(a * 11 + id * 2);
      path.lineTo(x + Math.cos(a) * r * fold * 1.14, y + Math.sin(a) * r * fold);
    }
    path.closePath();
    // every ring is lit on its lip and falls into shadow behind it
    const flesh = mix(mix(f.pal.c, f.pal.a, .3 + (id & 1) * .4), f.pal.ink, clamp(deep * 1.5 - .1)), shade = ctx.createRadialGradient(x, y, r * .45, x, y, r * 1.1);
    shade.addColorStop(0, f.pal.ink); shade.addColorStop(.55, mix(flesh, f.pal.ink, .55)); shade.addColorStop(1, flesh);
    ctx.fillStyle = shade; ctx.fill(path);
    ctx.strokeStyle = mix(f.pal.a, f.pal.fg, .45); ctx.globalAlpha = (.5 + f.kick * .3) * (1 - deep) ** 1.3; ctx.lineWidth = H * .0035 * (1.2 - deep); ctx.stroke(path); // spit
  }
  ctx.globalAlpha = 1;
}

/** Muscle, stretched from one side to the other. It jerks. */
function sinew(ctx, W, H, f) {
  ctx.fillStyle = f.pal.ink; ctx.fillRect(0, 0, W, H);
  const n = 46;
  ctx.lineCap = 'butt';
  for (let i = 0; i < n; i++) {
    const u = (i + .5) / n, bundle = Math.floor(u * 7), pull = f.kick * (hash(bundle, f.beats & 255) - .4) * H * .13;
    const y0 = H * (u * 1.2 - .1), waist = H * .5 + (y0 - H * .5) * (.42 + .22 * noise(bundle * 3, f.flow * .3)), sag = Math.sin(f.flow * .5 + bundle * 1.7) * H * .05;
    const string = new Path2D(); string.moveTo(-W * .02, y0); string.bezierCurveTo(W * .3, waist + sag + pull, W * .66, waist - sag + pull * .6, W * 1.02, H * (u * 1.2 - .1) + (hash(i, 4) - .5) * H * .12);
    const wide = H * (.012 + hash(i, 9) * .021);
    ctx.globalAlpha = 1; ctx.strokeStyle = f.pal.ink; ctx.lineWidth = wide * 1.5; ctx.stroke(string);
    ctx.strokeStyle = mix(f.pal.c, f.pal.a, hash(i, 2) * .8); ctx.lineWidth = wide; ctx.stroke(string);
    ctx.strokeStyle = mix(f.pal.a, f.pal.fg, .35); ctx.globalAlpha = .25 + f.bass * .4; ctx.lineWidth = wide * .16; ctx.stroke(string);
  }
  ctx.globalAlpha = 1;
}

/** Two rows of bad teeth. The low end opens them. */
function maw(ctx, W, H, f) {
  soft(ctx, W, H, f, f.pal.c, f.pal.a, (x, y) => [clamp(.95 - Math.hypot(x * .6, y * 1.5) * 1.2) * churn(x * 2, y * 2, f.flow * .2), .2 + f.bass * .5]);
  const open = H * (.13 + f.bass * .08 + f.kick * .1 + Math.sin(f.flow * .4) * .02);
  for (const side of [-1, 1]) for (const row of [1, 0]) {
    const n = 13 + row * 4, w = W / n, lip = x => H / 2 + side * (open + H * (.17 - row * .05) - Math.abs(x / W - .5) ** 2 * H * .45);
    for (let i = -1; i <= n; i++) {
      const x = (i + .5 + (hash(i + 5, row + side + 3) - .5) * .5) * w, y = lip(x), l = H * (.13 + hash(i + 9, row * 3 + side + 2) * .17) * (row ? .8 : 1), lean = (hash(i + 2, side + 8) - .5) * w * .9, fat = w * (.4 + hash(i + 4, 6) * .22);
      ctx.beginPath(); ctx.moveTo(x - fat, y + side * H * .03); ctx.quadraticCurveTo(x - fat * .6, y - side * l * .55, x + lean, y - side * l); ctx.quadraticCurveTo(x + fat * .8, y - side * l * .45, x + fat, y + side * H * .03); ctx.closePath();
      ctx.fillStyle = mix(f.pal.ink, mix(f.pal.fg, f.pal.b, .25), row ? .3 : .72 + hash(i + 3, 1) * .15); ctx.fill();
      ctx.strokeStyle = f.pal.ink; ctx.lineWidth = H * .005; ctx.stroke();
    }
    // gums, over the roots
    ctx.beginPath(); ctx.moveTo(-9, H / 2 + side * H);
    for (let k = 0; k <= 60; k++) { const x = k / 60 * W; ctx.lineTo(x, lip(x) - side * H * .022 * Math.abs(Math.sin(k * .68 + row))); }
    ctx.lineTo(W + 9, H / 2 + side * H); ctx.closePath(); ctx.fillStyle = mix(f.pal.ink, f.pal.a, row ? .25 : .5); ctx.fill();
    ctx.strokeStyle = mix(f.pal.a, f.pal.fg, .3); ctx.globalAlpha = row ? .2 : .55; ctx.lineWidth = H * .004; ctx.stroke(); ctx.globalAlpha = 1;
  }
}

/** Veins creeping in from the edges, with something being pumped through them. */
function veins(ctx, W, H, f) {
  soft(ctx, W, H, f, f.pal.c, f.pal.a, (x, y) => [churn(x * 1.6, y * 1.6, f.flow * .12) ** 2 * (.4 + f.bass * .25), .3]);
  const levels = Array.from({ length: 6 }, () => new Path2D()), lit = Array.from({ length: 6 }, () => new Path2D()), pump = f.flow * 1.6;
  const grow = (x, y, a, len, d, id) => {
    if (d > 5) return;
    let px = x, py = y;
    for (let k = 1; k <= 3; k++) {
      a += (hash(id & 0xffff, k + 11) - .5) * .75 + Math.sin(f.flow * .4 + id + k) * .035;
      const nx = px + Math.cos(a) * len / 3, ny = py + Math.sin(a) * len / 3, on = fract((d + k / 3) * .22 - pump * .22) < .2;
      for (const p of on ? [levels[d], lit[d]] : [levels[d]]) { p.moveTo(px, py); p.lineTo(nx, ny); }
      px = nx; py = ny;
    }
    grow(px, py, a - .3 - hash(id & 0xffff, 3) * .4, len * .8, d + 1, id * 2 + 1);
    grow(px, py, a + .3 + hash(id & 0xffff, 5) * .4, len * .76, d + 1, id * 2 + 2);
  };
  for (let i = 0; i < 6; i++) { const a = (i + hash(i, f.seed & 255) * .7) / 6 * TAU; grow(W / 2 + Math.cos(a) * W * .6, H / 2 + Math.sin(a) * H * .66, a + Math.PI, H * .23, 0, i * 200 + 3); }
  ctx.lineCap = 'round'; ctx.lineJoin = 'bevel';
  const swell = 1 + f.kick * .45;
  levels.forEach((p, d) => { ctx.strokeStyle = f.pal.ink; ctx.lineWidth = H * .036 * .7 ** d * swell; ctx.stroke(p); });
  levels.forEach((p, d) => { ctx.strokeStyle = mix(f.pal.c, f.pal.a, .55); ctx.lineWidth = H * .023 * .7 ** d * swell; ctx.stroke(p); });
  lit.forEach((p, d) => { ctx.strokeStyle = mix(f.pal.a, f.pal.fg, .35); ctx.lineWidth = H * .012 * .72 ** d * swell; ctx.stroke(p); });
}

/** The crust gives way and you can see what's under it. */
function rupture(ctx, W, H, f) {
  const t = f.flow * .07 + f.seed % 30, wide = 5.4 - f.kick * 1.6 - f.bass * .8;
  soft(ctx, W, H, f, f.pal.a, f.pal.b, (x, y) => {
    const w = noise(x * 2 + t, y * 2 + 9) * .8, crack = ridge(x * 2.6 + w + 20, y * 2.6 - t + 20) * .7 + ridge(x * 5.5 + 3, y * 5.5 + w * 2 + 40) * .3;
    const hot = clamp(1 - (1 - crack) * wide);
    return [hot * .95 + noise(x * 9, y * 9) * .07, (hot - .55) * 1.5];
  }, 170);
}

/** Coils. Best not to ask of what. */
function bowels(ctx, W, H, f) {
  ctx.fillStyle = f.pal.ink; ctx.fillRect(0, 0, W, H);
  ctx.lineCap = ctx.lineJoin = 'round';
  for (let i = 0; i < 11; i++) {
    const path = new Path2D(), y0 = H * (hash(i, f.seed & 127) * .3 + i / 10 * .9 - .1), wide = H * (.085 + hash(i, 6) * .06) * (1 + f.kick * .16 * (i & 1 ? 1 : -.6) + f.bass * .06);
    for (let k = 0; k <= 70; k++) {
      const u = k / 70, crawl = f.flow * .13;
      path.lineTo(W * (u * 1.4 - .2) + (noise(u * 8 + i * 9, crawl) - .5) * H * 1.1, y0 + (noise(u * 8 + 50, i * 7 + crawl) - .5) * H * .85);
    }
    const flesh = mix(f.pal.c, f.pal.a, .15 + hash(i, 3) * .55);
    for (const [color, w, dy] of [[f.pal.ink, 1.16, 0], [mix(flesh, f.pal.ink, .5), 1, 0], [flesh, .68, -.1], [mix(flesh, f.pal.fg, .4), .09, -.27]]) {
      ctx.save(); ctx.translate(0, dy * wide); ctx.strokeStyle = color; ctx.lineWidth = wide * w; ctx.stroke(path); ctx.restore();
    }
  }
}

/** Somebody scratching at a wall. New marks on every hit, and the old ones stay a while. */
function clawed(ctx, W, H, f) {
  soft(ctx, W, H, f, f.pal.c, f.pal.a, (x, y) => [churn(x * 1.3, y * 3, f.flow * .06) ** 3 * .75, .1]);
  for (let ago = 9; ago >= 0; ago--) {
    const id = Math.max(0, f.beats - ago) + (f.seed & 63), fresh = ago ? 1 : clamp(f.sinceBeat * 9), fade = 1 - ago / 10;
    const x = W * (.1 + hash(id, 1) * .8), y = H * (.1 + hash(id, 2) * .5), a = 1.1 + (hash(id, 3) - .5) * 1.9, l = H * (.45 + hash(id, 4) * .5);
    for (let k = 0; k < 4; k++) {
      const off = (k - 1.5) * H * .06, sx = x - Math.sin(a) * off, sy = y + Math.cos(a) * off, go = l * (.75 + hash(id, k + 7) * .4) * fresh, w = H * (.011 + hash(id, k + 14) * .009), bend = (hash(id, 5) - .5) * H * .22;
      const ex = sx + Math.cos(a) * go, ey = sy + Math.sin(a) * go, mx = (sx + ex) / 2 - Math.sin(a) * bend, my = (sy + ey) / 2 + Math.cos(a) * bend, nx = -Math.sin(a) * w, ny = Math.cos(a) * w;
      for (const [color, s] of [[f.pal.ink, 1.7], [mix(f.pal.c, ago < 2 ? f.pal.fg : f.pal.a, ago < 2 ? .55 : .8), .8]]) {
        ctx.globalAlpha = fade; ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(mx + nx * s, my + ny * s, ex, ey); ctx.quadraticCurveTo(mx - nx * s, my - ny * s, sx, sy); ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;
}

/**
 * A filter over the heavy breakdowns: somebody turned the lights off. What's left is one dim light
 * wandering about in the smoke. It reaches further when the low end hits, so the thing in the
 * dark only shows itself in time with the music. much fades it in and out.
 */
export const LIT = { gullet: .3, monolith: .65, clawed: .7, embers: .6, inkblot: .7, rupture: .8 }; // these are dark enough to begin with
export function gloom(ctx, W, H, f, much = 1) {
  const t = f.flow * .12, x0 = Math.sin(f.flow * .21 + f.seed) * W / H * .2, y0 = Math.sin(f.flow * .27 + f.seed * 2) * .12, reach = .3 + f.bass * .13 + f.kick * .1;
  const smoke = (x, y) => churn(x * 1.5 + 3, y * 1.9 + 5, t);
  ctx.save();
  ctx.globalAlpha = much; ctx.globalCompositeOperation = 'multiply'; // everything it touches gets darker
  soft(ctx, W, H, { pal: { bg: mix('#000000', f.pal.c, .16) } }, mix(f.pal.a, '#ffffff', .55), '#ffffff', (x, y) => {
    const d = Math.hypot((x - x0) * .75, y - y0), light = Math.exp(-((d / reach) ** 2)), s = smoke(x, y);
    return [Math.min(.72, light * (.4 + s * .65)) + .04 * s, light * .6];
  }, 64);
  // and a little haze where the light catches the smoke
  ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = much * .22;
  soft(ctx, W, H, { pal: { bg: '#000000' } }, f.pal.a, f.pal.b, (x, y) => { const d = Math.hypot((x - x0) * .6, y - y0); return [Math.exp(-((d / .55) ** 2)) * smoke(x + 7, y) ** 2, .15]; }, 64);
  ctx.restore();
}

export const GUTS = { gullet: [gullet, .8], sinew: [sinew, .7], maw: [maw, .95], veins: [veins, .45], rupture: [rupture, .85], bowels: [bowels, .55], clawed: [clawed, .65] };
