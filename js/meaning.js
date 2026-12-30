// What words do when they show up. "Fall" falls over, "shake" shakes, "fire" throws sparks.
//
// THEMES ties words to an act, to the lettering that suits them, and to a mood for the song.
// ACTS says how the act moves. Everything's measured in letter heights, so size doesn't matter:
//   word(ctx, m)            moves the whole word. 0,0 is its middle
//   letter(ctx, m, i, n)    moves one letter
//   extra(ctx, m)           draws something on top, sparks and so on
//   size                    how much bigger or smaller the word gets set
//   room                    extra width to keep free, for acts that spread out
// m = { age, t, beat, wide, seed, look }. Words need a moment to be read, so big moves wait a bit.
import { MOTIFS } from './motifs.js';
import { stemmed } from './words.js';
import { clamp, easeOut, fract, hash, spring, TAU } from './paint.js';

const after = (m, wait, length) => clamp((m.age - wait) / length);
const bounce = x => x < .36 ? 7.6 * x * x : x < .73 ? 7.6 * (x - .545) ** 2 + .75 : 7.6 * (x - .87) ** 2 + .87;

/** A steady stream of little shapes around the word. path(u, i) gives [x, y, size, turn]. */
function stream(ctx, m, { motif, count, life, colors, path }) {
  for (let i = 0; i < count; i++) {
    const u = m.age / life - hash(i, m.seed % 999) * .9;
    if (u < 0) continue;
    const [x, y, size, turn = 0] = path(fract(u), i, Math.floor(u));
    if (size <= 0) continue;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(turn); ctx.scale(size, size);
    ctx.fillStyle = m.look[colors[i % colors.length]];
    MOTIFS[motif](ctx);
    ctx.restore();
  }
}
const along = (m, i, n = 0) => (hash(i + n * 17, m.seed % 997 + 3) - .5) * m.wide;

