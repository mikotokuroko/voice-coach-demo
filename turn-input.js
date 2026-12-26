'use strict';

// Average input samples into 16 kHz, 20 ms mono frames. Leave output silent.
// Do not turn a missing input channel into a fabricated pause.
class TurnInput extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Float32Array(320);
    this.i = this.sum = this.count = this.phase = 0;
  }
  process(inputs) {
    const channel = inputs[0][0];
    if (!channel) return true;
    for (const sample of channel) {
      this.sum += sample;
      this.count++;
      this.phase += 16000;
      if (this.phase >= sampleRate) {
        this.phase -= sampleRate;
        this.samples[this.i++] = this.sum / this.count;
        this.sum = this.count = 0;
        if (this.i === 320) {
          this.port.postMessage({ frame:this.samples, clock:currentTime }, [this.samples.buffer]);
          this.samples = new Float32Array(320);
          this.i = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('turn-input', TurnInput);
