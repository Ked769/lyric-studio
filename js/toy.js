import { tokenize } from './words.js';
import { createCanvas } from './canvas.js';
import { createSound } from './sound.js';
import { createRecorder, encode, decode } from './share.js';

const $ = id => document.getElementById(id);
const input = $('input'), mirror = $('mirror');
const canvas = createCanvas($('canvas')), sound = createSound(), recorder = createRecorder();
let text = '', active = null, tokens = [], replay = null, lastPoint = null;

// ---------- text ----------
function render() {
  tokens = tokenize(text);
  const caret = document.createElement('span');
  caret.className = 'caret';
  const caretAt = replay ? replay.caret
    : document.activeElement === input && input.selectionStart === input.selectionEnd ? input.selectionStart : -1;
  const out = [];
  let at = 0;
  for (const t of tokens) {
    const el = document.createElement('span');
    if (t.key) {
      el.className = 'word' + (t.key === active ? ' on' : '');
      el.dataset.key = t.key;
      el.style.setProperty('--c', t.color);
    }
    const cut = caretAt - at;
    if (cut >= 0 && cut < t.text.length) el.append(t.text.slice(0, cut), caret, t.text.slice(cut));
    else el.append(t.text);
    at += t.text.length;
    out.push(el);
  }
  if (caretAt === at) out.push(caret);
  if (!text) {
    const p = document.createElement('span');
    p.className = 'placeholder';
    p.textContent = 'Write about rain, fire or a garden.';
    out.push(p);
  }
  out.push('\u200b'); // keeps a trailing empty line tall
  mirror.replaceChildren(...out);
  for (const id of ['clear', 'save', 'link']) $(id).hidden = !text;
}

function setText(next) {
  text = next;
  if (input.value !== next) input.value = next;
  render();
  if (active && !tokens.some(t => t.key === active)) activate(null);
}

function activate(key) {
  const token = tokens.find(t => t.key === key) || null;
  active = token && token.key;
  render();
  const box = active && mirror.querySelector('.word.on').getBoundingClientRect();
  canvas.show(token, box ? box.x + box.width / 2 : undefined, box ? box.y + box.height / 2 : undefined);
  sound.scene(token ? token.scene : 'idle');
}
function toggle(key) {
  activate(key === active ? null : key);
  recorder.word(active);
}

input.addEventListener('input', () => {
  recorder.text(text, input.value);
  sound.key();
  setText(input.value);
});
document.addEventListener('selectionchange', () => { if (!replay) render(); });
input.addEventListener('focus', render);
input.addEventListener('blur', render);
input.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return;
  e.preventDefault();
  let at = 0;
  for (const t of tokens) {
    const end = at + t.text.length;
    if (t.key && input.selectionStart >= at && input.selectionStart <= end) return toggle(t.key);
    at = end;
  }
});

// The textarea lies over the drawn words, so work out which word is under the pointer.
const wordAt = (x, y) => [...mirror.querySelectorAll('.word')].find(el =>
  [...el.getClientRects()].some(b => x >= b.left && x <= b.right && y >= b.top && y <= b.bottom));
let caretBefore = 0;
input.addEventListener('mousedown', () => { caretBefore = input.selectionStart; });
input.addEventListener('click', e => {
  const el = input.selectionStart === input.selectionEnd && wordAt(e.clientX, e.clientY);
  if (!el) return;
  const { key } = el.dataset;
  input.setSelectionRange(caretBefore, caretBefore); // painting a word shouldn't move the cursor
  toggle(key);
});
input.addEventListener('pointermove', e => {
  const el = wordAt(e.clientX, e.clientY);
  for (const w of mirror.querySelectorAll('.word')) w.classList.toggle('hover', w === el);
  input.classList.toggle('over-word', !!el);
});
input.addEventListener('pointerleave', () => mirror.querySelector('.hover')?.classList.remove('hover'));

// ---------- pointer trail ----------
let lastSample = 0;
addEventListener('pointermove', e => {
  if (replay) return;
  const p = [e.clientX, e.clientY];
  if (lastPoint) canvas.trail(...lastPoint, ...p);
  lastPoint = p;
  if (text && e.timeStamp - lastSample > 80) {
    lastSample = e.timeStamp;
    recorder.move(p[0] / innerWidth, p[1] / innerHeight);
  }
});
document.documentElement.addEventListener('pointerleave', () => { lastPoint = null; });

