'use strict';

// One fixed four-sentence script. Each gap is 200 ms in every condition.
// The scheduled original is the fallback for each sentence independently.
const lesson = (() => {
  const el = id => document.getElementById(id);
  const panel = el('valence');
  const play = el('play-lesson');
  const slider = el('seek-time');
  const clock = el('play-clock');
  const resetButton = el('stop-lesson');
  const status = el('lesson-status');
  const signal = el('signal-state');
  const lines = [...el('script-lines').children];
  const patterns = el('signals');
  const samples = [...el('audition').querySelectorAll('button')];
  const duration = el('hold-duration');
  const pitch = el('pitch-change');
  const { settings: cfg } = Valence;
  const intro = pitchTrial.sceneFor('mirrors');
  const last = pitchTrial.sceneFor('blind-spot');
  const rate = 24000;
  const gap = 4800;
  const follow = intro.frames + gap;
  const starts = [0, intro.split, follow, follow + last.split];
  const ends = [intro.endFirst, intro.frames, follow + last.endFirst, follow + last.frames];
  const locks = ends.slice(0, 3).map(frame => frame * 1000 / rate);
  const lengths = ends.map((end, i) => (end - starts[i]) / rate);
  const shiftFrames = ends[3] - starts[1];
  const timing = {
    duration: ends[3] * 1000 / rate,
    starts: starts.map(frame => frame * 1000 / rate),
    ends: ends.map(frame => frame * 1000 / rate)
  };

  // Median voiced F0 in the rendered files for sentences 2, 3 and 4.
  const hz = [[185,189,181], [197,201,193], [208,213,204], [219,225,216],
    [232,239,229], [246,254,242], [261,268,257]];
  slider.max = timing.duration;
  const hint = 'Drag the timeline to pause and inspect a window.';
  let windowMs = cfg.windowMs, shift = 2;
  let camera = null, active = null, finished = null, ctx = null, buffers = null, loading = null;
  [intro.first, intro.second, last.first, last.second].forEach((text, i) => {
    lines[i].querySelector('.words').textContent = text;
  });

  function seconds() { return (windowMs / 1000).toFixed(1); }
  function units(n) { return (n ? '+' : '') + n + (n === 1 ? ' semitone' : ' semitones'); }
  function displaySettings() {
    duration.value = seconds();
    duration.setAttribute('aria-valuetext', seconds() + (windowMs === 1000 ? ' second' : ' seconds'));
    el('hold-value').value = seconds() + ' s';
    el('run-bar').max = windowMs;
    pitch.value = String(shift);
    pitch.setAttribute('aria-valuetext', units(shift).replace('+', 'plus '));
    el('pitch-value').value = units(shift);
    samples[1].textContent = units(shift);
    el('guide-window').textContent = windowMs / 1000 + (windowMs === 1000 ? ' second' : ' seconds');
  }

  for (const input of [duration, pitch]) {
    input.addEventListener('input', () => {
      if (active || input.disabled) return displaySettings();
      windowMs = Math.round(duration.valueAsNumber * 1000);
      shift = pitch.valueAsNumber;
      displaySettings();
      reset();
    });
  }
  displaySettings();

  function controls(mode = '') {
    const locked = !!mode;
    duration.disabled = pitch.disabled = locked;
    el('hold-lock').hidden = el('pitch-lock').hidden = !locked;
    const transport = mode === 'lesson' || mode === 'paused';
    play.disabled = locked && !transport;
    play.classList.toggle('running', mode === 'lesson');
    play.title = mode === 'lesson' ? 'Pause instruction' :
      mode === 'paused' ? 'Resume instruction' : 'Play instruction';
    resetButton.hidden = !transport && mode !== 'loading';
    clock.hidden = !transport;
    slider.disabled = mode === 'loading';
    for (const jump of panel.querySelectorAll('.jump')) jump.disabled = locked;
    play.setAttribute('aria-label', play.title);
    patterns.disabled = locked;
    for (const button of samples) {
      const playing = mode === button.id;
      button.classList.toggle('running', playing);
      button.disabled = transport || mode === 'setup' || mode === 'loading';
      button.setAttribute('aria-label', (playing ? 'Stop' : 'Play') + ' sentence 3, ' + button.textContent);
    }
  }

  // Forecast only the selected synthetic example. Never prime the live
  // gate or use this preview to select any of the scheduled audio.
  function previewHint() {
    if (camera) return 'Play again to use the camera.';
    const gate = Valence.createGate({ ...cfg, windowMs });
    const period = Valence.examplePeriod(patterns.value);
    for (let tick = 0; tick * period < locks.at(-1); tick++) {
      const t = tick * period;
      if (!gate.observe(Valence.example(patterns.value, tick), t, t).majority) continue;
      const next = locks.findIndex(lock => lock > t) + 2;
      if (patterns.value === 'crossing' && windowMs === cfg.windowMs && shift) {
        return 'Press play or click a time to inspect the change on sentence ' + next + '.';
      }
      return shift ? 'Play to hear the pitch rise on sentence ' + next + '.'
        : 'Watch for the cue on sentence ' + next + '. Pitch stays unchanged.';
    }
    return patterns.value === 'last' ? 'Play to see a cue arrive too late to change the pitch.'
      : 'Play to hear all four sentences at their original pitch.';
  }

  function drawTrace(intervals) {
    const trace = el('signal-trace');
    const blocks = [];
    for (const interval of intervals) {
      const block = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      block.setAttribute('x', 300 * interval.offset / windowMs);
      block.setAttribute('width', 300 * interval.length / windowMs);
      block.setAttribute('height', 22);
      block.setAttribute('rx', 3);
      if (interval.negative) block.classList.add('negative');
      blocks.push(block);
    }
    trace.replaceChildren(...blocks);
  }

  function meter(state, message) {
    const value = state?.value;
    el('valence-score').textContent = value == null ? '—' :
      (Math.abs(value) < .005 ? '0.00' : value.toFixed(2).replace('-', '−'));
    const ms = state?.negativeMs ?? 0;
    el('run-bar').value = ms;
    drawTrace(state?.intervals || []);
    el('run-time').textContent = (ms / 1000).toFixed(1) + ' / ' + seconds() + ' s';
    panel.dataset.eligible = String(!!state?.majority);
    if (message) signal.textContent = message;
    else if (!state.full) signal.textContent = 'Filling window · ' + (state.observedMs / 1000).toFixed(1) + ' s';
    else {
      signal.textContent = WindowView.percent(state) + ' · ' + (state.majority ? 'Negative majority' : 'No majority');
    }
  }

  function transcript(delivered = [], pending = null) {
    panel.dataset.queued = pending || '';
    panel.dataset.cued = delivered.join(',');
    panel.dataset.raised = String(!!shift && delivered.length > 0);
    lines.forEach((line, i) => {
      const cued = delivered.includes(i + 1);
      const queued = pending === i + 1;
      const original = i === 0 ? intro.firstHz : hz[0][i - 1];
      line.classList.toggle('queued', queued);
      line.classList.toggle('cued', cued);
      line.classList.toggle('changed', cued && shift > 0);
      line.querySelector('.reading-hz').textContent = queued ? 'Queued' :
        cued && shift ? original + ' → ' + hz[shift][i - 1] + ' Hz' : original + ' Hz';
    });
  }

  function describe(job, state) {
    const summary = job.delivered.length ? 'Sentence' + (job.delivered.length > 1 ? 's ' : ' ') +
      job.delivered.join(' and ') + ' · ' + (shift ? units(shift) : 'original pitch (0)') : '';
    if (state.pending) return 'Sentence ' + state.pending + ' queued · ' + units(shift);
    if (state.outcome === 'no-next') return 'No sentence left. This cue ends here.';
    if (state.outcome === 'expired') return 'Cue expired. Original pitch retained.';
    if (state.outcome === 'cancelled') return 'Signal reset. Pending change cancelled.';
    return summary || (job.complete ? 'All sentences stayed at their original pitch.' :
      camera ? 'Watching the live signal.' : hint);
  }

  function display(job, state, message, captured, positionMs = position(job)) {
    if (job.failure) return;
    if (camera) {
      // While this lesson is on screen, keep only its displayed intervals
      // and cue decisions for review. Discard the score and all frame data.
      const { value, negative, ...visible } = state;
      job.history.push({ at: positionMs, captured, message, delivered: [...job.delivered],
        state: { ...visible, value: value === null ? null : undefined } });
    }
    WindowView.reading(state, captured, positionMs);
    meter(state, message);
    if (job.pending !== state.pending || job.outcome !== state.outcome || job.complete) {
      job.pending = state.pending;
      job.outcome = state.outcome;
      transcript(job.delivered, state.pending);
      status.textContent = describe(job, state);
    }
    job.hadReading = state.value !== null;
  }

  function reset() {
    finished = null;
    panel.classList.toggle('shortcuts', !camera && patterns.value === 'crossing' && windowMs === 3000);
    WindowView.reset(shift ? units(shift) : 'same pitch');
    panel.dataset.phase = 'ready';
    panel.dataset.speaking = '';
    meter(null, 'Ready');
    transcript();
    status.textContent = previewHint();
    controls();
  }

  function silence(job) {
    cancelAnimationFrame(job.frame);
    clearTimeout(job.timer);
    job.unsubscribe?.();
    job.unsubscribe = null;
    for (const node of job.nodes) {
      node.onended = null;
      try { node.stop(); } catch { /* already ended */ }
      node.disconnect();
    }
    job.nodes.length = 0;
    job.original = null;
  }

  function stop(complete = false) {
    const job = active;
    if (!job) return;
    active = null;
    silence(job);
    job.trial?.cancel();
    loading?.abort();
    for (const line of lines) line.classList.remove('spoken');
    panel.dataset.speaking = '';
    if (job.failure) {
      camera = null;
      show();
      status.textContent = job.failure;
      return;
    }
    if (!complete || job.sample) return reset();
    controls();
    panel.dataset.phase = 'done';
    job.complete = true;
    finished = job;
    job.limit = timing.duration;
    setTime(timing.duration);
    WindowView.finish();
    const outcome = job.replaying ? job.history.at(-1)?.state.outcome : job.outcome;
    status.textContent = describe(job, { outcome });
  }

  function hide() {
    stop();
    finished = null;
    WindowView.reset(shift ? units(shift) : 'same pitch');
    loading?.abort();
    loading = buffers = camera = null;
    if (ctx) ctx.close().catch(() => {});
    ctx = null;
    panel.hidden = true;
  }

  function show() {
    panel.hidden = false;
    panel.dataset.mode = 'synthetic';
    el('input-kind').textContent = 'Example';
    el('signals').hidden = el('audition').hidden = false;
    reset();
  }

  function setup(text) {
    reset();
    panel.classList.remove('shortcuts');
    controls('setup');
    panel.dataset.mode = 'camera';
    el('input-kind').textContent = 'Live camera';
    el('signals').hidden = el('audition').hidden = true;
    status.textContent = text;
    meter(null, 'Camera setup');
  }

  // Decode all possible continuations before camera permission. No score or
  // configuration change selects a network request during a camera session.
  async function prepare() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    const engine = ctx;
    const controller = loading = new AbortController();
    const load = async (path, frames) => {
      const response = await fetch('audio/' + path + '.wav?v=9', {
        mode: 'same-origin', credentials: 'omit', signal: controller.signal
      });
      if (!response.ok) throw new Error('Missing lesson audio');
      const clip = await engine.decodeAudioData(await response.arrayBuffer());
      if (clip.numberOfChannels !== 1 || Math.abs(clip.duration - frames / rate) > .001) {
        throw new Error('Unexpected audio length');
      }
      return clip;
    };
    try {
      const [, decoded] = await Promise.all([
        engine.resume(), buffers || Promise.all([
          load('comparisons/' + intro.key, intro.frames),
          load('comparisons/' + last.key, last.frames),
          ...Array.from({ length: 6 }, (_, i) => load('valence/plus-' + (i + 1), shiftFrames))
        ])
      ]);
      if (loading !== controller || controller.signal.aborted) return;
      if (engine.state !== 'running') throw new Error('Audio unavailable');
      buffers = decoded;
    } finally {
      if (loading === controller) loading = null;
    }
  }

  // Every take is rendered offline at the same sample rate and duration.
  // Raised files start at sentence 2. Offsets preserve every original onset.
  function schedule(job, i, semitones, when) {
    // A seek can land inside a word or inside a silent gap. Cut the
    // elapsed samples from the chosen file without moving later starts.
    const cut = job.sample ? 0 : Math.max(0, job.from / 1000 - starts[i] / rate);
    if (cut >= lengths[i] - 1e-8) return null;
    const node = ctx.createBufferSource();
    node.buffer = buffers[semitones ? semitones + 1 : i < 2 ? 0 : 1];
    const offset = starts[i] - (semitones ? starts[1] : i < 2 ? 0 : follow);
    node.connect(ctx.destination);
    job.nodes.push(node);
    if (i === 3 || job.sample) node.onended = () => {
      if (active === job && !job.paused && job.nodes.includes(node)) stop(true);
    };
    node.start(when + cut, offset / rate + cut, lengths[i] - cut);
    return node;
  }

  const position = job => Math.max(job.from, (ctx.currentTime - job.start) * 1000);
  const now = job => camera ? performance.now() : position(job);

  // Resolve each choice once at the start of the preceding silent gap.
  // A delayed callback cannot edit a sentence that has already started.
  function commitDue(job) {
    if (active !== job || job.failure || job.paused) return;
    clearTimeout(job.timer);
    while (job.next <= 4 && position(job) >= locks[job.next - 2]) {
      const sentence = job.next++;
      const i = sentence - 1;
      const when = job.start + starts[i] / rate;
      if (job.trial.commit(sentence, now(job), position(job), ctx.state === 'running')) {
        if (shift) {
          schedule(job, i, shift, when);
          job.original[i].onended = null;
          job.original[i].stop(when - .05);
        }
        job.delivered.push(sentence);
      }
      const state = job.trial.read(now(job));
      if (state.value !== null || job.pending) display(job, state, state.value === null ? 'Signal lost' : '');
    }
    if (job.next <= 4) {
      const delay = Math.max(1, locks[job.next - 2] - position(job));
      job.timer = setTimeout(() => commitDue(job), delay);
    }
  }

  function observe(job, values, captured, message) {
    if (active !== job || job.failure || job.paused) return;
    if (position(job) >= locks[job.next - 2]) commitDue(job);
    const received = now(job);
    const at = position(job);
    const state = job.trial.observe(values, captured, received, at);
    const lost = received - captured > cfg.maxGapMs ? 'Stale sample · reset' : message;
    // The window ends at capture. A live cue is actionable only at receipt.
    const captureMs = camera ? Math.max(0, at - (received - captured)) : captured;
    display(job, state, lost || (state.value === null ? 'Signal unavailable' : ''),
      captureMs, at);
  }

  function highlight(i) {
    panel.dataset.speaking = String(i + 1);
    lines.forEach((line, index) => line.classList.toggle('spoken', index === i));
  }

  function setTime(ms) {
    slider.value = ms;
    const label = (ms >= timing.duration ? timing.duration / 1000 : Math.floor(ms / 100) / 10).toFixed(1) + ' s';
    if (clock.textContent !== label) clock.textContent = label;
    const description = label + ' of ' + (timing.duration / 1000).toFixed(1) + ' s, ' +
      el('window-result').textContent + ', ' + el('cue-target').textContent;
    if (slider.getAttribute('aria-valuetext') !== description) slider.setAttribute('aria-valuetext', description);
  }

  function diagram() {
    WindowView.start({ ...timing, windowMs, pitch: shift ? units(shift) : 'Original pitch',
      countBlocks: panel.classList.contains('shortcuts') });
  }

  function newJob(sample = null) {
    return {
      sample, pattern: patterns.value, period: Valence.examplePeriod(patterns.value),
      trial: Valence.createTrial(locks, { ...cfg, windowMs }),
      nodes: [], next: 2, delivered: [], part: -1, from: 0, history: [], limit: 0
    };
  }

  function showEvents(job, events, at, first = 0) {
    let index = first;
    while (index < events.length && events[index].at <= at) {
      const e = events[index++];
      WindowView.reading(e.state, e.captured, e.at);
    }
    if (first === 0 || index > first) {
      const point = events[index - 1];
      if (point) {
        meter(point.state, point.message);
        transcript(point.delivered ?? job.delivered, point.state.pending);
      } else {
        meter(null, 'Waiting for signal');
        transcript();
      }
    }
    return index;
  }

  function inspect(requested) {
    if (panel.hidden || active?.sample || active?.failure || panel.dataset.phase === 'loading') return;
    const job = active ?? finished ?? newJob();
    if (active && !job.paused) {
      if (camera) {
        job.limit = Math.max(job.limit, Math.min(position(job), timing.duration));
        // A pause breaks live coverage. Keep past audio choices immutable,
        // discard a pending cue and start a fresh window on return to live.
        job.trial.cancel();
      }
      silence(job);
    }
    active = job;
    finished = null;
    job.complete = false;
    job.paused = true;
    const at = Math.max(0, Math.min(requested, camera ? job.limit : timing.duration));
    job.from = at;
    panel.dataset.phase = 'paused';
    controls('paused');
    diagram();
    if (camera) {
      job.reviewIndex = showEvents(job, job.history, at);
      job.replaying = true;
      job.pending = null;
      job.hadReading = false;
      job.outcome = null;
    } else {
      const { events, ...restored } = Valence.restoreExample(job.pattern, at, locks, { ...cfg, windowMs });
      Object.assign(job, restored);
      showEvents(job, events, at);
      const state = job.trial.read(at);
      job.pending = state.pending;
      job.outcome = state.outcome;
      job.hadReading = state.value !== null;
    }
    job.part = timing.starts.findLastIndex(start => at >= start);
    if (at < timing.ends[job.part]) highlight(job.part);
    else {
      panel.dataset.speaking = '';
      for (const line of lines) line.classList.remove('spoken');
    }
    WindowView.frame(at, job.part + 1, true);
    setTime(at);
    const end = at >= timing.duration;
    if (end) {
      WindowView.finish();
      play.title = 'Replay instruction';
      play.setAttribute('aria-label', play.title);
    }
    status.textContent = end ? 'End · Drag to review or play again.' : camera ?
      'Paused · Review past signals only.' : 'Paused · Drag or step with ← →';
  }

  function update(job) {
    if (active !== job || job.paused) return;
    const elapsed = position(job);
    const part = timing.starts.findLastIndex(start => elapsed >= start);
    if (part !== job.part) {
      job.part = part;
      panel.dataset.phase = part === 3 ? 'target' : 'listening';
      highlight(part);
    }
    if (!job.failure && ctx.currentTime >= job.start + job.from / 1000) {
      WindowView.frame(elapsed, part + 1);
      if (camera && job.replaying && (elapsed < job.limit || job.limit === timing.duration)) {
        job.reviewIndex = showEvents(job, job.history, elapsed, job.reviewIndex);
      } else {
        if (camera) {
          if (job.replaying) {
            job.replaying = false;
            display(job, job.trial.read(now(job)), 'Fresh window');
          }
          if (!job.unsubscribe) job.unsubscribe = camera((...args) => observe(job, ...args));
        } else {
          const tick = Math.floor(elapsed / job.period);
          if (job.tick == null || tick > job.tick) {
            job.tick = tick;
            observe(job, Valence.example(job.pattern, tick), tick * job.period);
          }
        }
        const state = job.trial.read(now(job));
        if ((job.hadReading && state.value === null) || (job.pending && state.pending === null)) {
          display(job, state, state.value === null ? 'Signal lost · reset' : '');
        }
      }
      setTime(elapsed);
    }
    if (active === job) job.frame = requestAnimationFrame(() => update(job));
  }

  async function start(sample = null, resume = false) {
    if (panel.hidden || (sample && camera) || (active && !resume)) return;
    if (!resume) reset();
    const focus = document.activeElement;
    const job = active = resume ? active : newJob(sample);
    job.paused = false;
    panel.dataset.phase = 'loading';
    controls(sample || 'loading');
    status.textContent = 'Loading audio…';
    try {
      await prepare();
      if (active !== job) return;
      job.start = ctx.currentTime + .025 - job.from / 1000;
      if (sample) {
        const amount = sample === 'sample-selected' ? shift : 0;
        schedule(job, 2, amount, job.start);
        panel.dataset.phase = 'sample';
        highlight(2);
        transcript(amount ? [3] : []);
        status.textContent = 'Sentence 3 · ' + (amount ? units(amount) : 'original pitch');
        return;
      }
      job.original = starts.map((frame, i) => schedule(job, i,
        job.delivered.includes(i + 1) ? shift : 0, job.start + frame / rate));
      if (!resume) diagram();
      controls('lesson');
      if (document.activeElement === document.body && (focus === play || focus === slider)) {
        focus.focus({ preventScroll: true });
      }
      panel.dataset.phase = 'listening';
      WindowView.frame(job.from, Math.max(1, job.part + 1), true);
      setTime(job.from);
      status.textContent = job.replaying ? 'Reviewing past signals.' :
        describe(job, { pending: job.pending, outcome: job.outcome });
      commitDue(job);
      update(job);
    } catch {
      if (active !== job) return;
      stop();
      status.textContent = 'Audio unavailable. Press play to try again.';
    }
  }

  function disconnected(reason) {
    if (!active || !camera || active.paused || active.replaying) return false;
    active.failure = reason;
    active.unsubscribe?.();
    active.unsubscribe = null;
    active.trial.cancel();
    clearTimeout(active.timer);
    el('input-kind').textContent = 'Camera stopped';
    transcript(active.delivered);
    WindowView.reset(shift ? units(shift) : 'same pitch');
    meter(null, 'Signal lost');
    status.textContent = reason;
    return true;
  }

  function connect(subscribe) {
    camera = subscribe;
    start();
  }

  function togglePlayback() {
    if (play.disabled) return;
    if (!active) return start();
    if (active.failure) return stop();
    if (!active.paused) {
      inspect(position(active));
      slider.focus({ preventScroll: true });
      return;
    }
    if (active.from < timing.duration) return start(null, true);
    stop();
    start();
  }

  play.addEventListener('click', togglePlayback);
  resetButton.addEventListener('click', () => {
    stop();
    play.focus();
  });

  for (const jump of panel.querySelectorAll('.jump')) {
    jump.addEventListener('click', () => {
      inspect(Number(jump.dataset.at));
      slider.focus({ preventScroll: true });
    });
  }

  slider.addEventListener('pointerdown', event => {
    if (event.button === 0 && active && !active.paused) inspect(position(active));
  });
  slider.addEventListener('input', () => {
    // Tenths make the 3.0 s tie and 3.5 s crossing easy to land on.
    inspect(Math.round(slider.valueAsNumber / 100) * 100);
  });
  slider.addEventListener('keydown', event => {
    const key = event.key;
    if (key === ' ' || key === 'Enter') {
      event.preventDefault();
      if (!event.repeat) togglePlayback();
      return;
    }
    if (!['ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'Home', 'End'].includes(key)) return;
    event.preventDefault();
    const job = active ?? finished;
    if (!job) return;
    const at = slider.valueAsNumber;
    const forward = key === 'ArrowRight' || key === 'ArrowUp';
    if (key === 'Home' || key === 'End') return inspect(key === 'Home' ? 0 : timing.duration);
    if (camera) {
      const times = job.history.filter(e => e.captured != null).map(e => e.at);
      const current = times.findLastIndex(t => t <= at + .001);
      return inspect(forward ? times[current + 1] ?? timing.duration : times[current - 1] ?? 0);
    }
    // Step from the measurement being displayed, even if pause landed
    // between captures. Left always reveals the preceding window.
    const step = Math.floor((at + .001) / job.period) + (forward ? 1 : -1);
    inspect(step * job.period);
  });
  for (const button of samples) {
    button.addEventListener('click', () => {
      if (camera || (active && !active.sample)) return;
      const same = active?.sample === button.id;
      stop();
      if (!same) start(button.id);
    });
  }
  patterns.addEventListener('change', () => {
    if (!active && !camera) reset();
  });
  return { show, hide, stop, prepare, setup, connect, disconnected };
})();
