// The page itself: get a song, fix the lyrics, watch it, render it.
import { alone, findLyrics } from './alone.js';
import { listen } from './audio.js';
import { apply, describe, NAMES } from './chat.js';
import { DEMO, makeDemoSong } from './demo.js';
import { createFilm } from './film.js';
import { focusOn, RANGES } from './focus.js';
import { readTime, setUpEditor } from './editor.js';
import { readMp4 } from './footage.js';
import { drawWord, measure, STYLES } from './letters.js';
import { goLive, listInputs } from './live.js';
import { buildTimeline, isTimed, linesToAlign, parse, readLyrics, stamp } from './lyrics.js';
import { profileOf } from './profile.js';
import { TONES } from './tone.js';
import { renderVideo, SHAPES, SIZES } from './render.js';
import { endOf, guessSections, sectionIndex, tidy, VIDEO } from './sections.js';
import { clamp } from './paint.js';
import { hearVoice } from './voice.js';

const $ = id => document.getElementById(id);
function plain() { return { size: 1, motion: 1, paint: [] }; }
const stage = $('stage'), stageCtx = stage.getContext('2d', { alpha: false });
const sound = new AudioContext({ sampleRate: 48000 });

let song = null;       // { id, buffer, audio, focus, voice, heard, aligned }
let film = null;
let sheet = null;      // the lyrics with a time for every word, from readLyrics()
let shuffle = 0;       // which roll of the dice we're on
let nudge = 0;         // seconds, from the - and + buttons
let tweak = plain();   // size, motion and colours, from the chat box
let sections = null;   // the parts of the song, once somebody has changed them. null means go by our guess
let parts = [];        // the ones in use, guessed or not
let footage = null;    // { blob, info, video, name }, the original video or a clip
let fetching = false;
let only = new Set();  // letterings picked by hand. Empty means the song decides
let at = 0;            // where we are when paused
let playing = null;    // { source, since } while the song runs
let tapping = null;    // see "tap timing"
let rendering = null;  // AbortController

// What you HEAR right now, not what's been handed to the sound card. On Bluetooth
// headphones that's easily a fifth of a second apart, and words would look early.
const lag = () => sound.outputLatency || sound.baseLatency || 0;
const now = () => playing ? clamp(sound.currentTime - lag() - playing.since, 0, song.buffer.duration) : at;
const time = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
function say(message, bad = false) { $('status').textContent = message; $('status').classList.toggle('bad', bad); }

// ---- loading a song ----

async function loadSong({ id, title, artist, lyrics, source, buffer, heard = [], clip = null, versions = [] }) {
  stop();
  at = 0;
  song = null;
  $('welcome').hidden = true;
  dropFootage();
  $('from').value = $('to').value = ''; $('whole').hidden = true;
  past = []; future = []; editor.reset();
  say('listening to the song…');
  const audio = await listen(buffer, p => say(`listening to the song… ${Math.round(p * 100)}%`));
  const voice = await hearVoice(buffer, p => say(`looking for the voice… ${Math.round(p * 100)}%`));
  song = { id, buffer, audio, voice, heard, focus: audio, aligned: null };

  // Lyrics you've fixed by hand win over whatever was found online
  const saved = JSON.parse(localStorage.getItem(`song:${id}`) || 'null');
  $('title').value = saved?.title ?? title;
  $('artist').value = saved?.artist ?? artist;
  $('lyrics').value = saved?.lyrics || lyrics;
  $('source').textContent = saved?.lyrics && saved.lyrics !== lyrics ? 'your saved version' : source || '';
  showVersions(versions);
  settle(saved);
  await listenToRange();
  newTalk();
  for (const b of ['play', 'tap', 'render', 'shuffle', 'golive', 'say', 'send', 'plan']) $(b).disabled = false;
  rebuild();
  known = settings();
  if (!$('lyrics').value.trim()) say(alone ? 'press "find lyrics", or paste them in' : 'no lyrics found. Paste some in, then use tap timing');
  else if (!isTimed($('lyrics').value)) say('these lyrics have no timing yet. Use tap timing');
  else say(howItWent());
  alignVoice(); // takes a while the first time, so let people play with the rest meanwhile
  if (clip) useFootage(clip, clip.name).catch(() => {}); // the file had a picture in it as well
  else if (sections?.some(s => s.look.back?.kind === 'video')) getFootage();
}

/** Put every control back the way it was saved. */
function settle(saved) {
  shuffle = saved?.shuffle || 0; nudge = saved?.nudge || 0; only = new Set((saved?.only || []).filter(n => STYLES[n])); $('snap').checked = saved?.snap ?? true;
  tweak = { ...plain(), ...saved?.tweak }; $('size').value = tweak.size; $('motion').value = tweak.motion;
  sections = tidy(saved?.sections, song.buffer.duration);
  $('tone').value = TONES[saved?.tone] ? saved.tone : 'auto'; $('cuts').checked = saved?.cuts ?? true;
  setRange(saved?.range || 'bass', saved?.low, saved?.high);
}

