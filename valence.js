'use strict';

// One label order for the ONNX worker, the camera, and the synthetic preview.
// These are experimental demo settings, not a calibrated measure of affect.
const Valence = (() => {
  const labels = Object.freeze(['angry', 'disgust', 'fear', 'happy', 'sad', 'surprise', 'neutral']);
  const settings = Object.freeze({
    fps: 3, holdMs: 5000, maxGapMs: 750,
    cutoff: -0.50, minNegative: 0.65, minLead: 0.05
  });

  function score(values, cfg = settings) {
    if (!Array.isArray(values) || values.length !== labels.length ||
        !Array.from(values).every(x => Number.isFinite(x) && x >= 0 && x <= 1)) return null;
    const sum = values.reduce((a, b) => a + b, 0);
    if (!Number.isFinite(sum) || Math.abs(sum - 1) > .005) return null;
    const [angry, disgust, fear, happy, sad, surprise, neutral] = values.map(x => x / sum);
    const mass = angry + disgust + fear + sad;
    const value = happy - mass;
    const lead = Math.max(angry, disgust, fear, sad) - Math.max(happy, neutral, surprise);
    // Allow mixed negative labels. An ambiguous or neutral/surprise leader
    // vetoes a negative cue, even when the four-label sum is large.
    const negative = value <= cfg.cutoff && mass >= cfg.minNegative && lead >= cfg.minLead;
    return { value, negative };
  }

  // One gate per instruction. Timestamps in ms from one monotonic clock.
  // Only the span between actual observations counts. A timer cannot turn a
  // single held/stalled frame into five seconds of evidence.
  function createGate(cfg = settings) {
    let last = null, start = null, sample = null, decision = null;
    function clear() { last = start = sample = null; }
    function read(now) {
      if (decision) return decision;
      if (!Number.isFinite(now) || (last !== null && (now < last || now - last > cfg.maxGapMs))) clear();
      const elapsed = start === null ? 0 : last - start;
      return { value: sample?.value ?? null, negative: !!sample?.negative,
        elapsed, eligible: elapsed >= cfg.holdMs };
    }
    function observe(values, captured, received) {
      if (decision) return decision;
      if (!Number.isFinite(captured) || !Number.isFinite(received) ||
          received < captured || received - captured > cfg.maxGapMs ||
          (last !== null && captured <= last)) {
        clear();
        return read(received);
      }
      if (last !== null && captured - last > cfg.maxGapMs) clear();
      sample = score(values, cfg);
      last = captured;
      if (!sample?.negative) start = null;
      else start ??= captured;
      return read(received);
    }
    function decide(now, inTime) {
      if (!decision) {
        const state = read(now);
        decision = Object.freeze({ ...state, raised: inTime === true && state.eligible });
      }
      return decision;
    }
    return { read, observe, decide };
  }
  return { labels, settings, score, createGate };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Valence;
