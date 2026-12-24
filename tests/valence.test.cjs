'use strict';

// node --test tests/valence.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGate, createTrial, example, examplePeriod, labels, restoreExample, score, settings } = require('../valence.js');

const mixed = [.24, .08, .23, .06, .28, .03, .08];
const neutral = [.03, .01, .02, .08, .02, .03, .81];
const only = label => labels.map(key => Number(key === label));

test('label order, sign and a mixed group without a single dominant label', () => {
  assert.deepEqual(labels, ['angry', 'disgust', 'fear', 'happy', 'sad', 'surprise', 'neutral']);
  for (const label of labels) {
    const isNegative = ['angry', 'disgust', 'fear', 'sad'].includes(label);
    assert.equal(score(only(label)).negative, isNegative);
    assert.equal(score(only(label)).value, isNegative ? -1 : label === 'happy' ? 1 : 0);
  }
  assert.equal(score(mixed).negative, true);
  assert.ok(Math.abs(score(mixed).value + .77) < 1e-8);
  assert.equal(score(mixed, { ...settings, cutoff: -.9 }).negative, false);
});

test('weak mass, neutral, surprise, positive and tied leaders cannot trigger', () => {
  for (const vector of [neutral, [.6,0,0,0,0,.1,.3], [.17,.16,.17,0,.16,0,.34],
    [.2,.15,.23,0,.18,.24,0], [.23,.16,.23,.23,.15,0,0], [.40,.2,.1,.3,0,0,0]]) {
    assert.equal(score(vector).negative, false);
  }
});

test('malformed scores are treated as missing', () => {
  for (const vector of [null, [], [1], Array(7), [1,0,0,0,0,0,,], [1,0,0,0,0,0,1],
    [1.1,0,0,0,0,0,-.1], [NaN,0,0,0,0,0,1], [Infinity,0,0,0,0,0,1]]) {
    assert.equal(score(vector), null);
    const gate = createGate();
    fill(gate, 0, 3000);
    assert.equal(gate.observe(vector, 3250, 3260).observedMs, 0);
    assert.equal(gate.read(3300).value, null);
  }
});

// Exact deadlines for the four-sentence recording at 24 kHz, in ms.
const locks = [51807, 111455, 163342].map(frame => frame / 24);
const trial = (windowMs = 3000, deadlines = locks) =>
  createTrial(deadlines, { ...settings, windowMs });

function fill(target, from, through, vector = mixed) {
  let state;
  for (let t = from; t <= through; t += 250) state = target.observe(vector, t, t, t);
  return state;
}

test('signal strip uses the same partial and clipped intervals as the gate', () => {
  const gate = createGate({ ...settings, windowMs: 1000 });
  assert.deepEqual(gate.observe(mixed, 0, 5).intervals, []);
  const partial = gate.observe(neutral, 675, 685);
  assert.deepEqual(partial.intervals, [{ offset: 325, length: 675, negative: true }]);
  const full = gate.observe(mixed, 1220, 1225);
  assert.deepEqual(full.intervals, [
    { offset: 0, length: 455, negative: true },
    { offset: 455, length: 545, negative: false }
  ]);
  assert.equal(full.negativeMs, full.intervals[0].length);
  assert.deepEqual(gate.observe(null, 1300, 1300).intervals, []);
  gate.observe(neutral, 1550, 1550);
  gate.observe(mixed, 1900, 1900);
  assert.deepEqual(gate.read(2651).intervals, []);
});

test('signal strip reproduces the two windows in the illustrated example', () => {
  const gate = createGate();
  const period = examplePeriod('crossing');
  assert.equal(period, 500);
  const states = Array.from({ length: 9 }, (_, i) =>
    gate.observe(example('crossing', i), i * period, i * period));
  for (const [i, count] of [[6, 3], [7, 4], [8, 4]]) {
    const state = states[i];
    assert.equal(state.intervals.length, 6);
    assert.equal(state.intervals.filter(block => block.negative).length, count);
    assert.equal(state.share, count / 6);
    assert.equal(state.majority, count > 3);
  }
});

