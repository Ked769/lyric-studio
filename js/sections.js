// A song in parts: intro, verse, chorus... Each one can have a look of its own.
//
// A section is { start, name, look }. It lasts until the next one starts, and the first always
// starts at 0. An empty look means "whatever the song does". What can be in a look:
//   tone         a mood from tone.js
//   letterings   names from fonts.js, the only ones this part may use
//   layout       a name from LAYOUTS
//   colours      { background, accent, second }
//   back         { kind: 'plain' }  { kind: 'cells', name }  { kind: 'visual', name }  { kind: 'video' }
//   video        how the footage is used, see VIDEO below
//   size, motion     multiply the song's own
//   cuts         word transitions: true or false
//   words        false hides the lyrics
//   enter        'fade' comes up out of the dark
import { clamp } from './paint.js';

export const VIDEO = { from: null, speed: 1, filter: 'dark', strength: .6, dim: .45, blur: 0, zoom: 1 }; // from: null plays along with the song
const GAP = 4;
const key = l => l.words.map(w => w.text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')).join(' ');

/**
 * A first guess at the parts of a song. Lines that come back later are probably the chorus.
 * heard is what the server made of the sound, once it has listened:
 *   scenes  [from, to] where the video is a film for a while: talking, or hardly any sound
 *   empty   [from, to] where the band plays and nobody sings
 */
export function guessSections(lines, duration, heard = {}) {
  const out = [], times = new Map(), add = (start, name) => out.push({ start: Math.round(start * 100) / 100, name, look: {} });
  lines.forEach((l, i) => { const k = key(l); times.set(k, [...(times.get(k) || []), i]); });
  // the same line twice in a row is just a line sung twice. It has to come back after something else
  const again = lines.map(l => { const at = times.get(key(l)); return at.at(-1) - at[0] >= 4; });
  for (let i = 1; i < again.length - 1; i++) if (again[i - 1] === again[i + 1]) again[i] = again[i - 1]; // one odd line out doesn't split a verse

  let free = 0, verse = 0, chorus = 0, was = null, size = 0;
  lines.forEach((l, i) => {
    const gap = l.start - free > GAP;
    if (gap) { add(free, free ? 'Instrumental' : 'Intro'); was = null; }
    const lasts = again.slice(i, i + 2).every(a => a === again[i]); // two lines at least, or it isn't worth a change
    if (was === null || (again[i] !== was && lasts && size >= 2)) {
      was = again[i]; size = 0;
      add(gap || !out.length ? (out.length ? l.start - .06 : 0) : l.start - .06, was ? `Chorus ${++chorus}` : `Verse ${++verse}`);
    }
    size++;
    free = Math.min(l.next ?? duration, l.words.at(-1).end + 1.1);
  });
  if (duration - free > GAP) add(free, lines.length ? 'Outro' : 'Whole song');
  if (!out.length) add(0, 'Whole song');
  out[0].start = 0;
  const sung = (a, b) => lines.filter(l => l.start > a + 1 && l.start < b - 1).length;
  for (const [a, b] of heard.empty || []) if (sung(a, b) < 2) carve(out, a, b, 'Instrumental', duration);
  // Scenes start out calm. If the original video is there, studio.js shows that instead
  for (const [a, b] of heard.scenes || []) carve(out, a, b, 'Scene', duration, { back: { kind: 'plain' }, motion: .3 });
  // a song starts with an intro and ends with one outro, whatever happens in it
  if (out[0].name === 'Instrumental') out[0].name = 'Intro';
  const over = lines.at(-1)?.start ?? 0, band = s => /^(Instrumental|Outro)$/.test(s.name) && s.start > over;
  const tail = out.find(band);
  if (tail && !out.some(s => s.start > tail.start && !band(s))) { tail.name = 'Outro'; out.splice(out.indexOf(tail) + 1); }
  return merged(out, duration);
}

/** Make room for something from a to b, and pick up again after it where we were. */
function carve(parts, a, b, name, duration, look = {}) {
  const was = parts.findLast(s => s.start <= b + .1), next = parts.find(s => s.start > b - 2);
  for (let i = parts.length - 1; i >= 0; i--) if (parts[i].start > a - 3 && parts[i].start < b - 2) parts.splice(i, 1);
  if (b < duration - 4 && !(next && next.start < b + 6)) parts.push({ start: b, name: was.name === name ? 'Instrumental' : was.name, look: was.look });
  else if (next && next.start < b + 6) next.start = Math.min(next.start, b);
  parts.push({ start: a < 3 ? 0 : a, name, look });
  parts.sort((x, y) => x.start - y.start);
  parts[0].start = 0;
}

/** Nobody wants to edit forty slivers. Short parts join a neighbour, until there's a number you can work with. */
function merged(parts, duration) {
  const kind = s => s.name.replace(/\s*\d+$/, ''), long = i => (parts[i + 1]?.start ?? duration) - parts[i].start;
  for (;;) {
    const loose = parts.map((_, k) => k).filter(k => kind(parts[k]) !== 'Scene'); // scenes stay what they are
    let i = loose[0] ?? 0;
    for (const k of loose) if (long(k) < long(i)) i = k;
    if (loose.length < 2 || (long(i) >= 6 && parts.length <= 16)) break;
    // the one next door that's the same kind of part, or else the shorter one
    const left = i > 0 && loose.includes(i - 1), right = i < parts.length - 1 && loose.includes(i + 1), same = k => parts[k] && kind(parts[k]) === kind(parts[i]);
    if (!left && !right) { if (long(i) >= 3) break; parts.splice(i, 1); continue; } // stuck between two scenes
    const into = !left ? i + 1 : !right ? i - 1 : same(i - 1) ? i - 1 : same(i + 1) ? i + 1 : long(i - 1) <= long(i + 1) ? i - 1 : i + 1;
    if (into > i) parts[into].start = parts[i].start;
    const sung = k => /^(Verse|Chorus)/.test(parts[k].name);
    if (sung(i) && !sung(into)) parts[into].name = parts[i].name; // there's singing in it, so it isn't an instrumental any more
    parts.splice(i, 1);
  }
  for (let k = 1; k < parts.length; k++) if (kind(parts[k]) === kind(parts[k - 1]) && kind(parts[k]) !== 'Verse') parts.splice(k--, 1);
  const count = {};
  for (const s of parts) if (/^(Verse|Chorus) /.test(s.name)) { count[kind(s)] = (count[kind(s)] || 0) + 1; s.name = `${kind(s)} ${count[kind(s)]}`; }
  return parts;
}

export const sectionIndex = (sections, t) => Math.max(0, sections.findLastIndex(s => s.start <= t + .1));
export const endOf = (sections, i, duration) => sections[i + 1]?.start ?? duration;

/** Whatever was saved, made safe to use. Returns null when there's nothing worth keeping. */
export function tidy(sections, duration) {
  if (!Array.isArray(sections) || !sections.length) return null;
  const out = sections.filter(s => Number.isFinite(s?.start) && s.start < duration - .2).sort((a, b) => a.start - b.start)
    .filter((s, i, all) => !i || s.start - all[i - 1].start > .3).map(s => ({ start: clamp(s.start, 0, duration), name: String(s.name || 'Section').slice(0, 40), look: s.look || {} }));
  if (!out.length) return null;
  out[0].start = 0;
  return out;
}
