'use strict';

// One label order for the ONNX worker, the camera, and the synthetic preview.
// These are experimental demo settings, not a calibrated measure of affect.
const Valence = (() => {
  const labels = Object.freeze(['angry', 'disgust', 'fear', 'happy', 'sad', 'surprise', 'neutral']);
  const settings = Object.freeze({
    fps: 3, windowMs: 3000, maxGapMs: 750,
    rearmMs: 1000, cueLifeMs: 3000, lockGraceMs: 65,
    cutoff: -0.50, minNegative: 0.65, minLead: 0.05
  });

  // Report components for the synthetic worked example. The gate keeps
  // only V and the binary decision, never the component scores.
  function breakdown(values, cfg = settings) {
    if (!Array.isArray(values) || values.length !== labels.length ||
        !Array.from(values).every(x => Number.isFinite(x) && x >= 0 && x <= 1)) return null;
    const sum = values.reduce((a, b) => a + b, 0);
    if (!Number.isFinite(sum) || Math.abs(sum - 1) > .005 + Number.EPSILON) return null;
    const normalized = values.map(x => x / sum);
    const [angry, disgust, fear, happy, sad, surprise, neutral] = normalized;
    const mass = angry + disgust + fear + sad;
    const value = happy - mass;
    const topNegative = Math.max(angry, disgust, fear, sad);
    const topOther = Math.max(happy, neutral, surprise);
    const lead = topNegative - topOther;
    // Allow mixed negative labels. An ambiguous or neutral/surprise leader
    // vetoes a negative cue, even when the four-label sum is large.
    // A decimal tie such as .30 - .25 must pass an inclusive .05 cutoff.
    const eps = 4 * Number.EPSILON;
    const negative = value <= cfg.cutoff + eps && mass >= cfg.minNegative - eps && lead >= cfg.minLead - eps;
    return { normalized, mass, positive: happy, topNegative, topOther, lead, value, negative };
  }

  function score(values, cfg = settings) {
    const parts = breakdown(values, cfg);
    return parts && { value: parts.value, negative: parts.negative };
  }

  // Only intervals between two valid captures count. Assign each closed
  // interval to the reading at its left edge, clipping to the moving window.
  // No extrapolation from the last sample, even on a timer or a dry stream.
  function createGate(cfg = settings) {
    const samples = [];
    const windowMs = cfg.windowMs;
    const tolerance = 1e-6; // ms, for fractional sample times at 3 Hz
    const empty = { value: null, negative: false, observedMs: 0, negativeMs: 0,
      full: false, share: null, majority: false, intervals: [] };
    let state = empty;

    function reset() {
      samples.length = 0;
      state = empty;
      return state;
    }

    function read(now) {
      const last = samples.at(-1);
      if (last && (!Number.isFinite(now) || now < last.at || now - last.at > cfg.maxGapMs)) {
        return reset();
      }
      return state;
    }

    function observe(values, captured, received) {
      const current = score(values, cfg);
      const last = samples.at(-1);
      if (!current || !Number.isFinite(captured) || !Number.isFinite(received) ||
          received < captured || received - captured > cfg.maxGapMs ||
          (last && captured <= last.at)) return reset();
      if (last && captured - last.at > cfg.maxGapMs) reset();

      samples.push({ at: captured, negative: current.negative });
      const left = captured - windowMs;
      while (samples.length > 1 && samples[1].at <= left) samples.shift();
      // The timeline uses these exact closed intervals. Times are relative
      // to the start of the window, so an unobserved portion stays blank.
      const intervals = [];
      let negativeMs = 0;
      for (let i = 1; i < samples.length; i++) {
        const prev = samples[i - 1];
        const start = Math.max(left, prev.at);
        const length = samples[i].at - start;
        if (prev.negative) negativeMs += length;
        intervals.push({ offset: start - left, length, negative: prev.negative });
      }
      const observedMs = Math.min(windowMs, captured - samples[0].at);
      const full = observedMs >= windowMs - tolerance;
      const majority = full && negativeMs > windowMs / 2 + tolerance;
      state = { ...current, observedMs, negativeMs, full, majority, intervals,
        share: full ? Math.min(1, negativeMs / windowMs) : null };
      return state;
    }

    return { observe, read, reset };
  }

  // Locks are ordered audio-clock deadlines in ms for sentences 2, 3, ...
  // Evidence age uses a monotonic capture clock. The audio clock at RECEIPT
  // selects the next unlocked sentence, even for a slow inference result.
  function createTrial(locks, cfg = settings) {
    const gate = createGate(cfg);
    let queued = null, armed = true, recovery = null, committed = 1;
    let outcome = 'waiting';

    function loseSignal() {
      if (queued) outcome = 'cancelled';
      queued = null;
      armed = true;
      recovery = null;
    }

    function read(now) {
      const state = gate.read(now);
      if (state.value === null) loseSignal();
      if (queued && now >= queued.expires) {
        queued = null;
        outcome = 'expired';
      }
      return { ...state, pending: queued?.sentence ?? null, outcome };
    }

    function assign(position, expires) {
      const index = locks.findIndex((lock, i) => lock > position && i + 2 > committed);
      queued = index < 0 ? null : { sentence: index + 2, expires };
      outcome = queued ? 'queued' : 'no-next';
    }

    function observe(values, captured, received, position) {
      read(received);
      const state = gate.observe(values, captured, received);
      if (state.observedMs === 0) loseSignal();
      if (state.majority) {
        recovery = null;
        if (armed && !queued) {
          armed = false;
          assign(position, received + cfg.cueLifeMs);
        }
      } else if (state.full && !armed && !queued) {
        recovery ??= captured;
        if (captured - recovery >= cfg.rearmMs - 1e-6) armed = true;
      }
      return read(received);
    }

    // Called once per boundary. A late scheduler leaves the existing audio
    // untouched. The same cue can move forward only within its original TTL.
    function commit(sentence, now, position, running = true) {
      const lock = locks[sentence - 2];
      if (sentence !== committed + 1 || lock == null || position < lock) return false;
      committed = sentence;
      read(now);
      if (queued?.sentence !== sentence) return false;
      if (!running || position - lock > cfg.lockGraceMs) {
        assign(position, queued.expires);
        return false;
      }
      queued = null;
      outcome = 'applied';
      return true;
    }

    function cancel() {
      gate.reset();
      loseSignal();
    }
    return { read, observe, commit, cancel };
  }

  // A fixed, camera-free trace goes through the same score and rolling gate.
  // Crossing follows the half-second blocks in the guide. The other
  // simulations and the camera keep their original three samples per second.
  function examplePeriod(pattern) {
    return pattern === 'crossing' ? 500 : 1000 / settings.fps;
  }

  function example(pattern, tick) {
    const negative = pattern === 'sustained' ||
      (pattern === 'crossing' && tick >= 2 && tick % 3 !== 1) ||
      (pattern === 'mixed' && tick % 3 !== 2) ||
      (pattern === 'late' && tick >= 12) ||
      (pattern === 'last' && tick >= 19) ||
      (pattern === 'brief' && tick === 3);
    if (!negative) return [.03, .01, .02, .08, .02, .03, .81];
    return tick % 2 ? [.24, .08, .23, .06, .28, .03, .08]
      : [.28, .08, .24, .06, .23, .03, .08];
  }

  // Rebuild the deterministic example up to a seek position. Replay the
  // actual measurements and audio locks in timestamp order. No future
  // observation or decision is allowed to leak into the inspected window.
  function restoreExample(pattern, at, locks, cfg = settings, onApplied) {
    if (!Number.isFinite(at) || at < 0) throw new RangeError('Invalid seek time');
    const trial = createTrial(locks, cfg);
    const period = examplePeriod(pattern);
    const delivered = [], events = [];
    let next = 2, tick = -1;
    while (true) {
      const sample = (tick + 1) * period;
      const lock = locks[next - 2] ?? Infinity;
      if (Math.min(sample, lock) > at) break;
      if (lock <= sample) {
        if (trial.commit(next, lock, lock)) {
          delivered.push(next);
          onApplied?.(next); // A speed edit can move later locks.
        }
        next++;
        events.push({ at: lock, state: trial.read(lock) });
      } else {
        const state = trial.observe(example(pattern, ++tick), sample, sample, sample);
        events.push({ at: sample, captured: sample, state });
      }
    }
    return { trial, next, tick, delivered, events };
  }

  return { labels, settings, breakdown, score, createGate, createTrial, examplePeriod, example, restoreExample };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Valence;