function howItWent() {
  const scenes = song.hears?.scenes || [], film = scenes.length ? `. ${scenes.length === 1 ? 'A scene without singing' : `${scenes.length} scenes without singing`} at ${scenes.map(([a]) => time(a)).join(' and ')}` : '';
  if (sheet.exact) return `ready. Every word placed on the voice${film}${Math.abs(sheet.info.moved) > .5 ? `, lyrics moved ${sheet.info.moved.toFixed(1)}s to fit` : ''}`;
  const { matched, total, moved } = sheet.info;
  const words = matched ? `ready. ${Math.round(matched / total * 100)}% of words timed from captions` : $('snap').checked ? 'ready. Words timed by listening for the voice' : 'ready';
  return Math.abs(moved) > .5 ? `${words}, lyrics moved ${moved.toFixed(1)}s to fit` : words;
}

async function busy(job) {
  const controls = document.querySelectorAll('header button, header input, #find');
  controls.forEach(b => { b.disabled = true; });
  try { await job(); }
  catch (err) { console.error(err); say(err.message || String(err), true); }
  finally { controls.forEach(b => { b.disabled = false; }); }
}

async function ask(path, body) {
  if (alone) {
    if (path === '/api/lyrics') return findLyrics(body);
    throw new Error('That only works in the full version, on your own computer');
  }
  const res = await fetch(path, { method: 'POST', body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({ error: 'The studio server isn\'t answering. Start it with: python server.py' }));
  if (!res.ok || data.error) throw new Error(data.error);
  return data;
}

$('get').onsubmit = e => {
  e.preventDefault();
  busy(async () => {
    say('downloading…');
    const found = await ask('/api/song', { url: $('url').value });
    const file = await (await fetch(found.audio)).arrayBuffer();
    await loadSong({ ...found, buffer: await sound.decodeAudioData(file) });
  });
};
$('file').onchange = e => {
  const file = e.target.files[0];
  if (!file) return;
  busy(async () => {
    say('opening…');
    const buffer = await sound.decodeAudioData(await file.arrayBuffer());
    const [, artist = '', title] = file.name.replace(/\.\w+$/, '').match(/^(?:(.*?) - )?(.*)$/);
    await loadSong({ id: `file:${file.name}`, title, artist, lyrics: '', buffer, clip: file.type.startsWith('video/') ? file : null });
  });
  e.target.value = '';
};
$('demo').onclick = () => busy(async () => {
  say('making a song up…');
  await loadSong({ id: 'demo', ...DEMO, buffer: await makeDemoSong() });
});
$('find').onclick = () => busy(async () => {
  if (!$('title').value) return say('type a title first', true);
  say('looking…');
  const found = await ask('/api/lyrics', { title: $('title').value, artist: $('artist').value, duration: song?.buffer.duration || 0 });
  if (!found.lyrics) return say('nothing found for that title and artist', true);
  $('lyrics').value = found.lyrics;
  $('source').textContent = found.source;
  showVersions(found.versions);
  changed();
  alignVoice();
  say(isTimed(found.lyrics) ? 'got timed lyrics' : 'got lyrics, but they need tap timing');
});

/** Often there's more than one, like Hindi in Hindi and in English letters. */
function showVersions(versions) {
  $('version').hidden = versions.length < 2;
  $('version').replaceChildren(...versions.map((v, i) => new Option(`${v.script || 'version'}${versions.filter(o => o.script === v.script).length > 1 ? ` ${versions.slice(0, i + 1).filter(o => o.script === v.script).length}` : ''}${/not timed/.test(v.source) ? ', no timing' : ''}`, i)));
  const now = versions.findIndex(v => v.lyrics === $('lyrics').value);
  if (now < 0) $('version').prepend(new Option('yours', '', true, true)); else $('version').value = now;
  $('version').onchange = () => {
    const v = versions[$('version').value];
    if (!v) return;
    $('lyrics').value = v.lyrics; $('source').textContent = v.source;
    sections = null; // the lines are somewhere else now, so the parts are too
    changed(); alignVoice();
  };
}

// ---- building the film ----

/** What the aligner cares about. Tags can come and go without placing every word again. */
const justWords = () => song ? JSON.stringify(linesToAlign($('lyrics').value, song.buffer.duration).map(l => [l.start, l.words])) : '';

/** relook: only the look changed, so the word timing (the slow part) can stay. */
function rebuild(relook = false) {
  if (!song) return;
  const title = $('title').value, artist = $('artist').value, { audio, focus, buffer, voice, heard } = song;
  if (!relook || !sheet) {
    // The aligner's answer only counts for the exact lyrics it was given
    const aligned = $('snap').checked && song.aligned?.text === justWords() ? song.aligned : null;
    sheet = readLyrics($('lyrics').value, buffer.duration, { aligned, voice: $('snap').checked ? voice : null, heard, nudge });
    sheet.exact = !!aligned;
  }
  const profile = profileOf(audio, sheet.lines, title, shuffle, $('tone').value, tweak);
  parts = sections || guessSections(sheet.lines, buffer.duration, song.hears);
  if (!sections && footage) for (const p of parts) if (p.name === 'Scene') p.look = { back: { kind: 'video' }, video: { ...VIDEO, filter: 'none', dim: .1 } }; // a scene is best shown as it is
  // Sections in another mood get a profile of their own, and the film needs their colours
  const moods = new Map(), profileFor = tone => { if (!moods.has(tone)) moods.set(tone, profileOf(audio, sheet.lines, title, shuffle, tone, tweak)); return moods.get(tone); };
  // The whole song decides what it looks like. Only the chosen range makes it move.
  const cuts = { ...audio, beats: focus.beats, beatIndex: focus.beatIndex };
  const timeline = buildTimeline(sheet, cuts, profile, { only: [...only], cuts: $('cuts').checked, sections: parts, profileFor });
  profile.sets = Object.fromEntries([...moods].map(([tone, p]) => [tone, p.palettes]));
  film = createFilm({ audio: focus, timeline, profile, title, artist });
  film.footage = { picture: () => footage && footage.video.readyState >= 2 ? footage.video : null };
  film.follow = t => followFootage(t, true);
  $('tone').options[0].text = $('tone').value === 'auto' ? `auto (${TONES[profile.tone].label})` : 'auto';
  $('mood').textContent = profile.bpm ? `${profile.bpm} bpm` : '';
  $('nudge').textContent = `${nudge > 0 ? '+' : ''}${nudge.toFixed(2)}s`;
  $('unshuffle').disabled = !shuffle;
  showCast(only.size ? [...only] : profile.cast, profile.palettes[0]);
  drawTrackBase();
  editor.draw();
  guessSize();
  paint();
}
const settings = () => JSON.stringify({ title: $('title').value, artist: $('artist').value, lyrics: $('lyrics').value, shuffle, nudge, only: [...only], snap: $('snap').checked, tone: $('tone').value, cuts: $('cuts').checked, range: $('range').value, low: Number($('low').value), high: Number($('high').value), tweak, sections });
function save() { if (song) localStorage.setItem(`song:${song.id}`, settings()); }

// ---- undo ----

let past = [], future = [], known = null, lastId = null, lastTime = 0;
/** Remember how things were before this change. Changes in a row with the same id count as one. */
function remember(id) {
  const now = settings();
  if (known && known !== now && !(id && id === lastId && performance.now() - lastTime < 1200)) { past.push(known); if (past.length > 100) past.shift(); }
  if (known !== now) future = [];
  known = now; lastId = id; lastTime = performance.now();
  $('undo').disabled = !past.length; $('redo').disabled = !future.length;
}
async function travel(from, to) {
  if (!from.length || rendering) return;
  const here = settings();
  await takeOver(JSON.parse(here), JSON.parse(from.at(-1)), true);
  to.push(here); known = from.pop(); lastId = null;
  $('undo').disabled = !past.length; $('redo').disabled = !future.length;
}
$('undo').onclick = () => travel(past, future);
$('redo').onclick = () => travel(future, past);

function changed(relook, id, quiet) { if (!quiet) remember(id); save(); rebuild(relook); }
let typing;
for (const id of ['lyrics', 'title', 'artist']) $(id).addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { changed(false, id); if (id === 'lyrics') alignVoice(); }, 600); });
$('earlier').onclick = () => { nudge = Math.round((nudge - .05) * 100) / 100; changed(); };
$('later').onclick = () => { nudge = Math.round((nudge + .05) * 100) / 100; changed(); };
$('snap').onchange = () => { changed(); if (song) say(howItWent()); };
$('shuffle').onclick = () => { shuffle++; changed(true); };
$('unshuffle').onclick = () => { shuffle = Math.max(0, shuffle - 1); changed(true); };

