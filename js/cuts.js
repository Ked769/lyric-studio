// Transitions with a reason. "War" doesn't fade to the next line, it gets bombed.
//
// A cut has two halves around the moment the next line begins:
//   before(ctx, W, H, k, c)  drawn over the old line, k runs 0 to 1 up to the change
//   after(ctx, W, H, k, c)   the new line is already on ctx. c.old() is a picture of the last one
// c = { old(), pal, seed, t, calm }. calm is 0 for loud songs and 1 for quiet ones, which
// means no flashes and no shaking. Used sparingly on purpose, see timeline in lyrics.js.
import { clamp, easeOut, hash, lerp, mix, noise, TAU } from './paint.js';

const FIRE = '#ff7a2a'; // some things are the same colour in every song
const easeIn = k => k * k * k, both = k => k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
const flash = (ctx, W, H, color, much) => { if (much <= .01) return; ctx.save(); ctx.globalAlpha = Math.min(1, much); ctx.fillStyle = color; ctx.fillRect(0, 0, W, H); ctx.restore(); };
/** Keep only part of the old picture. */
const keep = (ctx, c, path, move) => { ctx.save(); move?.(); ctx.clip(path); ctx.drawImage(c.old(), 0, 0); ctx.restore(); };
const blob = (path, x, y, r, seed, rough = .16) => { for (let i = 0; i <= 40; i++) { const a = i / 40 * TAU, d = r * (1 - rough + rough * 2 * noise(Math.cos(a) * 2 + seed + 9, Math.sin(a) * 2 + 9)); path[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * d, y + Math.sin(a) * d); } path.closePath(); };

function bombAt(i, seed, W, H) { return [W * (.1 + .8 * (i + .5) / 6 + (hash(i, seed) - .5) * .06), H * (.72 + hash(i, seed + 5) * .2), hash(i, seed + 9) * .3]; }
function bomb(ctx, x, y, s, turn, color) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.scale(s, s); ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(0, .55); ctx.bezierCurveTo(.24, .38, .25, -.12, .09, -.36); ctx.lineTo(-.09, -.36); ctx.bezierCurveTo(-.25, -.12, -.24, .38, 0, .55); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-.06, -.28); ctx.lineTo(-.25, -.62); ctx.lineTo(-.1, -.56); ctx.lineTo(0, -.62); ctx.lineTo(.1, -.56); ctx.lineTo(.25, -.62); ctx.lineTo(.06, -.28); ctx.fill();
  ctx.restore();
}

