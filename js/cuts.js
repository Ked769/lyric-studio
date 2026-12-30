// Transitions with a reason. Sing "drown" and the background goes under water, right on the word.
//
// The words stay where they are and keep being readable. Only what's behind them changes.
//   CUTS.name(ctx, W, H, k, c)   the new background is already on ctx, k runs 0 to 1
//   c = { old, pal, seed, t }    old is a still picture of the background we're leaving
// Keep them soft: no flashes, no shaking. And cheap: this runs on top of a normal frame, so
// draw c.old a handful of times, not hundreds. See timeline in lyrics.js for when they're used.
import { clamp, easeOut, hash, lerp, mix, noise, TAU } from './paint.js';

const FIRE = '#e0662a'; // some things are the same colour in every song
const both = k => k < .5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2; // eases in and out
/** Two halves: something covers the old picture, then uncovers the new one. */
const cover = draw => (ctx, W, H, k, c) => { if (k < .5) ctx.drawImage(c.old, 0, 0, W, H); draw(ctx, W, H, k * 2, c); };
/** Keep only part of the old picture. */
const keep = (ctx, W, H, c, path, move) => { ctx.save(); move?.(); ctx.clip(path); ctx.drawImage(c.old, 0, 0, W, H); ctx.restore(); };
const columns = (n, seed) => Array.from({ length: n }, (_, i) => .35 * noise(i * .35, seed % 90) + .5 * hash(i, seed));

function bomb(ctx, x, y, s, color) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(-.1); ctx.scale(s, s); ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(0, .55); ctx.bezierCurveTo(.24, .38, .25, -.12, .09, -.36); ctx.lineTo(-.09, -.36); ctx.bezierCurveTo(-.25, -.12, -.24, .38, 0, .55); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-.06, -.28); ctx.lineTo(-.25, -.62); ctx.lineTo(-.1, -.56); ctx.lineTo(0, -.62); ctx.lineTo(.1, -.56); ctx.lineTo(.25, -.62); ctx.lineTo(.06, -.28); ctx.fill();
  ctx.restore();
}