// ---- putting every word on the voice (align.py does the work) ----

/** 16 bit stereo at 44.1 kHz, which is what the vocal model grew up on. */
async function rawSound(buffer) {
  const ctx = new OfflineAudioContext(2, Math.ceil(buffer.duration * 44100), 44100);
  const source = new AudioBufferSourceNode(ctx, { buffer });
  source.connect(ctx.destination);
  source.start();
  const out = await ctx.startRendering(), sides = [out.getChannelData(0), out.getChannelData(1)], pcm = new Int16Array(out.length * 2);
  for (let i = 0; i < pcm.length; i++) pcm[i] = clamp(sides[i & 1][i >> 1], -1, 1) * 32767;
  return pcm;
}

let aligning = 0, aligningNow = false, aligningText = '';
async function alignVoice() {
  if (alone) return; // js/voice.js has already made its best guess
  const mine = song, lyrics = $('lyrics').value, text = justWords();
  if (!mine || !lyrics.trim() || (aligningNow && aligningText === text)) return;
  const turn = ++aligning;
  if (mine.aligned?.text === text) { aligningNow = false; return; } // back to words we've already placed
  const still = () => song === mine && turn === aligning;
  let done = false;
  try {
    if (!(await ask('/api/progress', {})).ready) return;
    const lines = linesToAlign(lyrics, mine.buffer.duration);
    if (!lines.length) return;
    aligningNow = true; aligningText = text;
    const pcm = mine.pcm ||= await rawSound(mine.buffer);
    (async () => { // keep people posted, but don't talk over a render
      while (!done && still()) {
        const { progress } = await ask('/api/progress', {}).catch(() => ({}));
        if (!done && still() && !rendering && !tapping) say(progress ? `placing every word on the voice… ${Math.round(progress * 100)}%. You can already play it` : 'placing every word on the voice…');
        await new Promise(r => setTimeout(r, 1500));
      }
    })();
    const res = await fetch('/api/align', { method: 'POST', body: new Blob([JSON.stringify({ lines, bytes: pcm.byteLength }) + '\n', pcm]) });
    const found = await res.json();
    done = true;
    if (!still()) return;
    if (found.error) throw new Error(found.error);
    if (found.words) { mine.aligned = { text, ...found }; mine.hears = found; rebuild(); }
    if (!rendering && !tapping) say(howItWent());
  } catch (err) {
    done = true;
    console.error(err);
    if (still()) say(`${howItWent()} (${err.message})`);
  } finally {
    if (turn === aligning) aligningNow = false;
  }
}

