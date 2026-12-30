// The type cabinet. Each entry: name, what it suits, and how it's made.
//
// The moods are how a song finds its lettering (see profile.js):
//   heavy soft retro digital hand dark sweet elegant wild nature heat cold space party water sad calm
//
// To add one, copy a line you like and change the numbers. Look at letters.html while you do.
import { beads, blades, block, comb, dots, folded, frame, hand, liquid, lines, nib, nodes, rails, strips, wriggle } from './pens.js';

const CABINET = [
  // ---- layered strokes ----
  ['stripe', 'retro party', lines({ pen: .3, wide: 1.35, layers: [[.335, 'ink'], [.29, 'a'], [.222, 'ink'], [.182, 'b'], [.114, 'ink'], [.074, 'face']] })],
  ['neon', 'party space retro', lines({ pen: .16, wide: 1.2, layers: [[.4, 'a', .13], [.27, 'a', .2], [.17, 'a', .5], [.09, 'a'], [.04, 'fg']], cap: 'round' })],
  ['tubes', 'retro party', lines({ pen: .22, wide: 1.2, cap: 'round', layers: [[.29, 'ink'], [.22, 'a'], [.13, 'b', 1, -.02, -.02], [.045, 'fg', .9, -.045, -.045]] })],
  ['hairline', 'elegant calm sad', lines({ pen: .035, wide: 1.25, radius: 1, waist: 3.9, layers: [[.12, 'ink'], [.032, 'face']], gap: .16 })],
  ['deco', 'elegant retro', lines({ pen: .12, wide: 1.05, radius: 1, waist: 4.2, layers: [[.2, 'ink'], [.12, 'face'], [.075, 'ink'], [.022, 'a']] })],
  ['gatsby', 'elegant retro party', lines({ pen: .2, wide: .85, radius: .6, waist: 1.9, layers: [[.25, 'ink'], [.2, 'b'], [.16, 'ink'], [.05, 'b'], [.02, 'ink']] })],
  ['bubblegum', 'sweet party soft', lines({ pen: .33, wide: 1.1, cap: 'round', gap: 0, layers: [[.42, 'ink'], [.34, 'a'], [.25, 'fg', .28, -.03, -.03], [.06, 'fg', .9, -.07, -.075]] })],
  ['marshmallow', 'sweet soft calm', lines({ pen: .3, wide: 1.05, cap: 'round', gap: .02, layers: [[.38, 'a'], [.3, 'fg'], [.12, 'b', .3, .03, .04]] })],
  ['misprint', 'retro hand party', lines({ pen: .2, wide: 1.1, layers: [[.2, 'c', .85, .05, .045], [.2, 'a', .85, -.04, -.03], [.15, 'face']] })],
  ['anaglyph', 'digital wild space', lines({ pen: .15, wide: 1.15, layers: [[.22, 'ink'], [.13, 'c', .9, -.045, 0], [.13, 'a', .9, .045, 0], [.09, 'fg']] })],
  ['longfall', 'sad wild', lines({ pen: .13, wide: 1.1, layers: [[.12, 'a', .1, 0, .34], [.12, 'a', .16, 0, .26], [.12, 'a', .26, 0, .18], [.12, 'a', .4, 0, .1], [.2, 'ink'], [.12, 'face']] })],
  ['motorway', 'retro heat', lines({ pen: .15, wide: 1.5, layers: [[.14, 'b', .15, -.26, 0], [.14, 'b', .28, -.17, 0], [.14, 'a', .5, -.09, 0], [.2, 'ink'], [.13, 'face']] })],
  ['octagon', 'heavy digital', lines({ pen: .2, wide: 1.05, radius: .001, join: 'bevel', layers: [[.28, 'ink'], [.2, 'face'], [.05, 'ink']] })],
  ['rounded', 'soft calm', lines({ pen: .16, wide: 1.1, radius: 1, cap: 'round', layers: [[.25, 'ink'], [.16, 'face']] })],
  ['skinny', 'elegant sad dark', lines({ pen: .09, wide: .5, radius: .5, gap: .09, layers: [[.17, 'ink'], [.09, 'face']] })],
  ['stretched', 'space digital calm', lines({ pen: .1, wide: 1.95, radius: .6, waist: 3.4, layers: [[.19, 'ink'], [.1, 'face']] })],
  ['highwaist', 'elegant retro soft', lines({ pen: .13, wide: 1, waist: 1.7, radius: 1, cap: 'round', layers: [[.22, 'ink'], [.13, 'face']] })],
  ['lowwaist', 'retro sweet', lines({ pen: .13, wide: 1, waist: 4.6, radius: 1, cap: 'round', layers: [[.22, 'ink'], [.13, 'face']] })],
  ['racetrack', 'party digital', lines({ pen: .25, wide: 1.25, radius: 1, layers: [[.32, 'ink'], [.25, 'c'], [.19, 'ink'], [.13, 'c'], [.07, 'ink'], [.02, 'fg']] })],
  ['hollow', 'dark space', lines({ pen: .22, wide: 1.1, radius: .1, join: 'miter', layers: [[.3, 'ink'], [.22, 'face'], [.16, 'ink']] })],
  ['shadowbox', 'retro heavy', lines({ pen: .17, wide: 1.1, radius: .02, join: 'miter', cap: 'square', layers: [[.18, 'a', 1, .09, .09], [.18, 'a', 1, .06, .06], [.18, 'a', 1, .03, .03], [.24, 'ink'], [.17, 'face']] })],
  ['candy', 'sweet party', lines({ pen: .26, wide: 1.1, cap: 'round', gap: .03, layers: [[.34, 'ink'], [.26, 'fg'], [.2, 'a'], [.13, 'fg'], [.07, 'a']] })],
  ['halo', 'calm space soft', lines({ pen: .1, wide: 1.2, radius: 1, cap: 'round', layers: [[.44, 'b', .08], [.32, 'b', .12], [.2, 'b', .2], [.1, 'fg']] })],
  ['doubled', 'sad elegant', lines({ pen: .08, wide: 1.1, radius: 1, layers: [[.17, 'ink'], [.045, 'a', .8, .06, .05], [.045, 'face', 1, -.02, -.02]] })],

  // ---- slabs ----
  ['slab', 'heavy party', block({})],
  ['poster', 'heavy retro', block({ side: 'a', depth: .13 })],
  ['tower', 'heavy dark', block({ wide: .66, depth: .05, gap: .06 })],
  ['bulldozer', 'heavy wild', block({ wide: 1.3, depth: .08 })],
  ['italic', 'heavy heat party', block({ slant: .28, depth: .08, side: 'a' })],
  ['stencil', 'heavy dark digital', block({ fill: 'bands', depth: 0 })],
  ['outline', 'space elegant', block({ fill: 'outline', depth: 0 })],
  ['hologram', 'digital space', block({ fill: 'outline', depth: .14, side: 'a', slant: .1 })],
  ['sunset', 'heat retro party', block({ fill: 'fade', depth: .06 })],
  ['halftone', 'retro party', block({ fill: 'dots', depth: .05 })],
  ['hatched', 'hand retro', block({ fill: 'hatch', depth: 0, edge: .3 })],
  ['checkers', 'retro party digital', block({ fill: 'checker', depth: .06 })],
  ['bricks', 'heavy', block({ fill: 'bricks', depth: .08 })],
  ['sliced', 'digital wild dark', block({ fill: 'sliced', depth: 0 })],
  ['twotone', 'retro heavy', block({ fill: 'split', depth: .07 })],
  ['rays', 'heat retro', block({ fill: 'rays', depth: .05 })],
  ['aquarium', 'water calm', block({ fill: 'water', depth: .03, edge: .35 })],
  ['static', 'digital dark wild', block({ fill: 'static', depth: 0, wide: 1.1 })],
  ['ripple', 'water space', block({ fill: 'rings', depth: .04 })],
  ['longshadow', 'heavy retro', block({ depth: .3, side: 'b', wide: .95 })],
  // the long shadows, a family of their own
  ['skyscraper', 'heavy retro dark', block({ wide: .68, depth: .36, side: 'a' })],
  ['monument', 'heavy dark', block({ fill: 'worn', depth: .3, side: 'c', wide: .9 })],
  ['duskfall', 'sad dark calm', block({ depth: .42, side: 'a', fade: true, wide: .82 })],
  ['sundial', 'elegant retro heat', block({ depth: .32, side: 'b', toward: [-1, 1], wide: .85 })],
  ['footlight', 'dark heavy space', block({ depth: .4, side: 'a', toward: [.7, -1], fade: true, wide: .88 })],
  ['avalanche', 'wild party heat', block({ depth: .34, side: 'a', slant: .24, wide: .9 })],
  ['hovering', 'space soft digital', block({ depth: .27, skip: .13, side: 'b', wide: .92 })],
  ['venetian', 'retro party', block({ depth: .33, side: 'a', bars: 'b', wide: .95 })],
  ['bothways', 'digital party wild', block({ depth: .24, side: 'a', twin: 'b', toward: [1, .8], wide: .9 })],
  ['sundown', 'sad elegant calm', lines({ pen: .115, wide: 1.05, radius: 1, waist: 3.4, gap: .13, shadow: { color: 'b', depth: .4, fade: true }, layers: [[.19, 'ink'], [.115, 'face']] })],
  ['gumdrop', 'sweet soft party', lines({ pen: .21, wide: 1.1, radius: 1, cap: 'round', gap: .09, shadow: { color: 'a', depth: .24 }, layers: [[.28, 'ink'], [.21, 'face']] })],
  ['courtroom', 'elegant heavy retro', lines({ pen: .15, wide: .9, radius: .02, cap: 'square', join: 'miter', gap: .15, shadow: { color: 'c', depth: .32, toward: [-1, 1] }, layers: [[.22, 'ink'], [.15, 'face']] })],
  ['tallhat', 'dark elegant', block({ wide: .42, fill: 'fade', depth: .03, gap: .04 })],

  // ---- bitmaps ----
  ['pixel', 'digital retro', dots({})],
  ['binary', 'digital dark', dots({ cell: 'digit', rain: .4 })],
  ['bulbs', 'party retro', dots({ cell: 'dot', size: .74, unlit: 1, rain: 0, color: 'b', spark: 'fg' })],
  ['cubes', 'digital party', dots({ cell: 'cube', size: .74 })],
  ['crossstitch', 'hand sweet', dots({ cell: 'stitch', size: 1.05, rain: 0, color: 'a' })],
  ['scanline', 'digital space', dots({ cell: 'bar', size: 1.15, rain: 0 })],
  ['pluses', 'digital calm', dots({ cell: 'cross', size: 1 })],
  ['gems', 'elegant party', dots({ cell: 'diamond', size: .95, color: 'c', spark: 'fg' })],
  ['starmap', 'space sweet', dots({ cell: 'spark', size: 1.15, rain: .3, color: 'fg' })],
  ['pixelheart', 'sweet party', dots({ cell: 'heart', size: .95, color: 'a', spark: 'fg' })],
  ['rings', 'calm space', dots({ cell: 'ring', size: .95, rain: 0 })],
  ['widepixel', 'digital heavy', dots({ wide: 1.6, size: .94, color: 'face' })],
  ['thinpixel', 'digital sad', dots({ wide: .6, size: .7 })],
  ['arrowhead', 'digital heat', dots({ cell: 'triangle', size: .95, color: 'b' })],

  // ---- calligraphy ----
  ['quill', 'elegant hand', nib({ thick: .15, thin: .025, angle: -.7 })],
  ['headline', 'elegant dark', nib({ thick: .2, thin: .025, angle: 0, soft: 1, serif: .07, gap: .13 })],
  ['western', 'retro heat', nib({ thick: .2, thin: .05, angle: 1.57, soft: 0, serif: .08, gap: .14, shade: .035 })],
  ['blackletter', 'dark heavy elegant', nib({ thick: .21, thin: .02, angle: -.78, soft: 0, wide: .72, gap: .06 })],
  ['fatbrush', 'hand heavy wild', nib({ thick: .3, thin: .07, angle: -.4, wide: 1.15 })],
  ['ribbon', 'elegant sweet', nib({ thick: .16, thin: .02, angle: .7, shade: .03, waist: 3.7 })],
  ['opera', 'elegant sad', nib({ thick: .11, thin: .018, angle: 0, wide: .75, waist: 2.1, serif: .05, gap: .12 })],
  ['broadside', 'heavy retro', nib({ thick: .25, thin: .045, angle: 0, soft: 0, wide: 1.2, serif: .05, gap: .13 })],
  ['wedding', 'elegant sweet calm', nib({ thick: .1, thin: .016, angle: -1, wide: 1.1, waist: 4 })],
  ['scythe', 'dark wild', nib({ thick: .21, thin: .025, angle: -1.15, wide: .95, soft: 1 })],
  ['woodtype', 'retro heavy', nib({ thick: .13, thin: .09, angle: 1.57, soft: 0, serif: .1, wide: .8, gap: .13, color: 'b' })],
  ['ink', 'hand sad calm', nib({ thick: .22, thin: .03, angle: -.55, wide: 1.1, waist: 3.5, shade: .02 })],

  // ---- by hand ----
  ['scrawl', 'hand wild', hand({})],
  ['marker', 'hand party', hand({ width: .17, second: 0, shake: .035 })],
  ['pencil', 'hand sad calm', hand({ width: .03, second: .018, passes: 3, loose: .06, shake: .02 })],
  ['frantic', 'wild dark hand', hand({ width: .042, passes: 3, loose: .1, shake: .05, second: 0, speed: 12 })],
  ['kid', 'hand sweet', hand({ width: .11, shake: .16, second: 0, wide: 1.05, speed: 3, lean: 0, color: 'b' })],
  ['chalk', 'hand calm retro', hand({ width: .1, second: .05, rough: 1, shake: .03, loose: .05, speed: 4 })],
  ['lipstick', 'hand sweet party', hand({ width: .16, second: .04, loose: .05, shake: .03, lean: .25, color: 'a' })],
  ['carved', 'dark hand', hand({ width: .06, soft: 0, shake: .09, second: .02, cap: 'butt', speed: 2 })],
  ['telegram', 'hand sad', hand({ width: .06, soft: 0, shake: .015, second: 0, lean: 0, wide: .8, speed: 6, gap: .16 })],
  ['bigloops', 'hand soft sweet', hand({ width: .08, wide: 1.4, waist: 3.8, shake: .05, second: 0, soft: 3, lean: .2, color: 'c' })],

  // ---- blades ----
  ['thorn', 'dark wild heavy', blades({ width: .175 })],
  ['katana', 'dark elegant', blades({ width: .14, barbs: 0, over: .22, metal: 'ice' })],
  ['bramble', 'dark nature wild', blades({ width: .125, barbs: 3, over: .08, metal: null })],
  ['wildfire', 'heat wild', blades({ width: .26, barbs: 4, over: .1, metal: 'ember' })],
  ['icicle', 'cold elegant', blades({ width: .17, barbs: 1, over: .2, metal: 'ice', soft: 0, wide: .9 })],
  ['feather', 'soft nature elegant', blades({ width: .12, barbs: 0, over: .1, metal: null, soft: 3, waist: 3.8 })],
  ['tribal', 'wild retro dark', blades({ width: .175, barbs: 1, over: .18, soft: 1, metal: null, wide: 1.2, waist: 2.4 })],

  // ---- things on a string ----
  ['pearls', 'elegant sweet', beads({ motif: 'dot', size: .115, step: .105 })],
  ['hearts', 'sweet', beads({ motif: 'heart', size: .17, step: .15, follow: false, sway: .2, colors: ['a', 'fg', 'a', 'b'] })],
  ['starlight', 'space party', beads({ motif: 'star', size: .17, step: .14, follow: false, sway: .5, colors: ['b', 'fg'] })],
  ['vine', 'nature calm', beads({ motif: 'leaf', size: .2, step: .15, wire: .03, sway: .25, colors: ['c', 'a', 'c'] })],
  ['blossom', 'nature sweet soft', beads({ motif: 'petal', size: .15, step: .17, wire: .02, colors: ['a', 'fg', 'b'] })],
  ['raindrops', 'water sad', beads({ motif: 'drop', size: .16, step: .125, follow: false, colors: ['c', 'fg', 'c'] })],
  ['torches', 'heat wild', beads({ motif: 'flame', size: .25, step: .115, follow: false, sway: .3, colors: ['a', 'b', 'a'] })],
  ['chain', 'heavy dark', beads({ motif: 'link', size: .17, step: .13 })],
  ['bones', 'dark', beads({ motif: 'bone', size: .2, step: .19, colors: ['fg'] })],
  ['lightning', 'wild heat digital', beads({ motif: 'bolt', size: .22, step: .15, follow: false, sway: .2, colors: ['b', 'fg'] })],
  ['chevrons', 'digital party', beads({ motif: 'chevron', size: .16, step: .11, colors: ['a', 'b', 'c'] })],
  ['dragon', 'wild nature dark', beads({ motif: 'scale', size: .24, step: .085, colors: ['a', 'c'] })],
  ['snowfall', 'cold calm', beads({ motif: 'snow', size: .2, step: .16, follow: false, sway: 1, colors: ['fg', 'c'] })],
  ['confetti', 'party sweet', beads({ motif: 'square', size: .105, step: .1, sway: .9, colors: ['a', 'b', 'c', 'fg'] })],
  ['stitches', 'hand sweet', beads({ motif: 'stitch', size: .14, step: .125, colors: ['a', 'fg'] })],
  ['melody', 'party calm sweet', beads({ motif: 'note', size: .25, step: .19, wire: .022, follow: false, sway: .3, colors: ['fg', 'a', 'b'] })],
  ['fireworks', 'party space wild', beads({ motif: 'burst', size: .21, step: .16, follow: false, sway: 1.4, colors: ['a', 'b', 'fg', 'c'] })],
  ['bubbles', 'water soft sweet', beads({ motif: 'ring', size: .19, step: .11, follow: false, colors: ['c', 'fg', 'c', 'b'] })],
  ['barbedwire', 'dark heavy', beads({ motif: 'stitch', size: .13, step: .22, wire: .055, colors: ['fg'] })],
  ['rail', 'retro heavy', beads({ motif: 'slash', size: .24, step: .075, colors: ['face', 'a'] })],

  // ---- see-through ----
  ['wireframe', 'digital space', frame({})],
  ['crate', 'heavy digital', frame({ pen: .1, dx: .2, dy: .16, back: 'c' })],
  ['hypercube', 'space digital', frame({ pen: .035, dx: .24, dy: -.2, spin: 1.2, front: 'fg' })],
  ['sculpture', 'elegant space', frame({ pen: .05, dx: .07, dy: -.34, back: 'b', struts: 'a', waist: 3.7 })],

  // ---- paper ----
  ['origami', 'elegant calm', folded({})],
  ['papercut', 'soft hand sweet', folded({ pen: .2, ends: 'round', tones: ['a', 'b', 'c'] })],
  ['facets', 'cold elegant', folded({ pen: .28, tones: ['fg', 'c', 'a', 'c'], wide: 1.05 })],
  ['zigzag', 'retro party', folded({ pen: .16, tones: ['b', 'a'], ends: 'butt', wide: 1.4 })],

  // ---- wet ----
  ['slime', 'wild nature dark', liquid({ color: 'a' })],
  ['honey', 'sweet heat soft', liquid({ color: 'b', pen: .27, drip: .22 })],
  ['bleeding', 'dark sad', liquid({ color: 'a', pen: .15, drip: .6 })],
  ['mercury', 'space cold', liquid({ color: 'fg', shine: 'c', bumpy: .25, drip: 0, pen: .2 })],
  ['lava', 'heat heavy', liquid({ color: 'a', shine: 'b', bumpy: .35, pen: .24, drip: .15 })],
  ['wetpaint', 'hand party', liquid({ color: 'face', pen: .19, drip: .45, shine: 'a' })],

  // ---- many lines ----
  ['bristle', 'hand wild', comb({ hairs: 13, wild: 1, hair: .02 })],
  ['cable', 'digital heavy', comb({ hairs: 5, hair: .035, colors: ['a', 'b', 'c', 'fg', 'a'] })],
  ['vinyl', 'retro dark', comb({ hairs: 8, hair: .012, pen: .3, soft: 0 })],
  ['rope', 'hand nature', comb({ hairs: 6, hair: .035, twist: .8, colors: ['face', 'b'], pen: .17 })],
  ['hair', 'soft wild elegant', comb({ hairs: 17, hair: .009, wild: .7, pen: .3 })],
  ['rainbow', 'sweet party', comb({ hairs: 4, hair: .06, pen: .27, colors: ['a', 'b', 'fg', 'c'] })],

  // ---- joined up ----
  ['constellation', 'space calm', nodes({ twinkle: .25, colors: ['fg', 'b'], dot: .055, wire: .014 })],
  ['metro', 'digital retro', nodes({ wire: .1, dot: .085, hollow: true, colors: ['fg'] })],
  ['circuit', 'digital', nodes({ wire: .035, dot: .055, hollow: true, extra: .3, colors: ['c', 'b'] })],
  ['molecule', 'digital nature', nodes({ wire: .04, dot: .11, colors: ['a', 'b', 'c'] })],
  ['fairylights', 'sweet party calm', nodes({ wire: .018, dot: .055, extra: .14, twinkle: .4, colors: ['b', 'a', 'c', 'fg'], wireColor: 'fg' })],

  // ---- stuck together ----
  ['tape', 'hand retro', strips({})],
  ['matches', 'heat hand', strips({ width: .055, heads: true, over: .03, colors: ['b'], messy: .16 })],
  ['planks', 'heavy nature', strips({ width: .22, over: .03, messy: .18, alpha: 1, colors: ['face', 'b', 'a'] })],
  ['chopsticks', 'elegant hand', strips({ width: .05, over: .16, messy: .06, alpha: 1, colors: ['face', 'a'] })],

  // ---- wriggly ----
  ['spring', 'party sweet', wriggle({ kind: 'loop', amp: .075, turns: 11, width: .028 })],
  ['shiver', 'cold dark sad', wriggle({ kind: 'zig', amp: .04, turns: 14, width: .03, speed: 20 })],
  ['seaweed', 'water nature', wriggle({ amp: .05, turns: 4, width: .07, speed: 3, color: 'c' })],
  ['heartbeat', 'sweet sad digital', wriggle({ kind: 'beat', amp: .11, turns: 3.4, width: .032, speed: 5, color: 'a' })],
  ['signal', 'digital space', wriggle({ kind: 'square', amp: .05, turns: 7, width: .028, speed: 6 })],
  ['noodle', 'soft sweet', wriggle({ amp: .035, turns: 5, width: .1, speed: 4, color: 'b' })],

  // ---- for serious songs ----
  ['gravestone', 'heavy dark', nib({ thick: .185, thin: .035, angle: 0, soft: 0, serif: .06, wide: .74, waist: 2.3, gap: .13 })],
  ['cathedral', 'dark heavy elegant', nib({ thick: .19, thin: .018, angle: -.9, soft: 0, wide: .5, gap: .07, waist: 2.4 })],
  ['razor', 'dark elegant', blades({ width: .12, barbs: 0, over: .2, soft: 0, metal: null, wide: .82, gap: .14 })],
  ['ruin', 'heavy dark', block({ fill: 'worn', depth: 0, wide: .92 })],
  ['iron', 'heavy dark', block({ fill: 'worn', depth: 0, wide: .68, gap: .07 })],
  ['scratched', 'dark hand', hand({ width: .032, passes: 3, loose: .05, shake: .045, second: 0, soft: 0, lean: 0, wide: .8, speed: 5, cap: 'butt' })],
  ['longhand', 'sad calm hand', hand({ width: .034, second: 0, shake: .012, soft: 3, lean: .2, wide: 1.1, waist: 3.8, speed: 0, gap: .05 })],
  ['faint', 'sad calm', lines({ pen: .05, wide: 1.15, radius: 1, cap: 'round', gap: .16, waist: 3.6, layers: [[.2, 'fg', .05], [.12, 'fg', .09], [.045, 'face', .92]] })],
  ['typed', 'sad hand', nib({ thick: .075, thin: .05, angle: 0, soft: 1, serif: .075, wide: .82, gap: .2, space: .55 })],
  ['tearstain', 'sad hand', nib({ thick: .13, thin: .022, angle: -.5, soft: 2, wide: 1.02, waist: 3.6, gap: .1 })],
  ['letterpress', 'elegant sad', nib({ thick: .12, thin: .024, angle: 0, soft: 2, serif: .045, wide: .95, waist: 3.3, gap: .14 })],

  // ---- film titles: narrow, plain, and lit from behind ----
  ['billboard', 'elegant heavy dark', lines({ pen: .145, wide: .56, radius: .09, gap: .075, space: .3, layers: [[.2, 'ink', .8], [.145, 'face']] })],
  ['halation', 'dark space elegant', lines({ pen: .145, wide: .58, radius: .09, gap: .1, space: .32, layers: [[.58, 'a', .07], [.42, 'a', .1], [.29, 'a', .2], [.2, 'a', .45], [.145, 'face']] })],
  ['projector', 'calm sad elegant', lines({ pen: .115, wide: .78, radius: .5, gap: .1, space: .4, layers: [[.42, 'b', .09], [.27, 'b', .16], [.17, 'b', .32], [.115, 'face']] })],
  ['pulled', 'wild party heat', lines({ pen: .1, wide: .38, radius: .07, gap: .075, space: .26, layers: [[.15, 'ink', .6], [.1, 'a']] })],
  ['embroidered', 'hand retro sweet', hand({ width: .19, shake: .03, second: .012, wide: .6, soft: 1, lean: 0, speed: 3, cap: 'butt', gap: .12 })],
  ['gazette', 'elegant sad retro', nib({ thick: .18, thin: .042, angle: 0, soft: 2, serif: .085, wide: .74, waist: 3.7, gap: .13 })],
  ['signature', 'hand wild dark', hand({ width: .075, shake: .02, second: .02, wide: .72, soft: 3, lean: .34, speed: 2, color: 'a', gap: .02 })],
  ['lostsignal', 'digital dark space', lines({ pen: .15, wide: .6, radius: .03, gap: .09, space: .32, torn: .3, layers: [[.4, 'b', .12], [.26, 'b', .28], [.15, 'face']] })],

  // ---- rails ----
  ['railway', 'retro heavy', rails({})],
  ['dna', 'nature digital space', rails({ twist: .85, apart: .22, rung: .018, step: .07 })],
  ['film', 'retro dark', rails({ holes: true, apart: .25, rail: .02, rung: .05, step: .085 })],
  ['ladder', 'hand nature', rails({ apart: .17, rail: .028, rung: .028, step: .13, rungColor: 'b' })],
];

export const STYLES = Object.fromEntries(CABINET.map(([name, moods, style]) => [name, { ...style, moods: moods.split(' ') }]));
