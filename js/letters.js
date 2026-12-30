// Words. Give this a style name and some text and it draws it.
// The styles are in fonts.js, the ways of building them in pens.js, the raw shapes in glyphs.js.
import { STYLES } from './fonts.js';
import { BONES } from './glyphs.js';
import { clamp } from './paint.js';
export { STYLES };

const tidy = { '\u2019': "'", '\u2018': "'", '&': '+', '\u2026': '...', '\u2013': '-', '\u2014': '-', ß: 'SS', ø: 'O', Ø: 'O', æ: 'AE', œ: 'OE', ł: 'L', đ: 'D', ı: 'I' };

/** Capitals only, accents off, and drop symbols nobody drew. */
export function clean(word) {
  return [...word].map(ch => tidy[ch] ?? ch).join('').normalize('NFD').replace(/\p{M}/gu, m => /[\u0300-\u036f]/.test(m) ? '' : m)
    .normalize('NFC').toUpperCase().replace(/[^\p{L}\p{M}\p{N}.,'!?\-+:()]/gu, '');
}

// Hindi, Korean, Arabic, Japanese... I haven't drawn those alphabets. Rather than
// leave holes, those words use the computer's own font in the style's colours.
const isDrawn = text => [...text].every(ch => BONES[ch]);
const SYSTEM = '900 100px system-ui, "Nirmala UI", "Malgun Gothic", "Yu Gothic UI", sans-serif';
const ruler = new OffscreenCanvas(1, 1).getContext('2d'); // workers have no document
ruler.font = SYSTEM;

/** Width of a word when it's 1 unit tall. */
export function measure(style, text) {
  if (!isDrawn(text)) return ruler.measureText(text).width / 100 * 1.1;
  const s = STYLES[style];
  return [...text].reduce((sum, ch) => sum + s.width(ch) + s.gap, -s.gap);
}

/**
 * Draw a word with its top left corner at x, y.
 *   age    seconds since it was sung. Letters come in one after another, but the whole
 *          word is always up within a fifth of a second, or it stops feeling in time.
 *   act    optional, moves single letters around: act(ctx, i, count, width)
 */
export function drawWord(ctx, style, text, x, y, height, look) {
  const s = STYLES[style], { age = 9, stretch = 1, act } = look;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(height, height * stretch);
  if (isDrawn(text)) {
    const letters = [...text], late = Math.min(.022, .1 / letters.length);
    for (let pass = 0; pass < (s.passes || 1); pass++) { // shadows first, when a style has long ones
    let at = 0;
    letters.forEach((ch, index) => {
      const grow = clamp((age - index * late) / .17), w = s.width(ch);
      if (grow > 0) {
        ctx.save();
        ctx.translate(at, 0);
        if (act) { ctx.translate(w / 2, .5); act(ctx, index, letters.length, w); ctx.translate(-w / 2, -.5); }
        s.draw(ctx, ch, { ...look, grow, index, pass: s.passes > 1 ? pass : undefined });
        ctx.restore();
      }
      at += w + s.gap;
    });
    }
  } else {
    if (act) { const w = measure(style, text); ctx.translate(w / 2, .5); act(ctx, 0, 1, w); ctx.translate(-w / 2, -.5); }
    ctx.scale(.011, .011);
    ctx.globalAlpha *= clamp(age / .1);
    ctx.font = SYSTEM; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.lineWidth = 14; ctx.strokeStyle = look.ink; ctx.strokeText(text, 0, 48);
    ctx.fillStyle = look.face; ctx.fillText(text, 0, 48);
  }
  ctx.restore();
}