// ---- which part of the sound moves the picture ----

for (const [name, [label]] of Object.entries(RANGES)) $('range').append(new Option(label, name));
$('range').append(new Option('my own range', 'own'));
function setRange(name, low, high) {
  $('range').value = name;
  const [, from, to] = RANGES[name] || [, low || 60, high || 250];
  $('low').value = from; $('high').value = to;
}
async function listenToRange() {
  if (!song) return;
  const low = clamp(Number($('low').value) || 20, 20, 15000), high = clamp(Number($('high').value) || 200, low * 1.2, 16000);
  song.focus = await focusOn(song.buffer, low, high, song.audio);
}
async function rangeChanged() {
  if (!song) return;
  say('listening again…');
  await listenToRange();
  changed(true);
  say(`moving to ${$('low').value}–${$('high').value} Hz, ${song.focus.beats.length} hits`);
}
$('range').onchange = () => { setRange($('range').value, Number($('low').value), Number($('high').value)); rangeChanged(); };
for (const id of ['low', 'high']) $(id).onchange = () => { $('range').value = 'own'; rangeChanged(); };
setRange('bass');

$('tone').append(new Option('auto', 'auto'), ...Object.entries(TONES).map(([name, t]) => new Option(t.label, name)));
$('tone').onchange = $('cuts').onchange = () => changed(true);
for (const id of ['size', 'motion']) $(id).oninput = () => { tweak[id] = Number($(id).value); changed(true, id); };

// ---- tabs ----

function openTab(name) {
  for (const b of $('tabs').children) b.setAttribute('aria-selected', b.dataset.tab === name);
  for (const p of document.querySelectorAll('.panel')) p.hidden = p.dataset.panel !== name;
  localStorage.setItem('tab', name);
}
for (const b of $('tabs').children) b.onclick = () => openTab(b.dataset.tab);
openTab(['song', 'look', 'sections', 'export'].includes(localStorage.getItem('tab')) ? localStorage.getItem('tab') : 'song');

// ---- the original video ----

function dropFootage() { if (footage) { footage.video.pause(); URL.revokeObjectURL(footage.video.src); } footage = null; }
async function useFootage(blob, name) {
  const info = await readMp4(blob), mine = song;
  const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'auto', src: URL.createObjectURL(blob) });
  await new Promise((resolve, reject) => { video.onloadeddata = resolve; video.onerror = () => reject(new Error('This browser can\'t play that video. An MP4 file works best.')); });
  if (song !== mine) return;
  dropFootage();
  footage = { blob, info, video, name };
  video.onseeked = () => { if (!playing) paint(); };
  if (!sections && parts.some(p => p.name === 'Scene')) rebuild(true); else { editor.show(); paint(); }
}
async function getFootage() {
  if (fetching || !song) return;
  const mine = song;
  fetching = true; editor.show();
  say('getting the original video…');
  try {
    const { video } = await ask('/api/footage', { id: song.id });
    const blob = await (await fetch(video)).blob();
    if (song === mine) { await useFootage(blob, 'the original video'); say('got the original video'); }
  } catch (err) { console.error(err); if (song === mine) say(err.message, true); }
  fetching = false; editor.show();
}
/** Keep the video on the right second. It plays by itself, and only gets corrected when it drifts. */
function followFootage(t, running) {
  if (!footage) return;
  const { video } = footage, clip = film?.clip(t);
  if (!clip) return void (video.paused || video.pause());
  const want = clamp(clip.time, 0, Math.max(0, video.duration - .05)), off = Math.abs(video.currentTime - want), over = clip.time >= video.duration - .05;
  if (running && !over) {
    if (video.playbackRate !== clip.speed) video.playbackRate = clip.speed;
    if (off > .12 && !video.seeking) video.currentTime = want;
    if (video.paused) video.play().catch(() => {});
  } else {
    if (!video.paused) video.pause();
    if (off > .02 && !video.seeking) video.currentTime = want;
  }
}

// ---- sections (editor.js does the work) ----

const editor = setUpEditor({
  sections: () => parts, now: () => now(), seek: t => seek(t), duration: () => song.buffer.duration, say, openTab, getFootage,
  change(fn, id) { if (!song || rendering) return; const copy = structuredClone(parts); fn(copy); sections = tidy(copy, song.buffer.duration); changed(true, id); },
  forget() { sections = null; changed(true); },
  item: i => film?.items.find(q => q.section === i),
  /** The nearest moment where something new begins anyway, so a section never starts halfway a line. */
  snap(t) {
    const line = film.items[film.indexAt(t)];
    if (line?.kind !== 'line') return Math.round(t * 100) / 100;
    const next = film.items.find(q => q.start > t)?.start ?? song.buffer.duration;
    return Math.max(0, Math.round((t - line.start < next - t ? line.start : next) * 100) / 100 - .06);
  },
  footage: () => ({ ready: !!footage, busy: fetching, name: footage?.name, canGet: !alone && !footage && /^[\w-]{11}$/.test(song?.id || '') }),
  openClip: file => useFootage(file, file.name).catch(err => say(err.message, true)),
  pickLetters(have, done) { pickFor = { set: new Set(have), done }; showCabinet(); },
});

