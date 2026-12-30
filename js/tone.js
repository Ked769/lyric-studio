// The mood of a song. One word that decides nearly everything about how it looks.
//
// profile.js used to give every song a bit of everything, and a funeral with confetti in it
// is still a party. Now a song gets one tone, and the tone says which letterings, colours,
// moves and backgrounds are even allowed. Shuffle picks again, but only from the same drawer.
import { clamp } from './paint.js';
import { stemmed } from './words.js';

const set = s => new Set(s.split(' '));
export const TONES = {
  heavy: {
    singer: 0.3, label: 'heavy', cast: 6,
    fonts: 'gravestone cathedral razor ruin iron scratched blackletter scythe katana carved tower headline thorn fang static tribal bramble barbedwire hollow stencil tallhat frantic skinny broadside',
    visuals: 'band soloist faller crowd monolith shards inkblot embers sigil ridges tunnel warp attractor chladni knot tree butterfly',
    air: 'smoke ash smoke', layouts: 'stack tower big left corner centre hero',
    acts: 'fall drop shake grow fade vanish crack melt drizzle burn freeze strike glitch shout sink dive squeeze tremble stop burst stretch blow rise climb', swap: { weep: 'drizzle', run: 'shake' },
    move: { arrive: [0, 4, 6, 7], time: .07, exit: [3, 7], out: .1, pop: .06, beat: 1.1, hit: 1.15, speed: .8, push: .016, fade: 0, light: .75 },
    size: .95, grain: .1, dark: .62, flood: 0, wordColour: .12, hold: 1.15,
  },
  sad: {
    singer: 0.3, label: 'sad', cast: 4,
    fonts: 'longhand faint typed tearstain letterpress hairline opera ink pencil skinny doubled telegram quill wedding feather icicle',
    visuals: 'walker faller soloist sea willow downpour threadbare harmonograph pendulums currents contours galaxy ridges',
    air: 'fogbank rain snowing strings motes', layouts: 'centre corner left big centre hero',
    acts: 'fall fade vanish shrink stretch float wave melt drizzle weep freeze whisper sink drift blow open tremble rise', swap: { love: 'float', beat: 'float', burn: 'fade', crack: 'drift', shout: 'stretch', burst: 'fade', sparkle: 'fade', fly: 'rise', bloom: 'fade', orbit: 'float' },
    move: { arrive: [7, 8], time: .5, exit: [7], out: .5, pop: 0, beat: .1, hit: .14, speed: .5, push: .007, fade: 1.2, light: .3 },
    size: .58, grain: .07, dark: .6, flood: 0, wordColour: .1, hold: 2.2,
  },
  tender: {
    singer: 0.34, label: 'tender', cast: 5,
    fonts: 'longhand typed letterpress quill ink ribbon wedding rounded highwaist pencil chalk feather hairline bigloops pearls vine halo',
    visuals: 'dancer walker soloist harmonograph rose sunflower currents pond threadbare willow contours pendulums sea',
    air: 'motes fogbank strings', layouts: 'centre left drift hero corner arc',
    acts: 'fall fade vanish grow shrink stretch float fly wave melt drizzle weep freeze whisper sink drift blow open rise swing beat bloom orbit love', swap: { burn: 'float', shout: 'grow', sparkle: 'float' },
    move: { arrive: [7, 8, 1], time: .3, exit: [7, 1], out: .3, pop: .02, beat: .3, hit: .35, speed: .65, push: .009, fade: .7, light: .55 },
    size: .7, grain: .05, dark: .4, flood: 0, wordColour: .3, hold: 1.7,
  },
  dreamy: {
    singer: 0.24, label: 'dreamy', cast: 5,
    fonts: 'halo stretched hairline faint constellation outline hollow doubled mercury rings sculpture deco wireframe feather longhand neon',
    visuals: 'faller dancer aurora galaxy butterfly currents attractor pond orb hypercube blobs carpet harmonograph',
    air: 'aurora motes smoke', layouts: 'centre drift hero left arc wave big',
    acts: 'fall fade vanish grow shrink stretch float fly wave melt drizzle weep freeze whisper sink drift blow open rise spin orbit sparkle mirror', swap: { love: 'float', beat: 'float', shout: 'stretch', burst: 'open' },
    move: { arrive: [7, 8, 1], time: .3, exit: [7, 0], out: .3, pop: .02, beat: .4, hit: .5, speed: .75, push: .012, fade: .6, light: .6 },
    size: .78, grain: .04, dark: .45, flood: 0, wordColour: .35, hold: 1.5,
  },
  bold: {
    singer: 0.26, label: 'bold', cast: 6,
    fonts: 'slab poster tower headline broadside octagon stencil twotone shadowbox western marker italic woodtype fatbrush misprint pixel longshadow hatched ruin iron letterpress',
    visuals: 'band soloist crowd ridges tunnel moire city hilbert truchet warp corona contours supershape threads knot chladni automaton',
    air: '', layouts: 'stack big echo left tower tilt hero crawl corner centre',
    acts: null, swap: { love: 'beat', sing: 'wave' },
    move: { arrive: null, time: .11, exit: null, out: .13, pop: .08, beat: .8, hit: .85, speed: .9, push: .012, fade: 0, light: .9 },
    size: 1, grain: .05, dark: .42, flood: .3, wordColour: .45, hold: 1.1,
  },
  party: { // the way everything used to look
    singer: 0.16, label: 'party', cast: 10, fonts: null, visuals: null, air: '', layouts: null, acts: null, swap: {},
    move: { arrive: null, time: .13, exit: null, out: .14, pop: .1, beat: 1, hit: 1, speed: 1, push: .012, fade: 0, light: .9 },
    size: 1, grain: 0, dark: .4, flood: .45, wordColour: 1, hold: 1,
  },
};
for (const t of Object.values(TONES)) {
  for (const k of ['fonts', 'visuals', 'layouts', 'air']) t[k] = t[k] ? t[k].split(' ') : t[k] === '' ? [] : null;
  if (t.acts) t.acts = set(t.acts);
}

/** What a word does in this tone: its own act, a quieter one, or nothing at all. */
export const actFor = (tone, act) => { const a = tone.swap[act] || act; return !tone.acts || tone.acts.has(a) ? a : null; };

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
