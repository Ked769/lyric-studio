// The ways of building a letter. A pen takes a few settings and gives back a lettering style,
// so one pen can be several typefaces that hardly look related. fonts.js has the settings.
//
// Every style draws in the same little world: letters stand 1 unit tall, top left at 0,0.
// draw(ctx, ch, look) gets look = { grow 0..1, index, seed, t, beat, current, ink, face, fg, a, b, c }
import { BLOCKS, DOTS } from './glyphs.js';
import { lengthOf, overshoot, pathsOf, shape, soften, thorn, walk } from './bones.js';
import { MOTIFS } from './motifs.js';
import { clamp, easeOut, hash, mix, spring, TAU } from './paint.js';

const bony = (pen, wide, waist, gap, space) => ({ gap, space, width: ch => shape(ch, pen, wide, waist).w });
const trace = (ctx, pts) => { ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(...p) : ctx.moveTo(...p)); };
// a dash as long as the stroke is the easy way to draw something on
const reveal = (ctx, len, grow) => ctx.setLineDash(grow < 1 ? [len * grow + .001, 99] : []);

/** Strokes on top of strokes. layers: [width, colour, alpha, dx, dy], bottom one first. */
export function lines({ pen = .2, wide = 1.15, waist = 3, radius = .3, layers, cap = 'butt', join = 'round', gap = .07, space = .34, shadow = null, torn = 0 }) {
  return {
    kind: 'lines', family: shadow ? 'shadow' : 'lines', passes: shadow ? 2 : 1,
    ...bony(pen, wide, waist, gap, space),
    draw(ctx, ch, look) {
      const grow = easeOut(look.grow);
      ctx.lineCap = cap; ctx.lineJoin = join; ctx.miterLimit = 4;
      if (shadow && look.pass !== 1) { // a long one, same idea as on the slabs
        const { color, depth, toward = [1, 1], fade } = shadow, steps = Math.ceil(depth * 50);
        ctx.lineWidth = pen;
        for (let i = steps; i > 0; i--) {
          ctx.save(); ctx.translate(i / 50 * toward[0], i / 50 * toward[1]);
          ctx.strokeStyle = fade ? mix(look[color], look.bg || look.ink, (i / steps) ** 1.4 * .92) : look[color];
          for (const { path, len } of pathsOf(ch, pen, wide, waist, radius)) { reveal(ctx, len, grow); ctx.stroke(path); }
          ctx.restore();
        }
      }
      if (look.pass === 0) { ctx.setLineDash([]); return; }
      // a bad signal: now and then some strips of the letter slip sideways
      const slip = torn ? Array.from({ length: 6 }, (_, y) => { const n = Math.floor(look.t * 7); return hash(y + look.index * 3, n & 1023) > .88 - look.beat * .25 ? (hash(y, (n + 9) & 1023) - .5) * torn : 0; }) : [];
      for (const by of slip.some(Boolean) ? slip.entries() : [null]) { ctx.save();
      if (by) { ctx.beginPath(); ctx.rect(-1, by[0] === 0 ? -1 : by[0] / 6, 4, by[0] % 5 ? 1 / 6 + .004 : 7 / 6); ctx.clip(); ctx.translate(by[1], 0); }
      for (const [width, color, alpha = 1, dx = 0, dy = 0] of layers) {
        ctx.save();
        ctx.translate(dx, dy);
        ctx.globalAlpha *= alpha;
        ctx.lineWidth = width; ctx.strokeStyle = look[color];
        for (const { path, len } of pathsOf(ch, pen, wide, waist, radius)) { reveal(ctx, len, grow); ctx.stroke(path); }
        ctx.restore();
      }
      ctx.restore(); }
      ctx.setLineDash([]);
    },
  };
}

/** Things on a string. */
export function beads({ motif, size = .15, step = .14, pen = .16, wide = 1.1, waist = 3, wire = 0, colors = ['face'], follow = true, sway = 0, gap = .08, space = .36, soft = 1 }) {
  return {
    kind: 'beads',
    ...bony(pen, wide, waist, gap, space),
    draw(ctx, ch, look) {
      const { strokes, tiny } = shape(ch, pen, wide, waist);
      const items = strokes.flatMap((s, n) => {
        const pts = s.loop || soft ? soften(s.pts, 1) : s.pts;
        return walk(pts, tiny ? 1 : Math.max(2, Math.round(lengthOf(pts) / step))).slice(0, s.loop ? -1 : undefined).map((p, i, all) => ({ ...p, at: (n + i / all.length) / strokes.length }));
      });
      if (wire) for (const [w, color] of [[wire + .07, 'ink'], [wire, 'face']]) for (const s of strokes) {
        ctx.lineWidth = w; ctx.strokeStyle = look[color]; ctx.lineJoin = 'round';
        reveal(ctx, s.len, look.grow); trace(ctx, soft ? soften(s.pts, 1) : s.pts); ctx.stroke();
      }
      ctx.setLineDash([]);
      for (const [grown, color] of [[1.45, 'ink'], [1, null]]) items.forEach((p, i) => {
        const k = spring(clamp((look.grow * 1.35 - p.at) / .3));
        if (k <= 0) return;
        const big = size * k * grown * (1 + look.beat * .14);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((follow ? Math.atan2(p.dy, p.dx) : 0) + sway * Math.sin(look.t * 3 + i * 1.7 + look.index));
        ctx.scale(big, big);
        ctx.fillStyle = look[color || colors[(i + look.index) % colors.length]];
        MOTIFS[motif](ctx);
        ctx.restore();
      });
    },
  };
}

