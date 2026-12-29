// Just enough of the MP4 format to put one H.264 track and one AAC track in a file.
// An MP4 is boxes inside boxes: 4 bytes of size, 4 letters of name, then the contents.
const u8 = (...n) => Uint8Array.from(n);
const u16 = n => u8(n >> 8 & 255, n & 255);
const u32 = n => u8(n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255);
const text = s => Uint8Array.from(s, c => c.charCodeAt(0));
const zeros = n => new Uint8Array(n);

function join(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
const box = (name, ...parts) => { const body = join(parts); return join([u32(body.length + 8), text(name), body]); };
const full = (name, flags, ...parts) => box(name, u32(flags), ...parts); // boxes that carry a version + flags
const numbers = list => {
  const view = new DataView(new ArrayBuffer(list.length * 4));
  list.forEach((n, i) => view.setUint32(i * 4, n));
  return new Uint8Array(view.buffer);
};
const MATRIX = numbers([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000]); // "don't rotate anything"

function avc1({ width, height, config }) {
  return box('avc1', zeros(6), u16(1), zeros(16), u16(width), u16(height), u32(0x480000), u32(0x480000),
    zeros(4), u16(1), zeros(32), u16(24), u16(0xffff), box('avcC', config));
}
function mp4a({ channels, rate, config }) {
  const tag = (id, ...parts) => { const body = join(parts); return join([u8(id, body.length), body]); };
  const esds = tag(3, u16(1), u8(0), tag(4, u8(0x40, 0x15), zeros(3), u32(0), u32(0), tag(5, config)), tag(6, u8(2)));
  return box('mp4a', zeros(6), u16(1), zeros(8), u16(channels), u16(16), zeros(4), u32(rate * 65536), full('esds', 0, esds));
}

/** track = { kind, samples: [{ data, key }], ticks: per sample, scale: ticks per second, ...codec info } */
function trak(track, id, offsets, perChunk) {
  const { samples, ticks, scale, kind } = track, video = kind === 'video';
  const length = samples.length * ticks, last = samples.length - (offsets.length - 1) * perChunk;
  const keys = samples.flatMap((s, i) => s.key ? [i + 1] : []);
  const runs = last === perChunk || offsets.length === 1
    ? [1, offsets.length === 1 ? last : perChunk, 1]
    : [1, perChunk, 1, offsets.length, last, 1];
  return box('trak',
    full('tkhd', 3, u32(0), u32(0), u32(id), u32(0), u32(Math.round(length / scale * 1000)), zeros(8), u16(0), u16(0),
      u16(video ? 0 : 0x100), u16(0), MATRIX, u32(video ? track.width * 65536 : 0), u32(video ? track.height * 65536 : 0)),
    box('mdia',
      full('mdhd', 0, u32(0), u32(0), u32(scale), u32(length), u16(0x55c4), u16(0)),
      full('hdlr', 0, u32(0), text(video ? 'vide' : 'soun'), zeros(12), text('track\0')),
      box('minf',
        video ? full('vmhd', 1, zeros(8)) : full('smhd', 0, zeros(4)),
        box('dinf', full('dref', 0, u32(1), full('url ', 1))),
        box('stbl',
          full('stsd', 0, u32(1), video ? avc1(track) : mp4a(track)),
          full('stts', 0, u32(1), u32(samples.length), u32(ticks)),
          ...(video ? [full('stss', 0, u32(keys.length), numbers(keys))] : []),
          full('stsc', 0, u32(runs.length / 3), numbers(runs)),
          full('stsz', 0, u32(0), u32(samples.length), numbers(samples.map(s => s.data.length))),
          full('stco', 0, u32(offsets.length), numbers(offsets))))));
}

export function makeMp4(tracks) {
  // Sound and picture take turns in the file, a second of each, so players don't have to jump around.
  const perChunk = tracks.map(t => Math.max(1, Math.round(t.scale / t.ticks)));
  const order = [], sizes = tracks.map(() => []);
  const chunks = Math.max(...tracks.map((t, i) => Math.ceil(t.samples.length / perChunk[i])));
  for (let c = 0; c < chunks; c++) tracks.forEach((t, i) => {
    const part = t.samples.slice(c * perChunk[i], (c + 1) * perChunk[i]);
    if (!part.length) return;
    sizes[i].push([order.length, part.reduce((n, s) => n + s.data.length, 0)]);
    order.push(part);
  });
  const lengths = order.map(part => part.reduce((n, s) => n + s.data.length, 0));

  const head = box('ftyp', text('isom'), u32(512), text('isomiso2avc1mp41'));
  const moov = start => {
    const at = [];
    lengths.reduce((sum, n, i) => (at[i] = sum, sum + n), start);
    const longest = Math.max(...tracks.map(t => t.samples.length * t.ticks / t.scale));
    return box('moov',
      full('mvhd', 0, u32(0), u32(0), u32(1000), u32(Math.round(longest * 1000)), u32(0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(tracks.length + 1)),
      ...tracks.map((t, i) => trak(t, i + 1, sizes[i].map(([n]) => at[n]), perChunk[i])));
  };
  // The index has to know where the data starts, which depends on how big the index is.
  // Its size doesn't change with the numbers in it though, so build it twice.
  const start = head.length + moov(0).length + 8;
  const total = lengths.reduce((a, b) => a + b, 0);
  return new Blob([head, moov(start), u32(total + 8), text('mdat'), ...order.flat().map(s => s.data)], { type: 'video/mp4' });
}