export const CUTS = {
  /** Three bombs a long way off, and slow light spreading from where they land. */
  bombs(ctx, W, H, k, c) {
    const spots = Array.from({ length: 3 }, (_, i) => [W * (.18 + .32 * i + (hash(i, c.seed) - .5) * .1), H * (.74 + hash(i, c.seed + 5) * .14), hash(i, c.seed + 9) * .12]);
    const land = .34;
    // rub the holes out of a copy, because they overlap. Half size is plenty for something this soft
    const layer = c.pad(Math.ceil(W / 2), Math.ceil(H / 2)); layer.scale(.5, .5); layer.drawImage(c.old, 0, 0, W, H); layer.globalCompositeOperation = 'destination-out';
    for (const [x, y, late] of spots) {
      const u = clamp((k - land - late) / (1 - land - late)), r = easeOut(u) * W * .72; if (r < 1) continue;
      const soft = layer.createRadialGradient(x, y, r * .6, x, y, r); soft.addColorStop(0, '#000'); soft.addColorStop(1, 'rgb(0 0 0 / 0)');
      layer.fillStyle = soft; layer.beginPath(); layer.arc(x, y, r, 0, TAU); layer.fill();
    }
    ctx.globalAlpha = 1 - clamp((k - .8) / .2); ctx.drawImage(layer.canvas, 0, 0, W, H); ctx.globalAlpha = 1;
    for (const [x, y, late] of spots) {
      const down = clamp(k / (land + late)), u = clamp((k - land - late) / (1 - land - late));
      if (down < 1) bomb(ctx, x - (1 - down) * W * .05, lerp(-H * .1, y, down * down * .6 + down * .4), H * .1, mix(c.pal.fg, c.pal.ink, .35));
      else if (u < 1) {
        const r = easeOut(u) * W * .72, hot = mix(FIRE, c.pal.a, .35), glow = ctx.createRadialGradient(x, y, r * .3, x, y, r + 1);
        glow.addColorStop(0, hot + '00'); glow.addColorStop(.7, hot + '88'); glow.addColorStop(1, hot + '00');
        ctx.globalAlpha = (1 - u) * clamp(u * 8); ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, r + 1, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
      }
    }
  },
  /** Cracks first, then the pieces let go one after another. */
  shatter(ctx, W, H, k, c) {
    const n = 5, m = 3, at = (i, j) => [W * (i / n + (i % n ? (hash(i, j + c.seed % 60) - .5) * .16 : 0)), H * (j / m + (j % m ? (hash(j, i + 40) - .5) * .24 : 0))];
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) for (const half of [0, 1]) {
      const pts = half ? [at(i, j), at(i + 1, j), at(i + 1, j + 1)] : [at(i, j), at(i + 1, j + 1), at(i, j + 1)], mx = (pts[0][0] + pts[1][0] + pts[2][0]) / 3, my = (pts[0][1] + pts[1][1] + pts[2][1]) / 3;
      const id = i + j * n + half * 50, late = .15 + hash(id, 8) * .3, u = clamp((k - late) / (1 - late)), p = new Path2D();
      if (u >= 1) continue;
      pts.forEach((q, z) => p[z ? 'lineTo' : 'moveTo'](...q)); p.closePath();
      const move = () => { ctx.globalAlpha = 1 - u ** 2; ctx.translate(mx, my + u * u * H * .4); ctx.rotate((hash(id, 3) - .5) * u * .7); ctx.scale(1 - u * .25, 1 - u * .25); ctx.translate(-mx, -my); };
      keep(ctx, W, H, c, p, move);
      ctx.save(); move(); ctx.strokeStyle = c.pal.fg; ctx.globalAlpha *= .4 * clamp(k * 6); ctx.lineWidth = H * .002; ctx.stroke(p); ctx.restore();
    }
  },
  flood: cover((ctx, W, H, k, c) => k < 1 ? water(ctx, W, H, 1.02 - both(k) * 1.14, c, 1) : water(ctx, W, H, -.12 + both(k - 1) * 1.2, c, .96)),
  /** Eaten away from the bottom, like paper. */
  burn(ctx, W, H, k, c) {
    const cols = 96, rows = Math.round(cols * H / W), tiny = c.pad(cols, rows), rim = c.pad(cols, rows, 'rim'), hole = tiny.createImageData(cols, rows), edge = rim.createImageData(cols, rows), hot = [1, 3, 5].map(i => parseInt(mix(FIRE, c.pal.a, .25).slice(i, i + 2), 16));
    for (let r = 0, i = 0; r < rows; r++) for (let q = 0; q < cols; q++, i += 4) {
      const left = (noise(q * .08 + c.seed % 50, r * .08) * .6 + noise(q * .27, r * .27 + 7) * .3 + (1 - r / rows) * .35) * .95 + .02 - k * 1.3;
      hole.data[i + 3] = 255 * clamp(1 - left / .03);
      edge.data[i] = hot[0]; edge.data[i + 1] = hot[1]; edge.data[i + 2] = hot[2]; edge.data[i + 3] = 230 * Math.exp(-((left / .05) ** 2));
    }
    tiny.putImageData(hole, 0, 0); rim.putImageData(edge, 0, 0);
    const layer = c.pad(W, H); layer.drawImage(c.old, 0, 0, W, H); layer.globalCompositeOperation = 'destination-out'; layer.drawImage(tiny.canvas, 0, 0, W, H);
    ctx.drawImage(layer.canvas, 0, 0); ctx.drawImage(rim.canvas, 0, 0, W, H);
  },
  drop(ctx, W, H, k, c) { const u = both(k); ctx.save(); ctx.translate(W / 2, u * H * 1.25); ctx.rotate(u * .12 * (c.seed % 2 ? 1 : -1)); ctx.drawImage(c.old, -W / 2, 0, W, H); ctx.restore(); },
  /** Two doors swinging away on their hinges. */
  doors(ctx, W, H, k, c) {
    const turn = Math.cos(both(k) * 1.57), strips = 10, sw = c.old.width, sh = c.old.height;
    for (const side of [0, 1]) for (let i = 0; i < strips; i++) {
      const a = i / strips, w = W / 2 / strips, x = side ? W - (1 - a) * W / 2 * turn : a * W / 2 * turn, grow = 1 + (side ? 1 - a : a) * (1 - turn) * .3;
      ctx.drawImage(c.old, (side ? .5 + a / 2 : a / 2) * sw, 0, sw / 2 / strips, sh, x, H / 2 - H / 2 * grow, w * turn + 1, H * grow);
    }
  },
  eyelids: cover((ctx, W, H, k, c) => lids(ctx, W, H, k < 1 ? both(k) : 1 - both(k - 1), c)),
  melt(ctx, W, H, k, c) {
    const n = 32, w = W / n, sw = c.old.width / n;
    columns(n, c.seed).forEach((late, i) => { const u = both(clamp((k - late * .4) / .6)); if (u < 1) ctx.drawImage(c.old, i * sw, 0, sw, c.old.height, i * w, u * H * 1.02, w + 1, H * (1 + u * .3)); });
  },
  slash(ctx, W, H, k, c) {
    const u = both(clamp((k - .2) / .8)), tilt = H * .3 * (c.seed % 2 ? 1 : -1), mid = H / 2, s = both(clamp(k / .25)), gone = clamp((k - .25) / .3);
    keep(ctx, W, H, c, new Path2D(`M0 ${-H} L${W} ${-H} L${W} ${mid - tilt} L0 ${mid + tilt} Z`), () => ctx.translate(0, -H * .95 * u - Math.abs(tilt) * u));
    keep(ctx, W, H, c, new Path2D(`M0 ${mid + tilt} L${W} ${mid - tilt} L${W} ${H * 2} L0 ${H * 2} Z`), () => ctx.translate(0, H * .95 * u + Math.abs(tilt) * u));
    ctx.save(); ctx.strokeStyle = c.pal.fg; ctx.globalAlpha = .7 * (1 - gone); ctx.lineWidth = H * .004; ctx.beginPath(); ctx.moveTo(0, mid + tilt); ctx.lineTo(W * s, mid + tilt - 2 * tilt * s); ctx.stroke(); ctx.restore();
  },
  bolt(ctx, W, H, k, c) {
    const pts = Array.from({ length: 11 }, (_, i) => [W * (.5 + (i % 2 ? .05 : -.05) + (hash(i, c.seed % 90) - .5) * .12), H * i / 10]), u = both(clamp((k - .2) / .8)), left = new Path2D(), right = new Path2D();
    left.moveTo(-W, 0); right.moveTo(W * 2, 0); pts.forEach(p => { left.lineTo(...p); right.lineTo(...p); }); left.lineTo(-W, H); right.lineTo(W * 2, H);
    keep(ctx, W, H, c, left, () => ctx.translate(-W * .62 * u, 0)); keep(ctx, W, H, c, right, () => ctx.translate(W * .62 * u, 0));
    ctx.save(); ctx.globalAlpha = clamp(k * 10) * (1 - clamp((k - .15) * 2.6)); ctx.strokeStyle = mix(c.pal.a, c.pal.fg, .6); ctx.lineWidth = H * .007; ctx.beginPath(); pts.forEach(p => ctx.lineTo(...p)); ctx.stroke(); ctx.restore();
  },
  bleed: cover((ctx, W, H, k, c) => drips(ctx, W, H, Math.min(1, k), Math.max(0, k - 1), c)),
  /** Comes apart from right to left, and the wind has it. */
  scatter(ctx, W, H, k, c) {
    const rows = 6, s = H / rows, cols = Math.ceil(W / s), zoom = c.old.height / H;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const u = clamp((k * 1.5 - (1 - i / cols) * .5 - hash(i, j + c.seed % 50) * .2) / .8), x = i * s, y = j * s;
      if (u >= 1) continue;
      ctx.globalAlpha = 1 - u; ctx.drawImage(c.old, x * zoom, y * zoom, s * zoom, s * zoom, x + u * u * W * .22, y - u * H * .07 * hash(j, i), s * (1 - u * .4) + 1, s * (1 - u * .4) + 1);
    }
    ctx.globalAlpha = 1;
  },
  whip(ctx, W, H, k, c) { ctx.drawImage(c.old, -W * both(k), 0, W, H); },
  clock(ctx, W, H, k, c) {
    const a = both(k) * TAU, p = new Path2D(); p.moveTo(W / 2, H / 2); p.arc(W / 2, H / 2, Math.hypot(W, H), -Math.PI / 2 + a, Math.PI * 1.5); p.closePath(); if (k < 1) keep(ctx, W, H, c, p);
    ctx.save(); ctx.globalAlpha = Math.sin(k * Math.PI) * .6; ctx.strokeStyle = c.pal.fg; ctx.lineCap = 'round'; for (const [turn, len, w] of [[a, .42, .006], [a / 12, .26, .01]]) { ctx.lineWidth = H * w; ctx.beginPath(); ctx.moveTo(W / 2, H / 2); ctx.lineTo(W / 2 + Math.sin(turn) * H * len, H / 2 - Math.cos(turn) * H * len); ctx.stroke(); } ctx.restore();
  },
  rise(ctx, W, H, k, c) { ctx.drawImage(c.old, 0, both(k) * H, W, H); },
  eclipse: cover((ctx, W, H, k, c) => disc(ctx, W, H, k < 1 ? both(k) : 1 + both(k - 1), c)),
};

