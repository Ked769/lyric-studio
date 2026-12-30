// Where the words of a line go. Every layout gives back one spot per word:
//   { x, y, h, wide, turn, stretch }   x,y is the middle of the word, h its height
//
// Words can be different sizes (z) and different letterings on the same line, so nothing in
// here assumes they match. Whatever a layout comes up with gets shrunk to fit at the end.
import { measure, STYLES } from './letters.js';
import { clamp, hash } from './paint.js';

function splitRows(widths, count) {
  // greedy: move on once a row has had its fair share
  const total = widths.reduce((a, b) => a + b, 0), rows = [[]];
  let used = 0;
  widths.forEach((w, i) => {
    const left = widths.length - i;
    if (rows.at(-1).length && rows.length < count && (used + w / 2 > total * rows.length / count || left <= count - rows.length)) rows.push([]);
    rows.at(-1).push(i);
    used += w;
  });
  return rows;
}

/** Rows of words filling a box. Tries every number of rows and keeps the one that covers most. */
function setRows(items, space, roomW, roomH, { even = true, gap = .3, max = 6, tallest = .46, rows: fixed } = {}) {
  let best;
  for (let count = 1; count <= Math.min(items.length, max); count++) {
    const rows = fixed || splitRows(items.map(i => i.w), count);
    const wide = rows.map(r => r.reduce((sum, i) => sum + items[i].w, 0) + space * (r.length - 1)), tall = rows.map(r => Math.max(...r.map(i => items[i].z)));
    let size = wide.map((w, r) => Math.min(roomW / w, roomH * tallest * 1.25 / tall[r]));
    if (even) size = size.map(() => Math.min(...size));
    const sum = size.reduce((a, s, r) => a + s * (tall[r] + gap), 0), fit = Math.min(1, roomH / sum);
    size = size.map(s => s * fit);
    const cover = size.reduce((a, s, r) => a + s * s * wide[r] * tall[r], 0);
    if (!best || cover > best.cover) best = { cover, rows, wide, tall, size };
    if (fixed) break;
  }
  return best;
}

/** Turn rows into spots. edge(r) says how far to push row r sideways, -1 left to 1 right. */
function place(items, set, space, W, H, gap, edge = () => 0, roomW = W * .86, stretch = 1) {
  const out = [], total = set.size.reduce((a, s, r) => a + s * (set.tall[r] * stretch + gap), 0) - set.size.at(-1) * gap;
  let y = (H - total) / 2;
  set.rows.forEach((row, r) => {
    const s = set.size[r], h = set.tall[r] * stretch * s, slack = Math.max(0, roomW - set.wide[r] * s) / 2;
    let x = W / 2 - set.wide[r] * s / 2 + edge(r) * slack;
    for (const i of row) {
      out[i] = { x: x + items[i].w * s / 2, y: y + h / 2, h: items[i].z * s, wide: items[i].w * s, turn: 0, stretch, row: r };
      x += (items[i].w + space) * s;
    }
    y += h + gap * s;
  });
  return out;
}

