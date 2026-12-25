'use strict';

// One unedited 48 kHz Sound recording. Each entry addresses a complete
// utterance in milliseconds. A uses the original four sentence durations
// (24 kHz frame counts / 24) so published lock and seek times stay stable.
const Delivery = (() => {
  const original = Object.freeze({ pitch: 0, speed: 1, db: 0 });
  const changed = v => v.pitch !== 0 || v.speed !== 1 || v.db !== 0;
  const take = (text, offset, duration) => Object.freeze({ text, offset, duration });
  const pairs = Object.freeze([
    {
      A: take('Compare the two mirrors in the paused scene.', 245, 51807 / 24),
      B: take('In this paused scene, how do the two mirror views compare?', 11925, 3225)
    }, {
      A: take('Identify which one shows the blue van.', 3050, 54848 / 24),
      B: take('Which of the two mirrors shows the blue van?', 15940, 2680)
    }, {
      A: take('Find the blind spot in this replay.', 6020, 47087 / 24),
      B: take('In the replay, where is the driver’s blind spot?', 19350, 2850)
    }, {
      A: take('Explain why the mirror misses the cyclist.', 8600, 57044 / 24),
      B: take('Why can’t the driver see the cyclist in the mirror?', 23070, 3280)
    }
  ].map(Object.freeze));

  function plan(speed = 1) {
    const starts = [], ends = [];
    for (const { A } of pairs) {
      const start = ends.length ? ends.at(-1) + 200 : 0;
      starts.push(start);
      ends.push(start + A.duration);
    }
    // Only a committed B take moves later starts and locks. Keep the
    // lock array shared with the cue engine throughout this lesson.
    const locks = ends.slice(0, -1);
    function apply(sentence) {
      const index = sentence - 1;
      const { A, B } = pairs[index];
      const delta = B.duration / speed - A.duration;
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

  // Read only the selected sentence, downmix, fade the quiet cut points,
  // and level-match the eight source excerpts before any user controls.
  function excerpt(channels, rate, { offset, duration }) {
    const start = Math.round(rate * offset / 1000);
    const data = new Float32Array(Math.round(rate * duration / 1000));
    const edge = Math.round(rate * .008);
    for (const channel of channels) {
      if (channel.length < start + data.length) throw new Error('Incomplete instruction');
      for (let i = 0; i < data.length; i++) data[i] += channel[start + i] / channels.length;
    }
    for (let i = 0; i < edge; i++) {
      data[i] *= i / edge;
      data[data.length - 1 - i] *= i / edge;
    }
    const gain = .052 / (rms(data) || 1);
    for (let i = 0; i < data.length; i++) data[i] *= gain;
    return data;
  }

  // For an intentional pitch rise, stretch first, then read that buffer
  // faster by precisely the pitch ratio. Speed by itself never resamples.
  function shift(input, rate, speed, pitch) {
    const ratio = 2 ** (pitch / 12);
    const expanded = stretch(input, rate, speed / ratio);
    const output = new Float32Array(Math.round(input.length / speed));
    for (let i = 0; i < output.length; i++) {
      const p = Math.min(i * ratio, expanded.length - 1);
      const k = Math.floor(p);
      output[i] = expanded[k] + (p - k) * ((expanded[k + 1] ?? expanded[k]) - expanded[k]);
    }
    return output;
  }

  // Prepare the selected edits before starting the clock. Restore the input
  // RMS after stretching, then apply gain. A soft knee protects loud peaks
  // without attenuating the original sentence or any unchanged neighbors.
  function render(input, rate, { speed, db, pitch = 0 }) {
    if (!pitch && speed === 1 && db === 0) return input;
    const output = pitch ? shift(input, rate, speed, pitch) :
      speed === 1 ? input.slice() : stretch(input, rate, speed);
    const level = speed === 1 && !pitch ? 1 : rms(input) / (rms(output) || 1);
    const gain = level * 10 ** (db / 20);
    for (let i = 0; i < output.length; i++) {
      const sample = output[i] * gain;
      output[i] = Math.abs(sample) < .90 ? sample :
        Math.sign(sample) * (.90 + .09 * Math.tanh((Math.abs(sample) - .90) / .09));
    }
    return output;
  }

  return { original, pairs, changed, plan, excerpt, render };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Delivery;