/** A broad nib held at an angle, like real calligraphy: thick one way, thin the other. */
export function nib({ thick = .2, thin = .035, angle = 0, wide = 1, waist = 3, soft = 2, serif = 0, color = 'face', shade = 0, gap = .08, space = .36 }) {
  const pen = Math.max(.1, thick * .8), nx = Math.cos(angle) * thick / 2, ny = Math.sin(angle) * thick / 2;
  return {
    kind: 'nib',
    ...bony(pen, wide, waist, gap, space),
    draw(ctx, ch, look) {
      const body = new Path2D(), spine = new Path2D();
      const { strokes } = shape(ch, pen, wide, waist);
      strokes.forEach((s, n) => {
        const k = clamp(look.grow * strokes.length - n);
        if (!k) return;
        const all = walk(soft ? soften(s.pts, soft) : s.pts, 28), pts = all.slice(0, Math.ceil(28 * k) + 1);
        for (let i = 1; i < pts.length; i++) {
          const p = pts[i - 1], q = pts[i], flip = (q.x - p.x) * ny - (q.y - p.y) * nx > 0 ? 1 : -1; // same winding, or overlaps turn into holes
          body.moveTo(p.x - nx * flip, p.y - ny * flip); body.lineTo(q.x - nx * flip, q.y - ny * flip);
          body.lineTo(q.x + nx * flip, q.y + ny * flip); body.lineTo(p.x + nx * flip, p.y + ny * flip);
          body.closePath();
        }
        pts.forEach((p, i) => i ? spine.lineTo(p.x, p.y) : spine.moveTo(p.x, p.y));
        if (serif && !s.loop && s.len > .3) for (const p of [all[0], k === 1 && all.at(-1)]) {
          if (p && Math.abs(p.dy) > .5) { spine.moveTo(p.x - serif, p.y); spine.lineTo(p.x + serif, p.y); }
        }
      });
      ctx.lineJoin = ctx.lineCap = 'round';
      const paint = (style, extra) => { ctx.strokeStyle = ctx.fillStyle = style; ctx.lineWidth = thin + extra; ctx.fill(body); if (extra) ctx.stroke(body); ctx.stroke(spine); };
      if (shade) { ctx.save(); ctx.translate(shade, shade); paint(look.a, .02); ctx.restore(); }
      paint(look.ink, .09);
      paint(look[color], 0);
    },
  };
}

/** Push the outline of a cut outwards. The holes in a slab letter are what you read it by. */
function widen(cut, by, w) {
  const n = cut.length, turn = Math.sign(cut.reduce((sum, [x, y], i) => { const [p, q] = cut[(i + 1) % n]; return sum + x * q - p * y; }, 0)) || 1;
  const side = i => { const [a, b] = cut[i], [c, d] = cut[(i + 1) % n], l = Math.hypot(c - a, d - b) || 1; return [(d - b) / l * turn, (a - c) / l * turn]; };
  return cut.map(([x, y], i) => {
    const [a, b] = side((i + n - 1) % n), [c, d] = side(i), k = by / Math.max(.4, 1 + a * c + b * d);
    return [clamp(x + (a + c) * k, 0, w), clamp(y + (b + d) * k, 0, 10)];
  });
}

const boxOf = cut => [0, 1].flatMap(k => [Math.min(...cut.map(p => p[k])), Math.max(...cut.map(p => p[k]))]);
/** Widen the cuts that have room for it. Two that run into each other would fill in again, or leave a hairline. */
function opened(cuts, by, w) {
  const wide = cuts.map(c => widen(c, by, w)), boxes = wide.map(boxOf), thin = 1.1;
  return cuts.map((cut, i) => boxes.some((b, j) => { const a = boxes[i]; return i !== j && a[0] < b[1] + thin && b[0] < a[1] + thin && a[2] < b[3] + thin && b[2] < a[3] + thin; }) ? cut : wide[i]);
}

