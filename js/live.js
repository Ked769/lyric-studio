// Live mode: the lyrics follow a band playing the song, and a person can always take over.
//
//   space       the song starts NOW          f        find the place, we're somewhere in the middle
//   right/left  next / previous line         h        hold still, h again to go on
//   up/down     words earlier / later        esc      leave
import { Follower, learn, Listener, STEP } from './follow.js';
import { clamp } from './paint.js';

const $ = id => document.getElementById(id);
const stage = $('livestage'), ctx = stage.getContext('2d', { alpha: false });
let show = null; // everything about the performance that's going on

const LAG = .1; // sound card, thinking and screen, roughly. up/down corrects it on the spot
const learned = new WeakMap(); // recordings we've already turned into notes

/** The microphones to choose from. Names only show up once the page has been allowed to listen. */
export async function listInputs() {
  const devices = await navigator.mediaDevices?.enumerateDevices().catch(() => []) || [], was = $('input').value;
  $('input').replaceChildren(new Option('default microphone', ''), ...devices.filter(d => d.kind === 'audioinput' && d.label && !['default', 'communications'].includes(d.deviceId)).map(d => new Option(d.label, d.deviceId)));
  if ([...$('input').options].some(o => o.value === was)) $('input').value = was;
}

/** source: { file: AudioBuffer } to pretend with a recording, or { device: id } for a microphone. */
export async function goLive({ sound, buffer, film, source, say, key }) {
  if (show) return;
  if (!learned.has(buffer)) learned.set(buffer, await learn(buffer, p => say(`learning the song… ${Math.round(p * 100)}%`)));
  const singing = key ? await post('/api/speech', JSON.stringify({ key })).catch(() => null) : null;
  await sound.resume();
  await sound.audioWorklet.addModule(new URL('./ears.js', import.meta.url));

  let node, stream;
  if (source.file) {
    node = new AudioBufferSourceNode(sound, { buffer: source.file });
    node.connect(sound.destination);
  } else {
    // All the clean-up that's good for phone calls ruins music
    stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: source.device ? { exact: source.device } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    node = new MediaStreamAudioSourceNode(sound, { mediaStream: stream });
    listInputs();
  }
  const ears = new AudioWorkletNode(sound, 'ears', { numberOfOutputs: 0 });
  node.connect(ears);

  show = {
    film, node, stream, ears, duration: buffer.duration, starts: film.items.map(i => i.start), listener: new Listener(sound.sampleRate), follower: new Follower(learned.get(buffer), film.items.filter(i => i.kind === 'line').map(i => i.start)),
    state: 'waiting', place: 0, speed: 1, sure: 0, answer: null, away: 0, trim: 0, before: performance.now(), moved: performance.now(),
  };
  if (singing?.length) { show.follower.learnVoice(singing); show.voice = { recent: new Int16Array(16000 * 4), filled: 0, clock: 0, used: 0, busy: false }; }
  ears.port.onmessage = ({ data }) => hear(data);
  if (source.file) { node.onended = () => { if (show) show.ended = true; }; node.start(); }
  $('live').hidden = false;
  $('live').requestFullscreen?.().catch(() => {}); // fine without
  fit();
  requestAnimationFrame(frame);
}

const post = async (path, body) => new Float32Array(await (await fetch(path, { method: 'POST', body })).arrayBuffer());

/** Keep the last four seconds at 16 kHz, and ask the server twice a second what was being sung. */
function listenToSinger(slice) {
  const v = show.voice, n = 800, k = slice.length / n;
  v.recent.copyWithin(0, n);
  for (let i = 0; i < n; i++) { let sum = 0; for (let j = 0; j < k; j++) sum += slice[i * k + j]; v.recent[v.recent.length - n + i] = clamp(sum / k, -1, 1) * 32767; }
  v.filled++; v.clock += STEP;
  if (v.busy || v.filled < 40 || v.clock - (v.asked || 0) < .5) return;
  const mine = show, asked = v.asked = v.clock;
  v.busy = true;
  post('/api/hear', v.recent.slice()).then(rows => {
    if (show !== mine || mine.state !== 'following') return;
    // The newest third of a second is still half a sound, leave it for next time. And never use anything twice.
    const all = rows.length / 27, upTo = all - 3, first = Math.max(0, all - Math.round((asked - v.used) * 10));
    if (upTo > first) { mine.follower.hearVoice(rows.slice(first * 27, upTo * 27), v.clock - asked + .3); v.used = asked - .3; }
  }).catch(() => {}).finally(() => { v.busy = false; });
}

function hear(slice) {
  if (!show) return;
  if (show.voice) listenToSinger(slice);
  show.heard = (show.heard || 0) + STEP;
  const notes = show.listener.hear(slice);
  if (show.state === 'waiting' || show.listener.level < .0005) return; // silence says nothing about where we are
  const { place, speed, sure } = show.follower.listen(notes);
  show.answer = { place, speed, at: performance.now() };
  show.sure = sure;
}

/**
 * Move the picture along. Small corrections happen all the time. A big jump only when the
 * follower is as good as certain, because songs repeat themselves and somebody
 * pressed start for a reason. While we're looking for the place it may jump straight away.
 */