// ---- asking for changes ----

let talk = [];    // what's been said, for Claude: { role, text }
let news = '';    // things that happened since, that Claude should hear about with the next message
let undos = [];   // one per change: { before, after, button }

function newTalk() { talk = []; news = ''; undos = []; $('talk').replaceChildren(); $('talk').hidden = true; }
function bubble(who, text) {
  const p = document.createElement('p');
  p.className = who; p.textContent = text;
  $('talk').hidden = false; $('talk').append(p); $('talk').scrollTop = 1e6;
  return p;
}
/** Take over settings that were changed by the chat, or by undoing something. */
async function takeOver(before, then, quiet = false) {
  const range = [$('low').value, $('high').value].join();
  $('title').value = then.title; $('artist').value = then.artist; $('lyrics').value = then.lyrics;
  settle(then);
  if (range !== [$('low').value, $('high').value].join()) await listenToRange();
  changed(before.lyrics === then.lyrics && before.nudge === then.nudge, null, quiet);
  alignVoice(); // does nothing when the words are still the same
}
async function undo(step) {
  if (!song || rendering) return;
  if (settings() !== step.after && !step.sure) { step.sure = true; step.button.textContent = 'undo, and everything after it?'; return; }
  await takeOver(JSON.parse(settings()), JSON.parse(step.before));
  for (const s of undos.splice(undos.indexOf(step))) { s.button.disabled = true; s.button.textContent = 'undone'; }
  news += '[The person undid your last change, and anything after it.]\n';
}
$('ask').onsubmit = e => { e.preventDefault(); const text = $('say').value.trim(); if (text && song && !$('send').disabled) { $('say').value = ''; talkToClaude(text); } };
$('plan').onclick = () => { if (song && !$('send').disabled) talkToClaude('Plan the look of this song.', true); };

/** plan: Claude reads the whole song and sets up every section, instead of doing one thing. */
async function talkToClaude(text, plan = false) {
  const mine = song;
  $('send').disabled = $('plan').disabled = true;
  bubble('me', text);
  const wait = bubble('claude waiting', plan ? 'reading the lyrics…' : 'thinking…');
  if (plan && aligningNow && !isTimed($('lyrics').value)) { // without times there are no real sections to plan yet
    wait.textContent = 'waiting until every word has its place in the song, then I\'ll read it…';
    while (aligningNow && song === mine) await new Promise(r => setTimeout(r, 500));
    if (song !== mine) return;
    wait.textContent = 'reading the lyrics…';
  }
  const before = settings(), now = JSON.parse(before);
  if (plan) say('Claude is reading the lyrics. This takes up to a minute');
  const request = [...talk, { role: 'user', text: news + text }];
  try {
    const state = describe({ lyrics: now.lyrics, film, sections: parts, title: now.title, artist: now.artist, length: mine.buffer.duration, loud: (a, b) => { let sum = 0; for (let k = 0; k < 20; k++) sum += mine.audio.level(a + (b - a) * (k + .5) / 20) / 20; return sum; }, settings: {
      footage: footage ? 'loaded' : /^[\w-]{11}$/.test(mine.id) ? 'can be fetched' : 'none, the person has to open a clip', mood: now.tone, mood_now: film.recipe.profile.tone, letterings: now.only.length ? now.only : 'chosen by the song', letterings_now: film.recipe.profile.cast, transitions: now.cuts, size: tweak.size, motion: tweak.motion, colours: tweak.paint, follow: [now.low, now.high],
    } });
    const { reply, changes } = await ask('/api/chat', { talk: request, state, names: NAMES, plan });
    if (song !== mine) return; // somebody opened another song in the meantime
    if (changes.length && rendering) throw new Error('A render is running, so nothing was changed. Ask again when it\'s done.');
    if (changes.length && settings() !== before) throw new Error('You changed something while Claude was thinking, so nothing was touched. Ask again.');
    // work on a copy, then take it over in one go
    const desk = { ...now, tweak: structuredClone(tweak), range: null, sections: structuredClone(parts), parts: film.items.filter(i => i.kind === 'break'), moved: nudge + sheet.info.moved, timed: isTimed(now.lyrics) };
    const { done, refused } = apply(desk, changes);
    if (done) {
      const [low, high] = desk.range || [now.low, now.high], known = Object.keys(RANGES).find(r => RANGES[r][1] === low && RANGES[r][2] === high);
      await takeOver(now, { ...now, lyrics: desk.lyrics, tone: desk.tone, only: desk.only, cuts: desk.cuts, nudge: desk.nudge, shuffle: desk.shuffle, tweak: desk.tweak, sections: desk.moved_sections ? desk.sections : now.sections, ...desk.range && { range: known || 'own', low, high } });
    }
    if (done && !footage && parts.some(s => s.look.back?.kind === 'video')) getFootage();
    talk = [...request, { role: 'assistant', text: reply || 'Done.' }];
    news = refused.length ? `[The studio turned down ${refused.length} of your changes: ${refused.slice(0, 5).join('; ')}.]\n` : '';
    wait.className = 'claude'; wait.textContent = reply || 'Done.';
    if (refused.length) bubble('claude bad', `${done ? 'Part of that' : 'That'} didn't work: ${refused.slice(0, 3).join('; ')}.`);
    if (plan && done) say('planned. Play it, and undo it if you liked the old look better');
    if (done) {
      const button = document.createElement('button'), step = { before, after: settings(), button };
      button.type = 'button'; button.textContent = 'undo'; button.onclick = () => undo(step);
      wait.append(' ', button); undos.push(step);
    }
  } catch (err) {
    console.error(err);
    if (song === mine) { wait.className = 'claude bad'; wait.textContent = err.message || String(err); if (plan) say('no plan this time, so the studio\'s own look stays'); else $('say').value ||= text; }
  } finally {
    $('send').disabled = $('plan').disabled = !song;
    $('talk').scrollTop = 1e6;
  }
}

