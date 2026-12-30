// LRC text in, a list of things to show out. Two steps:
//   readLyrics     what's sung when, down to the word
//   buildTimeline  what each line and each gap should look like
//
//   [00:12.40] some words            a line starting at 12.4 s
//   [00:15.00]                       an empty line ends the one before it
//   [00:16.20] {thorn} more words    force a lettering, any name from fonts.js
//   [00:16.20] {snow} more words     force a background scene
//   [00:16.20] {ring} more words     force a layout
//   [00:40.00] {tunnel}              force a breakdown visual from here
//   [00:16.20] {bombs} more words    force a transition
//
// Word timings like <00:12.90> are used as they are when a file has them.
import { lookup } from './words.js';
import { SCENES } from './scenes.js';
import { STYLES } from './fonts.js';
import { BREAKS } from './breaks.js';
import { meaningOf } from './meaning.js';
import { LAYOUTS } from './profile.js';
import { BIG, cutFor, CUTS, MILD } from './cuts.js';
import { actFor, clashes, TONES } from './tone.js';
import { alignWords, captionLag, findOffset, introShift, matchHeard, paceOf, USUAL, weightOf } from './voice.js';
import { clamp, hash, pick, seedOf } from './paint.js';
import { sectionIndex, VIDEO } from './sections.js';

const GAP = 4; // this many seconds without singing counts as a breakdown
const STAMP = /\[(\d+):(\d+(?:\.\d+)?)\]/g;
const seconds = (m, s) => Number(m) * 60 + Number(s);

export const stamp = t => `[${String(Math.floor(t / 60)).padStart(2, '0')}:${(t % 60).toFixed(2).padStart(5, '0')}]`;

export function parse(text) {
  const lines = [];
  for (const raw of text.split(/\r?\n/)) {
    const times = [...raw.matchAll(STAMP)].map(m => seconds(m[1], m[2]));
    let body = raw.replace(STAMP, '').trim();
    if (/^\[\w+:.*\]$/.test(body)) continue; // [ar:somebody] and friends
    if (!times.length && !body) continue;
    const tags = [];
    body = body.replace(/\{(\w+)\}/g, (_, tag) => { tags.push(tag.toLowerCase()); return ''; }).replace(/\s+/g, ' ').trim();
    for (const time of times.length ? times : [null]) lines.push({ time, tags, body });
  }
  return lines.some(l => l.time !== null)
    ? lines.filter(l => l.time !== null).sort((a, b) => a.time - b.time)
    : lines;
}
export const isTimed = text => parse(text).some(l => l.time !== null);

function splitWords(body) {
  // Japanese and Chinese don't use spaces, so let the browser find the words
  if (/[\u3040-\u30ff\u4e00-\u9fff]/.test(body))
    return [...new Intl.Segmenter(undefined, { granularity: 'word' }).segment(body)].map(s => s.segment).filter(s => s.trim());
  return body.split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w));
}

/** No timestamps at all? Spread the lines over the song so there's something to look at. */
function guessTimes(lines, duration) {
  const size = l => splitWords(l.body).length + 2;
  const total = lines.reduce((sum, l) => sum + size(l), 0) || 1;
  let at = duration * .06;
  return lines.map(l => {
    const time = at;
    at += duration * .88 * size(l) / total;
    return { ...l, time };
  });
}

const median = list => [...list].sort((a, b) => a - b)[list.length >> 1];

/** The lines the voice aligner (align.py) needs: just the words, and roughly where to look. */
export function linesToAlign(text, duration) {
  const raw = parse(text), untimed = raw.some(l => l.time === null);
  return raw.map((l, i) => ({ words: splitWords(l.body.replace(/<[^>]*>/g, ' ')), start: untimed ? 0 : l.time, limit: untimed ? duration : raw[i + 1]?.time ?? duration, anywhere: untimed }))
    .filter(l => l.words.length);
}

/**
 * Work out when every word is sung.
 *   aligned  what align.py found: a list per line of [start, end, how sure] for every word.
 *          When it's there nothing else is needed. The rest is for songs it hasn't heard yet.
 *   voice  from hearVoice(), or null to go by word length alone
 *   heard  words from YouTube's automatic captions with their times, if there are any
 *   nudge  seconds to add to everything, for the buttons
 */
