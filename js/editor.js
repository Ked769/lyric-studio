// The section editor: the strip of parts above the waveform, and the "sections" tab.
//
// It never changes anything by itself. It asks the studio, through "desk":
//   sections()      the parts right now, see sections.js
//   change(fn, id)  hand it a copy to edit. The studio saves, redraws and remembers it for undo.
//                   Changes in a row with the same id count as one, so a slider is one undo
//   item(i)         something from the film that belongs to section i, to see what it looks like now
//   now(), seek(t), duration(), snap(t)
//   footage()       { ready, busy, name }, getFootage(), openClip(file)
import { BREAKS } from './breaks.js';
import { FILTERS } from './footage.js';
import { STYLES } from './fonts.js';
import { LAYOUTS } from './profile.js';
import { SCENES } from './scenes.js';
import { endOf, sectionIndex, VIDEO } from './sections.js';
import { TONES } from './tone.js';
import { clamp } from './paint.js';

const $ = id => document.getElementById(id);
const time = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
export const readTime = text => { const m = text.trim().match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/); return m ? Number(m[1] || 0) * 60 + Number(m[2]) : null; };
const family = name => name.replace(/\s*\d+$/, '').toLowerCase(); // "Chorus 2" and "Chorus 1" are the same kind of part
const group = (label, names, kind) => { const g = document.createElement('optgroup'); g.label = label; g.append(...names.map(n => new Option(n, `${kind}:${n}`))); return g; };

