// The original video, or any clip, behind the words.
//
//   readMp4     finds the pictures inside an MP4 without loading the whole thing
//   Reel        gives you the exact picture at a time, for rendering. Used by the workers
//   drawFootage puts one picture on the canvas with a filter over it
//
// The preview doesn't need the first two, it just plays a <video>. See studio.js.
import { clamp, mix } from './paint.js';

export const FILTERS = {
  dark: 'just darker', mono: 'black and white', tint: 'the section\'s colours', dream: 'soft glow', gritty: 'gritty', mosaic: 'mosaic', none: 'no filter',
};

// ---- finding the pictures ----

const name = (v, at) => String.fromCharCode(v.getUint8(at), v.getUint8(at + 1), v.getUint8(at + 2), v.getUint8(at + 3));
/** The boxes inside a piece of an MP4: [{ type, at, end }], at is where the contents start. */
function boxes(v, from = 0, to = v.byteLength) {
  const out = [];
  for (let p = from; p + 8 <= to;) {
    let size = v.getUint32(p), head = 8;
    if (size === 1) { size = Number(v.getBigUint64(p + 8)); head = 16; } else if (size === 0) size = to - p;
    if (size < head) break;
    out.push({ type: name(v, p + 4), at: p + head, end: Math.min(to, p + size) });
    p += size;
  }
  return out;
}
const inside = (v, box, ...path) => path.reduce((b, type) => b && boxes(v, b.at, b.end).find(c => c.type === type), box);
const hex = n => n.toString(16).padStart(2, '0');

/** What kind of video it is, in the words the decoder wants to hear. */
function codecOf(v, entry) {
  const inner = boxes(v, entry.at + 78, entry.end), find = t => inner.find(b => b.type === t), raw = b => new Uint8Array(v.buffer.slice(v.byteOffset + b.at, v.byteOffset + b.end));
  const size = { width: v.getUint16(entry.at + 24), height: v.getUint16(entry.at + 26) };
  if (find('avcC')) { const d = raw(find('avcC')); return { ...size, codec: `avc1.${hex(d[1])}${hex(d[2])}${hex(d[3])}`, description: d }; }
  if (find('av1C')) { const d = raw(find('av1C')); return { ...size, codec: `av01.${d[1] >> 5}.${String(d[1] & 31).padStart(2, '0')}${d[2] >> 7 ? 'H' : 'M'}.${d[2] >> 6 & 1 ? 10 : '08'}` }; }
  if (find('hvcC')) {
    const d = raw(find('hvcC')), space = ['', 'A', 'B', 'C'][d[1] >> 6]; let bits = 0;
    for (let i = 0; i < 32; i++) if (((d[2] << 24 | d[3] << 16 | d[4] << 8 | d[5]) >>> i) & 1) bits |= 1 << (31 - i);
    const rest = [...d.slice(6, 12)]; while (rest.length && !rest.at(-1)) rest.pop();
    return { ...size, codec: ['hvc1', space + (d[1] & 31), (bits >>> 0).toString(16), (d[1] >> 5 & 1 ? 'H' : 'L') + d[12], ...rest.map(b => b.toString(16))].join('.'), description: d };
  }
  if (find('vpcC')) { const d = raw(find('vpcC')); return { ...size, codec: `vp09.${String(d[4]).padStart(2, '0')}.${String(d[5]).padStart(2, '0')}.${String(d[6] >> 4).padStart(2, '0')}` }; }
  return null;
}

