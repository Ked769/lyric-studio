// Draws every mood start to finish in small, counts errors and big swings in brightness
import { readLyrics, buildTimeline } from '/js/lyrics.js'; import { createAudio } from '/js/audio.js'; import { createFilm } from '/js/film.js'; import { profileOf } from '/js/profile.js';
onmessage = ({ data: { audio, lyrics, title, tone, shuffle } }) => {
  const a = createAudio(audio), r = readLyrics(lyrics, a.duration), p = profileOf(a, r.lines, title, shuffle, tone), f = createFilm({ audio: a, timeline: JSON.parse(JSON.stringify(buildTimeline(r, a, p))), profile: p, title }), g = new OffscreenCanvas(128, 72).getContext('2d', { willReadFrequently: true }), sw = [];
  let e = null, dir = 0, errors = 0, first;
  for (let i = 0; i < a.duration * 15; i++) {
    try { f.draw(g, 128, 72, i / 15); } catch (x) { errors++; first ||= x.stack.slice(0, 200); continue; }
    const d = g.getImageData(0, 0, 128, 72).data; let v = 0; for (let k = 0; k < d.length; k += 8) v += .21 * d[k] + .72 * d[k + 1] + .07 * d[k + 2]; v /= d.length / 8 * 255;
    if (e === null) e = v; if (dir >= 0 && v < e - .1) { sw.push(i / 15); dir = -1; e = v; } else if (dir <= 0 && v > e + .1) { sw.push(i / 15); dir = 1; e = v; } else if ((dir > 0 && v > e) || (dir < 0 && v < e)) e = v;
  }
  let worst = 0, when; for (const t of sw) { const n = sw.filter(q => q >= t && q < t + 1).length / 2; if (n > worst) { worst = n; when = t; } }
  postMessage({ tone: p.tone, shuffle, errors, first, worst, when, cuts: f.items.filter(i => i.cut).map(i => i.cut.name).join(' ') });
};
