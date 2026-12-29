// Plain radix-2 FFT. The sines are worked out once per size, which is most of the cost.
const tables = new Map();

function tableFor(n) {
  if (!tables.has(n)) {
    const cos = new Float32Array(n / 2), sin = new Float32Array(n / 2), swap = new Uint32Array(n);
    for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = -Math.sin(2 * Math.PI * i / n); }
    const bits = Math.log2(n);
    for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= (i >> b & 1) << (bits - 1 - b); swap[i] = r; }
    const hann = Float32Array.from({ length: n }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / n));
    tables.set(n, { cos, sin, swap, hann });
  }
  return tables.get(n);
}
export const hann = n => tableFor(n).hann;

/** In place. re and im are Float32Arrays with a power-of-two length. */
export function fft(re, im) {
  const n = re.length, { cos, sin, swap } = tableFor(n);
  for (let i = 0; i < n; i++) {
    const j = swap[i];
    if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let half = 1; half < n; half <<= 1) {
    const step = n / (half * 2);
    for (let i = 0; i < n; i += half * 2) for (let k = 0; k < half; k++) {
      const c = cos[k * step], s = sin[k * step], a = i + k, b = a + half;
      const x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
      re[b] = re[a] - x; im[b] = im[a] - y;
      re[a] += x; im[a] += y;
    }
  }
}