const columns = (n, seed) => Array.from({ length: n }, (_, i) => .35 * noise(i * .35, seed % 90) + .5 * hash(i, seed));
const CUTS = {
  bombs: {
    before(ctx, W, H, k, c) {
      flash(ctx, W, H, c.pal.ink, k * .35);
      for (let i = 0; i < 6; i++) {
        const [x, ground, late] = bombAt(i, c.seed, W, H), u = clamp((k - late) / (1 - late));
        if (!u) continue;
        const y = lerp(-H * .15, ground, u * u * .75 + u * .25), px = x - (1 - u) * W * .06, s = H * .2;
        const trail = ctx.createLinearGradient(px, y - H * .42, px, y); trail.addColorStop(0, 'rgb(0 0 0 / 0)'); trail.addColorStop(1, c.pal.b);
        ctx.save(); ctx.globalAlpha = .4; ctx.strokeStyle = trail; ctx.lineWidth = s * .12; ctx.beginPath(); ctx.moveTo(px - W * .02, y - H * .42); ctx.lineTo(px, y - s * .5); ctx.stroke(); ctx.restore();
        bomb(ctx, px, y, s * 1.09, -.1, c.pal.ink); bomb(ctx, px, y, s, -.1, mix(c.pal.fg, c.pal.ink, .12)); bomb(ctx, px + s * .035, y, s * .82, -.1, mix(c.pal.fg, c.pal.ink, .42));
      }
    },
    after(ctx, W, H, k, c) { // six craters, and the next line is what's under the rubble
      const shake = (1 - k) ** 2 * H * .03 * (1 - c.calm);
      // punch the craters out by drawing the old picture and burning away the middle of each
      const [layer, x2] = c.scratch(); x2.drawImage(c.old(), 0, 0); x2.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 6; i++) { const [x, y, late] = bombAt(i, c.seed, W, H), p = new Path2D(); blob(p, x, y, Math.max(1, easeOut(clamp(k * 1.25 - late * .3)) * W * .62), i * 5 + c.seed % 40, .22); x2.fill(p); }
      x2.globalCompositeOperation = 'source-over';
      ctx.drawImage(layer, (hash(Math.floor(c.t * 30) & 1023, 1) - .5) * shake, (hash(Math.floor(c.t * 30) & 1023, 2) - .5) * shake);
      for (let i = 0; i < 6; i++) {
        const [x, y, late] = bombAt(i, c.seed, W, H), u = clamp(k * 1.25 - late * .3), r = easeOut(u) * W * .62;
        ctx.save(); ctx.globalAlpha = (1 - u) ** 1.2;
        const glow = ctx.createRadialGradient(x, y, r * .35, x, y, r * 1.25 + 1), hot = mix(FIRE, c.pal.a, .3);
        glow.addColorStop(0, hot + '00'); glow.addColorStop(.62, hot + 'cc'); glow.addColorStop(.76, mix(hot, c.pal.fg, .7)); glow.addColorStop(.86, hot + '99'); glow.addColorStop(1, hot + '00');
        ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, r * 1.25 + 1, 0, TAU); ctx.fill();
        for (let d = 0; d < 9; d++) { const a = -Math.PI * hash(d, i + 30), v = .3 + hash(d, i + 50) * .7; ctx.fillStyle = c.pal.ink; ctx.beginPath(); ctx.arc(x + Math.cos(a) * u * W * .3 * v, y + Math.sin(a) * u * H * .8 * v + u * u * H * .5, H * .012 * (1 - u * .5) * v, 0, TAU); ctx.fill(); }
        ctx.restore();
      }
      flash(ctx, W, H, c.pal.fg, (1 - k * 5) * (c.calm ? .25 : .7));
    },
  },
  shatter: { after(ctx, W, H, k, c) {
    const n = 7, m = 5, at = (i, j) => [W * (i / n + (i % n ? (hash(i, j + c.seed % 60) - .5) * .13 : 0)), H * (j / m + (j % m ? (hash(j, i + 40) - .5) * .18 : 0))];
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) for (const half of [0, 1]) {
      const pts = half ? [at(i, j), at(i + 1, j), at(i + 1, j + 1)] : [at(i, j), at(i + 1, j + 1), at(i, j + 1)], mx = (pts[0][0] + pts[1][0] + pts[2][0]) / 3, my = (pts[0][1] + pts[1][1] + pts[2][1]) / 3;
      const far = Math.hypot(mx / W - .5, my / H - .5), u = clamp((k - far * .28) / .72), p = new Path2D(); pts.forEach((q, z) => p[z ? 'lineTo' : 'moveTo'](...q)); p.closePath();
      if (u >= 1) continue;
      const id = i + j * n + half * 50, move = () => { ctx.translate(mx + (mx - W / 2) * u * .35, my + u * u * H * 1.25 - u * H * .06); ctx.rotate((hash(id, 3) - .5) * u * 3); ctx.scale(1 - u * .15, Math.cos(u * 2.4 * hash(id, 4))); ctx.translate(-mx, -my); };
      keep(ctx, c, p, move);
      ctx.save(); move(); ctx.strokeStyle = c.pal.fg; ctx.globalAlpha = .5 * (1 - u); ctx.lineWidth = H * .002; ctx.stroke(p); ctx.restore();
    }
  } },
  flood: {
    before(ctx, W, H, k, c) { water(ctx, W, H, 1 - both(k) * 1.12, c, 1); },
    after(ctx, W, H, k, c) { water(ctx, W, H, -.12 + both(k) * 1.2, c, .96); },
  },
  burn: { after(ctx, W, H, k, c) {
    const cols = 160, rows = Math.round(cols * H / W), [layer, x] = c.scratch(), [tiny, y] = c.scratch('burn', cols, rows), image = y.createImageData(cols, rows), edge = toHot(mix(FIRE, c.pal.a, .25));
    for (let r = 0, i = 0; r < rows; r++) for (let q = 0; q < cols; q++, i += 4) {
      const v = noise(q * .05 + c.seed % 50, r * .05) * .6 + noise(q * .16, r * .16 + 7) * .28 + noise(q * .5, r * .5) * .12 + (1 - r / rows) * .22, left = v * .95 + .02 - k * 1.25;
      image.data[i] = edge[0]; image.data[i + 1] = edge[1]; image.data[i + 2] = edge[2];
      image.data[i + 3] = left > .045 ? 0 : left > 0 ? 255 * (1 - left / .045) : 255; // glowing rim, then nothing left
    }
    y.putImageData(image, 0, 0);
    x.imageSmoothingQuality = 'high'; x.drawImage(c.old(), 0, 0); x.globalCompositeOperation = 'source-atop'; x.drawImage(tiny, 0, 0, W, H);
    for (let i = 3; i < image.data.length; i += 4) image.data[i] = image.data[i] > 235 ? 255 : 0;
    y.putImageData(image, 0, 0); x.globalCompositeOperation = 'destination-out'; x.drawImage(tiny, 0, 0, W, H); x.globalCompositeOperation = 'source-over';
    ctx.drawImage(layer, 0, 0);
  } },
  drop: { after(ctx, W, H, k, c) { const u = easeIn(k); ctx.save(); ctx.translate(W * .1, 0); ctx.rotate(u * .5 * (c.seed % 2 ? 1 : -1)); ctx.translate(-W * .1, u * H * 1.7); ctx.drawImage(c.old(), 0, 0); ctx.restore(); } },
  doors: { after(ctx, W, H, k, c) {
    const u = both(k);
    for (const side of [0, 1]) { // two halves turning on their hinges
      const strips = 24;
      for (let i = 0; i < strips; i++) {
        const a = i / strips, w = W / 2 / strips, turn = Math.cos(u * 1.57), x = side ? W - (1 - a) * W / 2 * turn : a * W / 2 * turn, grow = 1 + (side ? 1 - a : a) * u * .5, src = side ? W / 2 + a * W / 2 : a * W / 2;
        ctx.drawImage(c.old(), src, 0, w + 1, H, x, H / 2 - H / 2 * grow, w * turn + 1, H * grow);
      }
      const edge = side ? W - W / 2 * Math.cos(u * 1.57) : W / 2 * Math.cos(u * 1.57); ctx.save(); ctx.globalAlpha = .7 * u * (1 - u) * 3; ctx.fillStyle = c.pal.fg; ctx.fillRect(edge - H * .002, 0, H * .004, H); ctx.restore();
    }
  } },
  eyelids: {
    before(ctx, W, H, k, c) { lids(ctx, W, H, both(k), c); },
    after(ctx, W, H, k, c) { lids(ctx, W, H, 1 - both(k), c); },
  },
  melt: { after(ctx, W, H, k, c) { const n = 90, w = W / n; columns(n, c.seed).forEach((late, i) => { const u = easeIn(clamp((k - late * .45) / .55)); if (u < 1) ctx.drawImage(c.old(), i * w, 0, w + 1, H, i * w, u * H * 1.05, w + 1, H * (1 + u * .5)); }); } },
  slash: { after(ctx, W, H, k, c) {
    const u = easeIn(clamp((k - .18) / .82)), tilt = H * .34 * (c.seed % 2 ? 1 : -1), mid = H * .5, top = new Path2D(`M0 ${-H} L${W} ${-H} L${W} ${mid - tilt} L0 ${mid + tilt} Z`), low = new Path2D(`M0 ${mid + tilt} L${W} ${mid - tilt} L${W} ${H * 2} L0 ${H * 2} Z`);
    keep(ctx, c, top, () => ctx.translate(W * u * .9, -tilt * 2 * u * .9 - H * u * .25)); keep(ctx, c, low, () => ctx.translate(-W * u * .9, tilt * 2 * u * .9 + H * u * .25));
    const s = clamp(k / .16), gone = clamp((k - .16) / .25); ctx.save(); ctx.strokeStyle = c.pal.fg; ctx.globalAlpha = 1 - gone; ctx.lineWidth = H * .012 * (1 - gone); ctx.beginPath(); ctx.moveTo(-W * .05, mid + tilt * 1.1); ctx.lineTo(lerp(-W * .05, W * 1.05, s), lerp(mid + tilt * 1.1, mid - tilt * 1.1, s)); ctx.stroke(); ctx.restore();
  } },
  bolt: { after(ctx, W, H, k, c) {
    const pts = Array.from({ length: 11 }, (_, i) => [W * (.5 + (i % 2 ? .06 : -.06) + (hash(i, c.seed % 90) - .5) * .14), H * i / 10]), u = easeIn(clamp((k - .15) / .85)), left = new Path2D(), right = new Path2D();
    left.moveTo(-W, 0); right.moveTo(W * 2, 0); pts.forEach(p => { left.lineTo(...p); right.lineTo(...p); }); left.lineTo(-W, H); right.lineTo(W * 2, H);
    keep(ctx, c, left, () => ctx.translate(-W * .7 * u, 0)); keep(ctx, c, right, () => ctx.translate(W * .7 * u, 0));
    ctx.save(); ctx.globalAlpha = 1 - clamp(k * 2.6); ctx.lineJoin = 'miter'; for (const [w, color] of [[.03, c.pal.a], [.01, c.pal.fg]]) { ctx.strokeStyle = color; ctx.lineWidth = H * w; ctx.beginPath(); pts.forEach(p => ctx.lineTo(...p)); ctx.stroke(); } ctx.restore();
    flash(ctx, W, H, c.pal.fg, (.6 - k * 4) * (c.calm ? .3 : 1));
  } },
  bleed: {
    before(ctx, W, H, k, c) { drips(ctx, W, H, k, 0, c); },
    after(ctx, W, H, k, c) { drips(ctx, W, H, 1, k, c); },
  },
  scatter: { after(ctx, W, H, k, c) {
    const s = H / 12, cols = Math.ceil(W / s);
    for (let j = 0; j < 12; j++) for (let i = 0; i < cols; i++) {
      const u = clamp((k * 1.5 - (1 - i / cols) * .42 - hash(i, j + c.seed % 50) * .2) / .75), x = i * s, y = j * s;
      if (u >= 1) continue;
      ctx.save(); ctx.globalAlpha = 1 - u ** 2; ctx.translate(x + s / 2 + u * u * W * .7, y + s / 2 - Math.sin(u * 3 + j) * H * .14 * u - u * H * .1); ctx.rotate(u * 4 * (hash(j, i) - .3)); const z = 1 - u * .75; ctx.scale(z, z); ctx.drawImage(c.old(), x, y, s, s, -s / 2 - .5, -s / 2 - .5, s + 1, s + 1); ctx.restore();
    }
  } },
  whip: { after(ctx, W, H, k, c) { const u = easeOut(k); if (u > .985) return; for (let i = 5; i >= 0; i--) { ctx.save(); ctx.globalAlpha = i ? .22 * (1 - u) : 1; ctx.drawImage(c.old(), -W * u - i * W * .035 * (1 - u), 0); ctx.restore(); } } },
  clock: { after(ctx, W, H, k, c) {
    const a = both(k) * TAU, R = Math.hypot(W, H), p = new Path2D(); p.moveTo(W / 2, H / 2); p.arc(W / 2, H / 2, R, -Math.PI / 2 + a, Math.PI * 1.5); p.closePath(); keep(ctx, c, p);
    ctx.save(); ctx.globalAlpha = Math.sin(k * Math.PI); ctx.strokeStyle = c.pal.fg; ctx.lineCap = 'round'; for (const [turn, len, w] of [[a, .42, .012], [a / 12, .26, .018]]) { ctx.lineWidth = H * w; ctx.beginPath(); ctx.moveTo(W / 2, H / 2); ctx.lineTo(W / 2 + Math.sin(turn) * H * len, H / 2 - Math.cos(turn) * H * len); ctx.stroke(); } ctx.restore();
  } },
  rise: { after(ctx, W, H, k, c) { ctx.drawImage(c.old(), 0, both(k) * H * 1.02); } },
  eclipse: {
    before(ctx, W, H, k, c) { disc(ctx, W, H, both(k), c); },
    after(ctx, W, H, k, c) { disc(ctx, W, H, 1 + both(k), c); },
  },
};
const toHot = hex => [1, 3, 5].map(i => Math.min(255, parseInt(hex.slice(i, i + 2), 16) * 1.25 + 30));
function water(ctx, W, H, top, c, alpha) { // top: where the surface is, 0 to 1
  for (let k = 0; k < 3; k++) {
    ctx.save(); ctx.globalAlpha = [.45, .75, alpha][k]; ctx.fillStyle = [mix(c.pal.a, c.pal.bg, .35), mix(c.pal.c, c.pal.bg, .25), mix(c.pal.c, c.pal.ink, .55)][k]; ctx.beginPath(); ctx.moveTo(0, H * 1.1);
    for (let i = 0; i <= 40; i++) ctx.lineTo(W * i / 40, (top + k * .035) * H + Math.sin(i * .42 + c.t * (2 + k * .6) + k * 2) * H * .016 + Math.sin(i * .19 - c.t * 1.3 + k) * H * .02);
    ctx.lineTo(W, H * 1.1); ctx.fill(); ctx.restore();
  }
}
function lids(ctx, W, H, shut, c) { ctx.save(); ctx.fillStyle = c.pal.ink; for (const s of [-1, 1]) { const edge = H / 2 + s * H * (.62 - .63 * shut), curve = s * H * .34 * (1 - shut); ctx.beginPath(); ctx.moveTo(-W * .02, H / 2 + s * H); ctx.lineTo(-W * .02, edge - curve * .9); ctx.quadraticCurveTo(W / 2, edge + curve, W * 1.02, edge - curve * .9); ctx.lineTo(W * 1.02, H / 2 + s * H); ctx.fill(); } ctx.restore(); }
function drips(ctx, W, H, down, lift, c) {
  const n = 26, w = W / n; ctx.save(); ctx.fillStyle = mix('#8c0f17', c.pal.ink, .2);
  columns(n, c.seed).forEach((late, i) => { const u = easeIn(clamp((down - late * .5) / .5)), end = u * H * 1.15, start = easeIn(clamp((lift - late * .45) / .55)) * H * 1.2; if (end <= start) return; ctx.beginPath(); ctx.rect(i * w - 1, start - (lift ? 0 : H), w + 2, end - start + (lift ? 0 : H)); ctx.arc(i * w + w / 2, end, w / 2 + 1, 0, Math.PI); ctx.fill(); });
  ctx.restore();
}
function disc(ctx, W, H, k, c) { // 0 to 1 slides over, 1 to 2 slides off
  const R = Math.hypot(W, H) * .56, x = W / 2 + (k - 1) * W * 1.35; ctx.save(); ctx.fillStyle = c.pal.ink; ctx.beginPath(); ctx.arc(x, H / 2, R, 0, TAU); ctx.fill(); ctx.strokeStyle = c.pal.fg; ctx.globalAlpha = .6; ctx.lineWidth = H * .004; ctx.stroke(); ctx.restore();
}
export { CUTS };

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
export const cutFor = raw => ASK.get(raw.toLowerCase().replace(/[^\p{L}]/gu, '')) || null;
// the loudest ones have no business in a gentle song, whatever the word was
export const MILD = { tender: { slash: 'doors', bolt: 'scatter', whip: 'scatter', bleed: 'melt', shatter: 'scatter', bombs: 'burn' }, sad: { whip: 'scatter', bolt: 'eclipse', slash: 'eclipse' }, dreamy: { slash: 'doors', whip: 'scatter' } };
