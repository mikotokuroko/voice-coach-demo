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

  function sequence(heading, origin, note, target, pitch) {
    el('cue-heading').textContent = heading;
    el('cue-origin').textContent = origin;
    el('origin-note').textContent = note;
    el('cue-target').textContent = target;
    el('guide-pitch').textContent = pitch;
  }

  function reset(pitch) {
    config = cue = applied = previous = outcome = null;
    part = 0;
    panel.classList.remove('tracking', 'has-cue');
    el('moving-window').hidden = el('threshold-meter').hidden = true;
    marks.replaceChildren();
    blocks.replaceChildren();
    sequence('If more than half is negative, send a cue', 'Current sentence',
      'Finishes unchanged', 'Next available sentence', 'Same words · ' + pitch);
  }

  function explain(done = false) {
    panel.classList.toggle('has-cue', !!cue?.target);
    if (!cue) {
      const status = outcome === 'expired' ? 'Cue expired' :
        outcome === 'cancelled' ? 'Cue cancelled' : done ? 'No cue' : 'Waiting for more than 50%';
      const paused = panel.dataset.phase === 'paused';
      sequence(status, done ? 'All sentences' : sentence(part || 1),
        done ? 'Finished' : paused ? 'Paused' : 'Playing', !done && part < config.starts.length && outcome === 'waiting' ?
          'Next sentence' : 'No pitch change', 'Original pitch');
      return;
    }
    const { heading, source, note, target } = cue;
    if (!target) {
      sequence(heading, source, note, 'No sentence left', 'No pitch change');
      return;
    }
    const playing = part === target && !done && panel.dataset.phase !== 'paused';
    const phase = part < target ? 'Queued · ' : playing ? 'Playing · ' : '';
    sequence(heading, source, note, sentence(target), phase + config.pitch);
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
    marker.setAttribute('transform', 'translate(' + x(position) + ' 0)');
    marks.append(marker);
    return {
      heading: 'Cue at ' + time(position) + ' s · ' + from + percent(state),
      source: gap ? 'After sentence ' + n : sentence(n),
      note: gap ? 'Next pitch locked' : 'Keeps its pitch',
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

  return { reset, start, reading, frame, finish, percent };
})();
