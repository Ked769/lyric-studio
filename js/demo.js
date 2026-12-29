// A minute of made-up song, so there's something to play with before you've got a link.
// Tune, words and noises are all ours.
export const DEMO = {
  title: 'Rain Forgot My Name', artist: 'the studio demo',
  lyrics: `[00:06.00] the rain forgot my name tonight
[00:10.00] so I wrote it down in fire
[00:14.00] every window hums a light
[00:18.00] every street became a choir
[00:22.00] say it louder
[00:24.00] say it slow
[00:26.00] hold the ocean, let it go
[00:29.60]
[00:46.00] say it louder
[00:48.00] say it slow
[00:50.00] my heart is louder than the snow
[00:54.00]`,
};

export async function makeDemoSong() {
  const LENGTH = 58, BEAT = .5, ctx = new OfflineAudioContext(2, LENGTH * 48000, 48000);
  const out = new GainNode(ctx, { gain: .55 });
  out.connect(new DynamicsCompressorNode(ctx)).connect(ctx.destination);
  const hiss = ctx.createBuffer(1, 48000, 48000), data = hiss.getChannelData(0);
  for (let i = 0, n = 1; i < data.length; i++) { n = (n * 16807) % 2147483647; data[i] = n / 1073741823 - 1; }

  const env = (at, peak, length) => {
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(peak, at);
    g.gain.exponentialRampToValueAtTime(.001, at + length);
    g.connect(out);
    return g;
  };
  const tone = (type, freq, at, length, peak, slideTo) => {
    const o = new OscillatorNode(ctx, { type, frequency: freq });
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, at + .12);
    if (slideTo) o.frequency.setValueAtTime(freq, at);
    o.connect(env(at, peak, length));
    o.start(at); o.stop(at + length);
  };
  const tick = (at, length, peak, freq) => {
    const s = new AudioBufferSourceNode(ctx, { buffer: hiss });
    s.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: freq })).connect(env(at, peak, length));
    s.start(at, at % .5); s.stop(at + length);
  };

  const chords = [[220, 261.6, 329.6], [174.6, 220, 261.6], [261.6, 329.6, 392], [196, 246.9, 293.7]];
  for (let b = 0; b < LENGTH / BEAT - 2; b++) {
    const at = b * BEAT, chord = chords[Math.floor(b / 4) % 4], drop = at >= 30 && at < 46;
    if (at >= 4) tone('sine', 150, at, .3, 1, 45);
    if (at >= 14 && b % 2) tick(at, .16, .4, 1500);
    if (at >= 6) tick(at + BEAT / 2, .05, .22, 7000);
    if (at >= 4) tone('sawtooth', chord[0] / 4, at + BEAT / 2, .3, drop ? .5 : .3);
    if (b % 4 === 0) chord.forEach(f => tone('triangle', f, at, 2, .16));
    if (drop) for (let i = 0; i < 4; i++) tone('square', chord[(b + i) % 3] * (i % 2 ? 4 : 2), at + i * BEAT / 4, .12, .1);
  }
  return ctx.startRendering();
}
