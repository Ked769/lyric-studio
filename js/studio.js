// The page itself: get a song, fix the lyrics, watch it, render it.
import { listen } from './audio.js';
import { DEMO, makeDemoSong } from './demo.js';
import { createFilm } from './film.js';
import { focusOn, RANGES } from './focus.js';
import { drawWord, measure, STYLES } from './letters.js';
import { goLive, listInputs } from './live.js';
import { buildTimeline, isTimed, linesToAlign, parse, readLyrics, stamp } from './lyrics.js';
import { profileOf } from './profile.js';
import { TONES } from './tone.js';
import { renderVideo, SHAPES } from './render.js';
import { clamp } from './paint.js';
import { hearVoice } from './voice.js';

const $ = id => document.getElementById(id);
const stage = $('stage'), stageCtx = stage.getContext('2d', { alpha: false });
const sound = new AudioContext({ sampleRate: 48000 });

let song = null;       // { id, buffer, audio, focus, voice, heard, aligned }
let film = null;
let sheet = null;      // the lyrics with a time for every word, from readLyrics()
let shuffle = 0;       // which roll of the dice we're on
let nudge = 0;         // seconds, from the - and + buttons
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

async function loadSong({ id, title, artist, lyrics, source, buffer, heard = [] }) {
  stop();
  at = 0;
  song = null;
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
  shuffle = saved?.shuffle || 0; nudge = saved?.nudge || 0; only = new Set((saved?.only || []).filter(n => STYLES[n])); $('snap').checked = saved?.snap ?? true;
  $('tone').value = TONES[saved?.tone] ? saved.tone : 'auto'; $('cuts').checked = saved?.cuts ?? true;
  setRange(saved?.range || 'bass', saved?.low, saved?.high);
  await listenToRange();
  for (const b of ['play', 'tap', 'render', 'shuffle', 'golive']) $(b).disabled = false;
  rebuild();
  if (!$('lyrics').value.trim()) say('no lyrics found. Paste some in, then use tap timing');
  else if (!isTimed($('lyrics').value)) say('these lyrics have no timing yet. Use tap timing');
  else say(howItWent());
  alignVoice(); // takes a while the first time, so let people play with the rest meanwhile
}

function howItWent() {
  if (sheet.exact) return `ready. Every word placed on the voice${Math.abs(sheet.info.moved) > .5 ? `, lyrics moved ${sheet.info.moved.toFixed(1)}s to fit` : ''}`;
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
    await loadSong({ id: `file:${file.name}`, title, artist, lyrics: '', buffer });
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
  changed();
  say(isTimed(found.lyrics) ? 'got timed lyrics' : 'got lyrics, but they need tap timing');
});

// ---- building the film ----

/** relook: only the look changed, so the word timing (the slow part) can stay. */
function rebuild(relook = false) {
  if (!song) return;
  const title = $('title').value, artist = $('artist').value, { audio, focus, buffer, voice, heard } = song;
  if (!relook || !sheet) {
    // The aligner's answer only counts for the exact lyrics it was given
    const aligned = $('snap').checked && song.aligned?.text === $('lyrics').value ? song.aligned : null;
    sheet = readLyrics($('lyrics').value, buffer.duration, { aligned, voice: $('snap').checked ? voice : null, heard, nudge });
    sheet.exact = !!aligned;
  }
  const profile = profileOf(audio, sheet.lines, title, shuffle, $('tone').value);
  // The whole song decides what it looks like. Only the chosen range makes it move.
  const cuts = { ...audio, beats: focus.beats, beatIndex: focus.beatIndex };
  film = createFilm({ audio: focus, timeline: buildTimeline(sheet, cuts, profile, { only: [...only], cuts: $('cuts').checked }), profile, title, artist });
  $('tone').options[0].text = $('tone').value === 'auto' ? `auto (${TONES[profile.tone].label})` : 'auto';
  $('mood').textContent = profile.bpm ? `${profile.bpm} bpm` : '';
  $('nudge').textContent = `${nudge > 0 ? '+' : ''}${nudge.toFixed(2)}s`;
  $('unshuffle').disabled = !shuffle;
  showCast(only.size ? [...only] : profile.cast, profile.palettes[0]);
  drawTrackBase();
  paint();
}
function save() {
  if (song) localStorage.setItem(`song:${song.id}`, JSON.stringify({ title: $('title').value, artist: $('artist').value, lyrics: $('lyrics').value, shuffle, nudge, only: [...only], snap: $('snap').checked, tone: $('tone').value, cuts: $('cuts').checked, range: $('range').value, low: Number($('low').value), high: Number($('high').value) }));
}
function changed(relook) { save(); rebuild(relook); }
let typing;
for (const id of ['lyrics', 'title', 'artist']) $(id).addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { changed(); if (id === 'lyrics') alignVoice(); }, 600); });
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

