// People, as shadows. A singer, a band, somebody walking home in the rain.
//
// Nobody here is drawn in advance. A body is a hip, a lean and four places for the hands and
// feet to be, and the elbows and knees are worked out from that. So the drummer hits when the
// drums hit, and the singer's mouth moves on the words, because we know when those are.
//
// person() works in body heights: 0,0 is the ground under them, -1 is the top of the head.
import { clamp, fract, hash, lerp, mix, noise, TAU } from './paint.js';

/** Where the elbow (or knee) goes, if the hand has to be there. bend picks which way it points. */
function joint(ax, ay, bx, by, one, two, bend) {
  const dx = bx - ax, dy = by - ay, d = clamp(Math.hypot(dx, dy), Math.abs(one - two) + .001, one + two - .001), a = Math.atan2(dy, dx), k = Math.acos(clamp((one * one + d * d - two * two) / (2 * one * d), -1, 1)) * bend;
  return [ax + Math.cos(a + k) * one, ay + Math.sin(a + k) * one, ax + Math.cos(a) * d, ay + Math.sin(a) * d];
}
/** A limb: thicker at one end, round at both. */
function limb(ctx, x0, y0, r0, x1, y1, r1) {
  const a = Math.atan2(y1 - y0, x1 - x0) + Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
  ctx.beginPath(); ctx.moveTo(x0 + c * r0, y0 + s * r0); ctx.lineTo(x1 + c * r1, y1 + s * r1); ctx.arc(x1, y1, r1, a, a - Math.PI, true); ctx.lineTo(x0 - c * r0, y0 - s * r0); ctx.arc(x0, y0, r0, a + Math.PI, a, true); ctx.fill();
}

/**
 * p: { hip: [x, y], lean, nod, hands: [[x, y], [x, y]], feet: [[x, y], [x, y]], elbows, knees,
 *      hair: 'short' | 'long' | 'tied', coat, wind, hold }   lean and nod in radians, positive is forwards (right)
 * hold() draws whatever they're holding: over the body, under the near hand.
 */
