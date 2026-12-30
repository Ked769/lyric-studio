// Ask for changes in plain words. chat.py passes the question to Claude, and Claude answers with
// a list of changes. This file knows what each change does, and turns down anything odd.
//
// The studio hands over a "desk": the handful of things a change is allowed to touch. See studio.js.
import { BREAKS } from './breaks.js';
import { FILTERS } from './footage.js';
import { VIDEO } from './sections.js';
import { CUTS } from './cuts.js';
import { STYLES } from './fonts.js';
import { LAYOUTS } from './profile.js';
import { SCENES } from './scenes.js';
import { TONES } from './tone.js';

const FILM = new Set(TONES.cinema.likes);
const list = o => Object.keys(o).sort();
export const NAMES = { moods: ['auto', ...Object.keys(TONES)], letterings: Object.fromEntries(list(STYLES).map(n => [n, STYLES[n].moods.join(' ') + (STYLES[n].family === 'shadow' ? ', long shadow' : FILM.has(n) ? ', film title' : '')])), layouts: [...LAYOUTS].sort(), backgrounds: list(SCENES), transitions: list(CUTS), visuals: Object.fromEntries(list(BREAKS).map(n => [n, `energy ${BREAKS[n][1]}`])), filters: Object.keys(FILTERS) };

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
export function describe({ lyrics, film, sections, settings, title, artist, length, loud = () => 0 }) {
  const shown = new Map();
  for (const i of film.items) if (i.kind === 'line') { const key = loose(i.words.map(w => w.text).join('')); shown.set(key, [...(shown.get(key) || []), i]); }
  const seen = new Map();
  const lines = sung(lyrics).map(({ text, tags }, n) => {
    const key = loose(text), takes = shown.get(key) || [], turn = seen.get(key) || 0, now = takes[turn];
    seen.set(key, turn + 1);
    return { line: n + 1, text, tags, ...now && { from: round(now.start), to: round(now.end), lettering: now.style, layout: now.layout, background: now.visual || now.scene, ...now.cut && { transition: now.cut.name } } };
  });
  const parts = film.items.filter(i => i.kind === 'break').map((i, n) => ({ part: n + 1, from: round(i.start), to: round(i.end), visual: i.visual }));
  const chapters = sections.map((s, i) => ({ section: i + 1, name: s.name, from: round(s.start), to: round(sections[i + 1]?.start ?? length), energy: round(loud(s.start, sections[i + 1]?.start ?? length)), changed: s.look }));
  return { title, artist, length_in_seconds: round(length), settings, sections: chapters, lines, instrumental_parts: parts };
}

const bad = why => { throw new Error(why); };
const between = (x, lo, hi, what) => Number.isFinite(x) && x >= lo && x <= hi ? x : bad(`${what} has to be between ${lo} and ${hi}`);
const KINDS = [['lettering', STYLES], ['layout', Object.fromEntries(LAYOUTS.map(l => [l, 1]))], ['background', SCENES], ['transition', CUTS]];
function row(desk, n) { return sung(desk.lyrics)[n - 1]?.row ?? bad(`there is no line ${n}`); }
function rewrite(desk, at, raw) { const all = desk.lyrics.split(/\r?\n/); all[at] = raw; desk.lyrics = all.join('\n'); }

/** Change one thing about a section's look. Without a key, forget all of it. */
function own(desk, n, key, value) {
  const s = Number.isInteger(n) && desk.sections[n - 1] || bad(`there is no section ${n}`);
  if (!key) s.look = {}; else if (value === null) delete s.look[key]; else s.look[key] = value;
  desk.moved_sections = true;
}

function known(names) { for (const n of names) if (!Object.hasOwn(STYLES, n)) bad(`no lettering called "${n}"`); }

const DO = {
  mood(desk, { name }) { if (!NAMES.moods.includes(name)) bad(`no mood called ${name}`); desk.tone = name; },
  letterings(desk, { names }) { known(names); desk.only = names; },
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

  section_mood(desk, { section, name }) { if (name !== 'song' && !Object.hasOwn(TONES, name)) bad(`no mood called ${name}`); own(desk, section, 'tone', name === 'song' ? null : name); },
  section_letterings(desk, { section, names }) { known(names); own(desk, section, 'letterings', names.length ? names : null); },
  section_layout(desk, { section, name }) { if (name !== 'mixed' && !LAYOUTS.includes(name)) bad(`no layout called ${name}`); own(desk, section, 'layout', name === 'mixed' ? null : name); },
  section_colours(desk, { section, background, accent, second }) {
    for (const c of [background, accent, second]) if (!/^#[0-9a-f]{6}$/i.test(c)) bad(`${c} isn't a colour`);
    own(desk, section, 'colours', { background, accent, second });
  },
  section_background(desk, { section, kind, name }) {
    if (kind === 'cells' && !Object.hasOwn(SCENES, name)) bad(`no background called ${name}`);
    if (kind === 'visual' && !Object.hasOwn(BREAKS, name)) bad(`no visual called ${name}`);
    if (!['song', 'plain', 'cells', 'visual', 'video'].includes(kind)) bad(`no background of the kind ${kind}`);
    own(desk, section, 'back', kind === 'song' ? null : kind === 'cells' || kind === 'visual' ? { kind, name } : { kind });
  },
  section_video(desk, { section, filter, strength, dim, blur, zoom, clip_start, speed }) {
    if (!Object.hasOwn(FILTERS, filter)) bad(`no filter called ${filter}`);
    const how = { ...VIDEO, filter, strength: between(strength, 0, 1, 'filter strength'), dim: between(dim, 0, .9, 'darkness'), blur: between(blur, 0, 1, 'blur'), zoom: between(zoom, 1, 3, 'zoom'), from: clip_start < 0 ? null : between(clip_start, 0, 36000, 'the clip start'), speed: between(speed, .25, 2, 'speed') }; // check it all first, so a refused change changes nothing
    own(desk, section, 'back', { kind: 'video' });
    own(desk, section, 'video', how);
  },
  section_dials(desk, { section, size, motion }) { const a = between(size, .6, 1.4, 'size'), b = between(motion, 0, 1.3, 'motion'); own(desk, section, 'size', a); own(desk, section, 'motion', b); },
  section_words(desk, { section, show }) { own(desk, section, 'words', show ? null : false); },
  section_reset(desk, { section }) { own(desk, section); },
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