// ---- lettering samples ----

const SAMPLE = { ink: '#07060b', fg: '#fff3dc', a: '#ff4f2e', b: '#ffbe3d', c: '#35c4b5' };
function sample(name, pal = SAMPLE) {
  const c = document.createElement('canvas'), ctx = c.getContext('2d'), word = name.toUpperCase();
  c.width = 220; c.height = 90; c.title = name;
  ctx.fillStyle = pal.bg || '#14121b';
  ctx.fillRect(0, 0, 220, 90);
  const wide = measure(name, word), h = Math.min(44, 190 / wide);
  drawWord(ctx, name, word, (220 - wide * h) / 2, (90 - h) / 2, h, { ...pal, face: pal.fg, t: 0, seed: 3, beat: 0 });
  return c;
}
function showCast(names, pal) { $('cast').replaceChildren(...names.slice(0, 10).map(n => sample(n, pal))); }

let pickFor = null; // { set, done } while picking for one section instead of the whole song
$('browse').onclick = () => { pickFor = null; showCabinet(); };
function showCabinet() {
  if (!$('shelf').children.length) for (const [name, style] of Object.entries(STYLES)) {
    const button = document.createElement('button');
    button.append(sample(name), name);
    button.dataset.find = [name, ...style.moods].join(' ');
    button.onclick = () => {
      const set = pickFor ? pickFor.set : only;
      if (!set.delete(name)) set.add(name);
      showPicked();
      if (pickFor) pickFor.done([...set]); else changed(true);
    };
    $('shelf').append(button);
  }
  showPicked();
  $('cabinet').showModal();
}
function showPicked() {
  const set = pickFor ? pickFor.set : only, whose = pickFor ? 'this section' : 'the song';
  [...$('shelf').children].forEach(b => b.setAttribute('aria-pressed', set.has(b.dataset.find.split(' ')[0])));
  $('picked').textContent = set.size ? `${whose} only uses these ${set.size}` : `${whose} picks its own`;
}
$('filter').oninput = () => { const want = $('filter').value.toLowerCase().trim(); for (const b of $('shelf').children) b.hidden = !b.dataset.find.includes(want); };
$('clear').onclick = () => { if (pickFor) { pickFor.set.clear(); pickFor.done([]); } else { only.clear(); changed(true); } showPicked(); };
$('close').onclick = () => $('cabinet').close();

// ---- playing ----

function stop() {
  if (!playing) return;
  at = now();
  playing.source.onended = null;
  playing.source.stop();
  playing = null;
  $('play').textContent = 'play';
  footage?.video.pause();
}
function start() {
  if (!song || playing) return;
  if (at >= song.buffer.duration - .05) at = 0;
  sound.resume();
  const source = new AudioBufferSourceNode(sound, { buffer: song.buffer });
  source.connect(sound.destination);
  source.start(0, at);
  source.onended = () => { stop(); endTapping(); };
  playing = { source, since: sound.currentTime - at };
  $('play').textContent = 'pause';
  requestAnimationFrame(tick);
}
function seek(t) {
  const was = playing;
  stop();
  at = clamp(t, 0, song.buffer.duration);
  if (was) start(); else paint();
}
function tick() {
  if (!playing) return;
  const t = now(), i = Math.min(editor.chosen, parts.length - 1);
  if ($('loop').checked && !tapping && (t >= endOf(parts, i, song.buffer.duration) - .02 || t < parts[i].start - .1)) return seek(parts[i].start);
  if (!$('loop').checked) editor.follow(t);
  paint();
  requestAnimationFrame(tick);
}
$('play').onclick = () => { if (playing) stop(); else { if (!$('loop').checked) editor.release(); start(); } };