export function person(ctx, p) {
  const { hip: [hx, hy], lean = 0, nod = 0, hands, feet, elbows = [1, 1], knees = [-1, -1], hair = 'short', coat = 0, wind = 0 } = p;
  const cx = hx + Math.sin(lean) * .27, cy = hy - Math.cos(lean) * .27, nx = cx + Math.sin(lean + nod * .4) * .06, ny = cy - Math.cos(lean + nod * .4) * .06, mx = nx + Math.sin(lean + nod) * .066, my = ny - Math.cos(lean + nod) * .066;
  const arm = i => { const sx = cx + (i ? .028 : -.028), sy = cy + .012, [ex, ey, x, y] = joint(sx, sy, ...hands[i], .155, .15, elbows[i]); limb(ctx, sx, sy, .03, ex, ey, .021); limb(ctx, ex, ey, .021, x, y, .014); ctx.beginPath(); ctx.arc(x, y, .02, 0, TAU); ctx.fill(); };
  const leg = i => { const sx = hx + (i ? .018 : -.018), [kx, ky, x, y] = joint(sx, hy, feet[i][0], feet[i][1] - .025, .245, .245, knees[i]); limb(ctx, sx, hy, .05, kx, ky, .033); limb(ctx, kx, ky, .033, x, y, .02); ctx.beginPath(); ctx.moveTo(x - .024, y + .026); ctx.quadraticCurveTo(x - .02, y - .02, x + .02, y - .008); ctx.quadraticCurveTo(x + .07, y + .008, x + .072, y + .026); ctx.closePath(); ctx.fill(); };
  arm(0); leg(0); leg(1);
  // body
  ctx.lineJoin = 'round'; ctx.lineWidth = .03; ctx.strokeStyle = ctx.fillStyle;
  ctx.beginPath(); ctx.moveTo(cx - .062, cy + .012); ctx.quadraticCurveTo(cx, cy - .03, cx + .062, cy + .012); ctx.quadraticCurveTo(lerp(cx, hx, .6) + .043, lerp(cy, hy, .6), hx + .05, hy + .02); ctx.lineTo(hx - .05, hy + .02); ctx.quadraticCurveTo(lerp(cx, hx, .6) - .043, lerp(cy, hy, .6), cx - .062, cy + .012); ctx.closePath(); ctx.fill(); ctx.stroke();
  if (coat) { ctx.beginPath(); ctx.moveTo(cx - .066, cy + .03); ctx.lineTo(cx + .066, cy + .03); ctx.quadraticCurveTo(hx + .07, hy, hx + .1 + wind * .06, hy + coat); ctx.quadraticCurveTo(hx, hy + coat + .03, hx - .1 + wind * .14, hy + coat - .01); ctx.quadraticCurveTo(hx - .07, hy, cx - .066, cy + .03); ctx.fill(); }
  limb(ctx, cx, cy, .034, nx, ny - .01, .025);
  // head, with enough of a face to know which way it's looking
  ctx.save(); ctx.translate(mx, my); ctx.rotate(lean + nod);
  ctx.beginPath(); ctx.moveTo(-.052, -.005); ctx.bezierCurveTo(-.056, -.075, .046, -.08, .05, -.02); ctx.lineTo(.064, .01); ctx.lineTo(.05, .018); ctx.quadraticCurveTo(.05, .055, .018, .062); ctx.quadraticCurveTo(-.045, .055, -.052, -.005); ctx.fill();
  if (hair === 'short') { ctx.beginPath(); ctx.moveTo(-.058, .02); ctx.bezierCurveTo(-.08, -.09, .04, -.105, .054, -.03); ctx.quadraticCurveTo(.0, -.05, -.02, -.005); ctx.fill(); }
  if (hair === 'long') { ctx.beginPath(); ctx.moveTo(.05, -.035); ctx.bezierCurveTo(.03, -.1, -.08, -.095, -.066, .0); ctx.bezierCurveTo(-.09 + wind * .05, .08, -.08 + wind * .1, .14, -.06 + wind * .22, .2 - Math.abs(wind) * .06); ctx.bezierCurveTo(-.03 + wind * .1, .13, -.01, .09, -.012, .02); ctx.closePath(); ctx.fill(); }
  if (hair === 'tied') { ctx.beginPath(); ctx.arc(-.064 + wind * .01, -.045, .026, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.moveTo(-.056, .01); ctx.bezierCurveTo(-.07, -.085, .04, -.095, .052, -.03); ctx.quadraticCurveTo(0, -.045, -.02, 0); ctx.fill(); }
  ctx.restore();
  p.hold?.();
  arm(1);
  return { head: [mx, my], chest: [cx, cy] };
}
const at = (ctx, x, ground, size, face, draw) => { ctx.save(); ctx.translate(x, ground); ctx.scale(size * face, size); draw(); ctx.restore(); };

// ---- the band ----

function guitar(ctx, x, y, turn, long, rim) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(turn);
  ctx.beginPath(); ctx.moveTo(-.12, -.03); ctx.bezierCurveTo(-.13, -.1, -.03, -.1, -.01, -.045); ctx.lineTo(.07, -.085); ctx.quadraticCurveTo(.05, -.03, .035, -.012); ctx.lineTo(.035, .012); ctx.quadraticCurveTo(.05, .04, .06, .075); ctx.lineTo(-.01, .045); ctx.bezierCurveTo(-.03, .11, -.14, .1, -.12, -.03); ctx.save(); ctx.strokeStyle = rim; ctx.lineWidth = .009; ctx.stroke(); ctx.restore(); ctx.fill(); // a line of light, or it melts into the player
  ctx.fillRect(.02, -.0095, .33 * long, .019); ctx.save(); ctx.translate(.02 + .33 * long, 0); ctx.rotate(-.16); ctx.fillRect(-.005, -.016, .075, .03); ctx.restore();
  ctx.restore();
}
function guitarist(ctx, f, i, long = 1) {
  const sway = Math.sin(f.flow * 1.5 + i * 2) * .02, dip = f.kick * .02, turn = -.34 + Math.sin(f.flow * .8 + i) * .08, gx = .03, gy = -.545 + dip, fret = .15 + .13 * (1 - f.tune) + .012 * Math.sin(f.t * 9), strum = Math.sin(f.t * 15 + i) * .022 * clamp(f.mid * 1.4 - .15) + f.snare * .03;
  person(ctx, { hip: [sway, -.5 + dip], lean: .05 + f.kick * .07 + sway, nod: .28 + f.kick * .22, hair: i % 2 ? 'long' : 'short', wind: -sway * 6 - f.kick * .5, elbows: [1, 1], knees: [-1, -1], feet: [[-.11, 0], [.13, 0]], hands: [[gx + Math.cos(turn) * fret * long + .02, gy + Math.sin(turn) * fret * long], [gx - .055, gy + .02 + strum]], hold: () => guitar(ctx, gx, gy, turn, long, mix(f.pal.a, f.pal.fg, .45)) });
}
function drummer(ctx, f) {
  const lift = [f.snare, f.hat || f.kick], y = i => -.42 - (1 - lift[i]) * .16;
  person(ctx, { hip: [0, -.33], lean: .1 + f.kick * .05, nod: .12 + f.snare * .2, hair: 'short', feet: [[.2, 0], [.27, 0]], knees: [-1, -1], elbows: [1, 1], hands: [[.23, y(1) - .08], [.2, y(0)]] });
  ctx.lineCap = 'round'; ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = .011;
  ctx.beginPath(); ctx.moveTo(.23, y(1) - .08); ctx.lineTo(.4, lerp(-.74, -.585, lift[1])); ctx.moveTo(.2, y(0)); ctx.lineTo(.36, lerp(-.62, -.385, lift[0])); ctx.stroke();
  const kick = 1 + f.kick * .04; ctx.beginPath(); ctx.ellipse(.5, -.19, .19 * kick, .19 * kick, 0, 0, TAU); ctx.fill(); // the kit hides his feet
  for (const [x, y0, w, h] of [[.3, -.36, .15, .1], [.47, -.5, .13, .1], [.64, -.46, .15, .13]]) { ctx.beginPath(); ctx.ellipse(x, y0, w / 2, .016, 0, 0, TAU); ctx.fill(); ctx.fillRect(x - w / 2, y0, w, h); }
  ctx.lineWidth = .009; for (const [x, y0, hit] of [[.33, -.58, lift[1]], [.72, -.66, f.kick]]) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, y0); ctx.stroke(); ctx.save(); ctx.translate(x, y0); ctx.rotate(-.12 + Math.sin(f.t * 26) * .16 * hit); ctx.beginPath(); ctx.ellipse(0, 0, .105, .008, 0, 0, TAU); ctx.fill(); ctx.restore(); }
}
function standSinger(ctx, f) {
  const s = Math.sin(f.flow * 1.1) * .025, up = f.sing * f.drive, x = .17;
  person(ctx, { hip: [s, -.5], lean: .06 + f.sing * .06 + s, nod: .06 - f.sing * .28, hair: f.seed % 2 ? 'long' : 'short', wind: -s * 5, feet: [[-.07, 0], [.09, 0]], knees: [-1, -1], elbows: [1, 1], hands: [[lerp(-.13, -.2, up), lerp(-.52, -.95, up * up)], [x, -.79]] });
  ctx.strokeStyle = ctx.fillStyle; ctx.lineCap = 'round'; ctx.lineWidth = .012; ctx.beginPath(); ctx.moveTo(x + .012, 0); ctx.lineTo(x, -.83); ctx.lineTo(x - .035, -.86); ctx.stroke(); ctx.beginPath(); ctx.ellipse(x + .012, 0, .08, .012, 0, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.ellipse(x - .042, -.866, .021, .015, .6, 0, TAU); ctx.fill();
}

// ---- scenes ----

const fade = (ctx, W, H, top, low) => { const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, top); g.addColorStop(1, low); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); };
/** What a shadow stands in front of. */
function backlight(ctx, W, H, f, x, y, r, much) {
  fade(ctx, W, H, mix(f.pal.bg, f.pal.c, .25), mix(f.pal.bg, f.pal.c, .6));
  const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, mix(f.pal.a, f.pal.fg, .35)); g.addColorStop(.35, f.pal.a); g.addColorStop(1, f.pal.a + '00');
  ctx.globalAlpha = clamp(much * .85); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1;
}
const shadow = f => f.pal.paper ? f.pal.fg : f.pal.ink;