export function setUpEditor(desk) {
  let chosen = 0, sticky = false; // sticky: somebody clicked a part, so don't wander off with the music

  $('s-tone').append(new Option('same as the song', ''), ...Object.entries(TONES).map(([n, t]) => new Option(t.label, n)));
  $('s-layout').append(new Option('mixed', ''), ...[...LAYOUTS].sort().map(l => new Option(l === 'big' ? 'big (one word at a time)' : l, l)));
  $('s-back').append(new Option('the song decides', ''), new Option('the original video', 'video'), new Option('plain colour', 'plain'), group('moving cells', Object.keys(SCENES).sort(), 'cells'), group('visuals', Object.keys(BREAKS).sort(), 'visual'));
  $('s-filter').append(...Object.entries(FILTERS).map(([n, label]) => new Option(label, n)));

  const look = fn => (sections => { fn(sections[chosen].look, sections[chosen]); });
  const edit = (fn, id) => desk.change(look(fn), id && `${chosen}/${id}`);
  const put = (key, value) => l => { if (value === '' || value === null || value === undefined) delete l[key]; else l[key] = value; };
  const film = (key, value) => l => { l.video = { ...VIDEO, ...l.video, [key]: value }; };

  $('s-name').oninput = () => edit((l, s) => { s.name = $('s-name').value.slice(0, 40) || 'Section'; }, 'name');
  $('s-tone').onchange = () => edit(put('tone', $('s-tone').value));
  $('s-layout').onchange = () => edit(put('layout', $('s-layout').value));
  $('s-cuts').onchange = () => edit(put('cuts', { on: true, off: false }[$('s-cuts').value]));
  $('s-words').onchange = () => edit(put('words', $('s-words').checked ? null : false));
  $('s-fade').onchange = () => edit(put('enter', $('s-fade').checked ? 'fade' : null));
  $('s-back').onchange = () => {
    const [kind, name] = $('s-back').value.split(':');
    edit(l => { if (kind) l.back = name ? { kind, name } : { kind }; else delete l.back; });
    if (kind === 'video' && !desk.footage().ready) desk.getFootage();
  };
  for (const [id, key] of [['s-size', 'size'], ['s-motion', 'motion']]) $(id).oninput = () => edit(put(key, Number($(id).value) === 1 ? null : Number($(id).value)), key);
  for (const key of ['strength', 'dim', 'blur', 'zoom', 'speed']) $(`s-${key}`).oninput = () => edit(film(key, Number($(`s-${key}`).value)), key);
  $('s-filter').onchange = () => edit(film('filter', $('s-filter').value));
  $('s-sync').onchange = () => edit(film('from', $('s-sync').checked ? null : desk.sections()[chosen].start));
  $('s-from').onchange = () => { const t = readTime($('s-from').value); if (t !== null) edit(film('from', t)); else show(); };
  $('s-own').onchange = () => {
    const { pal } = desk.item(chosen) || {};
    edit(put('colours', $('s-own').checked && pal ? { background: pal.bg, accent: pal.a, second: pal.b } : null));
  };
  for (const key of ['background', 'accent', 'second']) $(`s-${key}`).oninput = () => edit(l => { l.colours = { background: $('s-background').value, accent: $('s-accent').value, second: $('s-second').value }; }, 'colours');
  $('s-letters').onclick = () => desk.pickLetters(desk.sections()[chosen].look.letterings || [], names => edit(put('letterings', names.length ? names : null)));
  $('s-get').onclick = () => desk.getFootage();
  $('s-clip').onchange = e => { const file = e.target.files[0]; e.target.value = ''; if (file) desk.openClip(file); };

  $('s-split').onclick = () => {
    const at = desk.snap(desk.now()), list = desk.sections(), i = sectionIndex(list, at);
    if (at - list[i].start < 1 || endOf(list, i, desk.duration()) - at < 1) return desk.say('that\'s too close to the edge of a section', true);
    chosen = i + 1; sticky = true;
    desk.change(all => { all.splice(i + 1, 0, { start: at, name: `${all[i].name} b`, look: structuredClone(all[i].look) }); });
  };
  $('s-merge').onclick = () => { if (chosen) { const i = chosen--; desk.change(all => { all.splice(i, 1); }); } };
  $('s-reset').onclick = () => desk.change(all => { all[chosen].look = {}; });
  $('s-same').onclick = () => { const { name, look: mine } = desk.sections()[chosen]; desk.change(all => { for (const s of all) if (family(s.name) === family(name)) s.look = structuredClone(mine); }); };
  $('s-all').onclick = () => { const { look: mine } = desk.sections()[chosen]; desk.change(all => { for (const s of all) s.look = structuredClone(mine); }); };
  $('s-guess').onclick = () => { chosen = 0; desk.forget(); };

  function choose(i, jump) {
    chosen = clamp(i, 0, desk.sections().length - 1);
    if (jump) { sticky = true; desk.seek(desk.sections()[chosen].start + .1); }
    show();
  }

  /** Fill in every control for the chosen section. */
  function show() {
    const list = desk.sections();
    chosen = clamp(chosen, 0, list.length - 1);
    const s = list[chosen], l = s.look, v = { ...VIDEO, ...l.video }, now = desk.item(chosen), clip = desk.footage(), same = list.filter(o => family(o.name) === family(s.name)).length;
    if (document.activeElement !== $('s-name')) $('s-name').value = s.name;
    $('s-when').textContent = `${time(s.start)} to ${time(endOf(list, chosen, desk.duration()))}`;
    $('s-tone').value = l.tone || ''; $('s-layout').value = l.layout || ''; $('s-cuts').value = l.cuts === undefined ? '' : l.cuts ? 'on' : 'off';
    $('s-back').value = l.back ? l.back.kind + (l.back.name ? `:${l.back.name}` : '') : '';
    $('s-words').checked = l.words !== false; $('s-fade').checked = l.enter === 'fade';
    $('s-size').value = l.size ?? 1; $('s-motion').value = l.motion ?? 1;
    $('s-own').checked = !!l.colours; $('s-colours').hidden = !l.colours;
    for (const key of ['background', 'accent', 'second']) if (l.colours) $(`s-${key}`).value = l.colours[key];
    $('s-letters').textContent = l.letterings?.length ? `${l.letterings.length} picked: ${l.letterings.slice(0, 2).join(', ')}${l.letterings.length > 2 ? '…' : ''}` : 'the song\'s own';
    $('s-video').hidden = l.back?.kind !== 'video';
    $('s-clipstate').textContent = clip.busy ? 'getting the video…' : clip.ready ? `using ${clip.name}` : 'no video yet';
    $('s-get').hidden = !clip.canGet; $('s-get').disabled = clip.busy;
    $('s-filter').value = v.filter; for (const key of ['strength', 'dim', 'blur', 'zoom', 'speed']) $(`s-${key}`).value = v[key];
    $('s-strengthrow').hidden = v.filter === 'none' || v.filter === 'dark';
    $('s-sync').checked = v.from === null; $('s-part').hidden = v.from === null;
    if (v.from !== null && document.activeElement !== $('s-from')) $('s-from').value = `${Math.floor(v.from / 60)}:${(v.from % 60).toFixed(1).padStart(4, '0')}`;
    $('s-merge').disabled = !chosen;
    $('s-same').hidden = same < 2; $('s-same').textContent = `use for every ${family(s.name)}`;
    $('s-now').textContent = now ? [now.mood, now.kind === 'break' ? now.visual || '' : ''].filter(Boolean).join(', ') : '';
    [...$('parts').children].forEach((b, i) => b.setAttribute('aria-current', i === chosen));
  }

  /** The strip. One button per part, and handles between them to drag. */
  function strip() {
    const list = desk.sections(), all = desk.duration();
    $('parts').replaceChildren(...list.map((s, i) => {
      const b = document.createElement('button'), wide = (endOf(list, i, all) - s.start) / all * 100, pal = desk.item(i)?.pal;
      b.style.left = `${s.start / all * 100}%`; b.style.width = `${wide}%`;
      if (pal) b.style.setProperty('--tint', pal.a);
      b.textContent = wide < 9 ? s.name[0].toUpperCase() + (s.name.match(/\d+$/)?.[0] || '') : s.name; b.title = `${s.name}, ${time(s.start)}`;
      b.classList.toggle('mine', !!Object.keys(s.look).length); b.classList.toggle('video', s.look.back?.kind === 'video' && wide > 9);
      b.onclick = () => { choose(i, true); desk.openTab('sections'); };
      if (i) {
        const grip = document.createElement('span');
        grip.className = 'grip'; grip.title = 'drag to move where this part begins';
        grip.onpointerdown = e => {
          e.stopPropagation(); e.preventDefault(); grip.setPointerCapture(e.pointerId);
          const box = $('parts').getBoundingClientRect(), lo = list[i - 1].start + 1, hi = endOf(list, i, all) - 1;
          let at = s.start;
          grip.onpointermove = m => { at = clamp((m.clientX - box.left) / box.width * all, lo, hi); b.style.left = `${at / all * 100}%`; b.style.width = `${(endOf(list, i, all) - at) / all * 100}%`; };
          grip.onpointerup = () => { grip.onpointermove = grip.onpointerup = null; if (Math.abs(at - s.start) > .05) desk.change(a => { a[i].start = clamp(desk.snap(at), lo, hi); }); };
        };
        grip.onclick = e => e.stopPropagation();
        b.append(grip);
      }
      return b;
    }));
    show();
  }

  return {
    draw: strip, show,
    reset() { chosen = 0; sticky = false; },
    get chosen() { return chosen; },
    /** While the song plays the panel follows along, unless you're busy with a part. */
    follow(t) {
      const i = sectionIndex(desk.sections(), t);
      [...$('parts').children].forEach((b, k) => b.classList.toggle('playing', k === i));
      if (!sticky && i !== chosen) choose(i);
    },
    release() { sticky = false; },
  };
}
