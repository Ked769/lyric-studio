// Ask for changes in plain words. chat.py passes the question to Claude, and Claude answers with
// a list of changes. This file knows what each change does, and turns down anything odd.
//
// The studio hands over a "desk": the handful of things a change is allowed to touch. See studio.js.
import { BREAKS } from './breaks.js';
import { CUTS } from './cuts.js';
import { STYLES } from './fonts.js';
import { LAYOUTS } from './profile.js';
import { SCENES } from './scenes.js';
import { TONES } from './tone.js';

const list = o => Object.keys(o).sort();
export const NAMES = { moods: ['auto', ...Object.keys(TONES)], letterings: list(STYLES), layouts: [...LAYOUTS].sort(), backgrounds: list(SCENES), transitions: list(CUTS), visuals: list(BREAKS) };

const STAMPS = /^\s*(?:\[\d+:\d+(?:\.\d+)?\]\s*)+/, TAG = /\{(\w+)\}/g;
const words = raw => raw.replace(STAMPS, '').replace(TAG, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const loose = text => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const round = (x, n = 100) => Math.round(x * n) / n;

/** The sung lines of the lyrics box, numbered from 1: [{ row, text, tags }]. */
function sung(lyrics) {
  return lyrics.split(/\r?\n/).map((raw, row) => ({ raw, row })).filter(({ raw }) => !/^\s*\[[a-z]+:.*\]\s*$/i.test(raw) && /[\p{L}\p{N}]/u.test(words(raw)))
    .map(({ raw, row }) => ({ row, text: words(raw), tags: [...raw.matchAll(TAG)].map(m => m[1].toLowerCase()) }));
}

/** Everything Claude gets to know about the video. No sound, only this. */
export function describe({ lyrics, film, settings, title, artist, length }) {
  const shown = new Map();
  for (const i of film.items) if (i.kind === 'line') { const key = loose(i.words.map(w => w.text).join('')); shown.set(key, [...(shown.get(key) || []), i]); }
  const seen = new Map();
  const lines = sung(lyrics).map(({ text, tags }, n) => {
    const key = loose(text), takes = shown.get(key) || [], turn = seen.get(key) || 0, now = takes[turn];
    seen.set(key, turn + 1);
    return { line: n + 1, text, tags, ...now && { from: round(now.start), to: round(now.end), lettering: now.style, layout: now.layout, background: now.visual || now.scene, ...now.cut && { transition: now.cut.name } } };
  });
  const parts = film.items.filter(i => i.kind === 'break').map((i, n) => ({ part: n + 1, from: round(i.start), to: round(i.end), visual: i.visual }));
  return { title, artist, length_in_seconds: round(length), settings, lines, instrumental_parts: parts };
}

const bad = why => { throw new Error(why); };
const between = (x, lo, hi, what) => Number.isFinite(x) && x >= lo && x <= hi ? x : bad(`${what} has to be between ${lo} and ${hi}`);
const KINDS = [['lettering', STYLES], ['layout', Object.fromEntries(LAYOUTS.map(l => [l, 1]))], ['background', SCENES], ['transition', CUTS]];
function row(desk, n) { return sung(desk.lyrics)[n - 1]?.row ?? bad(`there is no line ${n}`); }
function rewrite(desk, at, raw) { const all = desk.lyrics.split(/\r?\n/); all[at] = raw; desk.lyrics = all.join('\n'); }

const DO = {
  mood(desk, { name }) { if (!NAMES.moods.includes(name)) bad(`no mood called ${name}`); desk.tone = name; },
  letterings(desk, { names }) { const odd = names.find(n => !Object.hasOwn(STYLES, n)); if (odd) bad(`no lettering called ${odd}`); desk.only = names; },
  line_tags(desk, { line, tags }) {
    const used = {}, at = row(desk, line), raw = desk.lyrics.split(/\r?\n/)[at];
    for (const t of tags) {
      const kind = KINDS.find(([, names]) => Object.hasOwn(names, t))?.[0] || bad(`"${t}" doesn't work on a line`);
      if (used[kind]) bad(`line ${line} can only have one ${kind}`);
      used[kind] = t;
    }
    if (used.transition && !desk.cuts) desk.cuts = true; // asking for one means wanting to see it
    const time = raw.match(STAMPS)?.[0].trim() || '', body = raw.replace(STAMPS, '').replace(TAG, '').replace(/\s+/g, ' ').trim();
    rewrite(desk, at, [time, ...tags.map(t => `{${t}}`), body].filter(Boolean).join(' '));
  },
  line_text(desk, { line, text }) {
    const clean = text.replace(/[[\]{}<>\r\n]/g, ' ').replace(/\s+/g, ' ').trim(), at = row(desk, line), raw = desk.lyrics.split(/\r?\n/)[at];
    if (!/[\p{L}\p{N}]/u.test(clean) || clean.length > 200) bad('that isn\'t a line of lyrics');
    rewrite(desk, at, [raw.match(STAMPS)?.[0].trim() || '', ...[...raw.matchAll(TAG)].map(m => m[0]), clean].filter(Boolean).join(' '));
  },
  part_visual(desk, { part, name }) {
    const p = desk.parts[part - 1] || bad(`there is no instrumental part ${part}`);
    if (!Object.hasOwn(BREAKS, name)) bad(`no visual called ${name}`);
    if (!desk.timed) bad('the lyrics need timing before single parts can be changed');
    // it's a line with only a tag in it, right where the part starts. An older one in there has to go
    const time = m => m[1] * 60 + Number(m[2]) + desk.moved, all = desk.lyrics.split(/\r?\n/).filter(raw => {
      const m = raw.match(/^\s*\[(\d+):([\d.]+)\]\s*\{(\w+)\}\s*$/);
      return !(m && Object.hasOwn(BREAKS, m[3].toLowerCase()) && time(m) >= p.start - .05 && time(m) < p.end - .05);
    });
    const from = Math.max(0, Math.ceil((p.start - desk.moved) * 100) / 100), after = all.findIndex(raw => { const m = raw.match(/^\s*\[(\d+):([\d.]+)\]/); return m && time(m) - desk.moved > from; });
    all.splice(after < 0 ? all.length : after, 0, `[${String(Math.floor(from / 60)).padStart(2, '0')}:${(from % 60).toFixed(2).padStart(5, '0')}] {${name}}`);
    desk.lyrics = all.join('\n');
  },
  colours(desk, { start, end, background, accent, second }) {
    for (const c of [background, accent, second]) if (!/^#[0-9a-f]{6}$/i.test(c)) bad(`${c} isn't a colour`);
    if (!(start >= 0 && end > start)) bad('those times are the wrong way round');
    desk.tweak.paint = [...desk.tweak.paint.filter(p => p.from < start || p.to > end), { from: start, to: end, background, accent, second }].slice(-40);
  },
  clear_colours(desk) { desk.tweak.paint = []; },
  transitions(desk, { on }) { desk.cuts = !!on; },
  size(desk, { amount }) { desk.tweak.size = between(amount, .6, 1.2, 'size'); },
  motion(desk, { amount }) { desk.tweak.motion = between(amount, 0, 1.3, 'motion'); },
  follow(desk, { low, high }) { between(low, 20, 15000, 'the low end'); between(high, low * 1.2, 16000, 'the high end'); desk.range = [Math.round(low), Math.round(high)]; },
  shift_words(desk, { seconds }) { desk.nudge = round(desk.nudge + between(seconds, -10, 10, 'the shift')); },
  shuffle(desk) { desk.shuffle++; },
};

/** Do every change that makes sense. Returns how many, and what was turned down and why. */
export function apply(desk, changes) {
  const refused = [];
  let done = 0;
  // line numbers count sung lines, and none of these add or remove one, so the order doesn't matter
  for (const c of changes.slice(0, 200)) {
    try { (Object.hasOwn(DO, c?.do) ? DO[c.do] : bad(`"${c?.do}" isn't something the studio can do`))(desk, c); done++; }
    catch (err) { refused.push(err.message); }
  }
  return { done, refused };
}