function water(ctx, W, H, top, c, alpha) { // top: where the surface is, 0 to 1
  for (let k = 0; k < 3; k++) {
    ctx.save(); ctx.globalAlpha = [.45, .75, alpha][k]; ctx.fillStyle = [mix(c.pal.a, c.pal.bg, .35), mix(c.pal.c, c.pal.bg, .25), mix(c.pal.c, c.pal.ink, .55)][k]; ctx.beginPath(); ctx.moveTo(0, H * 1.1);
    for (let i = 0; i <= 40; i++) ctx.lineTo(W * i / 40, (top + k * .035) * H + Math.sin(i * .42 + c.t * (2 + k * .6) + k * 2) * H * .016 + Math.sin(i * .19 - c.t * 1.3 + k) * H * .02);
    ctx.lineTo(W, H * 1.1); ctx.fill(); ctx.restore();
  }
}
function lids(ctx, W, H, shut, c) { ctx.save(); ctx.fillStyle = c.pal.ink; for (const s of [-1, 1]) { const edge = H / 2 + s * H * (.62 - .63 * shut), curve = s * H * .34 * (1 - shut); ctx.beginPath(); ctx.moveTo(-W * .02, H / 2 + s * H); ctx.lineTo(-W * .02, edge - curve * .9); ctx.quadraticCurveTo(W / 2, edge + curve, W * 1.02, edge - curve * .9); ctx.lineTo(W * 1.02, H / 2 + s * H); ctx.fill(); } ctx.restore(); }
function drips(ctx, W, H, down, lift, c) {
  const n = 20, w = W / n; ctx.save(); ctx.fillStyle = mix('#8c0f17', c.pal.ink, .2);
  columns(n, c.seed).forEach((late, i) => { const u = both(clamp((down - late * .5) / .5)), end = u * H * 1.15, start = both(clamp((lift - late * .45) / .55)) * H * 1.2; if (end <= start) return; ctx.beginPath(); ctx.rect(i * w - 1, start - (lift ? 0 : H), w + 2, end - start + (lift ? 0 : H)); ctx.arc(i * w + w / 2, end, w / 2 + 1, 0, Math.PI); ctx.fill(); });
  ctx.restore();
}
function disc(ctx, W, H, k, c) { // 0 to 1 slides over, 1 to 2 slides off
  const R = Math.hypot(W, H) * .56, x = W / 2 + (k - 1) * W * 1.35; ctx.save(); ctx.fillStyle = c.pal.ink; ctx.beginPath(); ctx.arc(x, H / 2, R, 0, TAU); ctx.fill(); ctx.strokeStyle = c.pal.fg; ctx.globalAlpha = .6; ctx.lineWidth = H * .004; ctx.stroke(); ctx.restore();
}

