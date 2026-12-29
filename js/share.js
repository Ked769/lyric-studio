// A session is a list of events, each starting with the milliseconds since the one before:
//   [dt, 't', at, removed, inserted]  text edit
//   [dt, 'w', key]                    word switched on ('' = off)
//   [dt, 'm', x, y]                   pointer, in thousandths of the window
// It travels in the link's #fragment, so it never reaches a server.
const MAX_GAP = 1200, MAX_MOVES = 1200;

export function createRecorder() {
  let events = [], last = 0, moves = 0;
  const add = (...e) => {
    const now = performance.now();
    events.push([events.length ? Math.round(Math.min(now - last, MAX_GAP)) : 0, ...e]);
    last = now;
  };
  return {
    text(before, after) {
      let a = 0, b = 0;
      const max = Math.min(before.length, after.length);
      while (a < max && before[a] === after[a]) a++;
      while (b < max - a && before[before.length - 1 - b] === after[after.length - 1 - b]) b++;
      add('t', a, before.length - a - b, after.slice(a, after.length - b));
    },
    word: key => add('w', key || ''),
    move(x, y) { if (moves++ < MAX_MOVES) add('m', Math.round(x * 1000), Math.round(y * 1000)); },
    load(list) { events = list.slice(); moves = list.filter(e => e[1] === 'm').length; last = performance.now(); },
    reset() { events = []; moves = 0; },
    get events() { return events; },
  };
}

const pipe = (data, stream) => new Response(new Blob([data]).stream().pipeThrough(stream));

export async function encode(events) {
  const buf = await pipe(JSON.stringify(events), new CompressionStream('deflate-raw')).arrayBuffer();
  let s = '';
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export async function decode(code) {
  const bytes = Uint8Array.from(atob(code.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
  const list = JSON.parse(await pipe(bytes, new DecompressionStream('deflate-raw')).text());
  const num = Number.isFinite;
  const ok = Array.isArray(list) && list.every(e => Array.isArray(e) && num(e[0]) && (
    (e[1] === 't' && num(e[2]) && num(e[3]) && typeof e[4] === 'string') ||
    (e[1] === 'w' && typeof e[2] === 'string') ||
    (e[1] === 'm' && num(e[2]) && num(e[3]))));
  if (!ok) throw new Error('Not a session');
  return list;
}