/** Tables in a normal MP4: one long list of everything, at the front or the back. */
function fromTables(v, stbl, scale) {
  const get = t => { const b = inside(v, stbl, t); return b && { n: v.getUint32(b.at + 4), at: b.at + 8, version: v.getUint8(b.at) }; };
  const u = (b, i) => v.getUint32(b.at + i * 4), stts = get('stts'), ctts = get('ctts'), stss = get('stss'), stsc = get('stsc'), sizes = inside(v, stbl, 'stsz'), stco = get('stco'), co64 = get('co64');
  const same = v.getUint32(sizes.at + 4), count = v.getUint32(sizes.at + 8), out = [], keys = stss && new Set(Array.from({ length: stss.n }, (_, i) => u(stss, i) - 1));
  let time = 0, k = 0;
  for (let r = 0; r < stts.n; r++) for (let i = u(stts, r * 2), d = u(stts, r * 2 + 1); i > 0 && k < count; i--) { out.push({ dts: time, lasts: d, late: 0, size: same || v.getUint32(sizes.at + 12 + k * 4), key: !keys || keys.has(k) }); time += d; k++; }
  if (ctts) for (let r = 0, i = 0; r < ctts.n; r++) for (let n = u(ctts, r * 2), by = ctts.version ? v.getInt32(ctts.at + r * 8 + 4) : u(ctts, r * 2 + 1); n > 0 && i < out.length; n--) out[i++].late = by;
  const chunks = (co64 || stco).n;
  for (let c = 0, r = 0, i = 0; c < chunks; c++) {
    if (r + 1 < stsc.n && c + 1 >= u(stsc, (r + 1) * 3)) r++;
    let at = co64 ? Number(v.getBigUint64(co64.at + c * 8)) : u(stco, c);
    for (let n = u(stsc, r * 3 + 1); n > 0 && i < out.length; n--) { out[i].at = at; at += out[i++].size; }
  }
  return out.filter(s => s.at !== undefined).map(s => ({ at: s.at, size: s.size, key: s.key, time: (s.dts + s.late) / scale, lasts: s.lasts / scale }));
}

/** Streaming MP4s, which is what YouTube has: a little table in front of every few seconds. */
function fromFragment(v, moofAt, id, scale, defaults, clock) {
  const out = [];
  for (const traf of boxes(v, 8).filter(b => b.type === 'traf')) {
    const tfhd = inside(v, traf, 'tfhd'), flags = v.getUint32(tfhd.at) & 0xffffff;
    if (v.getUint32(tfhd.at + 4) !== id) continue;
    let p = tfhd.at + 8, base = moofAt, { lasts, size, flag } = defaults;
    if (flags & 1) { base = Number(v.getBigUint64(p)); p += 8; }
    if (flags & 2) p += 4;
    if (flags & 8) { lasts = v.getUint32(p); p += 4; }
    if (flags & 16) { size = v.getUint32(p); p += 4; }
    if (flags & 32) flag = v.getUint32(p);
    const tfdt = inside(v, traf, 'tfdt');
    if (tfdt) clock.now = v.getUint8(tfdt.at) ? Number(v.getBigUint64(tfdt.at + 4)) : v.getUint32(tfdt.at + 4);
    let at = base;
    for (const run of boxes(v, traf.at, traf.end).filter(b => b.type === 'trun')) {
      const f = v.getUint32(run.at) & 0xffffff, signed = v.getUint8(run.at), n = v.getUint32(run.at + 4);
      let q = run.at + 8, first = null;
      if (f & 1) { at = base + v.getInt32(q); q += 4; }
      if (f & 4) { first = v.getUint32(q); q += 4; }
      for (let i = 0; i < n; i++) {
        const s = { lasts, size, flag: i || first === null ? flag : first, late: 0 };
        if (f & 0x100) { s.lasts = v.getUint32(q); q += 4; }
        if (f & 0x200) { s.size = v.getUint32(q); q += 4; }
        if (f & 0x400) { s.flag = v.getUint32(q); q += 4; }
        if (f & 0x800) { s.late = signed ? v.getInt32(q) : v.getUint32(q); q += 4; }
        out.push({ at, size: s.size, key: !(s.flag & 0x10000), time: (clock.now + s.late) / scale, lasts: s.lasts / scale });
        at += s.size; clock.now += s.lasts;
      }
    }
  }
  return out;
}