// Which way a long shadow falls, and what it's made of. Deep ones are painted for the whole word
// first (pass 0) and the letters after that (pass 1), so a shadow never lands on the letter next door.
//   toward  [x, y] per step    skip  leave a gap between the letter and its shadow
//   fade    ends in the dark   bars  every other bit in a second colour   twin  one on each side
const DEEP = .15;

/** Solid slabs. open is how far the holes and notches are opened up. fill decides what they're made of. */
export function block({ fill = 'solid', depth = .06, wide = 1, slant = 0, color = 'face', side = 'ink', gap = .07, space = .32, edge = 0, from = 'both', open = .34, toward = [1, 1], skip = 0, fade = false, bars = null, twin = null }) {
  const paths = new Map();
  const pathOf = ch => {
    if (!paths.has(ch)) {
      const { w, cuts } = BLOCKS[ch], path = new Path2D();
      path.rect(0, 0, w, 10);
      for (const cut of opened(cuts, open, w)) { cut.forEach((p, i) => i ? path.lineTo(...p) : path.moveTo(...p)); path.closePath(); }
      paths.set(ch, path);
    }
    return paths.get(ch);
  };
  return {
    kind: 'block', family: depth > DEEP ? 'shadow' : 'block', passes: depth > DEEP ? 2 : 1,
    gap, space, width: ch => BLOCKS[ch].w / 10 * wide,
    draw(ctx, ch, look) {
      const { grow, seed, index, t, beat, ink } = look, w = BLOCKS[ch].w, path = pathOf(ch);
      const top = from === 'top' || (from === 'both' && (seed + index) % 2);
      ctx.scale(.1 * wide, .1);
      ctx.translate(0, top ? 0 : 10); ctx.scale(1, Math.max(.001, spring(grow))); ctx.translate(0, top ? 0 : -10);
      if (slant) ctx.transform(1, 0, -slant, 1, slant * 5, 0);
      const steps = Math.ceil(depth * 60), first = Math.ceil(skip * 60);
      if (look.pass !== 1) for (const [color, flip] of twin ? [[twin, -1], [side, 1]] : [[side, 1]]) for (let i = steps; i > first; i--) {
        ctx.save(); ctx.translate(i / 6 * toward[0] * flip / wide, i / 6 * toward[1]);
        const shade = bars && Math.floor(i / 3) % 2 ? look[bars] : look[color];
        ctx.fillStyle = fade ? mix(shade, look.bg || ink, (i / steps) ** 1.4 * .92) : shade; ctx.fill(path, 'evenodd');
        if (i === steps && side !== 'ink' && !fade) { ctx.strokeStyle = ink; ctx.lineWidth = .7; ctx.stroke(path); }
        ctx.restore();
      }
      if (look.pass === 0) return;
      const face = look[color];
      ctx.lineJoin = 'miter';
      if (fill === 'outline') {
        ctx.strokeStyle = ink; ctx.lineWidth = 1.5; ctx.stroke(path);
        ctx.strokeStyle = face; ctx.lineWidth = .55; ctx.stroke(path);
        return;
      }
      if (edge) { ctx.strokeStyle = look.a; ctx.lineWidth = edge; ctx.stroke(path); }
      ctx.fillStyle = face;
      if (fill === 'solid') return ctx.fill(path, 'evenodd');
      if (fill === 'worn') { // solid, but it's been standing outside for a hundred years
        ctx.fill(path, 'evenodd');
        ctx.save();
        ctx.clip(path, 'evenodd');
        ctx.fillStyle = ink; ctx.beginPath();
        for (let i = 0; i < 26; i++) {
          const x = hash(i, index * 7 + 3) * w, y = 10 * hash(i + 60, index * 5 + 1) ** (i % 2 ? .45 : 2.2), r = .06 + .3 * hash(i, 90 + index) ** 4;
          ctx.moveTo(x + r, y); ctx.ellipse(x, y, r, r * (.4 + hash(i, 91)), i, 0, TAU);
        }
        ctx.fill();
        ctx.strokeStyle = ink; ctx.lineWidth = .11; ctx.beginPath(); ctx.moveTo(hash(index, 11) * w, -1);
        for (let k = 1; k < 7; k++) ctx.lineTo(hash(index, 11) * w + (hash(k, index + 20) - .5) * 2.4, k * 1.9 - 1);
        ctx.stroke();
        ctx.restore();
        return;
      }
      if (fill === 'fade') {
        const g = ctx.createLinearGradient(0, 0, 0, 10);
        g.addColorStop(0, look.b); g.addColorStop(.5, look.a); g.addColorStop(1, look.fg);
        ctx.fillStyle = g;
        return ctx.fill(path, 'evenodd');
      }
      if (fill === 'sliced') { // cut into strips that don't quite line up any more
        for (let y = 0; y < 5; y++) {
          ctx.save();
          ctx.beginPath(); ctx.rect(-3, y * 2, w + 6, 1.86); ctx.clip();
          ctx.translate((hash(y + index * 9, seed % 99 + Math.floor(t * 5)) - .5) * (1.1 + beat * 2.4), 0);
          ctx.fillStyle = y % 2 ? face : look.a;
          ctx.fill(path, 'evenodd');
          ctx.restore();
        }
        return;
      }
      ctx.fillStyle = mix(ink, look.a, .55);
      if (fill === 'split') ctx.fillStyle = look.a;
      if (fill === 'bands' || fill === 'static') ctx.fillStyle = mix(look.a, face, .3); // these need their edges to stay readable
      ctx.fill(path, 'evenodd');
      ctx.save();
      ctx.clip(path, 'evenodd');
      ctx.fillStyle = face;
      ctx.beginPath();
      if (fill === 'split') { ctx.moveTo(-1, 6.2); ctx.lineTo(w + 1, 3.8); ctx.lineTo(w + 1, -1); ctx.lineTo(-1, -1); }
      if (fill === 'bands') for (let y = 0; y < 10; y += 1.25) ctx.rect(-1, y, w + 2, .25 + .85 * (1 - y / 10));
      if (fill === 'hatch') for (let x = -12 + t % 1 * 1.4; x < w + 2; x += 1.4) { ctx.moveTo(x, 11); ctx.lineTo(x + .8, 11); ctx.lineTo(x + 12.8, -1); ctx.lineTo(x + 12, -1); ctx.closePath(); }
      if (fill === 'dots') for (let y = 0; y < 11; y += 1.05) for (let x = (y / 1.05 % 2) * .55; x < w + 1; x += 1.1) { const r = .16 + .5 * (1 - y / 11); ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); }
      if (fill === 'checker') for (let y = 0; y < 10; y++) for (let x = y % 2; x < w; x += 2) ctx.rect(x, y, 1, 1);
      if (fill === 'bricks') for (let y = 0; y < 7; y++) for (let x = y % 2 ? -1.3 : 0; x < w; x += 2.6) ctx.rect(x + .1, y * 1.45 + .1, 2.4, 1.25);
      if (fill === 'rays') for (let i = 0; i < 24; i += 2) { ctx.moveTo(w / 2, 11); ctx.arc(w / 2, 11, 16, Math.PI + i / 24 * Math.PI, Math.PI + (i + 1) / 24 * Math.PI); ctx.closePath(); }
      if (fill === 'water') { const y = 5.4 - beat; ctx.moveTo(-1, -1); for (let x = -1; x <= w + 1; x += .5) ctx.lineTo(x, y + Math.sin(x * .9 + t * 4 + index) * .6); ctx.lineTo(w + 1, -1); }
      if (fill === 'static') for (let i = 0; i < 70; i++) ctx.rect(hash(i, Math.floor(t * 12) + index) * w, hash(i + 90, Math.floor(t * 12) + index) * 10, 1.5, .5);
      if (fill === 'rings') for (let r = 13; r > 0; r -= 2) { ctx.moveTo(w / 2 + r, 5); ctx.arc(w / 2, 5, r, 0, TAU); ctx.moveTo(w / 2 + r - 1, 5); ctx.arc(w / 2, 5, r - 1, 0, TAU, true); }
      ctx.fill();
      ctx.restore();
    },
  };
}