test('a complete observed window is required, never a count of frames or a timer', () => {
  assert.equal(settings.windowMs, 3000);
  const gate = createGate();
  for (let i = 0; i < 100; ++i) gate.observe(mixed, i, i);
  assert.equal(gate.read(500).observedMs, 99);
  assert.equal(gate.read(500).share, null);
  assert.equal(fill(gate, 250, 2750).full, false);
  assert.equal(gate.read(3100).majority, false);
  const result = gate.observe(mixed, 3000, 3100);
  assert.equal(result.negativeMs, 3000);
  assert.equal(result.majority, true);
});

test('irregular samples count elapsed time, clip the left edge and exclude exactly half', () => {
  const gate = createGate();
  for (const t of [0, 9, 100, 512, 832, 1123, 1400, 1444]) gate.observe(mixed, t, t);
  gate.observe(neutral, 1500, 1500);
  gate.observe(neutral, 2250, 2250);
  const tie = gate.observe(mixed, 3000, 3000);
  assert.equal(tie.share, .5);
  assert.equal(tie.majority, false);
  assert.equal(gate.observe(mixed, 3555, 3555).negativeMs, 1500);
  const stillTied = gate.observe(mixed, 4222, 4222);
  assert.equal(stillTied.majority, false);
  const above = gate.observe(mixed, 4501, 4501);
  assert.equal(above.negativeMs, 1501);
  assert.equal(above.majority, true);
});

test('interrupted evidence can pass even with fewer negative samples', () => {
  const gate = createGate();
  const neg = [0, 1000, 2000];
  for (const i of neg) {
    gate.observe(mixed, i, i + 10);
    for (const d of [600, 700, 800, 900]) gate.observe(neutral, i + d, i + d + 10);
  }
  const state = gate.observe(neutral, 3000, 3010);
  assert.equal(state.negative, false);
  assert.equal(state.negativeMs, 1800);
  assert.equal(state.share, .6);
  assert.equal(state.majority, true);
});

test('loss, stale results, invalid times and dry periods clear history and pending cues', () => {
  for (const [vector, at, receipt] of [
    [null, 3200, 3210], [mixed, 3075, 3826], [mixed, 3000, 3100],
    [mixed, 2980, 3100], [mixed, 3200, 3100], [mixed, 3751, 3751],
    [mixed, NaN, 3200], [mixed, 3100, NaN]
  ]) {
    const t = trial();
    assert.equal(fill(t, 0, 3000).pending, 3);
    const result = t.observe(vector, at, receipt, receipt);
    assert.equal(result.observedMs, 0);
    assert.equal(result.pending, null);
    assert.equal(result.outcome, 'cancelled');
    assert.equal(t.commit(2, 4000, 4000), false);
    assert.equal(t.commit(3, locks[1], locks[1]), false);
  }
  const t = trial();
  fill(t, 0, 3000);
  assert.equal(t.read(3750).pending, 3);
  assert.equal(t.read(3751).pending, null);
  assert.equal(t.read(3751).observedMs, 0);
  assert.equal(fill(t, 4000, 6750).full, false);
  assert.equal(fill(t, 7000, 7000).outcome, 'no-next');
});

test('choose by result arrival, never rewrite locked audio, even in the silent gap', () => {
  for (const arrival of [locks[0], 2200, 2450]) {
    const t = trial(2000);
    fill(t, 0, 1750);
    const result = t.observe(mixed, 2000, arrival, arrival);
    assert.equal(result.pending, 3);
    assert.equal(t.commit(2, arrival, arrival), false);
    fill(t, 2500, 4500, neutral);
    assert.equal(t.read(4500).majority, false);
    assert.equal(t.commit(3, locks[1], locks[1]), true);
    assert.equal(t.commit(3, locks[1], locks[1]), false);
    assert.equal(t.read(locks[1]).pending, null);
  }
});