// which words call for which
const CALLS = {
  bombs: 'war bomb bombs battle army soldier soldiers attack invasion missile battlefield explode explosion blast nuclear destroy',
  shatter: 'break breaks broke broken breaking shatter shattered smash crack cracked glass mirror pieces crash ruin fragile',
  flood: 'drown drowned drowning flood sink sinking underwater ocean sea wave waves tide river deep submerge',
  burn: 'burn burned burning burnt fire flame flames ashes ember inferno hell blaze ignite',
  drop: 'fall falling fell falls collapse tumble gravity cliff',
  doors: 'door doors open opened leave leaving left goodbye enter escape gate outside freedom',
  eyelids: 'sleep asleep eyes eye blind close closed wake awake waking blink dream dreaming nightmare',
  melt: 'cry cries crying tears weep rain melt melting pour pouring',
  slash: 'cut knife blade sword slash razor kill killed murder slaughter tear torn sever',
  bolt: 'thunder lightning storm strike struck shock electric split',
  bleed: 'blood bleed bleeding bloody bloodbath wound wounds vein veins',
  scatter: 'wind blow blown away gone dust ghost vanish disappear fade scatter sand leaves autumn',
  whip: 'run running ran drive driving race fast chase speed hurry turn',
  clock: 'time clock hour hours minute seconds tomorrow yesterday forever late midnight wait waiting',
  rise: 'rise rising sky heaven fly flying climb higher angel wings above',
  eclipse: 'night dark darkness black shadow shadows moon eclipse death die dead dying end',
};
const ASK = new Map(Object.entries(CALLS).flatMap(([cut, words]) => words.split(' ').map(w => [w, cut])));
/** Worth waiting for: a "door" shouldn't use up the turn of the "war" right after it. */
export const BIG = new Set(['bombs', 'shatter', 'flood', 'burn', 'bleed', 'bolt']);
export const cutFor = raw => ASK.get(raw.toLowerCase().replace(/[^\p{L}]/gu, '')) || null;
// the loudest ones have no business in a gentle song, whatever the word was
export const MILD = { tender: { slash: 'doors', bolt: 'scatter', whip: 'scatter', bleed: 'melt', shatter: 'scatter', bombs: 'burn' }, sad: { whip: 'scatter', bolt: 'eclipse', slash: 'eclipse' }, dreamy: { slash: 'doors', whip: 'scatter' } };
