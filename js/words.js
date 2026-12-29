// The dictionary: scene -> { word: colour }. Add words here.
// Scene names must exist in scenes.js.
const GROUPS = {
  rain:   { rain: '#7fa8f5', drizzle: '#9dbcf2', shower: '#7fa8f5', tear: '#a5c4f7', cry: '#a5c4f7', monsoon: '#5f8fe8' },
  storm:  { storm: '#a99cf0', thunder: '#b8a4ff', lightning: '#f3ec9a', electric: '#8df0ea', rage: '#f0564a' },
  drip:   { blood: '#e7404f', bleed: '#e7404f', wound: '#c93a55', honey: '#f0b23e', melt: '#f5a27a', paint: '#d873e0' },
  sheen:  { shine: '#f08aa8', silk: '#e6b8d8', gold: '#f2c14e', silver: '#c9d2dc', glass: '#a8e0e0', mirror: '#c4d4ea', light: '#fbeeb8', dream: '#c3a6f5' },
  waves:  { ocean: '#2fa3c7', sea: '#2fa3c7', wave: '#3fb6d3', water: '#4aa8e0', river: '#4fb7b0', lake: '#5a9fd0', swim: '#4cc4d8', blue: '#4f7ff0' },
  flame:  { fire: '#f2541d', flame: '#f2701d', burn: '#f04a1d', ember: '#e0502a', hot: '#f56a2c', candle: '#f7b04a', red: '#ec3b3b' },
  snow:   { snow: '#e8f0fa', winter: '#c8dcf2', cold: '#a8d0f0', ice: '#b0e4f2', frost: '#c6ebf5', ash: '#a8a49c' },
  stars:  { star: '#f7ecc0', night: '#8c9cf0', sky: '#8cc4f5', space: '#a08cf0', galaxy: '#c48cf0', moon: '#e6e4d2', magic: '#e89cf0' },
  wind:   { wind: '#b8d8cc', breeze: '#b4e0c8', fly: '#a8ccec', bird: '#e8c890', breath: '#d2e0dc', run: '#f0a070' },
  bloom:  { flower: '#f584b4', bloom: '#f584b4', rose: '#f0587c', spring: '#a6dc6c', garden: '#7cc860', forest: '#4aa85c', tree: '#5cb460', leaf: '#84c850', grass: '#78c848', green: '#58c070' },
  pulse:  { heart: '#f2486a', love: '#f56a94', kiss: '#f57a9c', beat: '#f25a5a', music: '#b07cf5', dance: '#f07ce0', sing: '#f0a04c', alive: '#7ce08c' },
  sun:    { sun: '#f9c846', sunset: '#f5803c', sunrise: '#f9a870', summer: '#f8c23c', morning: '#f8cf90', warm: '#f2a058', day: '#f7dd8c', yellow: '#f7d83c' },
  fog:    { fog: '#a8b0b4', mist: '#b4c0c4', cloud: '#c4ccd8', smoke: '#8c8a88', ghost: '#d0d8d4', sleep: '#8c90c0', silence: '#7c8088' },
};

const DICT = new Map();
for (const [scene, words] of Object.entries(GROUPS))
  for (const [word, color] of Object.entries(words)) DICT.set(word, { scene, color });
const IRREGULAR = { leaves: 'leaf', bled: 'bleed', bleeding: 'bleed', shone: 'shine', flew: 'fly', flies: 'fly', cries: 'cry', cried: 'cry', ran: 'run', slept: 'sleep', sang: 'sing', sung: 'sing', burnt: 'burn', frozen: 'ice', icy: 'ice', galaxies: 'galaxy', skies: 'sky' };

/** Look a word up in a Map, seeing through simple endings (raining, waves, sunny). */
export function stemmed(map, raw) {
  const w = raw.toLowerCase();
  if (map.has(w)) return map.get(w);
  if (Object.hasOwn(IRREGULAR, w)) return map.get(IRREGULAR[w]);
  const m = w.match(/^(.{2,}?)(ing|in|ed|er|es|s|y|ly)$/);
  if (!m) return null;
  const stem = m[1];
  const undoubled = /(.)\1$/.test(stem) ? stem.slice(0, -1) : stem;
  for (const s of [stem, stem + 'e', undoubled]) if (s.length > 2 && map.has(s)) return map.get(s);
  return null;
}
/** The picture that goes with a word, if there is one. */
export const lookup = raw => stemmed(DICT, raw) || null;

/** Split text into plain and known-word tokens. Keys ("rain#0") survive edits elsewhere. */
export function tokenize(text) {
  const seen = new Map();
  return (text.match(/\p{L}+|[^\p{L}]+/gu) || []).map(t => {
    const hit = lookup(t);
    if (!hit) return { text: t };
    const w = t.toLowerCase(), n = seen.get(w) || 0;
    seen.set(w, n + 1);
    return { text: t, key: `${w}#${n}`, ...hit };
  });
}