export const ACTS = {
  fall: { letter(ctx, m, i) { const k = bounce(after(m, .22 + hash(i, m.seed) * .3, .55)); ctx.translate(0, k * .34); ctx.rotate(k * (hash(m.seed, i) - .5) * 1.1); } },
  drop: { word(ctx, m) { ctx.translate(0, -2.2 * (1 - bounce(clamp(m.age / .34)))); } },
  rise: { letter(ctx, m, i) { const k = easeOut(after(m, .1 + i * .05, 1.2)); ctx.translate(0, .28 - k * .62); } },
  float: { letter(ctx, m, i) { ctx.translate(Math.sin(m.t * 1.3 + i) * .05, Math.sin(m.t * 1.9 + i * .7) * .13); ctx.rotate(Math.sin(m.t * 1.1 + i * 1.3) * .09); } },
  fly: { word(ctx, m) { const k = after(m, .15, 1.6); ctx.translate(k * .3, -k * .45); ctx.rotate(-.06 * k); }, letter(ctx, m, i) { ctx.translate(0, Math.sin(m.t * 9 + i * .9) * .07); },
    extra: (ctx, m) => stream(ctx, m, { motif: 'chevron', count: 5, life: 1.6, colors: ['fg'], path: (u, i) => [along(m, i) + u * 1.5, -.5 - u * 1.3 - hash(i, 2) * .4, .13 * Math.sin(u * 3.1), -1.57 + Math.sin(u * 30) * .5] }) },
  shake: { letter(ctx, m, i) { const f = Math.floor(m.t * 24); ctx.translate((hash(i, f) - .5) * .13, (hash(f, i) - .5) * .13); ctx.rotate((hash(i + 9, f) - .5) * .14); } },
  spin: { word(ctx, m) { ctx.rotate(easeOut(after(m, .12, .8)) * TAU); } },
  roll: { letter(ctx, m, i) { ctx.rotate(easeOut(after(m, .1 + i * .06, .6)) * TAU); } },
  jump: { letter(ctx, m, i) { ctx.translate(0, -Math.abs(Math.sin(m.age * 6.5 - i * .35)) * .3 * clamp(m.age * 5 - i * .2)); } },
  grow: { size: 1.15, room: 1.2, word(ctx, m) { const k = 1 + .2 * easeOut(after(m, .05, 1.4)); ctx.scale(k, k); } },
  shrink: { size: .85, word(ctx, m) { const k = 1.2 - .62 * easeOut(after(m, .15, 1.2)); ctx.scale(k, k); } },
  stretch: { room: 1.32, word(ctx, m) { const k = easeOut(after(m, .1, 1.8)); ctx.scale(1 + .3 * k, 1 - .12 * k); } },
  fade: { word(ctx, m) { ctx.globalAlpha *= 1 - .8 * after(m, .35, 1.5); }, letter(ctx, m, i) { const k = after(m, .35, 2); ctx.translate((hash(i, m.seed) - .5) * k * .5, -k * .3 * hash(m.seed, i)); } },
  vanish: { letter(ctx, m, i) { ctx.globalAlpha *= 1 - .88 * after(m, .4 + hash(i, m.seed) * .8, .15); } },
  blink: { word(ctx, m) { if (m.age > .2 && hash(Math.floor(m.t * 9) & 1023, m.seed % 99) > .78) ctx.globalAlpha *= .45; } },
  run: { word(ctx, m) { const k = 1 - easeOut(clamp(m.age / .3)); ctx.translate(-k * 3.5, 0); ctx.transform(1, 0, -.22 - k * .5, 1, 0, 0); },
    extra(ctx, m) { ctx.strokeStyle = m.look.a; ctx.lineCap = 'round'; for (let i = 0; i < 7; i++) { const u = fract(m.t * 2.2 + hash(i, 4)), y = (i / 6 - .5) * .9; ctx.lineWidth = .035; ctx.globalAlpha = Math.sin(u * 3.1) * .8; ctx.beginPath(); ctx.moveTo(-m.wide / 2 - .15 - u * 1.2, y); ctx.lineTo(-m.wide / 2 - .15 - u * 1.2 - .45, y); ctx.stroke(); } } },
  walk: { letter(ctx, m, i) { ctx.translate(0, i % 2 === Math.floor(m.t * 3.5) % 2 ? -.1 : .04); ctx.rotate(i % 2 === Math.floor(m.t * 3.5) % 2 ? -.07 : .05); } },
  wave: { letter(ctx, m, i) { ctx.translate(0, Math.sin(m.t * 4.5 - i * .75) * .2); ctx.rotate(Math.cos(m.t * 4.5 - i * .75) * .12); } },
  crack: { letter(ctx, m, i, n) { const k = easeOut(after(m, .25, .18)), side = i < n / 2 ? -1 : 1; ctx.translate(side * k * .16, side * k * .1); ctx.rotate(side * k * .13); },
    extra(ctx, m) { const k = after(m, .22, .12); if (!k) return; ctx.strokeStyle = m.look.a; ctx.lineWidth = .05; ctx.lineJoin = 'miter'; ctx.beginPath(); for (let i = 0; i <= 7 * k; i++) ctx.lineTo((i % 2 ? .09 : -.09) + (hash(i, m.seed) - .5) * .1, -.75 + i * .215); ctx.stroke(); } },
  melt: { letter(ctx, m, i) { const k = after(m, .2, 2.4) * (.35 + hash(i, m.seed) * .8); ctx.translate(0, k * .34); ctx.scale(1 - k * .1, 1 + k * .7); } },
  burst: { size: 1.1, room: 1.25, letter(ctx, m, i, n) { const k = easeOut(after(m, .16, .4)); ctx.translate((i - (n - 1) / 2) * k * .17, (hash(i, m.seed) - .5) * k * .7); ctx.rotate((hash(m.seed, i) - .5) * k * 1.1); },
    extra(ctx, m) { const k = after(m, .12, .5); if (!k || k >= 1) return; ctx.strokeStyle = m.look.b; ctx.lineCap = 'round'; ctx.lineWidth = .07 * (1 - k); ctx.beginPath(); for (let i = 0; i < 22; i++) { const a = i / 22 * TAU, r = .5 + easeOut(k) * (1.3 + hash(i, 5)); ctx.moveTo(Math.cos(a) * r * (m.wide / 2 + .3), Math.sin(a) * r); ctx.lineTo(Math.cos(a) * (r + .3) * (m.wide / 2 + .3), Math.sin(a) * (r + .3)); } ctx.stroke(); } },
  beat: { word(ctx, m) { const u = m.t * 1.25 % 1, k = 1 + .15 * Math.exp(-u * 9) + .1 * (u > .26 ? Math.exp(-(u - .26) * 9) : 0) + m.beat * .06; ctx.scale(k, k); } },
  swing: { word(ctx, m) { const w = Math.sin(m.age * 4.2) * .24 * Math.exp(-m.age * .5); ctx.translate(0, -.9); ctx.rotate(w); ctx.translate(0, .9); } },
  drizzle: { extra: (ctx, m) => stream(ctx, m, { motif: 'drop', count: 16, life: .9, colors: ['c', 'fg'], path: (u, i, n) => [along(m, i, n), .35 + u * u * 1.9, .15 * (1 - u * .4) * clamp(u * 9)] }) },
  weep: { letter(ctx, m, i) { ctx.translate(0, after(m, .2, 1.6) * .08 * (i % 3)); }, extra: (ctx, m) => stream(ctx, m, { motif: 'drop', count: 4, life: 1.7, colors: ['c'], path: (u, i) => [along(m, i), .4 + u * u * 1.5, .2 * Math.sin(u * 3.1)] }) },
  burn: { letter(ctx, m, i) { ctx.translate(0, Math.sin(m.t * 17 + i * 2) * .025); ctx.scale(1, 1 + .07 * Math.sin(m.t * 13 + i * 3)); },
    extra: (ctx, m) => stream(ctx, m, { motif: 'dot', count: 26, life: 1.1, colors: ['b', 'a', 'fg'], path: (u, i, n) => [along(m, i, n) + Math.sin(u * 9 + i) * .12, .3 - u * 1.8, .1 * (1 - u) * clamp(u * 9)] }) },
  freeze: { word(ctx, m) { if (m.age > .15) ctx.translate((hash(Math.floor(m.t * 30), 3) - .5) * .035, 0); }, extra: (ctx, m) => stream(ctx, m, { motif: 'snow', count: 13, life: 2.4, colors: ['fg', 'c'], path: (u, i, n) => [along(m, i, n) + Math.sin(u * 5 + i) * .2, -.9 + u * 1.9, .17 * Math.sin(u * 3.1), u * 4] }) },
  sparkle: { extra: (ctx, m) => stream(ctx, m, { motif: 'spark', count: 13, life: .95, colors: ['fg', 'b'], path: (u, i, n) => [along(m, i, n) * 1.1, (hash(i, n + 40) - .5) * 1.5, .42 * Math.sin(u * 3.14), u] }) },
  love: { word(ctx, m) { ACTS.beat.word(ctx, m); }, extra: (ctx, m) => stream(ctx, m, { motif: 'heart', count: 9, life: 1.8, colors: ['a', 'fg', 'b'], path: (u, i, n) => [along(m, i, n) + Math.sin(u * 6 + i) * .15, .1 - u * 1.6, .28 * Math.sin(u * 3.1), Math.sin(u * 7 + i) * .3] }) },
  bloom: { letter(ctx, m, i) { ctx.rotate((1 - spring(after(m, i * .04, .5))) * -.9); }, extra: (ctx, m) => stream(ctx, m, { motif: 'petal', count: 10, life: 2.6, colors: ['a', 'b', 'fg'], path: (u, i, n) => [along(m, i, n) + u * .8, -.8 + u * 2, .16 * Math.sin(u * 3.1), u * 6 + i] }) },
  sing: { letter(ctx, m, i) { ctx.translate(0, -Math.abs(Math.sin(m.t * 5 + i)) * .1); }, extra: (ctx, m) => stream(ctx, m, { motif: 'note', count: 7, life: 1.7, colors: ['fg', 'a', 'b'], path: (u, i, n) => [along(m, i, n) + Math.sin(u * 5 + i) * .25, -.35 - u * 1.2, .34 * Math.sin(u * 3.1), Math.sin(u * 6) * .3] }) },
  strike: { size: 1.1, word(ctx, m) { if (m.age > .1) ctx.translate((hash(Math.floor(m.t * 25), 1) - .5) * .1 * m.beat, 0); }, extra(ctx, m) { const u = fract(m.age * 1.3), n = Math.floor(m.age * 1.3); if (u > .25) return; ctx.globalAlpha = 1 - u * 3.5; ctx.fillStyle = m.look.b; ctx.translate(along(m, n, 3) * .7, -.2); ctx.scale(1.2, 2.1); MOTIFS.bolt(ctx); } },
  glitch: { letter(ctx, m, i) { const f = Math.floor(m.t * 14); if (hash(f, i + m.seed % 50) > .72) { ctx.translate((hash(f, 7) - .5) * .5, 0); ctx.scale(1 + hash(i, f) * .5, .75); } } },
  whisper: { size: .62, word(ctx, m) { ctx.globalAlpha *= .82; ctx.translate(m.age * .05, 0); } },
  shout: { size: 1.3, word(ctx, m) { const k = 1 + .55 * Math.exp(-m.age * 9); ctx.scale(k, k); ctx.rotate((hash(Math.floor(m.t * 22), m.seed % 77) - .5) * .05); } },
  flip: { word(ctx, m) { ctx.scale(Math.cos(easeOut(after(m, .15, .7)) * TAU), 1); } },
  mirror: { word(ctx, m) { const k = easeOut(after(m, .3, .5)); ctx.scale(1, 1 - 1.99 * (k > .5 ? 1 - k : k)); } },
  sink: { letter(ctx, m, i) { const k = easeOut(after(m, .15 + i * .03, 2)); ctx.translate(0, k * .5); ctx.rotate(Math.sin(m.t * 2 + i) * .14 * k); }, extra: (ctx, m) => stream(ctx, m, { motif: 'ring', count: 9, life: 1.9, colors: ['c', 'fg'], path: (u, i, n) => [along(m, i, n) + Math.sin(u * 9 + i) * .08, .5 - u * 1.7, .17 * Math.sin(u * 3.1)] }) },
  climb: { letter(ctx, m, i, n) { ctx.translate(0, ((n - 1) / 2 - i) * .13 * easeOut(after(m, .1, .7))); } },
  dive: { letter(ctx, m, i, n) { ctx.translate(0, (i - (n - 1) / 2) * .14 * easeOut(after(m, .1, .6))); } },
  dance: { letter(ctx, m, i) { const s = i % 2 ? 1 : -1; ctx.rotate(s * Math.sin(m.t * 6.3) * .2); ctx.translate(0, -m.beat * .16 * (i % 2 ? 1 : .4)); } },
  zoom: { size: 1.1, word(ctx, m) { const k = .25 + .75 * spring(clamp(m.age / .25)) + m.age * .06; ctx.scale(k, k); } },
  open: { room: 1.25, letter(ctx, m, i, n) { ctx.translate((i - (n - 1) / 2) * .16 * easeOut(after(m, .12, 1)), 0); } },
  squeeze: { word(ctx, m) { const k = easeOut(after(m, .15, .7)); ctx.scale(1 - .24 * k, 1 + .13 * k); } },
  drift: { word(ctx, m) { ctx.translate(after(m, .15, 3) * .8, 0); }, letter(ctx, m, i) { const k = after(m, .2, 2.5); ctx.translate(k * i * .04, Math.sin(m.t * 1.6 + i) * .05); } },
  orbit: { extra(ctx, m) { for (let i = 0; i < 3; i++) { const a = m.t * (1.5 - i * .3) + i * 2.1; ctx.fillStyle = m.look[['b', 'a', 'c'][i]]; ctx.globalAlpha = Math.sin(a) > 0 ? 1 : .45; ctx.beginPath(); ctx.arc(Math.cos(a) * (m.wide / 2 + .35 + i * .15), Math.sin(a) * (.65 + i * .1), .1 - i * .018, 0, TAU); ctx.fill(); } } },
  tremble: { letter(ctx, m, i) { ctx.translate(Math.sin(m.t * 40 + i * 5) * .02, Math.cos(m.t * 37 + i * 3) * .02); } },
  stop: { size: 1.1, word(ctx, m) { const k = Math.exp(-m.age * 15); ctx.translate(-k * 2.5, 0); ctx.transform(1, 0, m.age < .32 ? Math.sin(m.age * 20) * .25 : 0, 1, 0, 0); } },
  tick: { letter(ctx, m, i) { ctx.rotate((Math.floor(m.t * 4 + i) % 2 ? 1 : -1) * .07); } },
  blow: { letter(ctx, m, i) { const k = after(m, .3 + i * .03, 1.4); ctx.translate(k * k * .7, -Math.sin(k * 3) * .16); ctx.rotate(k * .4 * (hash(i, m.seed) - .3)); } },
};