/** blob: an MP4 file. Resolves to { codec, description, width, height, duration, samples }. */
export async function readMp4(blob) {
  const view = async (from, to) => new DataView(await blob.slice(from, to).arrayBuffer());
  const samples = [];
  let info = null, id, scale, defaults = { lasts: 0, size: 0, flag: 0 };
  const clock = { now: 0 };
  for (let p = 0; p + 8 <= blob.size;) { // hop from box to box, and only read the ones with tables in them
    const head = await view(p, p + 16), type = name(head, 4);
    let size = head.getUint32(0);
    if (size === 1) size = Number(head.getBigUint64(8)); else if (size === 0) size = blob.size - p;
    if (size < 8) break;
    if (type === 'moov') {
      const v = await view(p, p + size), moov = { at: 8, end: v.byteLength };
      for (const trak of boxes(v, 8).filter(b => b.type === 'trak')) {
        const hdlr = inside(v, trak, 'mdia', 'hdlr');
        if (!hdlr || name(v, hdlr.at + 8) !== 'vide') continue;
        const stbl = inside(v, trak, 'mdia', 'minf', 'stbl'), stsd = inside(v, stbl, 'stsd'), mdhd = inside(v, trak, 'mdia', 'mdhd'), tkhd = inside(v, trak, 'tkhd');
        info = codecOf(v, boxes(v, stsd.at + 8, stsd.end)[0]);
        scale = v.getUint32(mdhd.at + (v.getUint8(mdhd.at) ? 20 : 12)); id = v.getUint32(tkhd.at + (v.getUint8(tkhd.at) ? 20 : 12));
        samples.push(...fromTables(v, stbl, scale));
        for (const trex of boxes(v, inside(v, moov, 'mvex')?.at ?? 0, inside(v, moov, 'mvex')?.end ?? 0)) if (trex.type === 'trex' && v.getUint32(trex.at + 4) === id) defaults = { lasts: v.getUint32(trex.at + 12), size: v.getUint32(trex.at + 16), flag: v.getUint32(trex.at + 20) };
        break;
      }
    } else if (type === 'moof' && info) samples.push(...fromFragment(await view(p, p + size), p, id, scale, defaults, clock));
    p += size;
  }
  if (!info || !samples.length) throw new Error('That video can\'t be used. An MP4 file works best.');
  // some files start a bit after zero, players hide that and so do we
  const zero = Math.min(...samples.slice(0, 40).map(s => s.time));
  for (const s of samples) s.time -= zero;
  return { ...info, samples, duration: Math.max(...samples.slice(-40).map(s => s.time + s.lasts)) };
}

// ---- the exact picture at a moment ----

export class Reel {
  constructor(blob, info) {
    Object.assign(this, { blob, info, queue: [], current: null, fed: 0, decoder: null, problem: null });
    this.keys = info.samples.flatMap((s, i) => s.key ? [i] : []);
  }
  keyBefore(time) { return this.keys.findLast(i => this.info.samples[i].time <= time + .001) ?? this.keys[0] ?? 0; }
  begin(at) {
    if (this.decoder && this.decoder.state !== 'closed') this.decoder.close();
    this.queue.forEach(f => f.close()); this.queue = [];
    this.decoder = new VideoDecoder({ output: f => this.queue.push(f), error: e => { this.problem ||= e; } });
    const { codec, description, width, height } = this.info;
    this.decoder.configure({ codec, codedWidth: width, codedHeight: height, ...description && { description }, hardwareAcceleration: 'prefer-software' });
    this.fed = at; this.done = false;
  }
  /** Afterwards current is the picture that's on screen at this time. */
  async load(time) {
    const { samples } = this.info, want = time + .002, from = this.keyBefore(time), at = f => f.timestamp / 1e6;
    if (this.current && at(this.current) <= want && this.shown > want) return;
    // backwards, or so far ahead that it's quicker to jump
    if (!this.decoder || (this.current && at(this.current) > want) || from > this.fed) this.begin(from);
    while (!this.queue.some(f => at(f) > want) && !this.done) {
      if (this.problem) throw new Error(`The video can't be decoded: ${this.problem.message}`);
      if (this.fed < samples.length) {
        const batch = samples.slice(this.fed, this.fed + 12), lo = Math.min(...batch.map(s => s.at)), hi = Math.max(...batch.map(s => s.at + s.size));
        const data = new Uint8Array(await this.blob.slice(lo, hi).arrayBuffer());
        for (const s of batch) this.decoder.decode(new EncodedVideoChunk({ type: s.key ? 'key' : 'delta', timestamp: Math.round(s.time * 1e6), duration: Math.round(s.lasts * 1e6), data: data.subarray(s.at - lo, s.at - lo + s.size) }));
        this.fed += batch.length;
        while (this.decoder.decodeQueueSize > 4 && !this.problem) await new Promise(r => setTimeout(r, 1));
      } else { await this.decoder.flush(); this.done = true; }
    }
    while (this.queue.length && at(this.queue[0]) <= want) { this.current?.close(); this.current = this.queue.shift(); }
    this.current ||= this.queue.shift() || null;
    this.shown = this.queue.length ? at(this.queue[0]) : Infinity;
  }
}