test('a single run cannot change repeated sentences, a sustained recovery re-arms', () => {
  for (const continues of [true, false]) {
    const t = trial(1000, [1250, 4000, 5500]);
    assert.equal(fill(t, 0, 1250).pending, 2);
    assert.equal(t.commit(2, 1250, 1250), true);
    fill(t, 1500, 2750, continues ? mixed : neutral);
    const next = fill(t, 3000, 4000);
    assert.equal(next.pending, continues ? null : 3);
    assert.equal(t.commit(3, 4000, 4000), !continues);
    assert.equal(fill(t, 4250, 5500).pending, null);
    assert.equal(t.commit(4, 5500, 5500), false);
  }
  const t = trial(1000, [1250, 4000]);
  fill(t, 0, 1250);
  t.commit(2, 1250, 1250);
  fill(t, 1500, 2000, neutral);
  assert.equal(fill(t, 2250, 4000).pending, null);
});

test('late callbacks only roll forward while the original cue is fresh', () => {
  for (const [late, running] of [[66, true], [0, false]]) {
    const t = trial(1000, [1500, 3000]);
    fill(t, 0, 1500);
    assert.equal(t.commit(2, 1500 + late, 1500 + late, running), false);
    assert.equal(t.read(1600).pending, 3);
    fill(t, 1750, 3000);
    assert.equal(t.commit(3, 3000, 3000), true);
  }
  const t = trial(1000, [1500, 4000]);
  fill(t, 0, 1500);
  assert.equal(t.commit(2, 1600, 1600), false);
  assert.equal(fill(t, 1750, 3750).pending, 3);
  assert.equal(t.commit(3, 4000, 4000), false);
  assert.equal(t.read(4000).outcome, 'expired');
  assert.equal(t.observe(mixed, 4100, 4100, 4100).pending, null);
});

test('stop or replay cancels the pending change and leaves no evidence for the next trial', () => {
  const t = trial();
  assert.equal(fill(t, 0, 3000).pending, 3);
  t.cancel();
  assert.equal(t.read(3050).pending, null);
  assert.equal(t.read(3050).observedMs, 0);
  const replay = trial();
  assert.equal(fill(replay, 0, 2000).pending, null);
  assert.equal(replay.commit(2, locks[0], locks[0]), false);
  assert.equal(fill(replay, 2250, 4500, neutral).pending, 3);
  replay.observe(null, 4520, 4530, 4530);
  assert.equal(replay.commit(3, locks[1], locks[1]), false);
});

function simulate(pattern, windowMs) {
  const t = trial(windowMs);
  const changed = [];
  let next = 2, state;
  const period = examplePeriod(pattern);
  for (let i = 0; i * period < 9382.75; ++i) {
    const ms = i * period;
    const lock = locks[next - 2];
    if (ms >= lock) {
      if (t.commit(next, lock, lock)) changed.push(next);
      next++;
    }
    state = t.observe(example(pattern, i), ms, ms, ms);
  }
  return { changed, outcome: state.outcome };
}

test('crossing moves from an exact tie to a single cue for the next unlocked sentence', () => {
  const t = trial();
  const observations = [];
  for (let i = 0; i <= 7; i++) {
    const at = i * examplePeriod('crossing');
    if (at >= locks[0] && at - 500 < locks[0]) assert.equal(t.commit(2, locks[0], locks[0]), false);
    observations.push(t.observe(example('crossing', i), at, at, at));
  }
  assert.equal(observations[6].share, .5);
  assert.equal(observations[6].pending, null);
  assert.equal(observations[7].share, 2 / 3);
  assert.equal(observations[7].pending, 3);
  assert.equal(simulate('crossing', 1000).changed[0], 2);
  assert.equal(simulate('crossing', 3000).changed[0], 3);
  assert.equal(simulate('crossing', 5000).changed[0], 4);
  for (let w = 1000; w <= 5000; w += 100) {
    assert.equal(simulate('crossing', w).changed.length, 1, 'one cue at ' + w + ' ms');
  }
});

