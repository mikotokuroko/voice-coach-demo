'use strict';

// Four scripted sentences. Every gap stays 200 ms, even at a different speed.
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
  const speed = el('speed-change');
  const volume = el('volume-change');
  const sampleLine = el('sample-sentence');
  const neutral = el('neutral-settings');
  const inputs = [duration, pitch, speed, volume];
  const pairs = Delivery.pairs;
  const feedback = el('open-feedback');
  const { settings: cfg } = Valence;
  const hint = 'Drag the timeline to pause and inspect a window.';
  let windowMs = cfg.windowMs;
  let voice = Delivery.original;
  let camera = null, active = null, finished = null, ctx = null, loading = null;
  let timing, horizon;
  let recording = null;
  const timeline = () => Delivery.plan(voice.speed);
  const signed = n => (n > 0 ? '+' : '') + String(n).replace('-', '−');
  const units = n => signed(n) + (n === 1 ? ' semitone' : ' semitones');
  const pace = n => n.toFixed(2) + '×';
  const level = n => signed(n) + ' dB';
  const seconds = () => (windowMs / 1000).toFixed(1);
  const time = ms => Number((ms / 1000).toFixed(3)).toString();
  const lineIndex = () => Number(sampleLine.value) - 1;

  function summary() {
    const list = [];
    if (voice.pitch) list.push(units(voice.pitch));
    if (voice.speed !== 1) list.push(pace(voice.speed));
    if (voice.db) list.push(level(voice.db));
    if (!list.length) return 'Version B';
    return 'Version B · ' + list.join(' · ');
  }

  // Comparing either version never queues, locks or edits the lesson.
  function comparison(delivered = [], pending = null) {
    const i = lineIndex();
    const b = delivered.includes(i + 1);
    const preview = active?.sample;
    for (const button of samples) {
      const letter = button.dataset.version;
      const verb = preview === button.id ? 'Stop' : button.disabled ? 'Compare' : 'Preview';
      button.setAttribute('aria-label', verb + ' sentence ' + (i + 1) + ', version ' + letter + '. ' + pairs[i][letter].text);
    }
    el('preview-a').textContent = pairs[i].A.text;
    el('preview-b').textContent = pairs[i].B.text;
    const locked = !preview && (b || i === 0 || i + 1 < (active?.next ?? finished?.next ?? 0));
    samples[0].classList.toggle('chosen', !!locked && !b);
    samples[1].classList.toggle('chosen', !!locked && b);
    samples[1].classList.toggle('pending', pending === i + 1);
    el('pair-note').textContent = preview ? 'Preview only · No cue' :
      pending === i + 1 ? 'B queued · Waiting for the lock' :
      i === 0 ? 'The lesson always starts with A. B is preview only.' :
      locked ? 'Selected ' + (b ? 'B · Cue accepted' : 'A · No cue at the lock') :
      'A by default · B on cue';
  }

  function displaySettings() {
    duration.value = seconds();
    pitch.value = voice.pitch;
    speed.value = Math.round(voice.speed * 100);
    volume.value = voice.db;
    duration.setAttribute('aria-valuetext', seconds() + (windowMs === 1000 ? ' second' : ' seconds'));
    pitch.setAttribute('aria-valuetext', units(voice.pitch).replace('+', 'plus '));
    speed.setAttribute('aria-valuetext', speed.value + ' percent of original speed');
    volume.setAttribute('aria-valuetext', signed(voice.db) + ' decibels');
    el('hold-value').value = seconds() + ' s';
    el('pitch-value').value = units(voice.pitch);
    el('speed-value').value = pace(voice.speed);
    el('volume-value').value = level(voice.db);
    el('run-bar').max = windowMs;
    el('guide-window').textContent = windowMs / 1000 + (windowMs === 1000 ? ' second' : ' seconds');
    comparison();
  }

  for (const input of inputs) {
    input.addEventListener('input', () => {
      if (active || input.disabled) return displaySettings();
      windowMs = Math.round(duration.valueAsNumber * 1000);
      voice = { pitch: pitch.valueAsNumber, speed: speed.valueAsNumber / 100,
        db: volume.valueAsNumber };
      displaySettings();
      reset(input === duration);
    });
  }
  neutral.addEventListener('click', () => {
    if (active) return;
    voice = Delivery.original;
    displaySettings();
    reset();
  });
  sampleLine.addEventListener('change', () => {
    if (active?.sample) return;
    comparison(active?.displayed ?? finished?.delivered, active?.pending);
    if (!active) controls();
  });
  displaySettings();

  function controls(mode = '') {
    const locked = !!mode;
    for (const input of inputs) input.disabled = locked;
    neutral.disabled = locked || !Delivery.changed(voice);
    sampleLine.disabled = mode === 'setup' || mode === 'loading' || mode.startsWith('sample-');
    el('settings-lock').hidden = !locked;
    const transport = mode === 'lesson' || mode === 'paused';
    play.disabled = locked && !transport;
    play.classList.toggle('running', mode === 'lesson');
    play.title = mode === 'lesson' ? 'Pause instruction' :
      mode === 'paused' ? 'Resume instruction' : 'Play instruction';
    resetButton.hidden = !transport && mode !== 'loading';
    clock.hidden = !transport;
    slider.disabled = mode === 'loading';
    for (const jump of panel.querySelectorAll('.jump')) jump.disabled = locked || !!camera;
    play.setAttribute('aria-label', play.title);
    patterns.disabled = locked;
    for (const button of samples) {
      const playing = mode === button.id;
      button.classList.toggle('running', playing);
      button.disabled = transport || mode === 'setup' || mode === 'loading';
    }
    comparison(active?.displayed ?? finished?.delivered, active?.pending);
  }

  // Forecast just the synthetic illustration and scrub scale. Start playback
  // with a fresh gate and a schedule of originals, including in camera mode.
  function preview(followTarget) {
    timing = timeline();
    horizon = timing.duration;
    if (camera) return 'Play again to use the camera.';
    const plan = timeline();
    const trace = Valence.restoreExample(patterns.value, pairs.reduce((ms, pair) => ms + Math.max(pair.A.duration, pair.B.duration / .8) + 200, 0), plan.locks,
      { ...cfg, windowMs }, plan.apply);
    horizon = plan.duration;
    const forecast = trace.events.filter(e => e.at <= horizon);
    const pair = WindowView.snapshots(forecast, windowMs);
    el('window-equation').textContent = pair.map(({ captured, state }) =>
      'At ' + (captured / 1000).toFixed(1) + ' s, ' + equation(state)).join('. ') + '.';
    const target = trace.delivered[0];
    if (followTarget && target) {
      sampleLine.value = target;
      displaySettings();
    }
    if (!target) WindowView.noTarget(forecast.some(e => e.state.outcome === 'no-next'));
    if (target) return 'Play to see why sentence ' + target + ' switches to B.';
    return forecast.some(e => e.state.outcome === 'no-next') ? 'The cue arrives after the last choice.' :
      'Play to hear all four sentences in A.';
  }

  function equation(state) {
    if (!state.full) return time(state.observedMs) + ' of ' + seconds() + ' s observed';
    const exact = Math.abs(state.share * 100 - Math.round(state.share * 100)) < 1e-9;
    return time(state.negativeMs) + ' s ÷ ' + seconds() + (exact ? ' s = ' : ' s ≈ ') + WindowView.percent(state);
  }

  // Only deterministic examples are expanded into score vectors here.
  // Never store camera output in the table or reconstruct it during review.
  function math(state) {
    const tick = !camera && state?.intervals.length ? active?.tick : null;
    const inspect = tick > 0;
    const period = Valence.examplePeriod(patterns.value);
    const edge = n => period === 500 ? (n / 2).toFixed(1) : time(n * period);
    // A delayed animation frame can skip a 3 Hz tick within the 750 ms
    // validity limit. Use the measured interval's actual left-hand sample.
    const first = inspect ? tick - Math.round(state.intervals.at(-1).length / period) : null;
    const label = inspect ? edge(first) + '–' + edge(tick) + ' s' : 'Example';
    const vector = inspect ? Valence.example(patterns.value, first) : Valence.example('crossing', 6);
    const number = n => n.toFixed(2).replace('-', '−').replace('−0.00', '0.00');
    function row(name, values) {
      const result = Valence.breakdown(values);
      const tr = document.createElement('tr');
      const names = [name, ...result.normalized.map(x => Math.round(x * 100) + '%'),
        number(result.mass), number(result.value), number(result.lead), result.negative ? 'Negative' : 'Other'];
      names.forEach((value, i) => {
        const cell = document.createElement(i === 0 ? 'th' : 'td');
        if (!i) cell.scope = 'row';
        cell.textContent = value;
        tr.append(cell);
      });
      tr.classList.toggle('negative', result.negative);
      return tr;
    }
    el('score-rows').replaceChildren(row(label, vector),
      row('Lead fails', [.20, .16, .15, .05, .14, .04, .26]));
    el('score-caption').textContent = inspect ?
      'Synthetic scores · The first row labels the last closed interval. The meter shows the newest reading.' :
      'Synthetic scores · At 3.0 s in Crossing, 0.06 − 0.83 = −0.77 and 0.28 − 0.08 = 0.20.';
    el('window-equation').textContent = state ? equation(state) + (!state.full ? ' · No decision yet' :
      state.majority ? ' · Negative majority' : ' · No majority') :
      'Waiting for the first two valid readings to close an interval.';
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
    math(state);
    const value = state?.value;
    const label = el('sample-class');
    label.textContent = value == null ? '' : state.negative ? 'Negative' : 'Other';
    label.classList.toggle('negative', !!state?.negative);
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
    const preview = !!active?.sample;
    panel.dataset.cued = preview ? '' : delivered.join(',');
    panel.dataset.raised = String(!preview && !!voice.pitch && delivered.length > 0);
    if (active) active.displayed = delivered;
    lines.forEach((line, i) => {
      const selected = delivered.includes(i + 1);
      const queued = pending === i + 1;
      const version = selected ? 'B' : 'A';
      line.classList.toggle('queued', queued);
      line.classList.toggle('cued', selected && !preview);
      line.dataset.version = version;
      line.querySelector('.words').textContent = pairs[i][version].text;
      const tag = line.querySelector('.version-tag');
      tag.textContent = version;
      tag.title = queued ? 'B queued. A stays in place until the lock.' : 'Version ' + version;
      tag.setAttribute('aria-label', queued ? 'A until B locks' : 'Version ' + version);
    });
    comparison(delivered, pending);
  }

  function describe(job, state) {
    const applied = job.delivered.length ? 'Sentence' + (job.delivered.length > 1 ? 's ' : ' ') +
      job.delivered.join(' and ') + ' · ' + summary() : '';
    if (state.pending) return 'B queued for sentence ' + state.pending + ' · More than 50% Negative time.';
    if (state.outcome === 'no-next') return 'No sentence left. This cue ends here.';
    if (state.outcome === 'expired') return 'Cue expired. Version A retained.';
    if (state.outcome === 'cancelled') return 'Signal reset. Pending change cancelled.';
    return applied || (job.complete ? 'All four sentences used version A.' :
      camera ? 'Watching the live signal.' : hint);
  }

  function display(job, state, message, captured, positionMs = position(job)) {
    if (job.failure) return;
    if (job.example) {
      job.pending = state.pending;
      return;
    }
    if (camera) {
      // While this lesson is on screen, keep only its displayed intervals
      // and cue decisions for review. Discard the score and all frame data.
      const { value, negative, ...visible } = state;
      job.history.push({ at: positionMs, captured, message, delivered: [...job.delivered],
        state: { ...visible, value: value === null ? null : undefined } });
    }
    if (job.review) Feedback.record(job.review, state, captured, positionMs);
    WindowView.reading(state, captured, positionMs);
    meter(state, message);
    if (job.pending !== state.pending || job.outcome !== state.outcome || job.complete) {
      job.pending = state.pending;
      job.outcome = state.outcome;
      if (state.pending) sampleLine.value = state.pending;
      transcript(job.delivered, state.pending);
      status.textContent = describe(job, state);
    }
    job.hadReading = state.value !== null;
  }

  function reset(followTarget = false) {
    finished = null;
    feedback.hidden = true;
    panel.classList.toggle('shortcuts', !camera && patterns.value === 'crossing' && windowMs === cfg.windowMs);
    WindowView.reset('Version B');
    panel.dataset.phase = 'ready';
    panel.dataset.speaking = '';
    meter(null, 'Ready');
    transcript();
    status.textContent = preview(followTarget);
    slider.max = horizon;
    setTime(0);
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

  function stop(complete = false, failed = false) {
    const job = active;
    if (!job) return;
    active = null;
    silence(job);
    job.trial?.cancel();
    loading?.abort();
    if (job.example) {
      job.example.report(failed ? 'error' : complete ? 'done' : 'stopped',
        complete ? timing.duration : 0, job);
      return;
    }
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
    setHorizon(timing.duration);
    setTime(timing.duration);
    WindowView.finish();
    const outcome = job.replaying ? job.history.at(-1)?.state.outcome : job.outcome;
    status.textContent = describe(job, { outcome });
    if (job.review) {
      Feedback.complete(job, timing, windowMs, patterns.selectedOptions[0].textContent);
      feedback.hidden = false;
    }
    comparison(job.delivered);
  }

  function hide() {
    stop();
    finished = null;
    WindowView.reset('Version B');
    loading?.abort();
    recording = null;
    loading = camera = null;
    if (ctx) ctx.close().catch(() => {});
    ctx = null;
    panel.hidden = true;
  }

  function show() {
    panel.hidden = false;
    panel.dataset.mode = 'synthetic';
    el('input-kind').textContent = 'Example';
    el('signals').hidden = panel.querySelector('.pair-preview').hidden = false;
    reset();
  }

  function setup(text) {
    reset();
    panel.classList.remove('shortcuts');
    controls('setup');
    panel.dataset.mode = 'camera';
    el('input-kind').textContent = 'Live camera';
    el('signals').hidden = panel.querySelector('.pair-preview').hidden = true;
    status.textContent = text;
    WindowView.reset('Version B');
    meter(null, 'Camera setup');
  }

  // Decode all possible continuations before camera permission. No score or
  // configuration change selects a network request during a camera session.
  async function prepare() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    const engine = ctx;
    const controller = loading = new AbortController();
    const load = async () => {
      if (recording) return;
      const response = await fetch('audio/valence/instructions.wav?v=17', {
        mode: 'same-origin', credentials: 'omit', signal: controller.signal
      });
      if (!response.ok) throw new Error('Missing lesson audio');
      const clip = await engine.decodeAudioData(await response.arrayBuffer());
      if (clip.numberOfChannels !== 2 || Math.abs(clip.duration - 27) > .001) {
        throw new Error('Unexpected instruction recording');
      }
      if (loading === controller && !controller.signal.aborted) recording = clip;
    };
    // A browser with no usable output device can leave resume() pending
    // indefinitely. Keep the timeline usable and let the listener retry.
    let timeout;
    const ready = Promise.race([engine.resume(), new Promise((_, reject) => {
      timeout = setTimeout(() => reject(new Error('Audio output unavailable')), 6000);
    })]).finally(() => clearTimeout(timeout));
    try {
      await Promise.all([ready, load()]);
      if (loading !== controller || controller.signal.aborted) return;
      if (engine.state !== 'running') throw new Error('Audio unavailable');
    } catch (error) {
      controller.abort();
      throw error;
    } finally {
      if (loading === controller) loading = null;
    }
  }

  // Decode the single recording once. Materialize full takes in memory
  // before scheduling so a cue never fetches or synthesizes speech.
  function take(i, version, voice) {
    const spec = pairs[i][version];
    const hz = recording.sampleRate;
    const input = Delivery.excerpt([recording.getChannelData(0), recording.getChannelData(1)], hz, spec);
    const pcm = Delivery.render(input, hz, voice);
    const buffer = ctx.createBuffer(1, pcm.length, hz);
    buffer.copyToChannel(pcm, 0);
    return { buffer, duration: spec.duration / 1000 / voice.speed };
  }

  function schedule(job, i, adapted, when) {
    const clip = adapted ? job.takes[i] : job.defaults[i];
    const cut = job.sample ? 0 : Math.max(0, (job.from - timing.starts[i]) / 1000);
    if (cut >= clip.duration - 1e-8) return null;
    const node = ctx.createBufferSource();
    node.buffer = clip.buffer;
    node.connect(ctx.destination);
    job.nodes.push(node);
    if (i === 3 || job.sample) node.onended = () => {
      if (active === job && !job.paused && job.nodes.includes(node)) stop(true);
    };
    node.start(when + cut, cut, clip.duration - cut);
    return node;
  }

  function setHorizon(ms) {
    horizon = ms;
    if (active?.example) return;
    slider.max = horizon;
    WindowView.resize(horizon);
  }

  function applyChoice(job, sentence) {
    const i = sentence - 1;
    job.delivered.push(sentence);
    timing.apply(sentence);
    // A full B take may be longer even at neutral speed. Move all later
    // A starts and retain every 200 ms gap. Never touch earlier sources.
    const end = pairs.length;
    const retireAt = job.start + timing.starts[i] / 1000 - .05;
    for (let k = i; k < end; k++) {
      const prior = job.original[k];
      const replacement = schedule(job, k, k === i, job.start + timing.starts[k] / 1000);
      prior.onended = null;
      prior.stop(retireAt);
      job.original[k] = replacement;
    }
    setHorizon(timing.duration);
  }

  const position = job => Math.max(job.from, (ctx.currentTime - job.start) * 1000);
  const now = job => camera ? performance.now() : position(job);

  // Resolve each choice once at the start of the preceding silent gap.
  // A delayed callback cannot edit a sentence that has already started.
  function commitDue(job) {
    if (active !== job || job.failure || job.paused) return;
    clearTimeout(job.timer);
    while (job.next <= 4 && position(job) >= timing.locks[job.next - 2]) {
      const sentence = job.next++;
      if (job.trial.commit(sentence, now(job), position(job), ctx.state === 'running')) {
        applyChoice(job, sentence);
      }
      if (job.next > 4) setHorizon(timing.duration);
      const state = job.trial.read(now(job));
      if (state.value !== null || job.pending) display(job, state, state.value === null ? 'Signal lost' : '');
      if (!job.example) comparison(job.delivered, state.pending);
    }
    if (job.next <= 4) {
      const delay = Math.max(1, timing.locks[job.next - 2] - position(job));
      job.timer = setTimeout(() => commitDue(job), delay);
    }
  }

  function observe(job, values, captured, message) {
    if (active !== job || job.failure || job.paused) return;
    if (position(job) >= timing.locks[job.next - 2]) commitDue(job);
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
    const label = (Math.min(ms, horizon) / 1000).toFixed(1) + ' s';
    if (clock.textContent !== label) clock.textContent = label;
    const description = label + ' of ' + (horizon / 1000).toFixed(1) + ' s, ' +
      el('window-result').textContent + ', ' + el('cue-target').textContent;
    if (slider.getAttribute('aria-valuetext') !== description) slider.setAttribute('aria-valuetext', description);
  }

  function diagram() {
    WindowView.start({ starts: timing.starts, ends: timing.ends, duration: horizon, windowMs, detail: 'Version B',
      countBlocks: panel.classList.contains('shortcuts') });
  }

  function newJob(sample = null, example = null) {
    const pattern = example ? example.pattern : patterns.value;
    return {
      sample, example, voice: example ? Delivery.original : voice, pattern, period: Valence.examplePeriod(pattern),
      trial: Valence.createTrial(timing.locks, example ? cfg : { ...cfg, windowMs }),
      review: !camera && !sample && !example ? [] : null,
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
    feedback.hidden = true;
    finished = null;
    job.complete = false;
    job.paused = true;
    const at = Math.max(0, Math.min(requested, camera ? job.limit : horizon));
    job.from = at;
    panel.dataset.phase = 'paused';
    controls('paused');
    if (!camera) timing = timeline();
    diagram();
    if (camera) {
      job.reviewIndex = showEvents(job, job.history, at);
      job.replaying = true;
      job.pending = null;
      job.hadReading = false;
      job.outcome = null;
    } else {
      const { events, ...restored } = Valence.restoreExample(job.pattern, at, timing.locks,
        { ...cfg, windowMs }, timing.apply);
      Object.assign(job, restored);
      job.review = [];
      job.scrubbed = true;
      for (const event of events) Feedback.record(job.review, event.state, event.captured, event.at);
      const focus = events.findLast(e => e.state.pending);
      if (focus) sampleLine.value = focus.state.pending;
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
    const end = at >= horizon;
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
    if (!job.example && part !== job.part) {
      job.part = part;
      panel.dataset.phase = part === 3 ? 'target' : 'listening';
      highlight(part);
    }
    if (!job.example && elapsed >= timing.ends[part] && panel.dataset.speaking) {
      panel.dataset.speaking = '';
      for (const line of lines) line.classList.remove('spoken');
    }
    if (!job.failure && ctx.currentTime >= job.start + job.from / 1000) {
      if (!job.example) WindowView.frame(elapsed, part + 1);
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
      if (job.example) job.example.report('playing', elapsed, job, part);
      else setTime(elapsed);
    }
    if (active === job) job.frame = requestAnimationFrame(() => update(job));
  }

  async function start(sample = null, resume = false, example = null) {
    if ((!example && panel.hidden) || (sample && camera) || (active && !resume)) return;
    if (!resume && example) timing = Delivery.plan();
    else if (!resume) reset();
    const focus = document.activeElement;
    const job = active = resume ? active : newJob(sample, example);
    job.paused = false;
    if (example) example.report('loading', job.from, job);
    else {
      panel.dataset.phase = 'loading';
      controls(sample || 'loading');
      status.textContent = 'Loading audio…';
    }
    try {
      await prepare();
      if (active !== job) return;
      // Prepare every eligible sentence with the same immutable selection
      // before starting the clock. No inference result can cause a fetch.
      job.defaults ??= pairs.map((_, i) =>
        !sample || sample === 'sample-original' && i === lineIndex() ? take(i, 'A', Delivery.original) : null);
      job.takes ??= pairs.map((_, i) =>
        (sample ? sample === 'sample-selected' && i === lineIndex() : i > 0) ? take(i, 'B', job.voice) : null);
      job.start = ctx.currentTime + .025 - job.from / 1000;
      if (sample) {
        const i = lineIndex(), selected = sample === 'sample-selected';
        schedule(job, i, selected, job.start);
        panel.dataset.phase = 'sample';
        highlight(i);
        transcript(selected ? [i + 1] : []);
        status.textContent = 'Preview · Sentence ' + (i + 1) + ' · ' + (selected ? summary() : 'Version A');
        return;
      }
      job.original = timing.starts.map((ms, i) => schedule(job, i,
        job.delivered.includes(i + 1), job.start + ms / 1000));
      if (example) {
        commitDue(job);
        update(job);
        return;
      }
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
      if (example) return stop(false, true);
      stop();
      status.textContent = 'Audio unavailable. Press play to try again.';
    }
  }

  // Conversation Test runs the same cue gate and audio scheduler at defaults.
  // Its own transport never changes the Demo settings or the last dashboard run.
  function listenExample(pattern, report) {
    if (camera || !panel.hidden || !['neutral', 'crossing'].includes(pattern)) return;
    const job = active;
    if (job?.example?.pattern === pattern) {
      if (job.paused) return start(null, true, job.example);
      if (job.start == null || loading) return stop();
      job.from = position(job);
      job.paused = true;
      silence(job);
      report('paused', job.from, job);
      return;
    }
    stop();
    return start(null, false, { pattern, report });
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
    WindowView.reset('Version B');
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
    if (active.from < horizon) return start(null, true);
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
    const at = slider.valueAsNumber;
    inspect(at >= horizon - .001 ? horizon : Math.round(at / 100) * 100);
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
    if (key === 'Home' || key === 'End') return inspect(key === 'Home' ? 0 : horizon);
    if (camera) {
      const times = job.history.filter(e => e.captured != null).map(e => e.at);
      const current = times.findLastIndex(t => t <= at + .001);
      return inspect(forward ? times[current + 1] ?? horizon : times[current - 1] ?? 0);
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
    if (!active && !camera) reset(true);
  });
  function pauseForScores() {
    if (active?.sample || active?.failure || panel.dataset.phase === 'loading') stop();
    else if (active && !active.paused) inspect(position(active));
  }

  return { show, hide, stop, listenExample, pauseForScores, prepare, setup, connect, disconnected };
})();
