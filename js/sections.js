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

/** A first guess at the parts of a song. Lines that come back later are probably the chorus. */
export function guessSections(lines, duration) {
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
  return out;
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