export const RULES = { sure: .95, patience: .3 };
export function walk(s, dt, now) {
  s.place += s.speed * dt; // keeps walking between answers, and when there's nothing to go on
  if (s.answer && s.sure > .5) {
    const there = s.answer.place + (LAG + s.trim + (now - s.answer.at) / 1000) * s.answer.speed, off = there - s.place;
    if (Math.abs(off) < .8) { s.place += off * Math.min(1, dt * 4); s.speed += (s.answer.speed - s.speed) * Math.min(1, dt * 2); s.away = 0; s.looking = false; }
    else if (s.sure > (s.looking ? .8 : Math.abs(off) < 5 ? .6 : RULES.sure)) { // a few seconds out isn't another verse, it's just wrong
      if ((s.away += dt) > (s.looking ? .5 : RULES.patience)) { s.place = there; s.speed = s.answer.speed; s.away = 0; s.looking = false; } }
    else s.away = 0;
  } else s.away = 0;
  s.place = clamp(s.place, 0, s.duration - .05);
}

function frame(now) {
  if (!show) return;
  const s = show, dt = Math.min(.1, (now - s.before) / 1000);
  s.before = now;
  if (s.state === 'following') walk(s, dt, now);
  s.film.follow?.(s.place); // keeps the original video in step, if it's used
  s.film.draw(ctx, stage.width, stage.height, s.place);
  hud(now);
  requestAnimationFrame(frame);
}

const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
function hud(now) {
  const s = show, quiet = s.listener.level < .0005;
  const word = s.ended ? 'the recording is over' : s.state === 'waiting' ? 'ready. Press space the moment the song starts' : s.state === 'holding' ? 'holding. Press h to go on'
    : quiet ? 'no sound coming in' : s.looking ? 'looking for the place…' : s.sure > .5 ? 'following' : 'not sure, keeping the pace';
  $('livestate').textContent = s.voice ? word : `${word} (music only)`;
  $('livestate').classList.toggle('bad', s.state === 'following' && (quiet || s.sure <= .5));
  $('liveplace').textContent = `${clock(s.place)} / ${clock(s.duration)}, speed ${s.speed.toFixed(2)}${s.trim ? `, ${s.trim > 0 ? '+' : ''}${s.trim.toFixed(2)}s` : ''}`;
  $('livelevel').style.width = `${clamp(1 + Math.log10(s.listener.level + 1e-5) / 3) * 100}%`;
  $('livehud').classList.toggle('away', s.state === 'following' && now - s.moved > 3000);
  $('live').style.cursor = now - s.moved > 3000 ? 'none' : '';
}

/** Somebody who can hear the band says we're here. Believe them, and listen on from there. */
function put(place, doubt) {
  show.follower.start(place, doubt);
  if (show.voice) show.voice.used = Math.max(show.voice.used, show.voice.clock - .5);
  show.answer = null; show.sure = 0; show.away = 0; show.looking = place === null;
  if (place !== null) show.place = clamp(place, 0, show.duration - .05);
  show.state = 'following';
}
const actions = {
  start: () => { show.speed = 1; put(0, 2); }, // nobody hits the key exactly on time
  find: () => put(null),
  next: () => { const t = show.starts.find(t => t > show.place + .15); if (t !== undefined) put(t, .7); },
  back: () => { const t = show.starts.findLast(t => t < show.place - .6); put(t ?? 0, .7); },
  hold: () => { if (show.state === 'holding') put(show.place, 1.5); else if (show.state === 'following') show.state = 'holding'; },
  earlier: () => { show.trim = Math.min(1, Math.round((show.trim + .05) * 100) / 100); },
  later: () => { show.trim = Math.max(-1, Math.round((show.trim - .05) * 100) / 100); },
  leave,
};
const KEYS = { ' ': 'start', ArrowRight: 'next', ArrowLeft: 'back', ArrowUp: 'earlier', ArrowDown: 'later', h: 'hold', f: 'find', Escape: 'leave' };

function leave() {
  if (!show) return;
  const { node, stream, ears } = show;
  show = null;
  if (node.stop) { node.onended = null; node.stop(); }
  node.disconnect(); ears.port.close(); ears.disconnect();
  stream?.getTracks().forEach(t => t.stop()); // turns the microphone light off
  $('live').hidden = true;
  if (document.fullscreenElement) document.exitFullscreen();
}

function fit() {
  if (!show) return;
  const k = Math.min(1, 1920 / Math.max(innerWidth, innerHeight) / (devicePixelRatio || 1)) * (devicePixelRatio || 1);
  stage.width = Math.round(innerWidth * k / 2) * 2; stage.height = Math.round(innerHeight * k / 2) * 2;
}
addEventListener('resize', fit);
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && show?.full) leave(); if (show) show.full = !!document.fullscreenElement; });
$('live').addEventListener('pointermove', () => { if (show) show.moved = performance.now(); });
for (const b of document.querySelectorAll('#livehud [data-do]')) b.onclick = () => { if (show) actions[b.dataset.do](); b.blur(); };
addEventListener('keydown', e => { // first in line, so the studio's own keys stay out of it
  if (!show) return;
  const act = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (!act || e.ctrlKey || e.metaKey) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (!e.repeat) { show.moved = performance.now(); actions[act](); }
}, true);
export const liveNow = () => show && { heard: show.heard, voice: !!show.voice, place: show.place, state: show.state, sure: show.sure, speed: show.speed };
