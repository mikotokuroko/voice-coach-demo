'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Turns = require('../turns.js');

// Deterministic level frames and recognizer messages test the decision rule.
// They are not measurements of speech recognition or speaker identification.
const silence = new Float32Array(Turns.rate * Turns.frameMs / 1000);
const active = silence.map((_,i) => i % 2 ? .1 : -.1);
function feed(d, ms, samples = silence) {
  for (let t = 0; t < ms; t += Turns.frameMs) d.frame(samples);
  return d.snapshot();
}
const question = 'what do you see in the mirror';
const final = (text, end = 1, conf = .97) => ({ text, result:[{ end, conf }] });
function pause(result) {
  const d = Turns.create();
  feed(d,1000,active);
  feed(d,800);
  if (result) d.recognize(result,1800);
  return d;
}

test('quiet, unfinished words, interim text and uncertain recognition cannot release a line', () => {
  for (const result of [null, final('when you look at the replay.'), final('and because'),
    {partial:question}, final(question,1,.51), final('...?')]) {
    const d = pause(result);
    const state = feed(d,7200);
    assert.equal(state.confirmed,0);
    assert.equal(state.ready,false);
    assert.equal(state.quiet,8000);
  }
});

test('a 3 s pause stays provisional even with plausible wording, then cancels on continuation', () => {
  const d = pause(final(question));
  assert.equal(feed(d,2200).state,'candidate');
  const returned = feed(d,60,active);
  assert.equal(returned.state,'resumed');
  assert.equal(returned.confirmed,0);
  assert.equal(returned.events[0].until - returned.events[0].at,3000);
  feed(d,800,active);
  feed(d,800);
  d.recognize(final(question),1800); // stale result from the first phrase
  assert.equal(feed(d,5000).ready,false);
});

test('a final clause needs both the quiet window and stable recognition, then speech blocks playback', () => {
  for (const [words,wait] of [[question,3600],["i'm done",3600],['i saw the car',4500]]) {
    const d = pause(final(words));
    assert.equal(feed(d,wait-820).ready,false);
    const end = feed(d,20);
    assert.equal(end.confirmedAt - end.last,wait);
    assert.equal(end.ready,true);
    assert.equal(feed(d,20,active).ready,false);
  }
  const late = pause();
  feed(late,3000);
  late.recognize(final(question),4800);
  assert.equal(feed(late,360).ready,false);
  assert.equal(feed(late,20).ready,true);
});

test('manual marking needs a pause and is explicitly attributed to the listener', () => {
  const d = Turns.create();
  feed(d,1000,active);
  assert.equal(d.manual(),false);
  feed(d,660);
  assert.equal(d.manual(),true);
  assert.equal(d.snapshot().basis,'Marked by listener');
  assert.equal(d.manual(),false);
});

test('matching incremental words support a faster question while a fragment stays open', () => {
  for (const text of [question, 'when you look at the replay']) {
    const d = Turns.create();
    feed(d,1000,active);
    for (let through = 1100; through <= 1700; through += 100) {
      feed(d,100);
      d.recognize({partial:text},through);
    }
    // Without a pitch change the same partial words stay provisional.
    assert.equal(d.snapshot().ready,false);
    feed(d,100);
    d.recognize(final(text),1800);
    const now = feed(d,300);
    if (text === question) {
      assert.equal(now.current.proposed,1280);
      assert.equal(now.confirmedAt,2100);
      assert.equal(feed(d,20,active).ready,false);
    } else {
      assert.equal(feed(d,1900).ready,false);
      assert.equal(feed(d,60,active).state,'resumed');
    }
  }
});

test('revisions and late results cannot convert an abandoned candidate into a reply', () => {
  const d = Turns.create();
  feed(d,1000,active);
  for (let through = 1100; through <= 1400; through += 100) {
    feed(d,100);
    d.recognize({partial:question},through);
  }
  assert.equal(d.snapshot().state,'candidate');
  feed(d,100);
  d.recognize({partial:question + ' and'},1500);
  d.recognize(final(question),1400);
  d.recognize(final(question),1700);
  assert.equal(feed(d,3600).ready,false);
});

test('a conflicting recognition update withdraws a pitch-supported early ending', () => {
  const d = Turns.create();
  let phase = 0;
  for (let i = 0; i < 50; i++) {
    const hz = i < 43 ? 150 : 190;
    d.frame(silence.map(() => .1 * Math.sin(phase += 2 * Math.PI * hz / Turns.rate)));
  }
  for (let t = 1100; t <= 1700; t += 100) {
    feed(d,100);
    d.recognize({partial:question},t);
  }
  assert.equal(d.snapshot().ready,true);
  feed(d,100);
  d.recognize({partial:question+' and'},1800);
  assert.equal(d.snapshot().ready,false);
  assert.equal(d.snapshot().confirmed,0);
  assert.equal(feed(d,3500).ready,false);
});
