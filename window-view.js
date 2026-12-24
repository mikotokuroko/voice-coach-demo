'use strict';

// A read-only projection of the running trial. The audio clock moves the
// cursor. Only a closed capture interval can move the measured window.
const WindowView = (() => {
  const el = id => document.getElementById(id);
  const panel = el('valence');
  const blocks = el('window-blocks');
  const outline = el('window-outline');
  const clip = el('window-clip');
  const cursor = el('playhead');
  const marks = el('cue-marks');
  const time = ms => (ms / 1000).toFixed(1);
  const sentence = n => 'Sentence ' + n;
  let config, cue, applied, previous, part, outcome;
  const x = ms => 1000 * Math.min(1, Math.max(0, ms / config.duration));

  // Avoid rounding a narrow majority or a near miss to an exact tie.
  function percent(state) {
    const n = Math.round(state.share * 100);
    if (n === 50 && state.majority) return '>50%';
    if (n === 50 && state.share < .5 - 1e-9) return '<50%';
    return n + '%';
  }

  // The two opening snapshots use the same completed intervals as playback,
  // including a fractional left edge. No drawing is used to drive the gate.
  function snapshots(events, windowMs) {
    const samples = events.filter(e => e.captured != null);
    let index = samples.findIndex(e => e.state.majority);
    if (index < 0) index = samples.findIndex(e => e.state.full) + 1;
    const pair = samples.slice(index - 1, index + 1);
    const left = Math.max(0, pair[0].captured - windowMs);
    const right = pair[1].captured + 2 * samples[1].captured;
    const position = ms => 3 + 444 * (ms - left) / (right - left);
    const rows = el('snapshots').children;
    for (const [i, { captured, state }] of pair.entries()) {
      const [jump, svg, result] = rows[i].children;
      const start = captured - state.observedMs;
      const decision = !state.full ? 'Filling' : state.outcome === 'no-next' ?
        'Too late' : state.pending ? 'Cue' : 'No cue';
      const label = (state.full ? percent(state) : time(state.observedMs) + ' s') + ' · ' + decision;
      result.textContent = label;
      result.classList.toggle('result-yes', !!state.pending);
      jump.dataset.at = captured;
      jump.textContent = time(captured) + ' s';
      jump.title = 'Inspect ' + label + ' at ' + jump.textContent;
      jump.setAttribute('aria-label', jump.title);
      svg.replaceChildren();
      function rect(from, to, kind) {
        const block = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        const outline = kind === 'snapshot-outline';
        block.setAttribute('class', kind);
        block.setAttribute('x', position(from));
        block.setAttribute('y', outline ? 2 : 5);
        block.setAttribute('width', position(to) - position(from));
        block.setAttribute('height', outline ? 28 : 22);
        block.setAttribute('rx', outline ? 6 : 4);
        svg.append(block);
      }
      for (const sample of samples) {
        const last = sample.state.intervals.at(-1);
        if (!last || sample.captured <= left || sample.captured - last.length >= right) continue;
        const a = Math.max(left, sample.captured - last.length);
        const b = Math.min(right, sample.captured);
        const kind = last.negative ? 'negative' : 'other';
        if (a < start) rect(a, Math.min(start, b), kind + ' dim');
        if (b > start && a < captured) rect(Math.max(start, a), Math.min(b, captured), kind);
        if (b > captured) rect(Math.max(a, captured), b, kind + ' dim');
      }
      rect(start, captured, 'snapshot-outline');
    }
    return pair;
  }

  function sequence(heading, origin, note, target, detail) {
    el('cue-heading').textContent = heading;
    el('cue-origin').textContent = origin;
    el('origin-note').textContent = note;
    el('cue-target').textContent = target;
    el('guide-pitch').textContent = detail;
  }

  function reset(detail) {
    config = cue = applied = previous = outcome = null;
    part = 0;
    panel.classList.remove('tracking', 'has-cue');
    el('moving-window').hidden = el('threshold-meter').hidden = true;
    marks.replaceChildren();
    blocks.replaceChildren();
    sequence('Cue only above 50% negative time', 'Current sentence',
      'Finishes unchanged', 'Next available sentence', detail);
  }

  function noTarget(late) {
    sequence('Cue only above 50% negative time', late ? 'Sentence 4' : 'All sentences',
      late ? 'Already locked' : 'No majority', late ? 'No sentence left' : 'No cue', 'Original voice');
  }

  function explain(done = false) {
    panel.classList.toggle('has-cue', !!cue?.target);
    if (!cue) {
      const status = outcome === 'expired' ? 'Cue expired' :
        outcome === 'cancelled' ? 'Cue cancelled' : done ? 'No cue' : 'Waiting for more than 50%';
      const paused = panel.dataset.phase === 'paused';
      sequence(status, done ? 'All sentences' : sentence(part || 1),
        done ? 'Finished' : paused ? 'Paused' : 'Playing', !done && part < config.starts.length && outcome === 'waiting' ?
          'Next sentence' : 'No change', 'Original voice');
      return;
    }
    const { heading, source, note, target } = cue;
    if (!target) {
      sequence(heading, source, note, 'No sentence left', 'No change');
      return;
    }
    const playing = part === target && !done && panel.dataset.phase !== 'paused';
    const phase = part < target ? (cue === applied ? 'Locked · ' : 'Queued · ') : playing ? 'Playing · ' : '';
    sequence(heading, source, note, sentence(target), phase + config.detail);
  }

  function windowAt(end, length) {
    for (const rect of [clip, outline]) {
      rect.setAttribute('x', x(end - length));
      rect.setAttribute('width', x(end) - x(end - length));
    }
    outline.setAttribute('visibility', length ? 'visible' : 'hidden');
    el('window-range').textContent = length ?
      time(Math.max(0, end - length)) + '–' + time(end) + ' s' : 'Waiting for signal';
  }

  function start(settings) {
    // Rewinding clears the visual history without hiding the focused slider.
    marks.replaceChildren();
    blocks.replaceChildren();
    cue = applied = previous = null;
    part = 0;
    config = settings;
    outcome = 'waiting';
    panel.classList.add('tracking');
    el('moving-window').hidden = el('threshold-meter').hidden = false;
    el('window-result').textContent = 'Filling window';
    el('threshold-meter').classList.remove('measured');
    el('threshold-fill').setAttribute('width', 0);
    cursor.setAttribute('transform', 'translate(0 0)');
    windowAt(0, 0);
    explain();
  }

  function record(state, end) {
    // The last interval is new. Earlier blocks remain dimmed as the
    // outline clips them, even at a fractional left boundary.
    const interval = state.intervals.at(-1);
    if (!interval) {
      blocks.replaceChildren();
    } else {
      const block = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      block.dataset.start = end - interval.length;
      block.dataset.end = end;
      block.setAttribute('x', x(end - interval.length));
      block.setAttribute('width', x(end) - x(end - interval.length));
      block.setAttribute('y', 7);
      block.setAttribute('height', 28);
      block.setAttribute('rx', 5);
      if (interval.negative) block.classList.add('negative');
      blocks.append(block);
    }
    windowAt(end, state.observedMs);
    el('threshold-meter').classList.toggle('measured', state.full);
    el('threshold-fill').setAttribute('width', 100 * state.negativeMs / config.windowMs);
    const count = config.countBlocks && state.full ?
      state.intervals.filter(block => block.negative).length + ' of ' + state.intervals.length + ' negative · ' : '';
    const result = el('window-result');
    if (state.value === null) result.textContent = 'Window reset';
    else if (!state.full) result.textContent = 'Filling window';
    else {
      const tie = state.share === .5 && !cue ? ' · No cue' : '';
      result.textContent = count + percent(state) + (count ? '' : ' negative') + tie;
    }
  }

  function mark(state, position) {
    const n = config.starts.findLastIndex(start => start <= position) + 1;
    const gap = n && position >= config.ends[n - 1];
    const from = previous && !previous.majority ? percent(previous) + ' → ' : '';
    const marker = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    marker.setAttribute('d', 'M-10 0H10L0 8Z M0 7V38');
    marker.dataset.at = position;
    marker.setAttribute('transform', 'translate(' + x(position) + ' 0)');
    marks.append(marker);
    return {
      heading: 'Cue at ' + time(position) + ' s · ' + from + percent(state),
      source: gap ? 'After sentence ' + n : sentence(n),
      note: gap ? 'Next choice locked' : 'Finishes unchanged',
      target: state.pending, marker
    };
  }

  function reading(state, captured, position) {
    if (!config) return;
    // Keep the crossing visible after the window has moved on. A delayed
    // scheduling callback can retarget that same cue without a new crossing.
    if (state.outcome !== outcome) {
      if (state.outcome === 'queued' || (state.outcome === 'no-next' && outcome !== 'queued')) {
        cue = mark(state, position);
      } else if (state.outcome === 'applied') {
        applied = cue;
      } else if (state.outcome === 'cancelled' || state.outcome === 'expired') {
        cue?.marker.remove();
        cue = applied;
      } else if (state.outcome === 'no-next' && cue) {
        cue.target = null;
      }
      outcome = state.outcome;
      explain();
    } else if (state.pending && cue && state.pending !== cue.target) {
      cue.target = state.pending;
      explain();
    }
    if (captured != null || state.value === null) {
      record(state, captured ?? position);
      previous = state.full ? state : null;
    }
  }

  // A live pace edit can shorten or lengthen the rest of the lesson.
  // Reproject existing evidence without changing a single capture time.
  function resize(duration) {
    if (!config || config.duration === duration) return;
    const ratio = config.duration / duration;
    config.duration = duration;
    for (const block of blocks.children) {
      block.setAttribute('x', x(+block.dataset.start));
      block.setAttribute('width', x(+block.dataset.end) - x(+block.dataset.start));
    }
    for (const marker of marks.children) {
      marker.setAttribute('transform', 'translate(' + x(+marker.dataset.at) + ' 0)');
    }
    for (const rect of [clip, outline]) {
      for (const attr of ['x', 'width']) rect.setAttribute(attr, rect.getAttribute(attr) * ratio);
    }
  }

  function frame(elapsed, current, force = false) {
    if (!config) return;
    cursor.setAttribute('transform', 'translate(' + x(elapsed) + ' 0)');
    if (force || current !== part) {
      part = current;
      explain();
    }
  }

  function finish() {
    if (!config) return;
    cursor.setAttribute('transform', 'translate(1000 0)');
    explain(true);
  }

  return { reset, start, reading, frame, finish, percent, snapshots, resize, noTarget };
})();