// ---- on the canvas ----

/**
 * picture: a <video>, VideoFrame or anything else drawImage takes. how: see VIDEO in sections.js.
 * Everything happens on a smaller canvas first. It's going to be dark and behind words anyway.
 */
export function drawFootage(ctx, W, H, picture, how, pal, pad) {
  ctx.fillStyle = mix(pal.bg, '#000000', .5); ctx.fillRect(0, 0, W, H);
  const wide = picture?.displayWidth || picture?.videoWidth || picture?.width, high = picture?.displayHeight || picture?.videoHeight || picture?.height;
  if (wide && high) {
    const { filter, strength, blur, zoom } = how, tiles = filter === 'mosaic' ? 150 - strength * 118 : 0;
    const k = Math.min(1, tiles ? tiles / Math.min(W, H) : 720 / Math.min(W, H) / (1 + blur * 26)), w = Math.max(8, Math.round(W * k)), h = Math.max(8, Math.round(H * k)), x = pad(w, h, 'footage');
    const s = Math.max(w / wide, h / high) * zoom;
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'medium';
    x.drawImage(picture, (w - wide * s) / 2, (h - high * s) / 2, wide * s, high * s);
    const lay = (mode, color, much) => { x.globalCompositeOperation = mode; x.globalAlpha = clamp(much); x.fillStyle = color; x.fillRect(0, 0, w, h); };
    if (filter === 'mono' || filter === 'tint') lay('saturation', '#808080', filter === 'tint' ? 1 : strength);
    if (filter === 'tint') { lay('multiply', mix(pal.a, '#ffffff', .25), strength); lay('lighten', mix(pal.bg, pal.c, .35), strength); }
    if (filter === 'gritty') { lay('saturation', '#808080', strength * .65); x.globalCompositeOperation = 'hard-light'; x.globalAlpha = strength * .8; x.drawImage(x.canvas, 0, 0); }
    if (filter === 'dream') { const y = pad(Math.ceil(w / 14), Math.ceil(h / 14), 'glow'); y.imageSmoothingEnabled = true; y.drawImage(x.canvas, 0, 0, y.canvas.width, y.canvas.height); x.globalCompositeOperation = 'screen'; x.globalAlpha = strength * .8; x.drawImage(y.canvas, 0, 0, w, h); }
    ctx.save();
    ctx.imageSmoothingEnabled = !tiles; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(x.canvas, 0, 0, W, H);
    ctx.restore();
  }
  ctx.save(); ctx.fillStyle = mix('#000000', pal.bg, .35); ctx.globalAlpha = clamp(how.dim, 0, .95); ctx.fillRect(0, 0, W, H); ctx.restore();
}