/** Bitmaps, but the bits can be anything. */
export function dots({ cell = 'square', size = .82, unlit = 0, wide = 1, color = 'face', spark = 'a', rain = 1, gap = .12, space = .5 }) {
  return {
    kind: 'dots',
    gap, space, width: ch => DOTS[ch].w / 7 * wide,
    draw(ctx, ch, look) {
      const { grow, seed, index, ink, t, beat } = look, { w, cells } = DOTS[ch];
      ctx.scale(wide / 7, 1 / 7);
      if (unlit) {
        ctx.fillStyle = mix(ink, look.a, .22);
        for (let y = 0; y < 7; y++) for (let x = 0; x < w; x++) { ctx.beginPath(); ctx.arc(x + .5, y + .5, .36, 0, TAU); ctx.fill(); }
      }
      const placed = cells.map(([x, y]) => [x, y, easeOut(clamp((grow - (hash(seed + index * 13 + x, y) * .5 + (6 - y) * .05) * .6) / .5))]);
      ctx.fillStyle = ink;
      if (cell !== 'digit') for (const [x, y, k] of placed) if (k > .9) ctx.fillRect(x - .16, y - .16, 1.32, 1.32);
      for (const [x, y, k] of placed) {
        if (!k) continue;
        const s = (size + beat * .14) * k, hot = hash(x + Math.floor(t * 7) * 5 + index * 31, y + seed % 91) > .955;
        ctx.fillStyle = look[hot ? spark : color];
        ctx.save();
        ctx.translate(x + .5, y + .5 - (1 - k) * 5 * rain);
        if (cell === 'square') ctx.fillRect(-s / 2, -s / 2, s, s);
        else if (cell === 'digit') {
          ctx.font = '900 1.15px Consolas, ui-monospace, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = .35; ctx.strokeStyle = ink;
          const bit = hash(x + Math.floor(t * 5 + hash(x, y) * 5), y + index) > .5 ? '1' : '0';
          ctx.strokeText(bit, 0, .05); ctx.fillText(bit, 0, .05);
        } else if (cell === 'cube') {
          const h = s / 2;
          ctx.fillRect(-h, -h, s, s);
          ctx.fillStyle = look.b; ctx.beginPath(); ctx.moveTo(-h, -h); ctx.lineTo(-h + .25, -h - .25); ctx.lineTo(h + .25, -h - .25); ctx.lineTo(h, -h); ctx.fill();
          ctx.fillStyle = look.a; ctx.beginPath(); ctx.moveTo(h, -h); ctx.lineTo(h + .25, -h - .25); ctx.lineTo(h + .25, h - .25); ctx.lineTo(h, h); ctx.fill();
        } else if (cell === 'bar') { ctx.fillRect(-.5, -s * .25, 1, s * .5); }
        else { ctx.scale(s, s); MOTIFS[cell](ctx); }
        ctx.restore();
      }
    },
  };
}