// words | act | lettering that fits | moods it adds to the song
const THEMES = [
  ['fall fell trip stumble collapse tumble crumble autumn', 'fall', 'longfall planks', 'sad'],
  ['drop bomb land hit slam crash', 'drop', 'bulldozer slab planks', 'heavy'],
  ['rise up high higher lift raise above rocket', 'rise', 'highwaist tower', 'space'],
  ['heaven angel cloud balloon weightless air feather soft gentle', 'float', 'feather halo marshmallow', 'soft calm'],
  ['fly wing bird plane butterfly soar', 'fly', 'feather ribbon', 'soft'],
  ['shake quake tremor rumble nervous earthquake crazy mad insane', 'shake', 'frantic scrawl', 'wild'],
  ['fear afraid scared scare anxious worry nightmare', 'tremble', 'shiver carved', 'dark'],
  ['spin circle around carousel dizzy whirl twist twirl turn', 'spin', 'vinyl spring ripple', 'party'],
  ['roll wheel stone rock tire ball', 'roll', 'bubblegum racetrack', 'party'],
  ['jump hop bounce happy joy fun laugh haha smile yay', 'jump', 'kid spring noodle', 'sweet party'],
  ['big huge giant grow more everything whole enormous large power strong king', 'grow', 'bulldozer fatbrush broadside', 'heavy'],
  ['small little tiny less shrink nothing alone lonely only lost', 'shrink', 'hairline skinny opera', 'sad calm'],
  ['long slow forever always wait far distance endless eternity miles', 'stretch', 'stretched hairline', 'calm sad'],
  ['fade gone ghost forget forgot disappear leave left goodbye bye memory remember', 'fade', 'pencil halo longfall', 'sad'],
  ['hide secret invisible vanish shadow silent quiet hush silence', 'vanish', 'hollow outline', 'dark calm'],
  ['light neon flash electric city lamp flicker', 'blink', 'neon bulbs fairylights', 'party space'],
  ['run ran fast race chase escape speed hurry quick drive car road highway', 'run', 'motorway italic', 'heat party'],
  ['walk step feet street march shoe boot', 'walk', 'ladder western', 'retro'],
  ['wave ocean sea water river swim surf tide beach boat sail lake', 'wave', 'seaweed aquarium ripple', 'water calm'],
  ['break broke broken crack shatter smash split apart torn tear divide', 'crack', 'carved sliced katana', 'dark wild'],
  ['melt drip ice-cream butter liquid pour', 'melt', 'slime honey wetpaint', 'soft'],
  ['explode boom bang blast burst pop dynamite war fight', 'burst', 'fireworks thorn bulldozer', 'heavy wild'],
  ['heart heartbeat alive pulse blood breathe breath chest', 'beat', 'heartbeat bleeding', 'sweet'],
  ['love kiss lover darling honey baby sweet sweetheart valentine romance adore', 'love', 'hearts lipstick pixelheart honey', 'sweet'],
  ['swing hang rope pendulum hold holding', 'swing', 'rope chain', 'soft'],
  ['rain storm shower drizzle pouring umbrella wet flood', 'drizzle', 'raindrops ripple', 'water sad'],
  ['cry cried tears weep sad sorry sorrow lonesome blue hurt pain ache', 'weep', 'bleeding ink opera', 'sad'],
  ['fire burn flame hot heat burning ember smoke ash hell devil summer', 'burn', 'torches wildfire lava matches', 'heat'],
  ['cold ice snow freeze frozen winter frost chill december', 'freeze', 'icicle snowfall facets', 'cold'],
  ['shine star gold diamond magic glitter glow bright sparkle silver sun morning wish', 'sparkle', 'starlight gems starmap sunset', 'space elegant'],
  ['flower rose garden bloom spring grow grass tree leaf forest seed earth green', 'bloom', 'vine blossom', 'nature'],
  ['sing song music melody radio play tune guitar piano la na', 'sing', 'melody vinyl cable', 'party sweet'],
  ['thunder lightning strike shock energy gun shot bullet', 'strike', 'lightning thorn', 'wild heavy'],
  ['computer code machine robot error phone screen digital wrong fake lie system television tv internet', 'glitch', 'binary circuit static sliced', 'digital'],
  ['whisper softly secretly gentle sleep dream night bed quietly pillow tired lullaby', 'whisper', 'pencil wedding halo constellation', 'calm soft'],
  ['shout scream loud louder yell roar rage angry hate kill fuck damn', 'shout', 'frantic skyscraper bulldozer', 'wild heavy dark'],
  ['change flip other different backwards reverse again back return', 'flip', 'hypercube origami', 'retro'],
  ['mirror reflection upside-down image', 'mirror', 'facets hypercube', 'dark'],
  ['upside down underneath under below', 'dive', 'facets lowwaist', 'dark'],
  ['drown sink deep bottom underwater ocean-floor submarine', 'sink', 'bubbles mercury aquarium', 'water dark'],
  ['climb mountain stair tower hill top ladder reach', 'climb', 'ladder tower crate', 'nature'],
  ['dance party disco groove club tonight move body boogie', 'dance', 'racetrack candy confetti bulbs', 'party'],
  ['look see eyes eye watch stare wow now zoom focus', 'zoom', 'poster shadowbox', 'heavy'],
  ['open free freedom wide space world sky universe', 'open', 'stretched wireframe', 'space'],
  ['close closer tight squeeze hug hold-on trap cage locked prison', 'squeeze', 'tower barbedwire chain', 'dark'],
  ['drift wander roam travel lost away gone-away sailing journey', 'drift', 'ink metro', 'calm'],
  ['moon planet earth galaxy satellite astronaut orbit mars', 'orbit', 'constellation starmap halo', 'space'],
  ['stop no never wall end halt enough', 'stop', 'stencil slab bricks', 'heavy'],
  ['time clock tick hour minute second day today tomorrow yesterday year', 'tick', 'telegram pixel deco', 'retro'],
  ['wind blow breeze storm-wind dust sand leaves hair', 'blow', 'hair feather', 'nature'],
  ['death dead die grave skull bone zombie funeral black dark darkness', 'sink', 'bones blackletter scythe bramble', 'dark'],
  ['money rich diamond-ring dollar cash famous fancy queen crown champagne', 'sparkle', 'gatsby deco gems', 'elegant party'],
  ['road train rail station ticket railway', 'run', 'railway rail', 'retro'],
];

const MEANING = new Map();
for (const [words, act, letters, moods] of THEMES)
  for (const w of words.split(' ')) if (!MEANING.has(w)) MEANING.set(w, { act, letters: letters.split(' '), moods: moods.split(' ') });

// These have their own ideas about how to be sung, whatever they mean
export function meaningOf(raw) {
  const w = raw.toLowerCase().replace(/[^\p{L}']/gu, '');
  if (/(.)\1{2,}/.test(w)) return { act: 'stretch', letters: ['stretched', 'noodle'], moods: [] };       // sooooo
  if (/!$/.test(raw) || (raw.length > 3 && raw === raw.toUpperCase() && /[A-Z]{3}/.test(raw))) return { act: 'shout', letters: ['bulldozer', 'marker'], moods: ['wild'] };
  return stemmed(MEANING, w) || null;
}
