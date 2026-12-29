// Renders the film to an MP4. The video is cut into two-second pieces and a handful of workers
// (worker.js) draw and encode them side by side. A piece starts with a full picture and never
// refers to the one before, so afterwards they can just be put in a row.
import { makeMp4 } from './mp4.js';

export const SHAPES = { wide: [1920, 1080], tall: [1080, 1920], square: [1080, 1080] };

const copy = chunk => { const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data); return data; };
const bytes = config => new Uint8Array(ArrayBuffer.isView(config) ? config.buffer.slice(config.byteOffset, config.byteOffset + config.byteLength) : config);

async function encodeAudio(buffer, from, to, fail) {
  const { sampleRate: rate } = buffer, channels = 2, samples = [];
  let config;
  const encoder = new AudioEncoder({
    output(chunk, meta) { config ||= meta?.decoderConfig?.description; samples.push({ data: copy(chunk) }); },
    error: fail,
  });
  encoder.configure({ codec: 'mp4a.40.2', sampleRate: rate, numberOfChannels: channels, bitrate: 192000 });
  const sides = [0, 1].map(c => buffer.getChannelData(Math.min(c, buffer.numberOfChannels - 1)));
  const start = Math.round(from * rate), end = Math.min(buffer.length, Math.round(to * rate)), STEP = 1024 * 32;
  for (let at = start; at < end; at += STEP) {
    const n = Math.min(STEP, end - at), data = new Float32Array(n * channels);
    sides.forEach((s, c) => data.set(s.subarray(at, at + n), c * n));
    const block = new AudioData({ format: 'f32-planar', sampleRate: rate, numberOfFrames: n, numberOfChannels: channels, timestamp: Math.round((at - start) / rate * 1e6), data });
    encoder.encode(block);
    block.close();
  }
  await encoder.flush();
  encoder.close();
  return { kind: 'audio', samples, ticks: 1024, scale: rate, rate, channels, config: bytes(config) };
}

// Half the cores, six at most. Any more and they just wait for each other (I timed it),
// and you may want to use your computer in the meantime.
const crew = () => Math.min(6, Math.max(1, Math.floor((navigator.hardwareConcurrency || 4) / 2)));

/** Resolves to a video Blob. onProgress(0..1, picture or null). Pass an AbortSignal to be able to stop. */
export async function renderVideo({ film, buffer, shape = 'wide', fps = 30, from = 0, to = buffer.duration, onProgress = () => {}, signal, workers = crew() }) {
  if (!('VideoEncoder' in window)) throw new Error('This browser can\'t encode video. Use Chrome or Edge.');
  signal?.throwIfAborted();
  const [width, height] = SHAPES[shape];
  // The cell backgrounds are all hard edges, which is the worst case for video. Hence the big bitrate.
  const settings = { codec: 'avc1.64002a', width, height, framerate: fps, bitrate: fps > 30 ? 16e6 : 10e6, avc: { format: 'avc' } };
  // Backwards but true: keeping both the canvas and the encoder off the graphics card is
  // more than twice as fast, because every frame would have to be copied back from it.
  const software = { ...settings, hardwareAcceleration: 'prefer-software' };
  const encoder = (await VideoEncoder.isConfigSupported(software)).supported ? software : settings;

  const frames = Math.floor((to - from) * fps), size = fps * 2, pieces = new Array(Math.ceil(frames / size));
  const team = [];
  let next = 0, finished = 0, drawn = 0, config, stopWaiting;

  try {
    const video = new Promise((resolve, reject) => {
      stopWaiting = () => reject(signal.reason);
      signal?.addEventListener('abort', stopWaiting, { once: true });
      const hire = () => {
        const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
        team.push(worker);
        const more = () => {
          if (next >= pieces.length) return;
          const index = next++;
          worker.postMessage({ index, start: index * size, count: Math.min(size, frames - index * size) });
        };
        worker.onerror = e => reject(new Error(e.message || 'A render worker could not start.'));
        worker.onmessage = ({ data }) => {
          if (data.error) return reject(new Error(data.error));
          if (data.drawn) { drawn += data.drawn; return onProgress(drawn / frames, null); }
          // All pieces share one description of the video, so they have to agree on it
          const mine = bytes(data.config);
          config ||= mine;
          if (mine.length !== config.length || mine.some((b, i) => b !== config[i])) return reject(new Error('The render workers disagreed about the video format.'));
          pieces[data.index] = data.samples;
          onProgress(drawn / frames, data.picture);
          data.picture.close();
          if (++finished === pieces.length) resolve(); else more();
        };
        worker.postMessage({ recipe: film.recipe, encoder, width, height, fps, from });
        more();
      };
      for (let i = Math.min(workers, pieces.length); i > 0; i--) hire();
    });
    const sound = new Promise((resolve, reject) => encodeAudio(buffer, from, to, reject).then(resolve, reject));
    const [audio] = await Promise.all([sound, video]);
    onProgress(1, null);
    return makeMp4([{ kind: 'video', samples: pieces.flat(), ticks: 100, scale: fps * 100, width, height, config }, audio]);
  } finally {
    signal?.removeEventListener('abort', stopWaiting);
    team.forEach(w => w.terminate());
  }
}
