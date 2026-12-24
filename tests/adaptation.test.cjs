'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const Delivery = require('../delivery.js');
const V = require('../valence.js');

function near(actual, expected, tolerance = 1e-9) {
  assert.ok(Math.abs(actual - expected) < tolerance, actual + ' vs ' + expected);
}

test('worked examples show the normalized components and the lead veto', () => {
  const yes = V.breakdown(V.example('crossing', 6));
  const no = V.breakdown([.20, .16, .15, .05, .14, .04, .26]);
  for (const [row, mass, happy, value, lead, negative] of [
    [yes, .83, .06, -.77, .20, true], [no, .65, .05, -.60, -.06, false]
  ]) {
    near(row.mass, mass);
    near(row.positive, happy);
    near(row.value, value);
    near(row.lead, lead);
    assert.equal(row.negative, negative);
    for (const scale of [.995, 1, 1.005]) {
      const adjusted = V.breakdown(row.normalized.map(x => x * scale));
      near(adjusted.mass, mass);
      near(adjusted.value, value);
      assert.equal(adjusted.negative, negative);
    }
    assert.equal(V.score(row.normalized.map(x => x * .994)), null);
  }
  // The sample at 3.5 s is Other. The interval it closes is Negative.
  assert.equal(V.score(V.example('crossing', 7)).negative, false);
  const { events } = V.restoreExample('crossing', 3500, [2158, 4644, 6806]);
  assert.equal(events.at(-1).state.intervals.at(-1).negative, true);
  assert.equal(events.at(-1).state.negativeMs, 2000);
});

test('all three sample boundaries include equality, but the duration threshold excludes it', () => {
  for (const [vector, expected] of [
    [[.30,.10,.15,.05,.10,.05,.25], true], // .30 - .25 is just below .05 in binary
    [[.2999,.1001,.15,.05,.10,.05,.25], false],
    [[.45,.05,.10,.15,.05,.10,.10], true], // N=.65, V=-.50
    [[.45,.05,.10,.1501,.05,.0999,.10], false],
    [[.4499,.05,.10,.10,.05,.1001,.15], false]
  ]) assert.equal(V.score(vector).negative, expected);
  const gate = V.createGate({ ...V.settings, windowMs: 1000 });
  const n = V.example('sustained', 0), o = V.example('neutral', 0);
  for (const [at, sample, full, majority] of [[0,n,false,false], [500,o,false,false],
    [1000,n,true,false], [1500,n,true,false], [1501,o,true,true]]) {
    const state = gate.observe(sample, at, at);
    assert.equal(state.full, full);
    assert.equal(state.majority, majority);
  }
});

const starts = [0,56607,116255,168142].map(n => n / 24);
const ends = [51807,111455,163342,225186].map(n => n / 24);
function seek(pattern, ms, speed, windowMs = 3000) {
  const plan = Delivery.timeline(starts, ends, speed);
  const result = V.restoreExample(pattern, ms, plan.locks, { ...V.settings, windowMs }, plan.apply);
  return { ...result, plan };
}

test('slowing a committed sentence moves later audio, gaps and future locks together', () => {
  const queued = seek('crossing', 3500, .8);
  assert.equal(queued.trial.read(3500).pending, 3);
  assert.deepEqual(queued.plan.starts, starts);
  assert.deepEqual(queued.plan.ends, ends);
  const { plan, delivered } = seek('crossing', 7050, .8);
  assert.deepEqual(delivered, [3]);
  near(plan.starts[2], starts[2]);
  near(plan.ends[2] - plan.starts[2], (ends[2] - starts[2]) / .8);
  assert.ok(plan.ends[2] > 7050);
  near(plan.locks[2], plan.ends[2]);
  near(plan.starts[3] - plan.ends[2], 200);
  near(plan.duration - plan.starts[3], ends[3] - starts[3]);
  assert.deepEqual(seek('crossing', 3000, .8).delivered, []);
});