function paint() {
  if (rendering) return; // the stage is showing the render
  const [w, h] = SHAPES[$('shape').value].map(n => n / 2);
  if (stage.width !== w || stage.height !== h) { stage.width = w; stage.height = h; }
  if (film) { followFootage(now(), !!playing); film.draw(stageCtx, w, h, now()); }
  drawTrack();
}
$('shape').onchange = () => { paint(); guessSize(); };
$('quality').append(...Object.entries(SIZES).map(([name, s]) => new Option(s.label, name)));
$('quality').value = SIZES[localStorage.getItem('quality')] ? localStorage.getItem('quality') : 'small';
$('quality').onchange = () => { localStorage.setItem('quality', $('quality').value); guessSize(); };
$('fps').onchange = guessSize;
// What to render: everything, or from one time to another
const clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
function stretch() {
  const all = song.buffer.duration, a = $('from').value.trim(), b = $('to').value.trim(), from = a ? readTime(a) : 0, to = b ? readTime(b) : all;
  const wrong = [from === null || from >= all, to === null || (from !== null && to - from < .5)];
  $('from').classList.toggle('bad', wrong[0]); $('to').classList.toggle('bad', wrong[1]);
  return { from: from ?? 0, to: Math.min(to ?? all, all), part: !!(a || b), wrong: wrong.some(Boolean) };
}
function stretched() { $('whole').hidden = !$('from').value.trim() && !$('to').value.trim(); guessSize(); if (song) { drawTrackBase(); drawTrack(); } }
$('from').oninput = $('to').oninput = stretched;
$('fromnow').onclick = () => { if (song) { $('from').value = clock(now()); stretched(); } };
$('tonow').onclick = () => { if (song) { $('to').value = clock(now()); stretched(); } };
$('whole').onclick = () => { $('from').value = $('to').value = ''; stretched(); };
function guessSize() {
  if (!song) return;
  const { rate, scale = 1 } = SIZES[$('quality').value], [w, h] = SHAPES[$('shape').value].map(n => Math.round(n * scale)), { from, to, wrong } = stretch(), mb = (to - from) * (rate * ($('fps').value > 30 ? 1.5 : 1) * .8 + 160e3) / 8e6;
  if (wrong) return void ($('guess').textContent = 'Those times don\'t work. Write them like 1:33 or 1:33.5, with "to" after "from".');
  $('guess').textContent = `${Math.round(to - from)} seconds, ${w}×${h}, around ${mb < 10 ? Math.max(1, Math.round(mb)) : Math.round(mb / 5) * 5} MB. ` + { small: 'Good for YouTube, Discord and newer phones. WhatsApp and older iPhones may not play it.', anywhere: 'Plays on everything, a bit softer.', best: 'Plays on everything and keeps the film grain.' }[$('quality').value];
}

addEventListener('keydown', e => {
  const writing = e.target.matches('input:not([type=checkbox]):not([type=range]):not([type=color]), textarea');
  if (e.ctrlKey && e.code === 'KeyZ' && !writing && song && !$('cabinet').open) { e.preventDefault(); return void (e.shiftKey ? $('redo') : $('undo')).click(); }
  if (e.target.matches('input:not([type=checkbox]), textarea, select') || $('cabinet').open || !song || rendering) return;
  if (tapping && (e.code === 'Space' || e.key === 'Escape')) {
    e.preventDefault();
    if (e.key === 'Escape') { stop(); endTapping(); } else if (!e.repeat) tapLine();
  } else if (e.code === 'Space' && !e.target.matches('button')) { e.preventDefault(); $('play').click(); }
  else if (e.key === 'ArrowLeft') seek(now() - 2);
  else if (e.key === 'ArrowRight') seek(now() + 2);
});

// ---- the strip under the picture: waveform, lines and breakdowns ----

