// Runs on the audio thread and hands over the sound in slices of a twentieth of a second.
registerProcessor('ears', class extends AudioWorkletProcessor {
  constructor() { super(); this.slice = new Float32Array(sampleRate / 20); this.at = 0; }
  process([input]) {
    const left = input[0], right = input[1] || left;
    if (left) for (let i = 0; i < left.length; i++) {
      this.slice[this.at++] = (left[i] + right[i]) / 2;
      if (this.at === this.slice.length) { this.port.postMessage(this.slice); this.at = 0; }
    }
    return true;
  }
});
