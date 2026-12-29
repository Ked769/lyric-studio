// Plays a cut-up performance through live mode in real time, muted, and scores it. Numbers only.
export async function run(name, out) {
  const $ = id => document.getElementById(id), wait = ms => new Promise(r => setTimeout(r, ms));
  $('url').value = 'https://www.youtube.com/watch?v=6J-W3mn9N2w'; $('get').requestSubmit(); await wait(300);
  for (let i = 0; i < 1500 && !/Every word/.test($('status').textContent); i++) await wait(200);
  out.ready = /Every word/.test($('status').textContent); if (!out.ready) throw new Error('words not placed');
  const raw = new Int16Array(await (await fetch(`/songs/test/${name}.pcm`)).arrayBuffer()), w = new DataView(new ArrayBuffer(44 + raw.length * 2)), str = (p, t) => [...t].forEach((c, i) => w.setUint8(p + i, c.charCodeAt(0)));
  str(0, 'RIFF'); w.setUint32(4, 36 + raw.length * 2, true); str(8, 'WAVEfmt '); w.setUint32(16, 16, true); w.setUint16(20, 1, true); w.setUint16(22, 1, true); w.setUint32(24, 16000, true); w.setUint32(28, 32000, true); w.setUint16(32, 2, true); w.setUint16(34, 16, true); str(36, 'data'); w.setUint32(40, raw.length * 2, true); new Int16Array(w.buffer, 44).set(raw);
  const tb = await (await fetch(`/songs/test/${name}.truth.npy`)).arrayBuffer(), truth = new Float64Array(tb.slice(10 + new DataView(tb).getUint16(8, true)));
  const con = AudioNode.prototype.connect, st = AudioBufferSourceNode.prototype.start, of = window.fetch; let T = null; out.ms = []; out.log = [];
  AudioNode.prototype.connect = function (d, ...a) { return d instanceof AudioDestinationNode ? d : con.call(this, d, ...a); };
  AudioBufferSourceNode.prototype.start = function (...a) { if (!a.length) T = performance.now(); return st.apply(this, a); };
  window.fetch = async (u, o) => { const t = performance.now(), r = await of(u, o); if (u === '/api/hear') out.ms.push(Math.round(performance.now() - t)); return r; };
  const dt = new DataTransfer(); dt.items.add(new File([w.buffer], 'a.wav', { type: 'audio/wav' })); $('pretend').files = dt.files; $('pretend').dispatchEvent(new Event('change'));
  const { liveNow } = await import('/js/live.js');
  while (!liveNow()) await wait(5);
  dispatchEvent(new KeyboardEvent('keydown', { key: ' ', cancelable: true }));
  while ((performance.now() - T) / 1000 < truth.length * .05 - 1) { await wait(200); const t = (performance.now() - T) / 1000, l = liveNow(); if (!l) break; out.voice = l.voice; out.log.push([+t.toFixed(2), +(l.place - truth[Math.min(truth.length - 1, Math.floor(t * 20))]).toFixed(2), +(t - l.heard).toFixed(2)]); }
  dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
  AudioNode.prototype.connect = con; AudioBufferSourceNode.prototype.start = st; window.fetch = of;
  const g = out.log.filter(x => x[0] > 3), cuts = []; for (let i = 1; i < truth.length; i++) if (Math.abs(truth[i] - truth[i - 1]) > 3) cuts.push(i * .05);
  const mid = a => [...a].sort((x, y) => x - y)[a.length >> 1];
  out.result = { voice: out.voice, within05: +(g.filter(x => Math.abs(x[1]) < .5).length / g.length).toFixed(2), within2: +(g.filter(x => Math.abs(x[1]) < 2).length / g.length).toFixed(2), recover: cuts.map(c => { for (let i = 0; i < out.log.length - 8; i++) if (out.log[i][0] > c + .1 && out.log.slice(i, i + 8).every(x => Math.abs(x[1]) < .8)) return +(out.log[i][0] - c).toFixed(1); return null; }), usualGap: mid(g.map(x => x[1])), soundWaiting: mid(g.map(x => x[2])), hears: out.ms.length, hearMs: out.ms.length ? mid(out.ms) : null };
}