test('seek across the tie and cue in either direction without seeing a future choice', () => {
  const seek = ms => restoreExample('crossing', ms, locks);
  for (const [at, share, pending, delivered] of [
    [0, null, null, []], [3000, .5, null, []], [3500, 2 / 3, 3, []],
    [5600, 2 / 3, null, [3]], [3499, .5, null, []], [2999, null, null, []],
    [3500, 2 / 3, 3, []], [locks[1], 2 / 3, null, [3]]
  ]) {
    const restored = seek(at);
    const state = restored.trial.read(at);
    assert.equal(state.share, share);
    assert.equal(state.pending, pending);
    assert.deepEqual(restored.delivered, delivered);
    assert.ok(restored.events.every(e => e.at <= at));
    assert.equal(restored.events.filter(e => e.captured != null).length, Math.floor(at / 500) + 1);
  }
  const resumed = seek(3500);
  assert.equal(resumed.trial.observe(example('crossing', 8), 4000, 4000, 4000).pending, 3);
  assert.equal(resumed.trial.observe(example('crossing', 9), 4500, 4500, 4500).pending, 3);
  assert.equal(resumed.trial.commit(3, locks[1], locks[1]), true);
  assert.equal(resumed.trial.commit(3, locks[1], locks[1]), false);
  assert.throws(() => seek(Infinity), RangeError);
});

test('seek to the end agrees with uninterrupted examples for every window length', () => {
  for (const pattern of ['crossing', 'mixed', 'sustained', 'late', 'last', 'brief', 'neutral']) {
    for (let windowMs = 1000; windowMs <= 5000; windowMs += 100) {
      const end = restoreExample(pattern, 9382.75, locks, { ...settings, windowMs });
      const state = end.trial.read(9382.75);
      assert.deepEqual({ changed: end.delivered, outcome: state.outcome },
        simulate(pattern, windowMs), pattern + ' ' + windowMs);
      assert.equal(state.pending, null);
    }
  }
});

test('six preview patterns across every 0.1 s window setting', () => {
  for (let w = 1000; w <= 5000; w += 100) {
    const firstFull = Math.ceil(3 * w / 1000) * 1000 / 3;
    const next = locks.findIndex(deadline => deadline > firstFull) + 2;
    for (const pattern of ['mixed', 'sustained']) {
      assert.deepEqual(simulate(pattern, w).changed, [next], pattern + ' ' + w);
    }
    assert.deepEqual(simulate('late', w).changed, [4]);
    assert.deepEqual(simulate('last', w), { changed: [], outcome: 'no-next' });
    assert.deepEqual(simulate('brief', w).changed, []);
    assert.deepEqual(simulate('neutral', w).changed, []);
  }
});

test('each pitch variant preserves the recorded sentence lengths and silent gaps', () => {
  const { readFileSync } = require('node:fs');
  const { join } = require('node:path');
  function pcm(path, frames) {
    const bytes = readFileSync(join(__dirname, '..', 'audio', path + '.wav'));
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
    assert.equal(bytes.readUInt16LE(20), 1);
    assert.equal(bytes.readUInt16LE(22), 1);
    assert.equal(bytes.readUInt32LE(24), 24000);
    assert.equal(bytes.readUInt16LE(34), 16);
    assert.equal(bytes.toString('ascii', 36, 40), 'data');
    assert.equal(bytes.readUInt32LE(40), frames * 2);
    assert.equal(bytes.length, 44 + frames * 2);
    return bytes.subarray(44);
  }
  const gap = Buffer.alloc(4800 * 2);
  const original = Buffer.concat([
    pcm('comparisons/mirrors', 111455).subarray(56607 * 2), gap,
    pcm('comparisons/blind-spot', 108931)
  ]);
  const clips = [original];
  for (let step = 1; step <= 6; step++) {
    const data = pcm('valence/plus-' + step, original.length / 2);
    assert.ok(data.subarray(54848 * 2, 59648 * 2).equals(gap));
    assert.ok(data.subarray(106735 * 2, 111535 * 2).equals(gap));
    for (const [a, b] of [[0, 54848], [59648, 106735], [111535, 168579]]) {
      const sentence = data.subarray(a * 2, b * 2);
      assert.ok(!clips.some(clip => clip.subarray(a * 2, b * 2).equals(sentence)));
    }
    clips.push(data);
  }
  assert.ok(clips[2].subarray(0, 54848 * 2).equals(
    pcm('comparisons/mirrors-up', 111455).subarray(56607 * 2)));
  assert.ok(clips[2].subarray(111535 * 2).equals(
    pcm('comparisons/blind-spot-up', 108931).subarray(51887 * 2)));
});
