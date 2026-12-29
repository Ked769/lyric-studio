import { SCENES } from './scenes.js';

// Everything is synthesised: looping noise through a filter, plus a soft note per keystroke.
const NOTES = [220, 261.6, 293.7, 329.6, 392, 440, 523.3];

export function createSound() {
  let ctx, master, filter, level, lfo, on = false, scene = 'idle';

  function start() {
    ctx = new AudioContext();
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0, b = 0; i < data.length; i++) { b = b * .6 + (Math.random() * 2 - 1) * .4; data[i] = b; }
    const noise = new AudioBufferSourceNode(ctx, { buffer, loop: true });
    filter = new BiquadFilterNode(ctx); level = new GainNode(ctx, { gain: 0 }); master = new GainNode(ctx, { gain: 0 });
    const swell = new GainNode(ctx, { gain: .7 }), depth = new GainNode(ctx, { gain: .3 });
    lfo = new OscillatorNode(ctx, { frequency: .1 });
    lfo.connect(depth).connect(swell.gain);
    noise.connect(filter).connect(swell).connect(level).connect(master).connect(ctx.destination);
    noise.start(); lfo.start();
  }
  function apply() {
    if (!ctx) return;
    const [type, freq, gain, rate] = SCENES[scene].sound, now = ctx.currentTime;
    filter.type = type;
    filter.frequency.setTargetAtTime(freq, now, .3);
    level.gain.setTargetAtTime(gain * .35, now, .4);
    lfo.frequency.setTargetAtTime(rate, now, .3);
  }
  return {
    toggle() {
      on = !on;
      if (on && !ctx) start();
      if (on) ctx.resume();
      apply();
      master.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, .15);
      return on;
    },
    scene(name) { scene = name; apply(); },
    key() {
      if (!on) return;
      const now = ctx.currentTime;
      const osc = new OscillatorNode(ctx, { type: 'triangle', frequency: NOTES[Math.floor(Math.random() * NOTES.length)] });
      const env = new GainNode(ctx, { gain: 0 });
      env.gain.linearRampToValueAtTime(.07, now + .01);
      env.gain.exponentialRampToValueAtTime(.0001, now + .5);
      osc.connect(env).connect(master);
      osc.start(); osc.stop(now + .55);
    },
  };
}
