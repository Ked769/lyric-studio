// One pair of hands for render.js. Gets the recipe for the film once, then pieces of it to
// draw and encode, one at a time. It draws with the same code as the preview.
import { createAudio } from './audio.js';
import { createFilm } from './film.js';
import { Reel } from './footage.js';
import { av1Config, av1Sample } from './mp4.js';

let film, reel, canvas, ctx, encoder, job, samples = [], config, problem;

function setUp({ recipe, footage, encoder: settings, width, height, fps, from }) {
  film = createFilm({ ...recipe, audio: createAudio(recipe.audio) });
  if (footage) { reel = new Reel(footage.blob, footage.info); film.footage = { picture: () => reel.current }; }
  const av1 = settings.codec.startsWith('av01');
  canvas = new OffscreenCanvas(width, height);
  ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  encoder = new VideoEncoder({
    output(chunk, meta) {
      config ||= meta?.decoderConfig?.description;
      let data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      if (av1) { if (chunk.type === 'key') config ||= av1Config(data); data = av1Sample(data); }
      samples.push({ data, key: chunk.type === 'key' });
    },
    error: err => { problem ||= err; },
  });
  encoder.configure(settings);
  job = { width, height, fps, from };
}

async function drawPiece({ index, start, count }) {
  const { width, height, fps, from } = job;
  samples = [];
  for (let i = 0; i < count; i++) {
    if (problem) throw problem;
    const n = start + i;
    const clip = reel && film.clip(from + n / fps);
    if (clip) await reel.load(clip.time);
    film.draw(ctx, width, height, from + n / fps);
    const frame = new VideoFrame(canvas, { timestamp: Math.round(n * 1e6 / fps), duration: Math.round(1e6 / fps) });
    encoder.encode(frame, { keyFrame: i === 0 });
    frame.close();
    while (encoder.encodeQueueSize > 4 && !problem) await new Promise(r => setTimeout(r, 1)); // let the encoder catch up
    if (i % 15 === 14 || i === count - 1) postMessage({ drawn: i % 15 + 1 });
  }
  await encoder.flush();
  if (problem) throw problem;
  if (samples.length !== count) throw new Error(`The encoder dropped ${count - samples.length} frames.`);
  const picture = await createImageBitmap(canvas, { resizeWidth: width / 2, resizeHeight: height / 2 });
  postMessage({ index, samples, config, picture }, [picture, ...samples.map(s => s.data.buffer)]);
}

// Messages queue up behind each other, so the recipe is always ready before the first piece
let busy = Promise.resolve();
onmessage = ({ data }) => {
  busy = busy.then(() => data.recipe ? setUp(data) : drawPiece(data)).catch(err => postMessage({ error: err.message || String(err) }));
};
