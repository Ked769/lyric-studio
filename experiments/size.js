// How small can a render get before you'd notice? Encodes short bits of a film with one setting,
// decodes them again and compares. Quality is SSIM on brightness: 1 is identical, .98 is hard to tell apart.
import { createAudio } from '/js/audio.js'; import { createFilm } from '/js/film.js';
const W = 1920, H = 1080, FPS = 30;
const luma = (ctx, w, h) => { const d = ctx.getImageData(0, 0, w, h).data, y = new Float32Array(w * h); for (let i = 0; i < y.length; i++) y[i] = .299 * d[i * 4] + .587 * d[i * 4 + 1] + .114 * d[i * 4 + 2]; return y; };
function ssim(a, b, w, h) { let sum = 0, n = 0; for (let y = 0; y + 8 <= h; y += 8) for (let x = 0; x + 8 <= w; x += 8) { let ma = 0, mb = 0, aa = 0, bb = 0, ab = 0; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const p = a[(y + j) * w + x + i], q = b[(y + j) * w + x + i]; ma += p; mb += q; aa += p * p; bb += q * q; ab += p * q; } ma /= 64; mb /= 64; const va = aa / 64 - ma * ma, vb = bb / 64 - mb * mb, c = ab / 64 - ma * mb; sum += (2 * ma * mb + 6.5) * (2 * c + 58.5) / ((ma * ma + mb * mb + 6.5) * (va + vb + 58.5)); n++; } return sum / n; }
onmessage = async ({ data: { recipe, config, qp, spots, name, seconds = 2 } }) => {
  try {
    const film = createFilm({ ...recipe, audio: createAudio(recipe.audio) }), c = new OffscreenCanvas(W, H), g = c.getContext('2d', { alpha: false, willReadFrequently: true });
    const settings = { width: W, height: H, framerate: FPS, ...config };
    if (!(await VideoEncoder.isConfigSupported(settings)).supported) return postMessage({ name, no: true });
    let bytes = 0, spent = 0; const scores = [];
    for (const from of spots) {
      const chunks = [], keep = new Map(); let about;
      const enc = new VideoEncoder({ output: (k, m) => { about ||= m?.decoderConfig; chunks.push(k); }, error: e => postMessage({ name, no: e.message }) }); enc.configure(settings);
      for (let n = 0; n < seconds * FPS; n++) {
        film.draw(g, W, H, from + n / FPS);
        if (n % 20 === 13) keep.set(n, luma(g, W, H));
        const f = new VideoFrame(c, { timestamp: Math.round(n * 1e6 / FPS) }), s = performance.now();
        enc.encode(f, { keyFrame: n === 0, ...qp }); f.close();
        while (enc.encodeQueueSize > 2) await new Promise(r => setTimeout(r, 1));
        spent += performance.now() - s;
      }
      const s = performance.now(); await enc.flush(); spent += performance.now() - s; enc.close();
      bytes += chunks.reduce((n, k) => n + k.byteLength, 0);
      const back = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true });
      const dec = new VideoDecoder({ output: f => { const n = Math.round(f.timestamp * FPS / 1e6); if (keep.has(n)) { back.drawImage(f, 0, 0); scores.push(ssim(keep.get(n), luma(back, W, H), W, H)); } f.close(); }, error: e => postMessage({ name, no: 'decode ' + e.message }) });
      dec.configure(about); chunks.forEach(k => dec.decode(k)); await dec.flush(); dec.close();
    }
    const secs = spots.length * seconds;
    postMessage({ name, mbps: +(bytes * 8 / secs / 1e6).toFixed(2), ssim: +(scores.reduce((a, b) => a + b) / scores.length).toFixed(4), worst: +Math.min(...scores).toFixed(4), encodeMsPerFrame: +(spent / secs / FPS).toFixed(1) });
  } catch (e) { postMessage({ name, no: e.message }); }
};