const track = $('track'), trackCtx = track.getContext('2d'), base = document.createElement('canvas');
function drawTrackBase() {
  const dpr = devicePixelRatio || 1, w = base.width = track.width = track.clientWidth * dpr, h = base.height = track.height = track.clientHeight * dpr;
  const ctx = base.getContext('2d'), { duration } = song.buffer, x = t => t / duration * w;
  ctx.fillStyle = '#161512';
  ctx.fillRect(0, 0, w, h);
  for (const item of film.items) {
    ctx.fillStyle = item.kind === 'break' ? '#ff5a36' : '#e8e6e0';
    ctx.globalAlpha = item.kind === 'break' ? .3 : .16;
    ctx.fillRect(x(item.start), 0, Math.max(1, x(item.end - item.start) - dpr), h);
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#959287';
  for (let i = 0; i < w; i += 3 * dpr) {
    const loud = song.audio.level(i / w * duration) * h * .4;
    ctx.fillRect(i, h / 2 - loud, 2 * dpr, loud * 2 + 1);
  }
  const { from, to, part, wrong } = stretch();
  if (part && !wrong) { // only this bit gets rendered
    ctx.fillStyle = 'rgb(10 10 10 / .72)';
    ctx.fillRect(0, 0, x(from), h); ctx.fillRect(x(to), 0, w, h);
  }
}
function drawTrack() {
  if (!song || !base.width) return;
  trackCtx.drawImage(base, 0, 0);
  trackCtx.fillStyle = '#ff5a36';
  trackCtx.fillRect(now() / song.buffer.duration * track.width - 1, 0, 3, track.height);
  $('clock').textContent = `${time(now())} / ${time(song.buffer.duration)}`;
  track.setAttribute('aria-valuemax', Math.round(song.buffer.duration));
  track.setAttribute('aria-valuenow', Math.round(now()));
}
const scrub = e => { if (song && !rendering && e.buttons) seek((e.clientX - track.getBoundingClientRect().left) / track.clientWidth * song.buffer.duration); };
track.addEventListener('pointerdown', e => { track.setPointerCapture(e.pointerId); scrub(e); });
track.addEventListener('pointermove', scrub);
addEventListener('resize', () => { if (song) { drawTrackBase(); paint(); } });

// ---- tap timing: play the song and hit space as each line starts ----

$('tap').onclick = () => {
  if (tapping) { stop(); return endTapping(); }
  const lines = parse($('lyrics').value).filter(l => l.body);
  if (!lines.length) return say('paste some lyrics first', true);
  stop();
  at = 0;
  tapping = { lines, next: 0 };
  $('tap').textContent = 'stop tapping';
  $('tap').blur();
  start();
  promptTap();
};
function promptTap() { say(`space when you hear: ${tapping.lines[tapping.next].body.slice(0, 40)}`); }
function tapLine() {
  tapping.lines[tapping.next++].time = Math.max(0, now() - .08); // thumbs are always a little late
  tapping.count = tapping.next;
  if (tapping.next < tapping.lines.length) promptTap(); else endTapping();
}
function endTapping() {
  if (!tapping) return;
  const { lines, count = 0 } = tapping;
  tapping = null;
  $('tap').textContent = 'tap timing';
  if (!count) return say('no taps, nothing changed');
  // Stopped early? Keep the rest: with their old times if they had any, or trailing on after the last tap.
  let last = lines[count - 1].time;
  lines.slice(count).forEach(l => { if (l.time === null || l.time <= last) l.time = last + 3; last = l.time; });
  $('lyrics').value = lines.map(l => `${stamp(l.time)} ${l.tags.map(t => `{${t}} `).join('')}${l.body}`).join('\n');
  $('source').textContent = 'timed by you';
  changed();
  say(count < lines.length ? `timed ${count} of ${lines.length} lines` : 'all lines timed');
}

// ---- live (live.js does the work) ----

async function perform(source) {
  if (!song) return say('load the song first, live mode needs to know it', true);
  if (rendering) return say('wait for the render to finish', true);
  // Following the singing needs the placed words, and placing them needs the whole processor
  if (aligningNow) return say('one moment, still placing the words. Live mode needs them to follow the singer', true);
  stop();
  endTapping();
  $('golive').disabled = true;
  try {
    await goLive({ sound, buffer: song.buffer, film, source, say, key: song.aligned?.key });
    say('ready');
  } catch (err) {
    console.error(err);
    say(err.name === 'NotAllowedError' ? 'the browser blocked the microphone. Allow it next to the address bar' : err.name === 'NotFoundError' ? 'no microphone found' : err.message, true);
  }
  $('golive').disabled = false;
}
$('golive').onclick = () => perform({ device: $('input').value });
$('pretend').onchange = async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (file) perform({ file: await sound.decodeAudioData(await file.arrayBuffer()) });
};
listInputs();

// ---- rendering ----

async function keep(blob, name) {
  const { file, error } = await (await fetch(`/api/render?name=${encodeURIComponent(name)}`, { method: 'POST', body: blob })).json();
  if (error) throw new Error(error);
  return `saved as ${file}`;
}

$('render').onclick = async () => {
  if (rendering) return rendering.abort();
  const { from, to, part, wrong } = stretch();
  if (wrong) return guessSize();
  stop();
  endTapping();
  rendering = new AbortController();
  $('render').textContent = 'cancel';
  $('play').disabled = $('tap').disabled = true;
  $('done').hidden = true;
  const began = performance.now();
  try {
    const blob = await renderVideo({
      film, buffer: song.buffer, from, to, shape: $('shape').value, fps: Number($('fps').value), quality: $('quality').value, footage: footage && { blob: footage.blob, info: footage.info }, signal: rendering.signal,
      onProgress(p, canvas) {
        if (canvas) stageCtx.drawImage(canvas, 0, 0, stage.width, stage.height);
        const left = p > .03 ? (performance.now() - began) / 1000 * (1 / p - 1) : null;
        say(`rendering ${Math.round(p * 100)}%${left === null ? '' : `, about ${time(left)} left`}`);
      },
    });
    const name = [$('artist').value, $('title').value].filter(Boolean).join(' - ') || 'lyric video', fileName = part ? `${name} ${[from, to].map(t => `${Math.floor(t / 60)}m${String(Math.round(t % 60)).padStart(2, '0')}`).join('-')}` : name;
    say('saving…');
    if (alone) { // no server to put it in renders/, so it's a normal download
      const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${fileName.replace(/[^\p{L}\p{N}\- ]+/gu, '')}.mp4` });
      link.click();
    }
    const saved = alone ? 'downloaded' : await keep(blob, fileName);
    const video = Object.assign(document.createElement('video'), { controls: true, src: URL.createObjectURL(blob) });
    $('done').replaceChildren(`${saved} (${(blob.size / 1e6).toFixed(0)} MB)`, video);
    $('done').hidden = false;
    say(`done in ${time((performance.now() - began) / 1000)}`);
  } catch (err) {
    if (err.name === 'AbortError') say('render cancelled');
    else { console.error(err); say(err.message, true); }
  } finally {
    rendering = null;
    $('render').textContent = 'render';
    $('play').disabled = $('tap').disabled = false;
    paint();
  }
};

document.body.classList.toggle('alone', alone);
$('trydemo').onclick = () => $('demo').click();
$('tryfile').onclick = () => $('file').click();
if (!('VideoEncoder' in window)) $('browser').hidden = false;
say(alone ? 'open a song from your computer, or try the demo' : 'paste a link, open a file, or try the demo song');