/** Written by hand, redrawn a few times a second so it never sits still. */
export function hand({ width = .1, shake = .055, second = .035, loose = .15, passes = 1, wide = .95, waist = 3, soft = 2, lean = .1, speed = 8, cap = 'round', color = 'face', rough = 0, gap = .07, space = .36 }) {
  const pen = .09;
  return {
    kind: 'hand',
    ...bony(pen, wide, waist, gap, space),
    draw(ctx, ch, look) {
      const { grow, seed, index, t } = look, { strokes } = shape(ch, pen, wide, waist);
      const wobble = (pass, i) => hash(seed % 997 + index * 57 + pass * 7 + Math.floor(t * speed) * 131, i) - .5;
      // where the hand put it doesn't change, only the ink shakes
      ctx.translate(0, (hash(index, seed % 983) - .5) * .1);
      ctx.transform(1, 0, -lean + (hash(seed % 991, index) - .5) * .16, 1, .05, 0);
      ctx.lineCap = cap; ctx.lineJoin = 'round';
      const layers = [[0, width + .14, 'ink', shake]];
      for (let p = 0; p < passes; p++) layers.push([p, width, color, shake + p * loose * .5]);
      if (second) layers.push([9, second, 'fg', loose]);
      for (const [pass, w, paint, amount] of layers) {
        ctx.strokeStyle = look[paint];
        strokes.forEach((s, n) => {
          const k = clamp(grow * strokes.length - n); // one stroke after another, like a hand would
          if (!k) return;
          let pts = s.pts.map(([x, y], i) => [x + wobble(pass, i * 2 + n * 40) * amount, y + wobble(pass, i * 2 + 1 + n * 40) * amount]);
          if (soft) pts = soften(pts, soft);
          ctx.lineWidth = w;
          reveal(ctx, lengthOf(pts), k);
          if (rough && paint !== 'ink' && k === 1) ctx.setLineDash([.05 + hash(n, index) * .1, .012, .02, .02 * rough]);
          trace(ctx, pts);
          ctx.stroke();
        });
      }
      ctx.setLineDash([]);
    },
  };
}

/** Blades and barbs. */
export function blades({ width = .21, barbs = 2, over = .13, soft = 2, metal = 'chrome', wide = 1.05, waist = 3, gap = .1, space = .42 }) {
  const pen = .12;
  return {
    kind: 'blades',
    ...bony(pen, wide, waist, gap, space),
    draw(ctx, ch, look) {
      const { ink, fg, a, b } = look, { strokes, tiny } = shape(ch, pen, wide, waist);
      let fill = look.face;
      if (metal) {
        fill = ctx.createLinearGradient(0, -.1, 0, 1.1);
        const stops = { chrome: [[0, fg], [.32, mix(a, fg, .3)], [.47, fg], [.52, mix(a, ink, .2)], [.64, mix(a, fg, .2)], [1, fg]], ember: [[0, fg], [.35, b], [.7, a], [1, mix(a, ink, .6)]], ice: [[0, fg], [.5, mix(fg, a, .5)], [1, a]] }[metal];
        for (const s of stops) fill.addColorStop(...s);
      }
      for (const style of [ink, fill]) {
        ctx.fillStyle = ctx.strokeStyle = style;
        strokes.forEach((s, n) => {
          let pts = overshoot(s.pts, tiny ? .06 : over);
          if (soft) pts = soften(pts, soft);
          thorn(ctx, pts, width + look.beat * .03, { grow: easeOut(look.grow), barbs: tiny ? 0 : barbs, seed: look.seed % 97 + look.index * 11 + n });
          if (style === ink) { ctx.lineWidth = .07; ctx.lineJoin = 'miter'; ctx.stroke(); }
        });
      }
    },
  };
}

