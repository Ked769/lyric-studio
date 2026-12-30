// The mood of a song. It leans on the look, it doesn't dictate it.
//
// Every song still gets big letters, colours that change from verse to verse, moving
// backgrounds and visuals. The mood says which of those come first, which ones would be
// embarrassing (bubble letters at a funeral), and how hard everything hits.
import { clamp } from './paint.js';
import { stemmed } from './words.js';

// likes     letterings that go to the front of the queue
// clash     kinds of lettering that never show up, see the second column in fonts.js
// visuals   what plays in the breakdowns and behind the words. null means anything goes
// scenes    cell backgrounds. null means the song rolls its own
// cells, behind, veil   how bright the cells are, how often a visual sits behind the words
//           instead, and how much that one is turned down so you can still read
// verse     this many lines and the colours move on
// strict    only the letterings it likes, layouts: only these, plain: nothing moving behind the words
// gloom     breakdowns go dark, see gloom() in guts.js
// swap      a word that would act too cheerful does this instead
export const TONES = {
  heavy: {
    label: 'heavy', cast: 9, clash: 'sweet party soft calm',
    likes: 'gravestone cathedral razor ruin iron scratched blackletter scythe katana carved tower thorn tribal bramble barbedwire stencil frantic broadside longshadow skyscraper monument footlight duskfall courtroom billboard halation lostsignal',
    visuals: 'gullet sinew maw veins rupture bowels clawed monolith shards inkblot sigil tunnel warp attractor chladni knot tree julia ridges blobs corona embers',
    scenes: 'throat boil veiny flame storm drip pulse', love: 'gullet sinew maw veins rupture bowels clawed',
    swap: { weep: 'drizzle', run: 'shake', love: 'beat', sparkle: 'shake', bloom: 'grow', sing: 'shout' },
    move: { arrive: null, time: .1, exit: null, out: .12, pop: .1, beat: 1.15, hit: 1.15, speed: .9, push: .014, fade: 0, cut: 1.3, light: .9 },
    gloom: 1, size: 1, grain: .05, dark: .5, flood: .3, wordColour: .6, cells: .9, behind: .7, veil: .42, verse: 4, hold: 1,
  },
  sad: {
    label: 'sad', cast: 8, clash: 'party sweet wild digital',
    likes: 'longhand typed tearstain letterpress hairline opera ink pencil telegram quill wedding feather icicle duskfall sundown projector gazette',
    visuals: 'sea willow downpour threadbare harmonograph pendulums currents contours galaxy ridges aurora pond tree inkblot threads orb attractor rose',
    scenes: 'rain snow fog waves drip wind stars', love: 'sea willow downpour threadbare',
    swap: { love: 'float', beat: 'float', shout: 'stretch', burst: 'fade', sparkle: 'fade', orbit: 'float', dance: 'swing', spin: 'swing', jump: 'rise' },
    move: { arrive: [1, 7, 8, 8], time: .26, exit: [0, 1, 7], out: .3, pop: .03, beat: .4, hit: .45, speed: .7, push: .012, fade: .5, cut: 2, light: .7 },
    size: .88, grain: .03, dark: .45, flood: .06, wordColour: .7, cells: .85, behind: .6, veil: .4, verse: 9, hold: 1.4,
  },
  tender: {
    label: 'tender', cast: 9, clash: 'heavy dark digital',
    likes: 'longhand letterpress quill ink ribbon wedding rounded highwaist pencil chalk feather bigloops pearls vine halo gumdrop sundown sundial projector embroidered gazette',
    visuals: 'harmonograph rose sunflower currents pond threadbare willow contours pendulums sea galaxy orb pebbles aurora threads butterfly',
    scenes: 'bloom sheen waves sun wind stars fog', love: 'rose sunflower pond sea',
    swap: { shout: 'grow' },
    move: { arrive: [1, 2, 7, 8, 6], time: .2, exit: [0, 1, 7], out: .24, pop: .05, beat: .5, hit: .55, speed: .8, push: .012, fade: .3, cut: 1.8, light: .8 },
    size: .92, grain: .02, dark: .38, flood: .15, wordColour: .85, cells: .75, behind: .55, veil: .5, verse: 8, hold: 1.25,
  },
  dreamy: {
    label: 'dreamy', cast: 9, clash: 'heavy retro',
    likes: 'halo stretched hairline constellation outline hollow doubled mercury rings sculpture deco wireframe feather neon hovering duskfall footlight halation projector',
    visuals: 'aurora galaxy butterfly currents attractor pond orb hypercube blobs carpet harmonograph julia orbitals threads contours glass sea',
    scenes: 'stars fog sheen waves bloom idle snow', love: 'aurora galaxy orb',
    swap: { shout: 'stretch' },
    move: { arrive: [1, 2, 5, 7, 8], time: .22, exit: [0, 1, 3, 7], out: .24, pop: .05, beat: .6, hit: .65, speed: .85, push: .014, fade: .3, cut: 1.8, light: .85 },
    size: .94, grain: .02, dark: .42, flood: .12, wordColour: .85, cells: .75, behind: .55, veil: .5, verse: 8, hold: 1.2,
  },
  cinema: { // title cards: one idea, a plain deep background, and room around it. Only when asked for
    label: 'cinema', cast: 6, clash: 'sweet digital party',
    likes: 'billboard halation projector pulled embroidered gazette signature lostsignal sundown headline', strict: true,
    layouts: 'overprint column centre left corner stack hero',
    visuals: 'orb rupture veins inkblot sea aurora galaxy currents contours harmonograph embers downpour threadbare shards monolith',
    scenes: null, love: '', plain: true, swap: { shout: 'grow', burst: 'fade', sparkle: 'fade', love: 'float', spin: 'swing', orbit: 'float' },
    move: { arrive: [7, 7, 8, 0], time: .16, exit: [6, 6, 0], out: .16, pop: .02, beat: .35, hit: .7, speed: .8, push: .018, fade: .3, cut: 1.7, light: .5 },
    size: .9, grain: .06, dark: .55, flood: 0, wordColour: .3, cells: .5, behind: 0, veil: .5, verse: 5, hold: 1.3,
  },
  bold: {
    label: 'bold', cast: 10, clash: '', likes: 'slab poster tower headline broadside stencil twotone shadowbox marker woodtype misprint longshadow hatched skyscraper venetian avalanche bothways billboard pulled', visuals: null, scenes: null, love: '', swap: {},
    move: { arrive: null, time: .13, exit: null, out: .14, pop: .1, beat: 1, hit: 1, speed: 1, push: .012, fade: 0, cut: 1.2, light: .9 },
    size: 1, grain: 0, dark: .4, flood: .45, wordColour: 1, cells: .62, behind: .5, veil: .72, verse: 9, hold: 1,
  },
  party: {
    label: 'party', cast: 10, clash: '', likes: '', visuals: null, scenes: null, love: '', swap: {},
    move: { arrive: null, time: .13, exit: null, out: .14, pop: .1, beat: 1, hit: 1, speed: 1, push: .012, fade: 0, cut: 1.2, light: .9 },
    size: 1, grain: 0, dark: .4, flood: .45, wordColour: 1, cells: .62, behind: .5, veil: .72, verse: 9, hold: 1,
  },
};
for (const t of Object.values(TONES)) for (const k of ['likes', 'clash', 'love', 'visuals', 'scenes', 'layouts']) t[k] = t[k] == null ? null : t[k].split(' ').filter(Boolean);

