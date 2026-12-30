// Puts one frame together: background, then words, or a breakdown when nobody sings.
//
// The one rule: draw(ctx, W, H, t) only depends on t. Nothing is remembered from the
// frame before. That's why scrubbing works, and why the video matches the preview.
import { BREAKS } from './breaks.js';
import { CUTS } from './cuts.js';
import { drawGrid } from './grid.js';
import { drawFootage } from './footage.js';
import { gloom, LIT } from './guts.js';
import { arrange } from './layout.js';
import { clean, drawWord, measure, STYLES } from './letters.js';
import { ACTS } from './meaning.js';
import { clamp, easeOut, hash, lerp, mix, pick, spring, toRgb } from './paint.js';
import { TONES } from './tone.js';

const LEAD = .045; // a touch early, because a word that's exactly on time already feels late

// How a word arrives, 0 to 1. One kind per line, picked by the line.
const ARRIVALS = [
  () => {},
  (ctx, k, h) => ctx.translate(0, (1 - k) * h * .7),
  (ctx, k, h) => ctx.translate(0, (k - 1) * h * .7),
  (ctx, k, h) => ctx.translate((k - 1) * h * 1.2, 0),
  (ctx, k) => { const s = lerp(1.9, 1, k); ctx.scale(s, s); },
  (ctx, k) => { ctx.rotate((1 - k) * -.5); ctx.scale(lerp(.5, 1, k), lerp(.5, 1, k)); },
  (ctx, k) => ctx.scale(1, lerp(.05, 1, k)),
  (ctx, k) => { ctx.globalAlpha *= clamp(k); },                                          // just appears, like breath on glass
  (ctx, k, h) => { ctx.globalAlpha *= clamp(k); ctx.translate(0, (1 - clamp(k)) * h * .22); },
];
// And how a line leaves
const EXITS = [
  (ctx, k, W, H) => { ctx.scale(1 + k * .16, 1 + k * .16); },
  (ctx, k, W, H) => { ctx.translate(0, -k * k * H * .16); },
  (ctx, k, W, H) => { ctx.translate(k * k * W * .14, 0); ctx.transform(1, 0, -k * .3, 1, 0, 0); },
  (ctx, k, W, H) => { ctx.scale(1 - k * .3, 1 - k * .3); },
  (ctx, k, W, H) => { ctx.scale(1 + k * .3, 1 - k * .9); },
  (ctx, k, W, H) => { ctx.translate(0, k * k * H * .2); ctx.rotate(k * .08); },
  () => {},
  (ctx, k, W, H) => { ctx.translate(0, k * H * .03); },
];

const onScreen = typeof document !== 'undefined'; // false in a render worker
const shades = new Map();
/** The darker corners, drawn once per size. A gradient that big is slow to work out every frame. */
function corners(W, H, dark) {
  const key = `${W}x${H}/${dark}`;
  if (!shades.has(key)) {
    const canvas = new OffscreenCanvas(W, H), ctx = canvas.getContext('2d', { willReadFrequently: !onScreen });
    const shade = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .45, W / 2, H / 2, Math.hypot(W, H) * .56);
    shade.addColorStop(0, 'rgb(0 0 0 / 0)'); shade.addColorStop(1, `rgb(0 0 0 / ${dark})`);
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, W, H);
    shades.set(key, canvas);
  }
  return shades.get(key);
}

let grains;
/** Film grain. A few fixed tiles of it, shuffled twelve times a second. */
function grain(ctx, W, H, t, much) {
  grains ||= Array.from({ length: 4 }, (_, k) => {
    const c = new OffscreenCanvas(256, 256), x = c.getContext('2d', { willReadFrequently: !onScreen }), image = x.createImageData(256, 256);
    for (let i = 0; i < 65536; i++) { const v = hash(i, k * 7 + 1); image.data[i * 4] = image.data[i * 4 + 1] = image.data[i * 4 + 2] = v > .5 ? 255 : 0; image.data[i * 4 + 3] = Math.abs(v - .5) * 190; }
    x.putImageData(image, 0, 0);
    return c;
  });
  const n = Math.floor(t * 12), size = Math.max(256, Math.round(H / 2.2)), ox = -hash(n & 1023, 1) * size, oy = -hash(n & 1023, 2) * size;
  ctx.globalAlpha = much; ctx.imageSmoothingEnabled = true;
  for (let y = oy; y < H; y += size) for (let x = ox; x < W; x += size) ctx.drawImage(grains[n % 4], x, y, size, size);
  ctx.globalAlpha = 1;
}