// ---------- replay ----------
function applyEvent([, kind, a, b, c]) {
  if (kind === 't') {
    replay.caret = a + c.length;
    setText(text.slice(0, a) + c + text.slice(a + b));
    sound.key();
  } else if (kind === 'w') activate(a || null);
  else {
    const p = [a / 1000 * innerWidth, b / 1000 * innerHeight];
    if (lastPoint && !replay.skipping) canvas.trail(...lastPoint, ...p);
    lastPoint = p;
  }
}
async function play(events) {
  const run = replay = { caret: 0, skipping: false, events, next: 0 };
  while (replay === run && run.next < events.length) {
    await new Promise(r => setTimeout(r, Math.max(0, Math.min(events[run.next][0], 1200))));
    if (replay === run) applyEvent(events[run.next++]);
  }
  if (replay === run) finishReplay();
}
function finishReplay() {
  if (!replay) return;
  replay.skipping = true;
  while (replay.next < replay.events.length) applyEvent(replay.events[replay.next++]);
  recorder.load(replay.events);
  replay = null; lastPoint = null;
  input.focus();
  input.setSelectionRange(text.length, text.length);
  render();
}
// Any touch or key hands the page over to the visitor.
addEventListener('pointerdown', finishReplay, true);
addEventListener('keydown', finishReplay, true);

async function openLink() {
  const code = location.hash.match(/^#play=(.+)$/)?.[1];
  if (!code) return false;
  try {
    const events = await decode(code);
    replay = null; text = '';
    activate(null);
    play(events);
    return true;
  } catch { return false; } // a broken link just opens an empty page
}
addEventListener('hashchange', openLink);

// ---------- controls ----------
$('clear').onclick = () => {
  setText(''); recorder.reset();
  history.replaceState(null, '', location.pathname + location.search);
  input.focus();
};
$('sound').onclick = e => e.currentTarget.setAttribute('aria-pressed', sound.toggle());
$('about-open').onclick = () => $('about').showModal();
$('about').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });

let linkTimer;
$('link').onclick = async () => {
  const url = `${location.origin}${location.pathname}#play=${await encode(recorder.events)}`;
  try { await navigator.clipboard.writeText(url); $('link').textContent = 'copied'; }
  catch { history.replaceState(null, '', url); $('link').textContent = 'link in address bar'; }
  clearTimeout(linkTimer);
  linkTimer = setTimeout(() => { $('link').textContent = 'copy link'; }, 1800);
};

/** The canvas, the sheet and the words, as one picture. */
function picture() {
  const src = $('canvas'), out = document.createElement('canvas'), ctx = out.getContext('2d');
  out.width = src.width; out.height = src.height;
  ctx.drawImage(src, 0, 0);
  ctx.scale(src.width / innerWidth, src.height / innerHeight);
  const s = $('sheet').getBoundingClientRect(), view = $('scroll').getBoundingClientRect();
  ctx.fillStyle = '#0a0a0a';
  ctx.fillRect(s.x, s.y, s.width, s.height);
  ctx.beginPath(); ctx.rect(view.x, view.y, view.width, view.height); ctx.clip();
  ctx.font = getComputedStyle(mirror).font; ctx.textBaseline = 'middle';
  const range = document.createRange(), walk = document.createTreeWalker(mirror, NodeFilter.SHOW_TEXT);
  for (let node; (node = walk.nextNode());) {
    const word = node.parentElement.closest('.word'), on = word?.classList.contains('on');
    const color = word ? word.style.getPropertyValue('--c') : '#e8e6e0';
    let i = 0;
    for (const ch of node.data) {
      range.setStart(node, i); range.setEnd(node, i += ch.length);
      const b = range.getBoundingClientRect();
      if (!b.width) continue;
      if (word) {
        ctx.globalAlpha = on ? 1 : .2; ctx.fillStyle = color;
        ctx.fillRect(b.x, b.y, b.width + .5, b.height); ctx.globalAlpha = 1;
      }
      ctx.fillStyle = on ? '#0a0a0a' : color;
      ctx.fillText(ch, b.x, b.y + b.height / 2);
    }
  }
  return out;
}
$('save').onclick = () => picture().toBlob(blob => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'word-canvas.png';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

render();
if (!await openLink()) input.focus();