/** What a word does in this mood: its own act, or a better behaved one. */
export const actFor = (tone, act) => tone.swap[act] || act;
/** Would this lettering look silly in this mood? */
export const clashes = (tone, moods) => moods.some(m => tone.clash.includes(m));

// Words that give the mood away. Everyday words are left out on purpose.
const WORDS = {
  heavy: 'blood bloody bleed bloodbath kill killer murder death dead die dying grave corpse bones skull hell devil demon satan sin sinner curse damned war weapon gun knife blade slit cut wound scar hate rage anger violence violent destroy destruction ruin burn ashes crush choke strangle suffer torture pain agony scream rot decay poison venom beast monster wolf prey throat teeth flesh chains slave doom fear terror horror nightmare evil wicked shadow darkness black abyss void crawl drag drown sacrifice worship ritual throne slaughter funeral coffin',
  sad: 'cry cries crying tears weep sad sadness sorrow sorry regret lonely alone loneliness empty miss missing missed lost lose losing loss gone goodbye leave leaving left broken heartbreak heartache hurt hurts ache grief mourn grave funeral forget forgotten remember memory memories fade fading faded cold tired hollow numb blue without apart end ending over never late fail failed ghost grey gray rain winter silence drown fall falling',
  love: 'love lover loving darling dear honey baby hold holding kiss arms gentle tender soft sweet home heart forever stay smile warm hand hands mine beloved mother father child safe',
  dreamy: 'dream dreams dreaming stars star moon sky cloud clouds float floating space galaxy heaven night light glow shine drift ocean universe infinity eternal wonder magic sleep horizon planet',
  party: 'party dance dancing dancefloor club disco fun happy yeah hey tonight weekend friday saturday bounce jump drink drinks champagne music dj beat groove shake move body everybody celebrate summer sunshine good laugh wild crazy boom bang money cash fire lit hands higher',
};
const TELL = Object.fromEntries(Object.entries(WORDS).map(([k, v]) => [k, new Map(v.split(' ').map(w => [w, true]))]));

