'use strict';

// Speech edits operate only on the bundled mono recordings. The media clock
// and the gate still run in real milliseconds, including at a different pace.
const Delivery = (() => {
  const original = Object.freeze({ pitch: 0, speed: 1, db: 0, words: false });
  const changes = [
    ['two', 'three'], ['Identify', 'Decide'], ['Find', 'Mark'], ['Explain', 'Tell me']
  ];

  // Median voiced F0 of each source take, before any time stretch.
  const baseHz = [[190,185,189,181], [200,197,201,193], [213,208,213,204],
    [226,219,225,216], [239,232,239,229], [253,246,254,242], [267,261,268,257]];
  const wordHz = [[193,187,189,181], [205,196,200,192], [217,208,212,204],
    [230,221,225,216], [243,234,238,228], [257,247,252,243], [272,263,266,257]];
  const frequency = (i, voice) => (voice.words ? wordHz : baseHz)[voice.pitch][i];
  const changed = v => v.pitch !== 0 || v.speed !== 1 || v.db !== 0 || v.words;

  // Keep the lock array shared with createTrial. Only a committed duration
  // can move later gaps and onsets. The current onset never moves.
  function timeline(startMs, endMs, speed) {
    const starts = startMs.slice(), ends = endMs.slice(), locks = ends.slice(0, -1);
    function apply(sentence) {
      const index = sentence - 1;
      const delta = (endMs[index] - startMs[index]) * (1 / speed - 1);
      for (let i = index; i < ends.length; i++) {
        if (i > index) starts[i] += delta;
        ends[i] += delta;
        if (i < locks.length) locks[i] = ends[i];
      }
    }
    return { starts, ends, locks, apply, get duration() { return ends.at(-1); } };
  }

  // Waveform similarity overlap-add (WSOLA). Move by a fixed output hop,
  // then align the next grain near its desired source time by correlation.
  // Copy samples at unity rate so the speed control does not transpose speech.
  function stretch(input, rate, speed) {
    const output = new Float32Array(Math.round(input.length / speed));
    const hop = Math.round(rate * .020), overlap = Math.round(rate * .012);
    const search = Math.round(rate * .008), stride = Math.max(1, Math.round(rate / 8000));
    const fade = Float32Array.from({ length: overlap }, (_, i) =>
      .5 - .5 * Math.cos(Math.PI * i / (overlap - 1)));
    output.set(input.subarray(0, hop + overlap));
    for (let out = hop; out < output.length; out += hop) {
      const size = Math.min(hop + overlap, output.length - out);
      const center = Math.round(out * speed);
      const first = Math.max(0, center - search), last = Math.min(input.length - size, center + search);
      const blend = Math.min(size, overlap);
      let best = Math.min(center, last), score = -Infinity;
      function compare(at) {
        let cross = 0, energy = 0;
        for (let j = 0; j < blend; j += stride) {
          const a = output[out + j], b = input[at + j];
          cross += a * b;
          energy += a * a + b * b;
        }
        const fit = 2 * cross / (energy + 1e-10) - .04 * Math.abs(at - center) / search;
        if (fit > score) { score = fit; best = at; }
      }
      for (let at = first; at <= last; at += stride) compare(at);
      const lo = Math.max(first, best - stride), hi = Math.min(last, best + stride);
      for (let at = lo; at <= hi; at++) compare(at);
      for (let j = 0; j < blend; j++) {
        output[out + j] += (input[best + j] - output[out + j]) * fade[j];
      }
      output.set(input.subarray(best + blend, best + size), out + blend);
    }
    return output;
  }

  function rms(input) {
    let sum = 0;
    for (let i = 0; i < input.length; i++) sum += input[i] * input[i];
    return Math.sqrt(sum / input.length);
  }

  // Prepare the selected edits before starting the clock. Restore the input
  // RMS after stretching, then apply gain. A soft knee protects loud peaks
  // without attenuating the original sentence or any unchanged neighbors.
  function render(input, rate, { speed, db }) {
    if (speed === 1 && db === 0) return input;
    const output = speed === 1 ? input.slice() : stretch(input, rate, speed);
    const level = speed === 1 ? 1 : rms(input) / (rms(output) || 1);
    const gain = level * 10 ** (db / 20);
    for (let i = 0; i < output.length; i++) {
      const sample = output[i] * gain;
      output[i] = Math.abs(sample) < .90 ? sample :
        Math.sign(sample) * (.90 + .09 * Math.tanh((Math.abs(sample) - .90) / .09));
    }
    return output;
  }

  return { original, changes, changed, frequency, timeline, render };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Delivery;
