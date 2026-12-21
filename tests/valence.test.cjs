'use strict';

// node --test tests/valence.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const { createGate, labels, score, settings } = require('../valence.js');

const mixed = [.24, .08, .23, .06, .28, .03, .08];
const neutral = [.03, .01, .02, .08, .02, .03, .81];
const only = label => labels.map(key => Number(key === label));

function run(count = 16) {
  const gate = createGate({ ...settings, holdMs: 5000 });
  for (let i = 0; i < count; ++i) {
    const t = 1000 * i / 3;
    gate.observe(i % 2 ? mixed : only('fear'), t, t + 20);
  }
  return gate;
}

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
    const gate = run();
    assert.equal(gate.observe(vector, 5250, 5260).eligible, false);
    assert.equal(gate.decide(5300, true).raised, false);
  }
});

test('five actual seconds, never 15 frames, a timer, or a burst of readings', () => {
  const short = run(15);
  assert.equal(short.decide(5010, true).raised, false);
  const exact = run();
  assert.equal(exact.read(5020).elapsed, 5000);
  assert.equal(exact.decide(5020, true).raised, true);
  const fast = createGate({ ...settings, holdMs: 5000 });
  for (let i = 0; i < 100; ++i) fast.observe(mixed, i * 50, i * 50 + 1);
  assert.equal(fast.read(5000).eligible, false);
  const irregular = createGate({ ...settings, holdMs: 5000 });
  for (const t of [0,650,1400,1800,2111,2711,3333,4020,4740,4999,5000]) {
    assert.equal(irregular.observe(mixed, t, t).eligible, t === 5000);
  }
});

test('every interruption resets before the decision, even after threshold', () => {
  for (const value of [null, neutral, only('happy'), only('surprise'), [.4,0,0,0,0,0,.6]]) {
    const gate = run();
    assert.equal(gate.read(5100).eligible, true);
    assert.equal(gate.observe(value, 5300, 5301).elapsed, 0);
    assert.equal(gate.observe(mixed, 5600, 5601).elapsed, 0);
    assert.equal(gate.decide(5602, true).raised, false);
  }
});

test('a stalled stream, stale inference, duplicate and out-of-order captures reset', () => {
  assert.equal(run().decide(5751, true).raised, false);
  for (const [t, now] of [[5751,5760], [5300,6051], [5000,5021], [4999,5022],
    [5320,5310], [NaN,6011], [5330,Infinity]]) {
    assert.equal(run().observe(mixed, t, now).elapsed, 0);
  }
});

test('one immutable decision per instruction, with late results defaulting to normal', () => {
  for (const inTime of [true, false]) {
    const gate = run();
    const decision = gate.decide(5100, inTime);
    assert.equal(decision.raised, inTime);
    assert.equal(gate.observe(null, 5300, 5301), decision);
    assert.equal(gate.decide(5400, !inTime), decision);
  }
  assert.equal(createGate().decide(0, true).raised, false);
});

test('default is three seconds and every slider step needs a fresh qualifying sample', () => {
  assert.equal(settings.holdMs, 3000);
  for (let ms = 1000; ms <= 5000; ms += 100) {
    const gate = ms === 3000 ? createGate() : createGate({ ...settings, holdMs: ms });
    for (let t = 0; t < ms - 1; t += 333) {
      assert.equal(gate.observe(mixed, t, t).eligible, false);
    }
    assert.equal(gate.observe(mixed, ms - 1, ms - 1).eligible, false);
    assert.equal(gate.read(ms).eligible, false);
    assert.equal(gate.observe(mixed, ms, ms).eligible, true);
    assert.equal(gate.decide(ms + 1, true).raised, true);
  }
});

test('brief dips, interrupted evidence and late callbacks stay normal at every duration', () => {
  for (const holdMs of [1000, 2400, 3000, 5000]) {
    const config = { ...settings, holdMs };
    const brief = createGate(config);
    brief.observe(mixed, 0, 0);
    assert.equal(brief.observe(mixed, 1000 / 3, 340).eligible, false);
    brief.observe(neutral, 2000 / 3, 680);
    assert.equal(brief.decide(700, true).raised, false);
    for (const reason of ['missing', 'stale', 'late']) {
      const gate = createGate(config);
      for (let t = 0; t <= holdMs; t += 100) gate.observe(mixed, t, t);
      assert.equal(gate.read(holdMs).eligible, true);
      if (reason === 'missing') gate.observe(null, holdMs + 20, holdMs + 30);
      const now = holdMs + (reason === 'stale' ? settings.maxGapMs + 1 : 50);
      assert.equal(gate.decide(now, reason !== 'late').raised, false);
    }
  }
});
