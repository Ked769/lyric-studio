// The studio without server.py, for the version on github.io. Everything happens in the visitor's
// browser, so there are no links, no aligner and no Claude. What server.py does for lyrics is
// simple enough to do here as well.
export const alone = !['localhost', '127.0.0.1'].includes(location.hostname) || new URLSearchParams(location.search).has('alone');
const HOME = 'https://lrclib.net/api';

async function lrclib(path, params) {
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
  try { const res = await fetch(`${HOME}/${path}?${query}`); return res.ok ? await res.json() : null; } catch { return null; }
}
const loose = s => (s || '').replace(/[([].*?[)\]]/g, '').toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '').replace(/(.)\1+/gu, '$1');

/** Same answer as /api/lyrics: { lyrics, source, versions }. */
export async function findLyrics({ title, artist, duration }) {
  const off = h => duration ? Math.abs((h.duration || 0) - duration) : 0;
  const hits = (artist && await lrclib('search', { track_name: title, artist_name: artist })) || [];
  if (!hits.length) hits.push(...(await lrclib('search', { q: `${artist} ${title}`.trim() }) || []).filter(h => loose(h.trackName) === loose(title) && (off(h) < 15 || (artist && loose(h.artistName).includes(loose(artist))))));
  const seen = new Set(), versions = [];
  for (const h of hits.sort((a, b) => off(a) - off(b))) {
    const timed = h.syncedLyrics && off(h) < 30, lyrics = timed ? h.syncedLyrics : h.plainLyrics || '', key = lyrics.replace(/[^\p{L}]/gu, '').slice(0, 160).toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    versions.push({ lyrics, source: timed ? 'LRCLIB, timed' : 'LRCLIB, not timed', script: /\p{Script=Latin}/u.test(key[0]) ? 'English letters' : 'other letters' });
  }
  versions.sort((a, b) => /not/.test(a.source) - /not/.test(b.source));
  return { lyrics: '', source: '', ...versions[0], versions: versions.slice(0, 6) };
}