let aligning = 0, aligningNow = false;
async function alignVoice() {
  const mine = song, text = $('lyrics').value, turn = ++aligning;
  if (!mine || !text.trim() || mine.aligned?.text === text) return;
  const still = () => song === mine && turn === aligning;
  let done = false;
  try {
    if (!(await ask('/api/progress', {})).ready) return;
    const lines = linesToAlign(text, mine.buffer.duration);
    if (!lines.length) return;
    aligningNow = true;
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
    if (found.words) { mine.aligned = { text, ...found }; rebuild(); }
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

$('browse').onclick = () => {
  if (!$('shelf').children.length) for (const [name, style] of Object.entries(STYLES)) {
    const button = document.createElement('button');
    button.append(sample(name), name);
    button.dataset.find = [name, ...style.moods].join(' ');
    button.onclick = () => { if (!only.delete(name)) only.add(name); showPicked(); changed(true); };
    $('shelf').append(button);
  }
  showPicked();
  $('cabinet').showModal();
};
function showPicked() {
  [...$('shelf').children].forEach(b => b.setAttribute('aria-pressed', only.has(b.dataset.find.split(' ')[0])));
  $('picked').textContent = only.size ? `only using these ${only.size}` : 'the song picks its own';
}
$('filter').oninput = () => { const want = $('filter').value.toLowerCase().trim(); for (const b of $('shelf').children) b.hidden = !b.dataset.find.includes(want); };
$('clear').onclick = () => { only.clear(); showPicked(); changed(true); };
$('close').onclick = () => $('cabinet').close();

// ---- playing ----

function stop() {
  if (!playing) return;
  at = now();
  playing.source.onended = null;
  playing.source.stop();
  playing = null;
  $('play').textContent = 'play';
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
  paint();
  requestAnimationFrame(tick);
}
$('play').onclick = () => playing ? stop() : start();

function paint() {
  if (rendering) return; // the stage is showing the render
  const [w, h] = SHAPES[$('shape').value].map(n => n / 2);
  if (stage.width !== w || stage.height !== h) { stage.width = w; stage.height = h; }
  if (film) film.draw(stageCtx, w, h, now());
  drawTrack();
}
$('shape').onchange = paint;

addEventListener('keydown', e => {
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

$('render').onclick = async () => {
  if (rendering) return rendering.abort();
  stop();
  endTapping();
  rendering = new AbortController();
  $('render').textContent = 'cancel';
  $('play').disabled = $('tap').disabled = true;
  $('done').hidden = true;
  const began = performance.now();
  try {
    const blob = await renderVideo({
      film, buffer: song.buffer, shape: $('shape').value, fps: Number($('fps').value), signal: rendering.signal,
      onProgress(p, canvas) {
        if (canvas) stageCtx.drawImage(canvas, 0, 0, stage.width, stage.height);
        const left = p > .03 ? (performance.now() - began) / 1000 * (1 / p - 1) : null;
        say(`rendering ${Math.round(p * 100)}%${left === null ? '' : `, about ${time(left)} left`}`);
      },
    });
    const name = [$('artist').value, $('title').value].filter(Boolean).join(' - ') || 'lyric video';
    say('saving…');
    const res = await fetch(`/api/render?name=${encodeURIComponent(name)}`, { method: 'POST', body: blob });
    const { file, error } = await res.json();
    if (error) throw new Error(error);
    const video = Object.assign(document.createElement('video'), { controls: true, src: URL.createObjectURL(blob) });
    $('done').replaceChildren(`saved as ${file} (${(blob.size / 1e6).toFixed(0)} MB)`, video);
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

say('paste a link, open a file, or try the demo song');