/** The same letter twice with struts between: a box you can see through. */
export function frame({ pen = .06, dx = .13, dy = -.1, wide = 1.1, waist = 3, front = 'face', back = 'a', struts = 'b', spin = 0, gap = .12, space = .42 }) {
  return {
    kind: 'frame',
    ...bony(pen, wide, waist, gap, space),
    draw(ctx, ch, look) {
      const { strokes } = shape(ch, pen, wide, waist), out = easeOut(look.grow);
      const turn = spin * Math.sin(look.t * 1.6 + look.index * .4), x = (dx * Math.cos(turn) - dy * Math.sin(turn)) * out, y = (dy * Math.cos(turn) + dx * Math.sin(turn)) * out;
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      const draw = (ox, oy, color, width) => { ctx.strokeStyle = look[color]; ctx.lineWidth = width; for (const s of strokes) { trace(ctx, s.pts.map(p => [p[0] + ox, p[1] + oy])); ctx.stroke(); } };
      const strut = (color, width) => { ctx.strokeStyle = look[color]; ctx.lineWidth = width; ctx.beginPath(); for (const s of strokes) for (const p of s.pts) { ctx.moveTo(...p); ctx.lineTo(p[0] + x, p[1] + y); } ctx.stroke(); };
      ctx.globalAlpha *= out;
      draw(x, y, 'ink', pen + .1); strut('ink', pen + .07); draw(x, y, back, pen * .8); strut(struts, pen * .6); draw(0, 0, 'ink', pen + .09); draw(0, 0, front, pen);
    },
  };
}

/** Folded paper. Each straight bit catches the light differently. */
export function folded({ pen = .24, wide = 1.2, waist = 3, tones = ['face', 'a', 'b'], ends = 'square', gap = .07, space = .34 }) {
  return {
    kind: 'folded',
    ...bony(pen, wide, waist, gap, space),
    draw(ctx, ch, look) {
      const { strokes } = shape(ch, pen, wide, waist), bits = strokes.flatMap(s => s.pts.slice(1).map((q, i) => [s.pts[i], q]));
      ctx.lineCap = ends;
      ctx.lineWidth = pen + .07; ctx.strokeStyle = look.ink;
      const some = bits.slice(0, Math.ceil(bits.length * look.grow));
      for (const b of some) { trace(ctx, b); ctx.stroke(); }
      ctx.lineWidth = pen * .98;
      some.forEach(([p, q], i) => {
        const flat = Math.abs(Math.atan2(q[1] - p[1], q[0] - p[0]) / Math.PI * 2) % 2; // 0 lying down, 1 standing up
        ctx.strokeStyle = look[tones[Math.round(flat * 1.4 + i * .5) % tones.length]];
        ctx.globalAlpha = Math.min(ctx.globalAlpha, ends === 'square' ? 1 : .86);
        trace(ctx, [p, q]); ctx.stroke();
      });
    },
  };
}

/** Thick wet strokes that run. */
export function liquid({ pen = .24, wide = 1.1, waist = 3, drip = .35, color = 'face', shine = 'fg', bumpy = 0, gap = .06, space = .34 }) {
  return {
    kind: 'liquid',
    ...bony(pen, wide, waist, gap, space),
    draw(ctx, ch, look) {
      const { strokes } = shape(ch, pen, wide, waist), { t, index, seed } = look, grow = easeOut(look.grow);
      const low = strokes.flatMap(s => walk(s.pts, 14)).filter((p, i) => hash(i + index * 17, seed % 89) > .8);
      ctx.lineCap = ctx.lineJoin = 'round';
      const coat = (extra, style) => {
        ctx.strokeStyle = ctx.fillStyle = style;
        ctx.lineWidth = Math.max(.02, pen + extra);
        for (const s of strokes) { reveal(ctx, s.len, grow); trace(ctx, soften(s.pts, 2)); ctx.stroke(); }
        ctx.setLineDash([]);
        for (const [i, p] of low.entries()) {
          const speed = .12 + hash(i, index) * .2, run = drip * grow * ((t * speed + hash(index, i + 5)) % 1), fat = pen * (.16 + hash(i, 3) * .14) + extra / 2;
          ctx.lineWidth = fat * 1.5; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y + pen / 2 + run); ctx.stroke();
          ctx.beginPath(); ctx.arc(p.x, p.y + pen / 2 + run, fat * 1.15, 0, TAU); ctx.fill();
        }
        if (bumpy) for (const s of strokes) for (const [i, p] of walk(s.pts, 9).entries()) { ctx.beginPath(); ctx.arc(p.x, p.y, (pen + extra) * (.45 + bumpy * (.5 + .5 * Math.sin(t * 2.5 + i * 2 + index))) * grow, 0, TAU); ctx.fill(); }
      };
      coat(.09, look.ink);
      coat(0, look[color]);
      ctx.strokeStyle = look[shine]; ctx.lineWidth = pen * .13; ctx.globalAlpha *= .75;
      ctx.translate(-pen * .2, -pen * .22);
      for (const s of strokes) { ctx.setLineDash([.16 * grow, .13, .03, .3]); trace(ctx, soften(s.pts, 2)); ctx.stroke(); }
      ctx.setLineDash([]);
    },
  };
}