/** The whole band, lit from behind. */
function band(ctx, W, H, f) {
  const ground = H * .86, size = Math.min(H * .62, W * .52);
  backlight(ctx, W, H, f, W / 2, H * .5, Math.max(W, H) * .6, .5 + f.level * .25 + f.kick * .25);
  for (let i = 0; i < 5; i++) { // beams through the haze
    const x = W * (.12 + i * .19), a = Math.sin(f.flow * .5 + i * 1.7) * .32, l = H * 1.3, g = ctx.createLinearGradient(x, 0, x, H); g.addColorStop(0, f.pal.fg); g.addColorStop(1, f.pal.fg + '00');
    ctx.globalAlpha = .06 + .13 * f.band(i / 5); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - W * .006, -5); ctx.lineTo(x + W * .006, -5); ctx.lineTo(x + Math.sin(a) * l + W * .07, l); ctx.lineTo(x + Math.sin(a) * l - W * .07, l); ctx.fill();
  }
  ctx.globalAlpha = 1; ctx.fillStyle = shadow(f); ctx.fillRect(0, ground, W, H);
  at(ctx, W * .5 - size * .32, ground - H * .02, size * .8, 1, () => drummer(ctx, f));
  at(ctx, W * .5 - size * .85, ground + H * .02, size, 1, () => guitarist(ctx, f, 0));
  at(ctx, W * .5 + size * .85, ground + H * .02, size, -1, () => guitarist(ctx, f, 1, 1.16));
  at(ctx, W * .5 - size * .02, ground + H * .05, size * 1.06, 1, () => standSinger(ctx, f));
}
/** One guitarist, close enough to see the hands. For solos. */
function soloist(ctx, W, H, f) {
  const size = Math.min(H * 1.3, W * 1.4), left = f.seed % 2 ? 1 : -1;
  backlight(ctx, W, H, f, W * (.5 + left * .08), H * .4, Math.max(W, H) * .55, .55 + f.level * .25 + f.kick * .25);
  ctx.strokeStyle = f.pal.fg; ctx.lineWidth = H * .002;
  for (let k = 0; k < 6; k++) { ctx.globalAlpha = .12 + f.band(k / 6) * .4; ctx.beginPath(); for (let i = 0; i <= 80; i++) { const x = i / 80; ctx.lineTo(x * W, H * (.3 + k * .075) + Math.sin(x * 50 + f.t * 24 + k) * f.band(k / 6) * H * .02 * Math.sin(x * Math.PI)); } ctx.stroke(); }
  ctx.globalAlpha = 1; ctx.fillStyle = shadow(f);
  at(ctx, W * (.5 - left * .03), H * 1.36, size, left, () => guitarist(ctx, f, f.seed % 5));
}
/** Hands in the air, and a stage a long way off. */
function crowd(ctx, W, H, f) {
  backlight(ctx, W, H, f, W / 2, H * .42, Math.max(W, H) * .5, .5 + f.level * .3 + f.kick * .3);
  ctx.fillStyle = shadow(f); ctx.fillRect(0, H * .56, W, H); at(ctx, W / 2, H * .57, H * .2, 1, () => standSinger(ctx, { ...f, sing: .6 }));
  for (let row = 0; row < 4; row++) {
    ctx.fillStyle = mix(shadow(f), f.pal.a, .3 - row * .1); const size = H * (.13 + row * .055), n = Math.ceil(W / size / .72);
    for (let i = -1; i <= n; i++) {
      const id = i + row * 40, hop = Math.max(f.kick * (.5 + hash(id + 9, 3) * .5), .15 * Math.abs(Math.sin(f.flow * 2 + id))) * size * .22 * f.drive, x = (i + hash(id + 9, 5) * .5) * size * .72, y = H * (.66 + row * .115) - hop;
      ctx.beginPath(); ctx.arc(x, y, size * .17, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.ellipse(x, y + size * .52, size * .34, size * .36, 0, 0, TAU); ctx.fill(); ctx.fillRect(x - size * .34, y + size * .5, size * .68, H);
      if (hash(id + 9, 7) > .45) { const s = hash(id, 8) > .5 ? 1 : -1, wave = Math.sin(f.flow * 1.8 + id) * .1; limb(ctx, x + s * size * .22, y + size * .35, size * .075, x + s * size * (.3 + wave), y - size * .12, size * .055); limb(ctx, x + s * size * (.3 + wave), y - size * .12, size * .055, x + s * size * (.24 + wave * 2.2), y - size * .5, size * .05); }
    }
  }
}
function street(ctx, W, H, f, pace) {
  const ground = H * .82; fade(ctx, W, H, mix(f.pal.bg, f.pal.ink, .3), mix(f.pal.bg, f.pal.c, .75));
  for (let d = 0; d < 3; d++) { // houses, slower the further away
    ctx.fillStyle = mix(mix(f.pal.bg, f.pal.c, .62 - d * .2), shadow(f), .18 + d * .26); const w = W * (.1 + d * .05), go = f.flow * pace * W * (.012 + d * .018), first = Math.floor(go / w);
    for (let i = first; i < first + W / w + 2; i++) { const h = H * (.2 + hash(i & 255, d + 3) * .26 - d * .04), x = i * w - go; ctx.fillRect(x, ground - h, w * .96, h); if (d === 1 && hash(i & 255, 12) > .55) { ctx.save(); ctx.fillStyle = f.pal.a; ctx.globalAlpha = .5; ctx.fillRect(x + w * .3, ground - h * .7, w * .1, H * .025); ctx.restore(); } }
  }
  const gap = W * .62, go = f.flow * pace * W * .11, first = Math.floor(go / gap);
  for (let i = first; i < first + 3; i++) { const x = i * gap - go + W * .1, g = ctx.createRadialGradient(x + W * .03, H * .3, 0, x + W * .03, H * .3, H * .42); g.addColorStop(0, f.pal.fg); g.addColorStop(.08, f.pal.a); g.addColorStop(1, f.pal.a + '00'); ctx.globalAlpha = .55; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; ctx.fillStyle = shadow(f); ctx.fillRect(x - W * .002, H * .285, W * .004, H); ctx.fillRect(x, H * .28, W * .034, H * .008); }
  ctx.fillStyle = shadow(f); ctx.fillRect(0, ground, W, H);
  return ground;
}
/** Somebody walking home. */
function walker(ctx, W, H, f) {
  const ground = street(ctx, W, H, f, .55), size = H * .42, w = f.flow * 2.7, foot = o => { const u = fract((w + o) / TAU); return u < .5 ? [lerp(.15, -.15, u * 2), 0] : [lerp(-.15, .15, (u - .5) * 2), -Math.sin((u - .5) * TAU) * .055]; };
  const bob = Math.abs(Math.sin(w)) * .012, sad = f.seed % 3, umbrella = sad !== 0;
  ctx.fillStyle = shadow(f);
  at(ctx, W * .46, ground + H * .012, size, 1, () => { person(ctx, { hip: [0, -.485 - bob], lean: .07, nod: umbrella ? .1 : .42, hair: sad === 1 ? 'long' : 'short', coat: .2, wind: -.5 + Math.sin(f.flow * 1.3) * .25, feet: [foot(0), foot(Math.PI)], elbows: [1, 1], hands: [[umbrella ? .13 : -.04 + Math.sin(w) * .06, umbrella ? -.72 : -.47], [.02 - Math.sin(w) * (umbrella ? .1 : .03), -.47]] }); if (umbrella) { ctx.fillRect(.126, -1.13, .009, .43); ctx.beginPath(); ctx.moveTo(-.2, -1.0); ctx.quadraticCurveTo(-.14, -1.21, .13, -1.22); ctx.quadraticCurveTo(.4, -1.21, .46, -1.0); for (let i = 0; i < 4; i++) ctx.quadraticCurveTo(.46 - (i + .5) * .165, -1.045, .46 - (i + 1) * .165, -1.0); ctx.fill(); } });
  ctx.lineCap = 'round'; ctx.strokeStyle = f.pal.fg; ctx.globalAlpha = .2; ctx.lineWidth = H * .0014; ctx.beginPath();
  for (let i = 0; i < 110; i++) { const y = fract(hash(i, 3) + f.flow * (.8 + hash(i, 8) * .4)) * 1.15 - .1, x = hash(i, 5) * 1.1; ctx.moveTo(x * W, y * H); ctx.lineTo(x * W - H * .018, (y + .06) * H); } ctx.stroke(); ctx.globalAlpha = 1;
}
/** Falling, slowly, for as long as it takes. */
function faller(ctx, W, H, f) {
  backlight(ctx, W, H, f, W * .5, H * .1, Math.max(W, H) * .8, .35 + f.level * .3);
  const s = H * .55, turn = Math.sin(f.flow * .22 + f.seed) * .5 + 2.5, d = Math.sin(f.flow * .9) * .04;
  ctx.fillStyle = f.pal.fg; for (let i = 0; i < 46; i++) { const y = 1.1 - fract(hash(i, 3) + f.flow * (.1 + hash(i, 6) * .22)) * 1.2, x = hash(i, 9), l = .02 + hash(i, 6) * .06; ctx.globalAlpha = .12 + hash(i, 4) * .2; ctx.fillRect(x * W, y * H, H * .0022, l * H); }
  ctx.globalAlpha = 1; ctx.fillStyle = shadow(f); ctx.save(); ctx.translate(W * .5 + Math.sin(f.flow * .3) * W * .05, H * .5 + Math.sin(f.flow * .5) * H * .03); ctx.rotate(turn); ctx.scale(s, s); ctx.translate(0, .5);
  person(ctx, { hip: [0, -.5], lean: -.22 + d, nod: -.45, hair: 'long', coat: .17, wind: .9 + Math.sin(f.flow * 3) * .2, feet: [[-.12 + d, -.1], [.17, -.06 - d]], knees: [-1, -1], elbows: [-1, 1], hands: [[-.27, -1.0 + d * 2], [.2, -1.06 - d * 2]] }); ctx.restore();
}
/** Alone in one circle of light. */
function dancer(ctx, W, H, f) {
  const ground = H * .84, size = H * .62, t = f.flow * .85, a = Math.sin(t), b = Math.sin(t * .5 + 1), up = clamp(.5 + Math.sin(t * .7) * .7);
  fade(ctx, W, H, f.pal.bg, mix(f.pal.bg, f.pal.c, .3)); const g = ctx.createLinearGradient(0, 0, 0, ground); g.addColorStop(0, f.pal.a); g.addColorStop(1, mix(f.pal.a, f.pal.bg, .45));
  ctx.globalAlpha = .7 + f.level * .2; ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(W * .5 - H * .03, 0); ctx.lineTo(W * .5 + H * .03, 0); ctx.lineTo(W * .5 + H * .52, ground); ctx.ellipse(W * .5, ground, H * .52, H * .07, 0, 0, Math.PI); ctx.lineTo(W * .5 - H * .52, ground); ctx.fill(); ctx.globalAlpha = 1;
  ctx.fillStyle = shadow(f); at(ctx, W * .5 + b * H * .1, ground + H * .01, size, Math.cos(t * .5) > 0 ? 1 : -1, () => person(ctx, { hip: [a * .03, -.5 - up * .015], lean: a * .22, nod: -.25 * up + .15, hair: f.seed % 2 ? 'tied' : 'long', coat: .2, wind: -a * 1.2, elbows: [-1, 1], knees: [-1, -1], feet: [[-.03, 0], [lerp(.1, .34, up), -.24 * up ** 2]], hands: [[-.22 - a * .05, lerp(-.62, -1.02, 1 - up)], [.22 - a * .05, lerp(-.6, -1.12, up)]] }));
}

/**
 * A singer's face from the side, for behind the words. The jaw drops on every word: f.sing
 * is 0 with the mouth shut, 1 wide open.
 */
export function vocalist(ctx, W, H, f) {
  const side = f.seed % 2 ? 1 : -1, s = Math.min(H * .92, W * .8), x = W * (H > W ? .5 : .5 + side * .27), y = H * (H > W ? .74 : .5) + Math.sin(f.flow * .9) * H * .008, open = f.sing;
  backlight(ctx, W, H, f, x - side * s * .3, y - H * .05, Math.max(W, H) * .5, .4 + f.level * .25 + f.kick * .12);
  ctx.save(); ctx.translate(x, y); ctx.scale(-side * s, s); ctx.rotate(-.05 - open * .13 + Math.sin(f.flow * .7) * .02);
  const face = () => { // forehead to upper lip, back of the head, neck
    ctx.beginPath(); ctx.moveTo(.13, -.2); ctx.bezierCurveTo(.145, -.16, .14, -.13, .138, -.105); ctx.quadraticCurveTo(.165, -.065, .182, -.035); ctx.quadraticCurveTo(.182, -.02, .15, -.016); ctx.quadraticCurveTo(.158, 0, .153, .012); ctx.quadraticCurveTo(.12, .022, .07, .022); ctx.lineTo(.0, .1); ctx.bezierCurveTo(.02, .2, .03, .3, .16, .4); ctx.lineTo(.2, .8); ctx.lineTo(-.6, .8); ctx.bezierCurveTo(-.5, .42, -.22, .42, -.18, .3); ctx.bezierCurveTo(-.15, .18, -.2, .06, -.2, -.08); ctx.bezierCurveTo(-.2, -.36, .1, -.36, .13, -.2); ctx.fill();
    ctx.save(); ctx.translate(-.01, -.0); ctx.rotate(open * .36); ctx.translate(.01, 0); // the jaw hangs from just under the ear
    ctx.beginPath(); ctx.moveTo(.15, .02); ctx.quadraticCurveTo(.158, .036, .142, .046); ctx.quadraticCurveTo(.15, .075, .128, .1); ctx.quadraticCurveTo(.09, .125, .0, .11); ctx.lineTo(-.08, .05); ctx.lineTo(-.02, .0); ctx.lineTo(.08, .026); ctx.closePath(); ctx.fill(); ctx.restore();
    const w = Math.sin(f.flow * .8) * .02; ctx.beginPath(); // hair
    if (f.seed % 3) { ctx.moveTo(.136, -.19); ctx.bezierCurveTo(.12, -.4, -.28, -.4, -.25, -.06); ctx.bezierCurveTo(-.25, .15, -.33 + w, .3, -.3 + w * 2, .52); ctx.bezierCurveTo(-.2 + w, .5, -.1, .32, -.075, .1); ctx.bezierCurveTo(-.03, -.02, .02, -.12, .136, -.19); }
    else { ctx.moveTo(.15, -.2); ctx.bezierCurveTo(.13, -.4, -.24, -.38, -.225, -.08); ctx.quadraticCurveTo(-.22, .02, -.16, .05); ctx.quadraticCurveTo(-.07, -.02, -.05, -.12); ctx.quadraticCurveTo(.05, -.14, .15, -.2); }
    ctx.fill();
  };
  const mic = () => { ctx.save(); ctx.translate(.285, .075); ctx.rotate(.75); ctx.beginPath(); ctx.ellipse(0, 0, .042, .036, 0, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.moveTo(.03, -.026); ctx.lineTo(.27, -.018); ctx.lineTo(.27, .018); ctx.lineTo(.03, .026); ctx.fill(); ctx.restore(); ctx.beginPath(); ctx.arc(.4, .2, .05, 0, TAU); ctx.fill(); limb(ctx, .41, .21, .045, .32, .8, .075); };
  ctx.fillStyle = mix(f.pal.a, f.pal.fg, .55); ctx.save(); ctx.translate(.006, -.005); face(); mic(); ctx.restore(); // a thin edge of light
  ctx.fillStyle = shadow(f); face(); mic(); ctx.restore();
}

export const PEOPLE = { band: [band, .65], soloist: [soloist, .7], crowd: [crowd, .85], walker: [walker, .15], faller: [faller, .3], dancer: [dancer, .35] };