/** How strongly a song leans each way, from the words, the title and the sound. */
export function feel(audio, lines, title) {
  const counts = {}, seen = new Map();
  let total = 0;
  for (const k in TELL) counts[k] = 0;
  const tell = (w, much) => { for (const k in TELL) if (stemmed(TELL[k], w)) counts[k] += much; };
  for (const l of lines) for (const { text } of l.words) {
    const w = text.toLowerCase().replace(/[^\p{L}']/gu, ''), n = (seen.get(w) || 0) + 1;
    if (!w) continue;
    seen.set(w, n);
    total += 1 / n; tell(w, 1 / n); // the tenth "goodbye" says less than the first
  }
  for (const w of title.toLowerCase().split(/[^\p{L}']+/u)) if (w) tell(w, 2.5); // people name songs carefully
  const said = k => clamp(counts[k] / Math.max(25, total) * 9);
  const loud = clamp((audio.loud - .11) / .17), minor = clamp(.5 + audio.minor * 2), gentle = 1 - loud, slow = clamp((118 - audio.bpm) / 45), grit = clamp((audio.grit - .52) / .13);
  return {
    heavy: said('heavy') * (.55 + loud * .75) + loud * grit * minor * .45 - said('party') * .35 - said('love') * .2,
    sad: said('sad') * (.75 + gentle * .4) + gentle * .3 + minor * .12 + slow * .1 - said('party') * .4 - said('heavy') * loud * .3,
    tender: said('love') * (.45 + gentle * .6) + gentle * .3 + (1 - minor) * .15 - said('heavy') * .4 - said('party') * .2 - said('sad') * .25,
    dreamy: said('dreamy') * .85 + gentle * .12 - said('heavy') * .3 - said('party') * .2,
    party: said('party') * .95 + (1 - minor) * .12 + clamp((audio.bpm - 100) / 60) * .12 - said('sad') * .55 - said('heavy') * .55 - gentle * .3,
    bold: .34 + loud * .12, // when nothing else is sure of itself
  };
}
export const toneOf = (audio, lines, title) => Object.entries(feel(audio, lines, title)).sort((a, b) => b[1] - a[1])[0][0];