test('all seven simulations, 41 windows and nine speeds keep gaps and target the next unlocked sentence', () => {
  for (const pattern of ['crossing','mixed','sustained','neutral','brief','late','last']) {
    for (let windowMs = 1000; windowMs <= 5000; windowMs += 100) {
      const baseline = seek(pattern, 9382.75, 1, windowMs);
      for (let rate = 80; rate <= 120; rate += 5) {
        const speed = rate / 100;
        const { plan, delivered } = seek(pattern, 12000, speed, windowMs);
        assert.deepEqual(delivered, baseline.delivered);
        assert.deepEqual(seek(pattern, plan.duration, speed, windowMs).delivered, delivered);
        for (let i = 0; i < 4; i++) {
          const length = ends[i] - starts[i];
          near(plan.ends[i] - plan.starts[i], delivered.includes(i + 1) ? length / speed : length);
          if (i) near(plan.starts[i] - plan.ends[i - 1], 200);
          if (i < 3) near(plan.locks[i], plan.ends[i]);
        }
      }
    }
  }
});

function pcm(name) {
  const file = readFileSync(join(__dirname, '../audio', name + '.wav'));
  assert.equal(file.readUInt16LE(22), 1);
  assert.equal(file.readUInt32LE(24), 24000);
  assert.equal(file.readUInt16LE(34), 16);
  assert.equal(file.toString('ascii', 36, 40), 'data');
  return Float32Array.from(new Int16Array(file.buffer, file.byteOffset + 44, (file.length - 44) / 2),
    v => v / 32768);
}

const rms = data => Math.sqrt(data.reduce((s,v) => s + v * v, 0) / data.length);
const db = (a,b) => 20 * Math.log10(rms(a) / rms(b));
const line3 = pcm('comparisons/blind-spot').slice(0, 47087);

test('neutral is a true bypass, gain works both ways and loud peaks stay bounded', () => {
  assert.equal(Delivery.changed(Delivery.original), false);
  assert.equal(Delivery.render(line3, 24000, Delivery.original), line3);
  for (const field of [{ words: true }, { pitch: 1 }, { speed: .95 }, { db: -1 }]) {
    assert.equal(Delivery.changed({ ...Delivery.original, ...field }), true);
  }
  for (const gain of [-6, -1, 1, 6]) {
    const rendered = Delivery.render(line3, 24000, { speed: 1, db: gain });
    assert.equal(rendered.length, line3.length);
    assert.ok(rendered.every(x => Math.abs(x) < 1));
    near(db(rendered, line3), gain, .07);
  }
  assert.deepEqual(line3, pcm('comparisons/blind-spot').slice(0, 47087));
});

test('speed changes elapsed time while preserving level and the periodicity of voiced speech', () => {
  // Estimate the period of overlapping voiced regions by autocorrelation.
  function period(data, pos) {
    let best = 0, lag = 0;
    const i = Math.round(pos * data.length);
    for (let d = 84; d <= 184; d++) {
      let energy = 0, cross = 0;
      for (let j = i; j < i + 480; j++) {
        const a = data[j], b = data[j + d];
        cross += a * b;
        energy += a*a + b*b;
      }
      const r = 2 * cross / (energy + 1e-10);
      if (r > best) { best = r; lag = d; }
    }
    return best > .75 ? lag : null;
  }
  for (const speed of [.8, .95, 1.05, 1.2]) {
    const y = Delivery.render(line3, 24000, { speed, db: 0 });
    assert.equal(y.length, Math.round(line3.length / speed));
    near(db(y,line3), 0, .005);
    const shifts = [];
    for (let k = 1; k <= 94; k++) {
      const a = period(line3, k / 100), b = period(y, k / 100);
      if (a && b) shifts.push(12 * Math.log2(a / b));
    }
    assert.ok(shifts.length > 20);
    shifts.sort((a,b) => a-b);
    near(shifts[Math.floor(shifts.length / 2)], 0, .20);
  }
});

test('every prewritten alternative has audio at every pitch and matches its slot and original RMS', () => {
  const a = pcm('comparisons/mirrors'), b = pcm('comparisons/blind-spot');
  const lines = [a.slice(0,51807), a.slice(56607), b.slice(0,47087), b.slice(51887)];
  const banks = [];
  for (let pitch = 0; pitch <= 6; pitch++) {
    const bank = pcm('valence/words-' + pitch);
    let offset = 0;
    for (const original of pitch ? [...lines, lines[0]] : lines) {
      const y = bank.subarray(offset, offset + original.length);
      assert.equal(y.length, original.length);
      near(db(y, original), 0, .002);
      assert.ok(y.some((v,i) => Math.abs(v - original[i]) > .1));
      for (const prev of banks) {
        if (offset < prev.length) assert.ok(y.some((v,i) => Math.abs(v - prev[offset + i]) > .1));
      }
      offset += original.length;
    }
    assert.equal(bank.length, offset);
    banks.push(bank);
  }
});