/** Lots of thin lines running side by side: bristles, cables, grooves. */
export function comb({ pen = .26, hairs = 7, hair = .018, wide = 1.15, waist = 3, wild = 0, twist = 0, colors = ['face'], soft = 2, gap = .08, space = .36 }) {
  return {
    kind: 'comb',
    ...bony(pen, wide, waist, gap, space),
    draw(ctx, ch, look) {
      const { strokes } = shape(ch, pen, wide, waist);
      ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
      ctx.lineWidth = pen + .05; ctx.strokeStyle = look.ink;
      for (const s of strokes) { reveal(ctx, s.len, look.grow); trace(ctx, soften(s.pts, soft)); ctx.stroke(); }
      strokes.forEach((s, n) => {
        const path = walk(soften(s.pts, soft), 26);
        for (let h = 0; h < hairs; h++) {
          const side = (h / (hairs - 1) - .5) * pen * .92, late = wild * hash(h + n * 9, look.index) * .3, until = Math.ceil(27 * clamp(look.grow * 1.3 - late));
          ctx.strokeStyle = look[colors[h % colors.length]]; ctx.lineWidth = hair;
          trace(ctx, path.slice(Math.floor(wild * hash(h, look.index + n) * 3), until).map((p, i) => {
            const off = side * (twist ? Math.cos(i * twist + h) : 1) + wild * .04 * (hash(h * 31 + i, look.index + Math.floor(look.t * 6)) - .5);
            return [p.x - p.dy * off, p.y + p.dx * off];
          }));
          ctx.stroke();
        }
      });
      ctx.setLineDash([]);
    },
  };
}

/** Dots joined up with lines: star maps, circuits, metro lines. */
export function nodes({ wire = .03, dot = .07, hollow = false, wide = 1.15, waist = 3, colors = ['face'], wireColor = 'a', twinkle = 0, extra = 0, gap = .12, space = .42 }) {
  const pen = .14;
  return {
    kind: 'nodes',
    ...bony(pen, wide, waist, gap, space),
    draw(ctx, ch, look) {
      const { strokes } = shape(ch, pen, wide, waist), { grow, t, index, beat } = look;
      ctx.lineJoin = ctx.lineCap = 'round';
      for (const [w, color] of [[wire + .08, 'ink'], [wire, wireColor]]) for (const s of strokes) { ctx.lineWidth = w; ctx.strokeStyle = look[color]; reveal(ctx, s.len, grow); trace(ctx, s.pts); ctx.stroke(); }
      ctx.setLineDash([]);
      const spots = strokes.flatMap(s => extra ? walk(s.pts, Math.max(1, Math.round(s.len / extra))).map(p => [p.x, p.y]) : s.pts);
      spots.forEach(([x, y], i) => {
        const k = spring(clamp(grow * 1.4 - i / spots.length * .4)), r = dot * k * (1 + beat * .25 + twinkle * Math.sin(t * 5 + i * 2.3 + index));
        if (r <= 0) return;
        ctx.fillStyle = look.ink; ctx.beginPath(); ctx.arc(x, y, r + .035, 0, TAU); ctx.fill();
        ctx.fillStyle = look[colors[(i + index) % colors.length]]; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
        if (hollow) { ctx.fillStyle = look.ink; ctx.beginPath(); ctx.arc(x, y, r * .5, 0, TAU); ctx.fill(); }
      });
    },
  };
}