export function arrange(line, W, H) {
  const { style, layout, seed, words } = line, tall = H > W;
  const items = words.map(w => ({ z: w.z, w: measure(w.style || style, w.show) * w.z * (w.room || 1) }));
  const space = Math.max(...words.map(w => STYLES[w.style || style].space)), solid = STYLES[style].kind === 'block';
  const gap = solid ? .16 : .34, n = words.length, dice = k => hash(seed & 0xffff, k);
  const rows = (roomW, roomH, options) => setRows(items, space, W * roomW, H * roomH, { gap, ...options });
  let out;

  switch (layout) {
    case 'big': // one word at a time, large but not wall to wall, unless somebody asked for exactly this
      return items.map(({ w, z }, i) => { const h = Math.min(W * (line.asked ? .84 : .56) / (w / z), H * (line.asked ? .5 : .3)) * (line.size || 1); return { x: W / 2, y: H / 2, h, wide: w / z * h / (words[i].room || 1), turn: 0, stretch: 1, row: 0 }; });
    case 'stack': {
      const set = rows(.86, .78, { even: false }), used = set.size.reduce((a, s, r) => a + s * (set.tall[r] + gap), 0);
      out = place(items, set, space, W, H, gap, undefined, undefined, solid ? clamp(H * .78 / used, 1, 1.5) : 1); // slabs don't mind being stretched
      break;
    }
    case 'echo': out = place(items, rows(.86, .3, { max: 2 }), space, W, H, gap); break;
    case 'left': out = place(items, rows(.84, .74), space, W, H, gap, () => -1); break;
    case 'corner': {
      out = place(items, rows(.52, .4), space, W, H, gap, () => -1, W * .86);
      const drop = H * .92 - Math.max(...out.map(p => p.y + p.h / 2));
      out.forEach(p => { p.y += drop; });
      break;
    }
    case 'overprint': out = place(items, rows(.62, .3, { max: 3 }), space, W, H, gap); break; // film.js puts the huge word behind it
    case 'column': { // a small block with straight sides, words pushed to the edges
      const sets = [[]]; let used = 0;
      items.forEach((it, i) => { if (used && used + it.w > 4.4 && sets.at(-1).length) { sets.push([]); used = 0; } sets.at(-1).push(i); used += it.w + space; });
      const wide = Math.max(...sets.map(r => r.reduce((s, i) => s + items[i].w + space, -space))), h = Math.min(H * .085, W * (tall ? .6 : .34) / wide, H * .7 / (sets.length * 1.45)), left = W / 2 - wide * h / 2;
      out = [];
      sets.forEach((r, n) => {
        const spare = r.length > 1 ? (wide - r.reduce((s, i) => s + items[i].w, 0)) / (r.length - 1) : 0; let x = left;
        for (const i of r) { const { w, z } = items[i]; out[i] = { x: x + w * h / 2, y: H / 2 + (n - (sets.length - 1) / 2) * h * 1.45, h: h * z, wide: w * h, turn: 0, stretch: 1, row: n }; x += (w + spare) * h; }
      });
      break;
    }
    case 'zigzag': out = place(items, rows(.7, .76, { max: 5 }), space, W, H, gap, r => r % 2 ? 1 : -1); break;
    case 'tower': // one or two words to a row, all the same width
      out = place(items, rows(tall ? .8 : .5, .86, { even: false, rows: n <= 5 ? items.map((_, i) => [i]) : splitRows(items.map(i => i.w), 5) }), space, W, H, gap * .6);
      break;
    case 'stairs': {
      const set = rows(.6, .76, { max: 5 }), k = set.rows.length - 1 || 1, up = dice(1) > .5 ? 1 : -1;
      out = place(items, set, space, W, H, gap, r => (r / k * 2 - 1) * up);
      break;
    }
    case 'tilt': {
      out = place(items, rows(.8, .6), space, W, H, gap);
      const a = (dice(1) > .5 ? 1 : -1) * (.12 + dice(2) * .14);
      out.forEach(p => { const dx = p.x - W / 2, dy = p.y - H / 2; p.x = W / 2 + dx * Math.cos(a) - dy * Math.sin(a); p.y = H / 2 + dx * Math.sin(a) + dy * Math.cos(a); p.turn = a; });
      break;
    }
    case 'arc': {
      out = place(items, rows(.84, .5, { max: 3 }), space, W, H, gap * 1.4);
      const bend = (dice(1) > .4 ? 1 : -1) * (tall ? .16 : .13) * H;
      out.forEach(p => { const u = (p.x - W / 2) / (W * .43); p.y += (u * u - .4) * bend; p.turn = 2 * u * bend / (W * .43); });
      break;
    }
    case 'wave': {
      out = place(items, rows(.84, .6, { max: 4 }), space, W, H, gap * 1.3);
      out.forEach((p, i) => { p.y += Math.sin(i * 1.5 + dice(1) * 6) * p.h * .3; p.turn = Math.cos(i * 1.5 + dice(1) * 6) * .13; });
      break;
    }
    case 'crawl': { // rows get bigger towards you
      const set = rows(.84, .8, { max: 5 }), k = set.rows.length;
      set.size = set.size.map((s, r) => s * (.55 + .45 * (r + 1) / k));
      out = place(items, set, space, W, H, gap);
      break;
    }
    case 'hero': { // the word with the most to say gets most of the room
      let star = 0;
      items.forEach((it, i) => { if ((words[i].act ? 6 : 0) + words[i].show.length > (words[star].act ? 6 : 0) + words[star].show.length) star = i; });
      const big = Math.min(W * .84 / (items[star].w / items[star].z), H * .42), groups = [[...Array(star).keys()], [...Array(n - star - 1).keys()].map(i => i + star + 1)];
      out = [];
      out[star] = { x: W / 2, y: H / 2, h: big, wide: items[star].w / items[star].z * big, turn: 0, stretch: 1, row: 1 };
      groups.forEach((g, side) => {
        if (!g.length) return;
        const wide = g.reduce((a, i) => a + items[i].w, 0) + space * (g.length - 1), s = Math.min(W * .8 / wide, H * .13);
        let x = W / 2 - wide * s / 2;
        const y = H / 2 + (side ? 1 : -1) * (big * .62 + s * .85);
        for (const i of g) { out[i] = { x: x + items[i].w * s / 2, y, h: items[i].z * s, wide: items[i].w * s, turn: 0, stretch: 1, row: side * 2 }; x += (items[i].w + space) * s; }
      });
      break;
    }
    case 'ring': {
      if (n < 5 || n > 10) { out = place(items, rows(.84, .7), space, W, H, gap); break; }
      const total = items.reduce((a, i) => a + i.w + space * 1.5, 0), R = Math.min(W, H) * .34, h = Math.min(R * 6.283 / total, R * .5);
      let a = -Math.PI * .75;
      out = items.map(it => { const half = it.w * h / R / 2; a += half; const p = { x: W / 2 + Math.cos(a) * R * (tall ? 1 : 1.25), y: H / 2 + Math.sin(a) * R, h: it.z * h, wide: it.w * h, turn: a + Math.PI / 2, stretch: 1, row: 0 }; a += half + space * 1.5 * h / R; if (Math.sin(p.turn - Math.PI / 2) > .2) p.turn += Math.PI; return p; });
      break;
    }
    case 'drift':
      out = place(items, rows(.78, .7), space, W, H, gap * 1.2, r => (dice(r) - .5) * 1.6);
      out.forEach((p, i) => { p.y += (dice(i + 40) - .5) * p.h * .35; p.turn = (dice(i + 60) - .5) * .2; });
      break;
    default: out = place(items, rows(.84, .72), space, W, H, gap); // centre, wall
  }

  // Quiet songs get a bit more air around the words, and people can ask for bigger or smaller
  if (line.size && line.size !== 1) for (const p of out) { const c = layout === 'corner' ? [W * .07, H * .92] : layout === 'left' ? [W * .08, H / 2] : [W / 2, H / 2]; p.x = c[0] + (p.x - c[0]) * line.size; p.y = c[1] + (p.y - c[1]) * line.size; p.h *= line.size; p.wide *= line.size; }

  // Two words blown up to fill the screen shout a lot louder than most songs mean to. So letters
  // have a tallest size, and a line may only take up so much of the picture.
  if (!line.asked) {
    const tallest = Math.max(...out.map((p, i) => p.h * p.stretch / Math.max(1, items[i].z))), xs = out.flatMap(p => [p.x - p.wide / 2, p.x + p.wide / 2]), ys = out.flatMap(p => [p.y - p.h * p.stretch / 2, p.y + p.h * p.stretch / 2]);
    const [l, r, t, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], area = (r - l) * (b - t) / (W * H);
    const k = Math.min(1, Math.min(W, H) * .23 / tallest, Math.sqrt(.42 / area)), cx = layout === 'left' ? l : layout === 'corner' ? l : (l + r) / 2, cy = layout === 'corner' ? b : (t + b) / 2;
    for (const p of out) { p.x = cx + (p.x - cx) * k; p.y = cy + (p.y - cy) * k; p.h *= k; p.wide *= k; }
  }

  // Shrink and slide until every corner is on screen
  let x0 = W, x1 = 0, y0 = H, y1 = 0;
  for (const p of out) {
    const c = Math.abs(Math.cos(p.turn)), s = Math.abs(Math.sin(p.turn)), hw = (p.wide * c + p.h * p.stretch * s) / 2, hh = (p.wide * s + p.h * p.stretch * c) / 2;
    x0 = Math.min(x0, p.x - hw); x1 = Math.max(x1, p.x + hw); y0 = Math.min(y0, p.y - hh); y1 = Math.max(y1, p.y + hh);
  }
  const k = Math.min(1, W * .92 / (x1 - x0), H * .9 / (y1 - y0)), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  const spot = (mid, half, size) => clamp(mid, size * .04 + half, size * .96 - half) || size / 2;
  const nx = spot(mx, (x1 - x0) * k / 2, W), ny = spot(my, (y1 - y0) * k / 2, H);
  out.forEach((p, i) => { p.x = nx + (p.x - mx) * k; p.y = ny + (p.y - my) * k; p.h *= k; p.wide *= k / (words[i].room || 1); });
  return out;
}