export function readLyrics(text, duration, { aligned = null, voice = null, heard = [], nudge = 0 } = {}) {
  let raw = parse(text);
  const guessed = !aligned && raw.some(l => l.time === null);
  if (aligned && raw.some(l => l.time === null)) raw = raw.map(l => ({ ...l, time: 0 }));
  if (guessed) raw = guessTimes(raw, duration);
  const lines = [], tagged = [];
  raw.forEach((l, i) => {
    const words = splitWords(l.body.replace(/<[^>]*>/g, ' '));
    if (words.length) lines.push({ ...l, words, limit: raw[i + 1]?.time ?? duration });
    else if (l.tags.length) tagged.push({ time: l.time, tags: l.tags });
  });
  const said = aligned?.words.filter(w => w.length);
  if (aligned) for (let i = lines.length - 1; i >= 0; i--) if (aligned.words[i]?.length === 0) lines.splice(i, 1); // cut from this version of the song
  const info = { matched: 0, total: lines.reduce((n, l) => n + l.words.length, 0), moved: 0 };

  let anchors = null;
  if (aligned) {
    info.moved = aligned.shift;
    for (const l of tagged) l.time += aligned.shift;
  } else if (voice && lines.length && !guessed) {
    // First get the whole sheet in the right place. Videos love a long intro.
    const move = by => {
      info.moved += by;
      for (const l of lines) { l.time += by; l.limit += by; }
      for (const l of tagged) l.time += by;
    };
    const match = () => matchHeard(lines.map(l => ({ words: l.words, start: l.time, limit: l.limit })), heard);
    if (heard.length > 10) {
      move(introShift(lines, heard));
      // Now the last bit: where do the matched words say their lines began?
      const says = match().flatMap((times, i) => {
        const k = times.findIndex(t => t !== null);
        return k < 0 || k > 3 ? [] : [times[k] - lines[i].words.slice(0, k).reduce((sum, w) => sum + weightOf(w), 0) * .4 - lines[i].time];
      });
      if (says.length > 5) move(median(says));
    } else move(findOffset(voice, lines.map(l => l.time)));
    if (heard.length > 10) {
      const found = match();
      const times = found.flat().filter(t => t !== null);
      if (times.length > info.total * .2) {
        const lag = captionLag(voice, times);
        anchors = found.map(l => l.map(t => t === null ? null : t + lag));
        info.matched = times.length;
      }
    }
  }
  // The pace is a mix of this singer and singers in general, because gaps between lines can mislead
  const own = paceOf(lines.map(l => ({ words: l.words, gap: l.limit - l.time })));
  const pace = clamp(Math.sqrt(own * USUAL), .32, .62);

  lines.forEach((l, i) => {
    const marks = [...l.body.matchAll(/<(\d+):(\d+(?:\.\d+)?)>\s*([^<]*)/g)], limit = Math.min(duration, l.limit);
    const exact = !marks.length && said?.[i];
    const placed = !marks.length && !exact && voice && !guessed && alignWords(voice, l.words, l.time, limit, pace, { heard: anchors?.[i] || [], trust: 1 });
    if (marks.length) l.timed = marks.flatMap(m => splitWords(m[3]).map(text => ({ text, start: seconds(m[1], m[2]) })));
    else if (exact) { l.timed = l.words.map((text, w) => ({ text, start: exact[w][0] })); l.tail = Math.max(exact.at(-1)[1] + .1, exact.at(-1)[0] + .35); }
    else if (placed) { l.timed = l.words.map((text, w) => ({ text, start: placed.starts[w] })); l.tail = placed.tail; }
    else {
      const weights = l.words.map(weightOf), before = weights.slice(0, -1).reduce((a, b) => a + b, 0) || 1, unit = Math.min(pace, (limit - l.time) * .86 / before);
      let at = l.time;
      l.timed = l.words.map((text, w) => { const start = at; at += weights[w] * unit; return { text, start }; });
      l.tail = at;
    }
  });
  lines.sort((a, b) => a.timed[0].start - b.timed[0].start);
  const out = lines.map((l, i) => {
    const next = lines[i + 1]?.timed[0].start ?? duration, words = l.timed.map((w, k) => ({ text: w.text, start: w.start + nudge, end: Math.min(l.timed[k + 1]?.start ?? Math.max(l.tail || 0, w.start + .3), next) + nudge }));
    return { tags: l.tags, words, start: words[0].start, next: next + nudge };
  }).filter(l => l.start < duration);
  return { lines: out, tagged: tagged.map(l => ({ ...l, time: l.time + nudge })), info };
}

/** Cut a long gap into parts where the music itself changes, a few seconds each. */
function cutAtChanges(audio, start, end, hold = 1) {
  const cuts = [start];
  while (end - cuts.at(-1) > 9 * hold) {
    const from = cuts.at(-1);
    let best = from + 6 * hold, top = -1;
    for (let t = from + 3.5 * hold; t < Math.min(from + 10 * hold, end - 3); t += .1) {
      const value = audio.change(t) * (1 - Math.abs(t - from - 6.5 * hold) * .05);
      if (value > top) { top = value; best = t; }
    }
    // land on a beat, a cut that's nearly in time looks worse than one that isn't at all
    const n = audio.beatIndex(best), near = [audio.beats[n - 1], audio.beats[n]].filter(b => b !== undefined && Math.abs(b - best) < .4).sort((a, b) => Math.abs(a - best) - Math.abs(b - best))[0];
    cuts.push(near ?? best);
  }
  return [...cuts, end];
}