/** The mood, with what the person asked for on top. */
function tuned(tone, { size = 1, motion = 1 } = {}) {
  const { move } = tone;
  return { ...tone, size: tone.size * size, move: { ...move, pop: move.pop * motion, beat: move.beat * motion, hit: move.hit * motion, push: move.push * motion, speed: move.speed * (.5 + motion * .5) } };
}
/** Colours somebody picked by hand. The rest of the palette follows from them. */
function painted(pal, { background: bg, accent: a, second: b }) {
  const [r, g, blue] = toRgb(bg), paper = r * .3 + g * .59 + blue * .11 > 140;
  return paper ? { bg, ink: mix(bg, '#ffffff', .6), fg: mix('#0c0a0a', bg, .1), a, b, c: mix(a, b, .5), paper }
    : { bg, ink: mix(bg, '#000000', .65), fg: mix('#fffaf2', bg, .05), a, b, c: mix(a, bg, .45) };
}

const light = c => { const [r, g, b] = toRgb(c); return (r * .3 + g * .59 + b * .11) / 255; };
/** Letters with long shadows need the shadow to be clearly darker (or lighter) than the letter. */
function shadowed(pal) {
  const face = light(pal.fg), deepen = c => { let out = c; for (let k = 0; k < 6 && Math.abs(light(out) - face) < .38; k++) out = mix(out, face > .5 ? '#000000' : '#ffffff', .2); return out; };
  return { a: deepen(pal.a), b: deepen(pal.b), c: deepen(pal.c) };
}

