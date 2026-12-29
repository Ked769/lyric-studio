// Little things to string along a letter: beads, hearts, leaves, bolts...
// Each draws around 0,0, about 1 unit big, with "forwards" pointing right.
const poly = (...pts) => ctx => { ctx.beginPath(); pts.forEach(p => ctx.lineTo(...p)); ctx.closePath(); ctx.fill(); };
const star = (points, inner) => ctx => {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = i / points * Math.PI - Math.PI / 2, r = i % 2 ? inner : .55;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath(); ctx.fill();
};
const curve = (...steps) => ctx => {
  ctx.beginPath();
  ctx.moveTo(...steps[0]);
  for (const s of steps.slice(1)) s.length === 6 ? ctx.bezierCurveTo(...s) : s.length === 4 ? ctx.quadraticCurveTo(...s) : ctx.lineTo(...s);
  ctx.fill();
};
const line = (width, draw) => ctx => { ctx.lineWidth = width; ctx.strokeStyle = ctx.fillStyle; ctx.beginPath(); draw(ctx); ctx.stroke(); };

export const MOTIFS = {
  dot: ctx => { ctx.beginPath(); ctx.arc(0, 0, .5, 0, 7); ctx.fill(); },
  ring: line(.2, ctx => ctx.arc(0, 0, .4, 0, 7)),
  square: ctx => ctx.fillRect(-.45, -.45, .9, .9),
  diamond: poly([-.55, 0], [0, -.55], [.55, 0], [0, .55]),
  triangle: poly([-.45, -.5], [.55, 0], [-.45, .5]),
  star: star(5, .23), spark: star(4, .13), burst: star(9, .32), snow: star(6, .1),
  heart: curve([0, .5], [-.95, -.1, -.35, -.75, 0, -.25], [.35, -.75, .95, -.1, 0, .5]),
  leaf: curve([-.6, 0], [0, -.6, .6, 0], [0, .3, -.6, 0]),
  petal: curve([0, 0], [-.45, -.7, 0, -.75], [.45, -.7, 0, 0], [.45, .7, 0, .75], [-.45, .7, 0, 0]),
  drop: curve([0, -.6], [.6, .1, .35, .5, 0, .5], [-.35, .5, -.6, .1, 0, -.6]),
  flame: curve([0, .45], [-.55, .4, -.4, -.1, -.1, -.75], [-.05, -.3, .15, -.35, .2, -.55], [.45, -.1, .5, .4, 0, .45]),
  bolt: poly([-.1, -.6], [.35, -.6], [.1, -.1], [.4, -.1], [-.2, .65], [0, .1], [-.35, .1]),
  cross: ctx => { ctx.fillRect(-.5, -.15, 1, .3); ctx.fillRect(-.15, -.5, .3, 1); },
  slash: poly([-.35, .5], [-.1, .5], [.35, -.5], [.1, -.5]),
  chevron: poly([-.4, -.5], [0, -.5], [.45, 0], [0, .5], [-.4, .5], [.05, 0]),
  scale: ctx => { ctx.beginPath(); ctx.arc(0, 0, .55, -1.57, 1.57); ctx.fill(); },
  bone: ctx => { ctx.fillRect(-.42, -.13, .84, .26); for (const x of [-.42, .42]) for (const y of [-.17, .17]) { ctx.beginPath(); ctx.arc(x, y, .19, 0, 7); ctx.fill(); } },
  link: line(.17, ctx => ctx.ellipse(0, 0, .58, .3, 0, 0, 7)),
  stitch: line(.2, ctx => { ctx.moveTo(-.4, -.4); ctx.lineTo(.4, .4); ctx.moveTo(-.4, .4); ctx.lineTo(.4, -.4); }),
  note: ctx => { ctx.beginPath(); ctx.ellipse(-.15, .32, .24, .17, -.3, 0, 7); ctx.fill(); ctx.fillRect(.02, -.55, .09, .87); ctx.fillRect(.02, -.55, .36, .16); },
};