/** sections: see sections.js. profileFor(mood) gives the profile for a section that wants another mood. */
export function buildTimeline({ lines, tagged }, audio, song, { only = null, cuts: songCuts = true, sections = [{ start: 0, look: {} }], profileFor = () => song } = {}) {
  const show = [], { duration } = audio, seen = new Map(), usedVisuals = [];
  let stanza = 0, free = 0, scene = null, sceneAge = 0, previous = null, lastLayout = null, count = 0;
  let lastCut = -99, lastBig = -99, recent = [];
  // What applies right now. These change when a new section begins
  let look, profile, tone, cast, cuts, spread, section = -1;
  const enter = t => {
    const n = sectionIndex(sections, t);
    if (n === section) return;
    section = n; look = sections[n].look;
    profile = look.tone ? profileFor(look.tone) : song; tone = TONES[profile.tone] || TONES.party;
    const own = look.letterings?.filter(l => STYLES[l]);
    cast = own?.length ? own : (only?.length && !look.tone ? only : profile.cast).filter(l => STYLES[l]);
    cuts = look.back?.kind !== 'video' && (look.cuts ?? songCuts);
    spread = { heavy: 12, sad: 18, tender: 18, dreamy: 16 }[profile.tone] || 13;
    // Start afresh, so changing one section never changes the ones after it. Choruses share their colours
    const chorus = s => /^chorus/i.test(s.name || '');
    stanza = 5 * (chorus(sections[n]) ? sections.findIndex(chorus) : n);
    scene = null; count = 0; recent = []; lastCut = sections[n].start - spread * .6;
  };
  /** What a section says about the background, on top of what the song had in mind. */
  const placed = place => {
    const { kind, name } = look.back || {};
    return kind === 'cells' && SCENES[name] ? { scene: name, cells: true } : kind === 'visual' && BREAKS[name] ? { scene: 'idle', visual: name, picked: true } : kind === 'plain' ? { scene: 'idle', plain: true } : kind === 'video' ? { scene: 'idle', video: { ...VIDEO, ...look.video } } : place;
  };
  const belongs = () => ({ section, mood: profile.tone, own: { size: look.size ?? 1, motion: look.motion ?? 1, colours: look.colours || null, silent: look.words === false, enter: look.enter } });

  const big = lines.flatMap(l => l.words).filter(w => BIG.has(cutFor(w.text))).map(w => w.start), bigSoon = t => big.some(b => b > t && b < t + spread);
  /** Somewhere new, that isn't where we are. */
  const freshScene = (n, not) => {
    if (tone.plain) return { scene: 'idle', plain: true };
    const dice = hash(profile.seed & 0xffff, n + 900);
    return { scene: pick(profile.scenes.filter(s => s !== not), Math.floor(dice * 97)), visual: dice > 1 - tone.behind ? pick(profile.visualsFor(tone === TONES.heavy ? .65 : .35).slice(0, 9), Math.floor(dice * 997)) : null };
  };

  const addBreak = (start, end) => {
    // sections that begin inside the gap split it
    const inner = sections.map(s => s.start).filter(s => s > start + .5 && s < end - .5);
    [start, ...inner].forEach((s, i, all) => { enter(s); breakUp(s, all[i + 1] ?? end); });
  };
  const breakUp = (start, end) => {
    // A {tunnel} written inside the gap starts a new part exactly there
    const tags = tagged.filter(t => t.time > start - .05).map(t => ({ from: Math.max(start, t.time), visual: t.tags.find(v => BREAKS[v]) })).filter(t => t.visual && t.from < end - .5 && t.from >= start && t.from - start < end - start);
    const parts = [...(tags[0]?.from > start + .5 ? [{ from: start }] : []), ...tags];
    if (!parts.length) parts.push({ from: start });
    parts.forEach((part, p) => {
      const cuts = cutAtChanges(audio, p ? part.from : start, parts[p + 1]?.from ?? end, ['plain', 'video'].includes(look.back?.kind) ? 99 : tone.hold); // nothing to cut to there
      cuts.slice(0, -1).forEach((from, i) => {
        const to = cuts[i + 1];
        // how hard is this bit going? Quiet bits get slow curves, drops get tunnels
        let energy = 0;
        for (let k = 0; k < 8; k++) energy += audio.level(from + (to - from) * (k + .5) / 8) / 8;
        const fits = profile.visualsFor(clamp(energy * 1.15)).filter(v => !usedVisuals.slice(-Math.min(12, tone.visuals ? tone.visuals.length - 4 : 12)).includes(v));
        const visual = i === 0 && part.visual || (look.back?.kind === 'visual' && BREAKS[look.back.name] ? look.back.name : fits[0]);
        usedVisuals.push(visual);
        show.push({ kind: 'break', start: from, end: to, opening: from === 0, visual, energy, seed: profile.seed + show.length * 7, stanza: stanza++, ...belongs(), ...look.back && look.back.kind !== 'visual' && placed({}) });
      });
    });
  };

  lines.forEach((line, i) => {
    if (line.start - free > GAP) { addBreak(free, line.start - .06); scene = null; }
    enter(line.start);
    if (line.start - free <= GAP && ++count % tone.verse === 0) stanza++; // singers who never stop still get a change of scenery
    const words = line.words, end = Math.min(line.next - .02, words.at(-1).end + 1.1);
    const said = words.map(w => w.text.toLowerCase()).join(' '), seed = (seedOf(said) ^ profile.seed & 0xffff) >>> 0;
    const key = said + [look.tone, look.letterings, look.layout].join(); // it only looks the same in a part that looks the same

    // A repeated line gets its old look back, so choruses feel like choruses.
    // Anything new just avoids looking like the line right before it.
    const old = seen.get(key), others = list => list.length > 1 ? list.filter(x => x !== previous && x !== lastLayout) : list;
    const style = line.tags.find(t => STYLES[t]) || old?.style || pick(others(cast), seed);
    const asked = line.tags.find(t => LAYOUTS.includes(t));
    let layout = asked || (LAYOUTS.includes(look.layout) ? look.layout : null) || old?.layout || pick(others(profile.layouts), seed >>> 5);
    // One word at a time is a trump card: short lines only, and not again for half a minute
    if (layout === 'big' && !asked && !look.layout && (words.length > 4 || line.start - lastBig < 30)) layout = pick(others(profile.layouts.filter(l => l !== 'big')), seed >>> 5);
    if (layout === 'big') lastBig = line.start;
    seen.set(key, { style, layout });
    previous = style; lastLayout = layout;

    // Words with a meaning act it out, and some get lettering of their own
    let special = 0;
    const acted = words.map((w, n) => {
      const meaning = meaningOf(w.text);
      if (!meaning) return w;
      const fits = meaning.letters.filter(l => STYLES[l] && l !== style && !clashes(tone, STYLES[l].moods) && (!tone.strict || tone.likes.includes(l))), own = !only?.length && !look.letterings?.length && special < 2 && fits.length && hash(seed & 0xffff, n + 70) > .3;
      if (own) special++;
      return { ...w, act: actFor(tone, meaning.act), style: own ? pick(fits, profile.seed + n) : null };
    });

    // Words the canvas knows pick the background. It hangs around for a couple of lines,
    // then something else takes over so one "rain" doesn't soak the whole verse.
    const known = words.map(w => lookup(w.text.replace(/[^\p{L}]/gu, ''))).filter(Boolean).at(-1);
    const wanted = line.tags.find(t => Object.hasOwn(SCENES, t));
    if (wanted) { scene = { scene: wanted }; sceneAge = 0; }
    else if (known && !tone.plain) { scene = known; sceneAge = 0; }
    else if (!scene || ++sceneAge > 2) { scene = freshScene(i); sceneAge = 0; }

    // Some words are worth a transition, right as they're sung. Not too many: it's the surprise
    // that makes them work, so there's always a good while between two.
    const wish = line.tags.find(t => CUTS[t]);
    let cut = null;
    if (cuts) for (const w of words) {
      const own = cutFor(w.text), name = wish || own && (MILD[profile.tone]?.[own] || own);
      if (!name || (!wish && (w.start - lastCut < spread || recent.includes(name) || !BIG.has(name) && bigSoon(w.start)))) continue;
      // the new place has to suit letters picked for the old one: dark stays dark, paper stays paper
      const paper = n => !!profile.palettes[n % profile.palettes.length].paper;
      let to = stanza + 1;
      while (paper(to) !== paper(stanza)) to++;
      cut = { name, from: w.start, to: { ...placed(freshScene(i + 500, scene.scene)), stanza: to } };
      lastCut = w.start; recent = [...recent, name].slice(-3); // the same trick twice in a row isn't a trick any more
      break;
    }
    show.push({ kind: 'line', asked: asked === 'big', cut, start: line.start, end, words: acted, style, layout, seed, stanza, ...belongs(), ...wanted ? scene : placed(scene) });
    if (cut) { const { stanza: to, ...place } = cut.to; stanza = to; scene = place; sceneAge = 0; } // and that's where we are now
    free = end;
  });
  if (duration - free > GAP) addBreak(free, duration);
  return show;
}