/** smooth: no film grain. It's lovely to look at and terrible to compress. */
export function createFilm({ audio, timeline, profile, title = '', artist = '', smooth = false }) {
  // Enough to build this exact film again somewhere else, like in a render worker
  const { palettes: drawer, seed, cast, rows, mark, tone: mood, tweak, sets = {} } = profile;
  const recipe = { audio: audio.data, timeline, title, artist, profile: { palettes: drawer, seed, cast, rows, mark, tone: mood, tweak, sets } };
  const { palettes, seed: songSeed } = profile, lead = profile.cast[0];

  // The words worth showing off, for the visuals that use them
  const notable = [...new Set(timeline.flatMap(i => i.words || []).filter(w => w.act || w.text.length > 4).map(w => clean(w.text).replace(/[.,!?]+$/, '')).filter(w => w.length > 1))].slice(0, 40);
  if (!notable.length) notable.push(...clean(title || 'la').split(' ').filter(Boolean), 'OH');

  // A section can have a mood, size and motion of its own, so every item carries its tone around
  const tones = new Map();
  function toneOf({ mood: m = mood, own }) {
    const size = (tweak?.size ?? 1) * (own?.size ?? 1), motion = (tweak?.motion ?? 1) * (own?.motion ?? 1), key = [m, size, motion].join();
    if (!tones.has(key)) tones.set(key, tuned(TONES[m] || TONES.party, { size, motion: Math.min(1.3, motion) }));
    return tones.get(key);
  }
  const serious = tone => tone.flood < .4;
  const sickly = (c, tone) => { const [r, g, b] = toRgb(c); return tone.gloom && g > r * .95 && g > b * 1.05; }; // greens the lyrics ask for, like "garden"
  const gridOf = ({ scene, color }, pal, tone) => {
    if (color && sickly(color, tone)) color = null;
    const base = color ? mix(pal.b, color, tone.wordColour) : mix(pal.bg, serious(tone) ? pal.a : pal.b, serious(tone) ? .85 : .7);
    return { scene, color: pal.paper ? mix(pal.bg, base, .55) : base };
  };
  /** A background without a line in front of it yet. */
  const behind = (to, pal, start, tone) => ({ ...to, pal, start, tone, move: tone.move, grid: gridOf(to, pal, tone) });
  const colours = (item, stanza, t) => {
    let set = sets[item.mood] || palettes;
    if (item.video) set = set.filter(p => !p.paper); // dark letters on a video never work
    const pal = set[stanza % set.length] || palettes[0], by = tweak?.paint?.findLast(p => t >= p.from - .1 && t < p.to - .1), own = item.own?.colours;
    return own ? painted(pal, own) : by ? painted(pal, by) : pal;
  };

  // Work out the look of everything now, so drawing a frame is just drawing.
  const items = timeline.map((item, n) => {
    const pal = colours(item, item.stanza ?? 0, item.start), tone = toneOf(item), { move } = tone;
    if (item.kind === 'break') return { ...item, pal, tone, move, n, grid: gridOf(item.scene ? item : { scene: 'idle' }, pal, tone) };
    const words = item.words.map(w => ({ ...w, show: clean(w.text), z: ACTS[w.act]?.size || 1, room: ACTS[w.act]?.room || 1 })).filter(w => w.show);
    let { layout } = item;
    const pace = (item.end - item.start) / Math.max(1, words.length), dice = k => hash(item.seed & 0xffff, k);
    if (layout === 'big' && (pace < .36 || words.length > 7)) layout = 'stack'; // unreadable at that speed
    if (layout === 'echo' && words.length > 5) layout = 'stack';                // the copies would pile up
    if (layout === 'hero' && words.length < 3) layout = 'centre';
    // Some of the chunkier lines flip to dark letters on a solid colour card
    const chunky = ['block', 'dots', 'nib', 'folded'].includes(STYLES[item.style].kind);
    const flood = !item.cut && !pal.paper && !item.visual && !item.video && !item.plain && !item.cells && layout !== 'echo' && chunky && dice(5) < tone.flood;
    const card = serious(tone) ? pick([mix(pal.a, pal.ink, .35), pal.c], item.seed >>> 7) : pick([pal.a, pal.b, pal.c], item.seed >>> 7);
    return {
      ...item, words, layout, flood, next: item.cut && behind(item.cut.to, colours(item, item.cut.to.stanza, Math.max(item.start, item.cut.from)), item.cut.from, tone), n, tone, move, size: tone.size,
      pal: flood ? { ...pal, bg: card, fg: pal.ink, ink: mix(card, pal.ink, .3), a: mix(card, pal.ink, .82), b: mix(card, '#ffffff', .85), c: mix(card, pal.ink, .9) } : pal,
      grid: flood ? { scene: item.scene, color: mix(card, pal.ink, .45) } : gridOf(item, pal, tone),
      arrive: move.arrive ? ARRIVALS[pick(move.arrive, Math.floor(dice(11) * 97))] : ARRIVALS[Math.floor(dice(11) * 7)], exit: move.exit ? EXITS[pick(move.exit, Math.floor(dice(12) * 97))] : EXITS[Math.floor(dice(12) * 6)], lean: (dice(2) - .5) * .014 * Math.min(1, move.beat + .15), places: new Map(),
    };
  }).filter(i => i.kind === 'break' || i.words.length);

  const indexAt = t => {
    let lo = 0, hi = items.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (items[m].start - (items[m].kind === 'line' ? LEAD : 0) <= t) lo = m + 1; else hi = m; }
    return lo - 1;
  };

  /** Everything a visual might want to know about the music right now. */
  function hear(t, pal, seed, { hit, speed }) {
    const beats = audio.beatIndex(t);
    return {
      t, flow: audio.flow(t) * speed, audio, pal, seed, beats, snares: audio.snareCount(t), sinceBeat: beats ? t - audio.beats[beats - 1] : 9,
      kick: Math.min(1.1, audio.kick(t) * hit), snare: Math.min(1.1, audio.snare(t) * hit), hat: audio.hat(t) * hit, bass: audio.bass(t), mid: audio.mid(t), high: audio.high(t), level: audio.level(t),
      tune: audio.tune(t), drive: audio.drive(t),
      band: u => audio.band(t, Math.floor(clamp(u, 0, .999) * 48)), bandAgo: (u, ago) => audio.band(t - ago, Math.floor(clamp(u, 0, .999) * 48)),
      word(ctx, i, h, color) {
        const text = notable[i % notable.length], style = profile.cast[i % profile.cast.length];
        drawWord(ctx, style, text, -measure(style, text) * h / 2, -h / 2, h, { ...pal, face: color, t, seed: seed + i, beat: audio.pulse(t) });
      },
    };
  }

  function background(ctx, W, H, t, line, before) {
    const { pal, tone, move } = line, local = t - line.start;
    if (line.video) return drawFootage(ctx, W, H, film.footage?.picture(clipAt(line, t)), line.video, pal, pad);
    if (line.plain) { // one colour, with a little light in the middle that breathes with the low end
      const glow = ctx.createRadialGradient(W / 2, H * .46, 0, W / 2, H * .46, Math.hypot(W, H) * .5);
      glow.addColorStop(0, mix(pal.bg, pal.paper ? '#ffffff' : pal.c, .28 + audio.bass(t) * .16)); glow.addColorStop(1, pal.bg);
      ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
      return;
    }
    if (line.visual) { // a breakdown visual, turned right down so the words stay in front
      ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, W, H);
      ctx.save(); BREAKS[line.visual][0](ctx, W, H, hear(t, pal, songSeed + line.stanza, move)); ctx.restore();
      // a picked one stays for a whole section and could be anything, so it goes down further
      ctx.fillStyle = pal.bg; ctx.globalAlpha = pal.paper ? .8 : line.picked ? Math.max(.68, tone.veil) : tone.veil;
      ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
      return;
    }
    const wipe = before?.grid && before.kind !== 'break' && !before.visual && !before.video && !before.plain && !before.flood && !line.flood && before.pal.bg === pal.bg;
    drawGrid(ctx, W, H, {
      now: line.grid, before: wipe ? before.grid : null, progress: easeOut(clamp(local / .7)), bg: pal.bg, flow: audio.flow(t),
      rings: audio.recentBeats(t, 3), bass: audio.bass(t), dim: line.flood ? .8 : tone.cells, count: profile.rows, look: profile.mark,
    });
  }

  // Spare canvases for the transitions. On screen they live on the graphics card, because copying
  // a big one over for every piece is what made these stutter. Render workers have no such card.
  const pads = new Map();
  function pad(W, H, name = '') {
    const key = `${name}${W}x${H}`;
    if (!pads.has(key)) pads.set(key, new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: !onScreen || W < 200 }));
    const x = pads.get(key);
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, W, H);
    return x;
  }
  let still = null, stillOf = '';
  /** The background as it was when the word began. Drawn once per transition, not once per frame. */
  function leaving(W, H, line, before) {
    const key = `${line.n}/${W}x${H}`;
    if (stillOf !== key) { const x = pad(W, H, 'still'); x.save(); background(x, W, H, line.cut.from, line, before); x.restore(); still = x.canvas; stillOf = key; }
    return still;
  }

  /** What's behind line i, including a word changing it halfway through. */
  function backdrop(ctx, W, H, t, i) {
    const line = items[i], last = items[i - 1], after = last?.next || last;
    // a transition can run on into the next line, as long as that one lives in the same place
    const on = line.cut && t >= line.cut.from ? i : last?.cut && !line.flood && line.section === last.section && line.stanza === last.cut.to.stanza ? i - 1 : -1, from = items[on], k = from ? (t - from.cut.from) / from.move.cut : 1;
    if (from === line) background(ctx, W, H, t, line.next); else background(ctx, W, H, t, line, after);
    if (k >= 1) return;
    const old = leaving(W, H, from, items[on - 1]?.next || items[on - 1]);
    ctx.save(); CUTS[from.cut.name](ctx, W, H, k, { old, pal: from.pal, seed: from.seed & 0xffff, t, pad }); ctx.restore();
  }

  function drawLine(ctx, W, H, t, line, i) {
    backdrop(ctx, W, H, t, i);
    if (t > line.end || line.own?.silent) return; // sung, but the next line isn't due yet

    const { pal, words, style, layout, seed, move } = line, size = `${W}x${H}`;
    if (!line.places.has(size)) line.places.set(size, arrange(line, W, H));
    const places = line.places.get(size), beat = audio.pulse(t), leave = clamp((t - line.end + move.out) / move.out);
    const current = words.findLastIndex(w => w.start - LEAD <= t);

    ctx.save();
    // slow push in, plus a nudge on the beat
    const zoom = 1 + (t - line.start) * move.push + beat * .018 * move.beat;
    ctx.translate(W / 2, H / 2);
    ctx.rotate(line.lean * (t - line.start));
    ctx.scale(zoom, zoom);
    if (leave) line.exit(ctx, leave, W, H);
    ctx.translate(-W / 2, -H / 2);
    ctx.globalAlpha = 1 - leave ** 2;

    // copies of a line leave their long shadows at home, or they pile up into one big block
    const drawAll = (dy = 0, quiet = dy ? { a: pal.ink, b: pal.ink, c: pal.ink } : null) => words.forEach((w, i) => {
      if (i > current || (layout === 'big' && i !== current)) return;
      const p = places[i], age = t - w.start + LEAD, now = i === current, act = ACTS[w.act];
      const m = { age, t, beat, wide: p.wide / p.h, seed: seed + i * 7, look: pal };
      ctx.save();
      ctx.translate(p.x, p.y + dy);
      ctx.rotate(p.turn);
      line.arrive(ctx, move.time > .2 ? easeOut(clamp(age / move.time)) : spring(clamp(age / move.time)), p.h);
      if (!act) { const pop = 1 + (now ? beat * .04 * move.beat : 0) + move.pop * Math.exp(-age * 16); ctx.scale(pop, pop); }
      ctx.scale(p.h, p.h);
      act?.word?.(ctx, m);
      ctx.scale(1 / p.h, 1 / p.h);
      // The word being sung lights up, then settles. On colour cards it's all dark ink.
      const face = now && !line.flood ? mix(pal.fg, pal.a, clamp(1.5 - age * 1.6) * move.light * (STYLES[w.style || style].family === 'shadow' ? .2 : 1)) : pal.fg; // or it melts into its own shadow
      drawWord(ctx, w.style || style, w.show, -p.wide / 2, -p.h * p.stretch / 2, p.h, {
        ...pal, ...STYLES[w.style || style].family === 'shadow' && (quiet || (line.shadow ||= shadowed(pal))), face, age, t, seed: (seed & 0xffff) + i * 101, beat: beat * move.beat, stretch: p.stretch,
        act: act?.letter && ((c, k, n) => act.letter(c, m, k, n)),
      });
      if (act?.extra && !dy) { ctx.scale(p.h, p.h); act.extra(ctx, m); }
      ctx.restore();
    });

    if (layout === 'overprint' && current >= 0) { // the longest word, enormous and faint, with the line printed across it
      const big = words.reduce((a, b) => b.show.length > a.show.length ? b : a).show, plain = 'billboard', h = Math.min(H * .66, W * .94 / measure(plain, big)), k = easeOut(clamp((t - line.start) / .5));
      ctx.save(); ctx.globalAlpha *= k; ctx.translate(W / 2, H / 2); ctx.scale(1.06 - k * .06, 1.06 - k * .06);
      const ghost = mix(pal.bg, pal.fg, .17);
      drawWord(ctx, plain, big, -measure(plain, big) * h / 2, -h / 2, h, { ...pal, ink: pal.bg, a: ghost, b: ghost, c: ghost, face: ghost, fg: ghost, t, seed, beat: 0 });
      ctx.restore();
    }
    if (layout === 'echo' || layout === 'wall') {
      // copies slide out above and below, each fainter than the last
      const top = Math.min(...places.map(p => p.y - p.h / 2)), low = Math.max(...places.map(p => p.y + p.h / 2));
      // One row can overlap itself and look great. Two rows need to clear each other to be readable.
      const many = places.some(p => p.row > 0), step = many || layout === 'wall' ? (low - top) * 1.15 : Math.max(H * .15, (low - top) * .9), spread = easeOut(clamp((t - line.start) / .8));
      if (layout === 'echo' || low - top < H * .3) for (let k = 3; k > 0; k--) for (const side of [-1, 1]) {
        if (Math.abs(H / 2 + side * k * step - H / 2) > H * .72) continue;
        ctx.save();
        ctx.globalAlpha *= (layout === 'wall' ? [0, .2, .14, .1] : [0, .42, .22, .1])[k] * spread;
        if (layout === 'wall') ctx.translate((k % 2 ? 1 : -1) * side * ((t - line.start) * W * .05 + W * .07), 0);
        drawAll(side * k * step * spread * (1 + beat * .05));
        ctx.restore();
      }
    }
    drawAll();
    ctx.restore();
  }

  function drawBreak(ctx, W, H, t, item) {
    const { pal, seed, tone, move } = item, local = t - item.start, f = hear(t, pal, seed, move);
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, W, H);
    const own = item.video || item.plain || item.cells; // somebody picked this background, so leave it be
    if (own) background(ctx, W, H, t, item);
    else {
    ctx.save();
    // Every visual gets thrown about a bit by the drums, harder when the song is going harder
    const jolt = 1 + (f.kick * .15 + f.snare * .04) * (.6 + f.drive * .5) + .22 * Math.exp(-local * 9) * Math.min(1, move.hit);
    ctx.translate(W / 2, H / 2);
    ctx.scale(jolt, jolt);
    ctx.rotate(f.snare * .014 * (f.snares % 2 ? 1 : -1) * f.drive);
    ctx.translate(-W / 2, -H / 2);
    BREAKS[item.visual][0](ctx, W, H, f);
    ctx.restore();
    if (tone.gloom) gloom(ctx, W, H, f, (LIT[item.visual] || 1) * clamp(local / .5 + (item.opening ? 1 : 0)) * clamp((item.end - t) / .35 + .3));
    }

    // The song's name over the intro, if there's time to read it
    if (item.opening && item.end > 2.2 && title) {
      const age = local - .25, out = clamp((local - Math.min(5, item.end - .4)) / .3);
      if (age <= 0 || out >= 1) return;
      ctx.save();
      ctx.fillStyle = pal.bg; ctx.globalAlpha = .55 * (1 - out) * clamp(age * 3); ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1 - out;
      for (const { style, text, x, y, h } of titleCard(W, H, pal))
        drawWord(ctx, style, text, x, y, h, { ...pal, face: pal.fg, age: style === lead ? age : age - .4, t, seed: seed & 0xffff, beat: f.kick });
      ctx.restore();
    }
  }

  const cards = new Map();
  function titleCard(W, H) {
    const key = `${W}x${H}`;
    if (!cards.has(key)) {
      const words = title.split(/\s+/).map(w => ({ show: clean(w), z: 1 })).filter(w => w.show), small = profile.cast[1] || lead;
      const list = words.length ? arrange({ style: lead, layout: 'centre', seed: 1, words, asked: true }, W, H * .8).map((p, i) => ({ style: lead, text: words[i].show, x: p.x - p.wide / 2, y: p.y - p.h / 2, h: p.h })) : [];
      const by = artist.split(/\s+/).map(clean).filter(Boolean), gap = STYLES[small].space, wide = by.reduce((s, w) => s + measure(small, w) + gap, -gap);
      const h = Math.min(H * .075, W * .7 / Math.max(1, wide)), y = Math.min(H * .9 - h, Math.max(H * .5, ...list.map(p => p.y + p.h)) + H * .06);
      let x = (W - wide * h) / 2;
      for (const w of by) { list.push({ style: small, text: w, x, y, h }); x += (measure(small, w) + gap) * h; }
      cards.set(key, list);
    }
    return cards.get(key);
  }

  function scene(ctx, W, H, t, i) {
    const item = items[i];
    if (!item) {
      const { pal } = items[0] || { pal: palettes[0] };
      drawGrid(ctx, W, H, { now: { scene: 'idle', color: mix(pal.bg, pal.fg, .4) }, bg: pal.bg, flow: audio.flow(t), bass: audio.bass(t), rings: audio.recentBeats(t, 3), dim: .7, count: profile.rows, look: profile.mark });
    } else if (item.kind === 'line') drawLine(ctx, W, H, t, item, i);
    else drawBreak(ctx, W, H, t, item);
  }

  const starts = [];
  items.forEach(i => { starts[i.section ?? 0] ??= i.start; });
  /** Which second of the footage belongs to this moment of the song. */
  function clipAt(item, t) {
    const { from, speed } = item.video;
    return from === null ? t : from + Math.max(0, t - starts[item.section]) * speed;
  }

  const film = {
    items, indexAt, recipe,
    footage: null, // { picture(seconds) }, set by whoever has the video
    /** The bit of footage this moment needs: { time, speed }, or null. */
    clip(t) { const item = items[indexAt(t)]; return item?.video ? { time: clipAt(item, t), speed: item.video.from === null ? 1 : item.video.speed } : null; },
    usesFootage: items.some(i => i.video),
    draw(ctx, W, H, t) {
      ctx.save();
      const i = indexAt(t), item = items[i], tone = item?.tone || toneOf({}), { move } = tone;
      scene(ctx, W, H, t, i);

      // Slow songs come up out of the dark after every change of scene
      const before = items[i - 1];
      if (move.fade && item && (item.kind === 'break' || before?.kind === 'break')) {
        const dim = 1 - easeOut(clamp((t - item.start + LEAD) / move.fade));
        if (dim > 0) { ctx.globalAlpha = dim; ctx.fillStyle = item.pal.bg; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
      }
      if (item?.own?.enter === 'fade') {
        const dim = 1 - easeOut(clamp((t - starts[item.section] + LEAD) / 1.1));
        if (dim > 0) { ctx.globalAlpha = dim; ctx.fillStyle = '#000000'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; }
      }
      // darker corners pull the eye in
      ctx.drawImage(corners(W, H, item?.pal.paper ? .12 : tone.dark), 0, 0);
      if (tone.grain && !smooth) grain(ctx, W, H, t, tone.grain * (tone.gloom && item?.kind === 'break' ? 1.6 : 1));
      ctx.restore();
    },
  };
  return film;
}
