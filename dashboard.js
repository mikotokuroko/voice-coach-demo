'use strict';

// Only synthetic lessons call record() and complete(). A review lives in
// this tab and holds decisions and timings, never a camera history.
const Feedback = (() => {
  const el = id => document.getElementById(id);
  const time = ms => (ms / 1000).toFixed(3).replace(/0{1,2}$/, '') + ' s';
  let lastRun = null;

  function record(events, state, captured, at) {
    const prev = events.at(-1);
    if (prev && captured == null && state.outcome === prev.outcome && state.pending === prev.pending) return;
    const { outcome, pending, negativeMs, full, majority, share } = state;
    events.push({ at, captured, outcome, pending, negativeMs, full, majority, share });
  }

  function complete(job, timing, windowMs, pattern) {
    if (!job.review) return;
    // Copy values before a seek or a new lesson can change its live clock.
    lastRun = {
      source: job.scrubbed ? 'Synthetic timeline review' : 'Last synthetic playback',
      pattern, windowMs, voice: { ...job.voice }, events: job.review.slice(),
      starts: timing.starts.slice(), ends: timing.ends.slice(), delivered: job.delivered.slice()
    };
  }

  function example() {
    const timing = Delivery.plan();
    const limit = Delivery.pairs.reduce((sum, { B }) => sum + B.duration + 200, 0);
    const trace = Valence.restoreExample('crossing', limit, timing.locks, Valence.settings, timing.apply);
    const events = [];
    for (const event of trace.events) {
      if (event.at <= timing.duration) record(events, event.state, event.captured, event.at);
    }
    return { source: 'Illustrated example', pattern: 'Crossing', windowMs: Valence.settings.windowMs,
      voice: Delivery.original, starts: timing.starts, ends: timing.ends, events, delivered: trace.delivered };
  }

  // These fictional observations stay fixed across every lesson. They are
  // independent of the model, the selected instruction and the voice settings.
  const checks = [
    ['Mirrors', [1, 1, 1, 0, 1, 1]],
    ['Signal', [1, 1, 1, 1, 1, 1]],
    ['Shoulder check', [1, 0, 1, 1, 0, 1]]
  ];

  function metrics() {
    const rows = checks.map(([name, values]) => {
      const row = document.createElement('tr');
      const label = document.createElement('th');
      label.scope = 'row';
      label.textContent = name;
      row.append(label);
      for (const value of values) {
        const mark = document.createElement('span');
        mark.className = value ? 'checked' : 'missed';
        mark.setAttribute('role', 'img');
        mark.setAttribute('aria-label', value ? 'Completed' : 'Missed');
        mark.title = value ? 'Completed' : 'Missed';
        mark.textContent = value ? '✓' : '×';
        row.insertCell().append(mark);
      }
      row.insertCell().textContent = values.filter(Boolean).length + ' / ' + values.length;
      return row;
    });
    el('drive-metrics').tBodies[0].replaceChildren(...rows);
    const missed = checks[2][1].flatMap((v, i) => v ? [] : [i + 1]);
    el('practice-detail').textContent = 'In this example, the driver signalled every time but missed shoulder checks on lane changes ' +
      missed.join(' and ') + '.';
  }

  const firstCue = run => run.events.find(e => e.outcome === 'queued' || e.outcome === 'no-next');
  const version = (run, i) => run.delivered.includes(i + 1) ? 'B' : 'A';

  function explain(run, i) {
    const start = run.starts[i];
    const lock = run.ends[i - 1];
    const current = version(run, i);
    const cue = firstCue(run);
    const last = run.events.findLast(e => e.at <= lock + Valence.settings.lockGraceMs);
    const during = run.events.find((e, k) => e.outcome === 'queued' &&
      e.at >= start && e.at < run.ends[i] && run.events[k - 1]?.outcome !== 'queued');
    if (current === 'B') {
      const queued = run.events.find(e => e.outcome === 'queued' && e.pending === i + 1);
      if (!queued) return 'A valid cue was accepted before this sentence started.';
      const index = run.events.indexOf(queued);
      const earlier = run.events[index - 1];
      if (earlier?.outcome === 'queued' && earlier.pending !== queued.pending) {
        return 'A late scheduling callback kept the previous instruction in A. Its cue was still valid for this sentence.';
      }
      const preceding = run.starts.findLastIndex(t => t <= queued.at);
      const context = queued.at < run.ends[preceding] ?
        'Sentence ' + (preceding + 1) + ' was already playing.' : 'The intervening pause had already begun.';
      return time(queued.negativeMs) + ' of ' + time(run.windowMs) + ' were Negative (' +
        WindowView.percent(queued) + '). ' + context + ' This was the next unlocked sentence.';
    }
    if (!i) return 'Playback starts in A before a full window can be observed.';
    if (during) return 'The cue arrived at ' + time(during.at) + ' while this sentence was playing. Its version was already locked.';
    if (i === run.starts.length - 1 && run.events.some(e => e.outcome === 'no-next')) {
      return 'The cue arrived after the last lock. No sentence remained to change.';
    }
    if (last?.outcome === 'cancelled') return 'The signal reset and cancelled the pending cue before this choice.';
    if (last?.outcome === 'expired') return 'The queued cue reached its three-second deadline before this choice.';
    if (run.events.some(e => e.pending === i + 1 && e.at <= lock)) {
      return 'The scheduler missed the lock deadline. The scheduled A recording stayed in place.';
    }
    if (run.delivered.some(n => n < i + 1)) return 'A previous cue had already been used. No new cue was pending at this lock.';
    if (lock < run.windowMs) return 'The window was still filling when this sentence locked.';
    if (cue && cue.at > lock) return 'This sentence locked before the next cue arrived.';
    return 'No full window had more than 50% Negative time before this choice.';
  }

  function detail(run, i) {
    const current = version(run, i);
    const buttons = el('decision-track').querySelectorAll('button');
    for (const [index, button] of Array.from(buttons).entries()) {
      button.setAttribute('aria-pressed', String(i === index));
    }
    el('choice-heading').textContent = 'Sentence ' + (i + 1) + ' · Version ' + current;
    el('choice-reason').textContent = explain(run, i);
    const times = el('decision-times');
    times.replaceChildren();
    const add = (event, ms) => {
      const item = document.createElement('li');
      const value = document.createElement('b');
      value.textContent = time(ms);
      item.append(value, ' ' + event);
      times.append(item);
    };
    const pending = run.events.find(e => e.pending === i + 1);
    if (pending) add('queued', pending.at);
    if (i) add('locked', run.ends[i - 1]);
    add('start', run.starts[i]);
    add('end', run.ends[i]);
    for (const [letter, id] of [['A', 'review-a'], ['B', 'review-b']]) {
      const row = el(id);
      row.classList.toggle('chosen', current === letter);
      row.querySelector('p').textContent = Delivery.pairs[i][letter].text;
      row.querySelector('.version-tag').setAttribute('aria-label',
        'Version ' + letter + (current === letter ? ', selected' : ''));
    }
  }

  function show() {
    metrics();
    const run = lastRun ?? example();
    const cue = firstCue(run);
    const lastLock = run.ends.at(-2);
    const end = run.ends.at(-1);
    const { pitch, speed, db } = run.voice;
    const outcome = run.delivered.length ? 'B selected for sentence ' + run.delivered.join(' and ') + '.' :
      run.events.some(e => e.outcome === 'no-next') ? 'No sentence left after the ' + time(lastLock) + ' lock.' :
      run.events.some(e => e.outcome === 'expired') ? 'The cue expired. All four stayed in A.' :
      run.events.some(e => e.outcome === 'cancelled') ? 'The cue was cancelled. All four stayed in A.' :
      'No cue. All four stayed in A.';
    el('review-source').textContent = run.source + ' · ' + run.pattern;
    const description = el('review-description');
    description.textContent = 'Synthetic readings · ' + time(run.windowMs) + ' window';
    if (cue) {
      // Evidence ends at capture. The player can act only on receipt.
      description.append(' ending at ' + time(cue.captured) + ' · ' + WindowView.percent(cue) + ' Negative. ');
      const receipt = document.createElement('span');
      receipt.className = 'cue-receipt';
      receipt.textContent = 'Cue received at ' + time(cue.at) + '.';
      description.append(receipt);
    } else {
      description.append('.');
    }
    description.append(' ' + outcome);
    el('review-length').textContent = time(end);
    el('review-settings').textContent = 'Optional B settings · Pitch ' + (pitch ? '+' : '') + pitch +
      (pitch === 1 ? ' semitone' : ' semitones') + ' · Speed ' + speed.toFixed(2) + '× · Volume ' +
      (db > 0 ? '+' : '') + db + ' dB';
    const buttons = run.starts.map((start, i) => {
      const letter = version(run, i);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.version = letter;
      btn.style.left = 100 * start / end + '%';
      btn.style.width = 100 * (run.ends[i] - start) / end + '%';
      btn.setAttribute('aria-label', 'Inspect sentence ' + (i + 1) + ', version ' + letter + ', begins at ' + time(start));
      const n = document.createElement('span');
      n.textContent = String(i + 1);
      btn.append(n, letter);
      btn.addEventListener('click', () => detail(run, i));
      return btn;
    });
    const track = el('decision-track');
    track.replaceChildren(...buttons);
    for (const [index, event] of run.events.entries()) {
      if (!['queued', 'no-next'].includes(event.outcome)) continue;
      const prev = run.events[index - 1]?.outcome;
      if (prev === event.outcome || prev === 'queued') continue;
      const marker = document.createElement('span');
      marker.className = 'review-cue';
      marker.style.left = 100 * event.at / end + '%';
      marker.title = 'Cue received at ' + time(event.at);
      marker.setAttribute('role', 'img');
      marker.setAttribute('aria-label', marker.title);
      track.append(marker);
    }
    detail(run, (run.delivered[0] ?? (cue ? 4 : 3)) - 1);
  }

  return { record, complete, show };
})();