/** Straight strips stuck down a bit carelessly. */
export function strips({ width = .17, over = .07, messy = .1, alpha = .9, colors = ['face', 'a'], heads = false, wide = 1.1, waist = 3, gap = .1, space = .4 }) {
  return {
    kind: 'strips',
    ...bony(width, wide, waist, gap, space),
    draw(ctx, ch, look) {
      const { strokes } = shape(ch, width, wide, waist), bits = strokes.flatMap(s => s.pts.slice(1).map((q, i) => [s.pts[i], q]));
      for (const pass of [0, 1]) bits.forEach(([p, q], i) => {
        const k = clamp(look.grow * bits.length - i);
        if (!k) return;
        const [[x0, y0], , , [x1, y1]] = [p, 0, 0, q], len = Math.hypot(x1 - x0, y1 - y0) + over * 2;
        ctx.save();
        ctx.translate((x0 + x1) / 2, (y0 + y1) / 2);
        ctx.rotate(Math.atan2(y1 - y0, x1 - x0) + (hash(i + look.index * 7, look.seed % 71) - .5) * messy);
        ctx.scale(k, 1);
        if (pass) ctx.globalAlpha *= alpha;
        ctx.fillStyle = look[pass ? colors[i % colors.length] : 'ink'];
        const fat = pass ? 0 : .035;
        ctx.fillRect(-len / 2 - fat, -width / 2 - fat, len + fat * 2, width + fat * 2);
        if (heads && pass) { ctx.globalAlpha = 1; ctx.fillStyle = look.a; ctx.beginPath(); ctx.ellipse(len / 2, 0, width * 1.1, width * .85, 0, 0, TAU); ctx.fill(); }
        ctx.restore();
      });
    },
  };
}

/** A line that wriggles its way along the letter. */
export function wriggle({ amp = .06, turns = 9, width = .04, kind = 'sine', speed = 0, wide = 1.15, waist = 3, color = 'face', spine = 0, gap = .1, space = .4 }) {
  const pen = amp * 2 + width;
  const bend = { sine: x => Math.sin(x), zig: x => Math.asin(Math.sin(x)) / 1.571, square: x => Math.tanh(Math.sin(x) * 6), beat: x => { const u = x / TAU % 1; return u < .5 ? 0 : u < .6 ? -.35 : u < .7 ? 1 : u < .8 ? -1 : u < .88 ? .3 : 0; } }[kind] || Math.sin;
  return {
    kind: 'wriggle',
    ...bony(pen, wide, waist, gap, space),
    draw(ctx, ch, look) {
      ctx.lineJoin = kind === 'square' ? 'miter' : 'round'; ctx.lineCap = 'round';
      const { strokes } = shape(ch, pen, wide, waist);
      const all = strokes.map(s => {
        const n = Math.max(8, Math.round(s.len * turns * 10)), path = walk(soften(s.pts, 1), n);
        return path.slice(0, Math.ceil(n * look.grow) + 1).map((p, i) => {
          const x = i / 10 * TAU + look.t * speed, off = bend(x < 0 ? x + 999 * TAU : x) * amp * (1 + look.beat * .5);
          const back = kind === 'loop' ? Math.cos(x) * amp : 0;
          return [p.x - p.dy * off + p.dx * back, p.y + p.dx * off + p.dy * back];
        });
      });
      if (spine) for (const s of strokes) { ctx.lineWidth = spine; ctx.strokeStyle = look.ink; trace(ctx, s.pts); ctx.stroke(); }
      for (const [w, c] of [[width + .09, 'ink'], [width, color]]) for (const pts of all) { ctx.lineWidth = w; ctx.strokeStyle = look[c]; trace(ctx, pts); ctx.stroke(); }
    },
  };
}

/** Two rails with rungs across. Twist them and it's DNA. */
export function rails({ apart = .2, rail = .035, rung = .03, step = .09, twist = 0, holes = false, wide = 1.15, waist = 3, railColor = 'face', rungColor = 'a', gap = .1, space = .4 }) {
  const pen = apart + rail;
  return {
    kind: 'rails',
    ...bony(pen, wide, waist, gap, space),
    draw(ctx, ch, look) {
      ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
      const { strokes } = shape(ch, pen, wide, waist);
      for (const s of strokes) { ctx.lineWidth = pen + .06; ctx.strokeStyle = look.ink; reveal(ctx, s.len, look.grow); trace(ctx, soften(s.pts, 1)); ctx.stroke(); }
      ctx.setLineDash([]);
      for (const s of strokes) {
        const n = Math.max(2, Math.round(s.len / step)), fine = 4;
        const path = walk(soften(s.pts, 1), n * fine).slice(0, Math.ceil(n * fine * look.grow) + 1);
        const off = i => apart / 2 * (twist ? Math.cos(i / fine * twist + look.t * 2) : 1);
        ctx.lineWidth = rung; ctx.strokeStyle = look[rungColor];
        ctx.beginPath();
        path.forEach((p, i) => { if (i % fine) return; const o = holes ? apart * .2 : off(i); ctx.moveTo(p.x - p.dy * o, p.y + p.dx * o); ctx.lineTo(p.x + p.dy * o, p.y - p.dx * o); });
        ctx.stroke();
        ctx.lineWidth = rail;
        [1, -1].forEach(side => { ctx.strokeStyle = look[side < 0 && twist ? 'b' : railColor]; trace(ctx, path.map((p, i) => [p.x - p.dy * off(i) * side, p.y + p.dx * off(i) * side])); ctx.stroke(); });
      }
    },
  };
}
