'use strict';

// A single fixed lesson spans two existing clips. All three possible audio
// files are loaded before playback, independently of the camera signal.
const lesson = (() => {
  const el = id => document.getElementById(id);
  const panel = el('valence');
  const play = el('play-lesson');
  const status = el('lesson-status');
  const signal = el('signal-state');
  const segments = [...el('lead-in').querySelectorAll('span')];
  const patterns = [...el('signals').querySelectorAll('button')];
  const { settings: cfg } = Valence;
  const intro = pitchTrial.sceneFor('mirrors');
  const last = pitchTrial.sceneFor('blind-spot');
  const rate = 24000;
  const follow = intro.frames / rate + .2;
  const cutoff = follow + last.endFirst / rate;
  const target = follow + last.split / rate;
  const splice = (cutoff + target) / 2;
  const onset = [0, intro.split / rate, follow, target];
  const duration = el('hold-duration');
  const hint = 'A sustained negative signal raises only the final sentence’s pitch.';
  let holdMs = cfg.holdMs;
  let pattern = 'sustained', camera = null, active = null;
  let ctx = null, buffers = null, loading = null;
  [intro.first, intro.second, last.first].forEach((text, i) => segments[i].textContent = text);
  el('target-line').textContent = last.second;
  function seconds() {
    return (holdMs / 1000).toFixed(1);
  }

  function displayDuration() {
    duration.value = seconds();
    duration.setAttribute('aria-valuetext', seconds() + (holdMs === 1000 ? ' second' : ' seconds'));
    el('hold-value').value = seconds() + ' s';
    el('run-bar').max = holdMs;
  }

  function lockDuration(locked) {
    duration.disabled = locked;
    el('hold-lock').hidden = !locked;
  }

  // Both modes keep this in-memory setting for the page session. Each trial
  // gets its own immutable duration and a fresh gate, even on camera replay.
  duration.addEventListener('input', () => {
    if (active || duration.disabled) return displayDuration();
    holdMs = Math.round(duration.valueAsNumber * 1000);
    displayDuration();
    reset();
  });
  displayDuration();

  // No individual class reaches 0.6. The leading class changes while the
  // aggregate stays negative. Synthetic cases never open the camera.
  function example(tick) {
    // Two negative ticks at 3 Hz. Back to neutral after 2/3 s, before
    // even the shortest available hold can qualify.
    const time = tick / cfg.fps;
    if (pattern === 'neutral' || (pattern === 'brief' && (time < 1 || time >= 1.6))) {
      return [.03, .01, .02, .08, .02, .03, .81];
    }
    return tick % 2 ? [.24, .08, .23, .06, .28, .03, .08]
      : [.28, .08, .24, .06, .23, .03, .08];
  }

  function meter(state, message) {
    const value = state?.value;
    el('valence-score').textContent = value == null ? '—' :
      (Math.abs(value) < .005 ? '0.00' : value.toFixed(2).replace('-', '−'));
    const ms = Math.min(holdMs, state?.elapsed ?? 0);
    el('run-bar').value = ms;
    el('run-time').textContent = (Math.floor(ms / 100) / 10).toFixed(1) + ' / ' + seconds() + ' s';
    panel.dataset.eligible = String(!!state?.eligible);
    signal.textContent = message || (state.eligible ? 'Threshold reached' :
      state.negative ? 'Tracking negative signal' : 'No qualifying signal');
  }

  function effect(raised) {
    panel.dataset.raised = String(raised);
    el('delivery').textContent = raised ?
      '+2 semitones · ' + last.normalHz + ' → ' + last.higherHz + ' Hz' :
      'Original pitch · ' + last.normalHz + ' Hz';
  }

  function running(yes) {
    lockDuration(yes);
    play.classList.toggle('running', yes);
    play.title = yes ? 'Stop instruction' : 'Play instruction';
    play.setAttribute('aria-label', play.title);
    for (const button of patterns) button.disabled = yes;
  }

  function reset() {
    panel.dataset.phase = 'ready';
    meter(null, 'Ready');
    effect(false);
    status.textContent = hint;
    running(false);
  }

  function stop(complete = false) {
    const job = active;
    if (!job) return;
    active = null;
    cancelAnimationFrame(job.frame);
    clearTimeout(job.timer);
    job.unsubscribe?.();
    loading?.abort();
    for (const node of job.nodes) {
      node.onended = null;
      try { node.stop(); } catch { /* already ended */ }
      node.disconnect();
    }
    for (const part of segments) part.classList.remove('spoken');
    if (job.failure) {
      camera = null;
      show();
      el('preview').setAttribute('aria-pressed', 'true');
      status.textContent = job.failure;
      return;
    }
    if (!complete) return reset();
    running(false);
    panel.dataset.phase = 'done';
    status.textContent = job.raised
      ? 'Only the final sentence rose by two semitones.'
      : 'The full instruction played at its original pitch.';
  }

  function hide() {
    stop();
    loading?.abort();
    loading = buffers = camera = null;
    if (ctx) ctx.close().catch(() => {});
    ctx = null;
    panel.hidden = true;
  }

  function show() {
    panel.hidden = false;
    panel.dataset.mode = 'synthetic';
    el('input-kind').textContent = 'Synthetic preview';
    el('signals').hidden = false;
    play.disabled = false;
    reset();
  }

  function setup(text) {
    lockDuration(true);
    panel.dataset.mode = 'camera';
    el('input-kind').textContent = 'Live camera';
    el('signals').hidden = true;
    el('preview').setAttribute('aria-pressed', 'false');
    play.disabled = true;
    status.textContent = text;
    meter(null, 'Camera setup');
  }

  async function prepare() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    const engine = ctx;
    const controller = loading = new AbortController();
    const load = async (item, suffix = '') => {
      const url = 'audio/comparisons/' + item.key + suffix + '.wav?v=7';
      const response = await fetch(url, {
        mode: 'same-origin', credentials: 'omit', signal: controller.signal
      });
      if (!response.ok) throw new Error('Missing lesson audio');
      const clip = await engine.decodeAudioData(await response.arrayBuffer());
      if (clip.numberOfChannels !== 1 || Math.abs(clip.duration - item.frames / rate) > .001) {
        throw new Error('Unexpected audio length');
      }
      return clip;
    };
    try {
      const [, decoded] = await Promise.all([
        engine.resume(), buffers || Promise.all([load(intro), load(last), load(last, '-up')])
      ]);
      if (loading !== controller || controller.signal.aborted) return;
      if (engine.state !== 'running') throw new Error('Audio unavailable');
      buffers = decoded;
    } finally {
      if (loading === controller) loading = null;
    }
  }

  function source(job, index) {
    const node = ctx.createBufferSource();
    node.buffer = buffers[index];
    node.connect(ctx.destination);
    job.nodes.push(node);
    return node;
  }

  function now(job) {
    return camera ? performance.now() : (ctx.currentTime - job.start) * 1000;
  }

  function observe(job, values, captured, message) {
    if (active !== job || job.locked || ctx.currentTime - job.start >= cutoff) return;
    const received = now(job);
    const state = job.gate.observe(values, captured, received);
    meter(state, received - captured > cfg.maxGapMs ? 'Stale sample · reset' : message);
    job.hasScore = state.value !== null;
    if (state.eligible !== job.eligible) {
      job.eligible = state.eligible;
      status.textContent = state.eligible ? 'Signal ready. Checking until the next sentence.' : hint;
    }
  }

  // The unmodified continuation is already scheduled. Make exactly one
  // decision in the silent gap, with a safety margin before the splice.
  // A late result or a late callback can never delay or replace spoken words.
  function decide(job) {
    if (active !== job || job.locked) return;
    const t = ctx.currentTime - job.start;
    if (t < cutoff) {
      job.timer = setTimeout(() => decide(job), Math.max(1, (cutoff - t) * 1000));
      return;
    }
    job.locked = true;
    const timely = t < splice - .035 && ctx.state === 'running';
    const state = job.gate.decide(now(job), timely && !job.failure);
    job.unsubscribe?.();
    job.unsubscribe = null;
    if (job.failure) return;
    if (state.raised) {
      const alternative = source(job, 2);
      const when = job.start + splice;
      if (when - ctx.currentTime > .02) {
        alternative.onended = () => { if (active === job) stop(true); };
        alternative.start(when, splice - follow);
        job.normal.onended = null;
        job.normal.stop(when);
        job.raised = true;
      }
    }
    effect(job.raised);
    const reason = job.raised ? 'Pitch change triggered' :
      !timely || state.eligible ? 'Too late · original pitch' : 'No trigger';
    meter(state, reason);
    status.textContent = job.raised ? 'Next sentence · +2 semitones' : 'Next sentence · original pitch';
  }

  function update(job) {
    if (active !== job) return;
    const t = ctx.currentTime - job.start;
    const part = onset.findLastIndex(time => t >= time);
    if (part !== job.part) {
      job.part = part;
      panel.dataset.phase = part === 3 ? 'target' : 'listening';
      segments.forEach((span, index) => span.classList.toggle('spoken', part === index));
    }
    if (!job.failure && !job.locked && t >= 0 && t < cutoff) {
      if (camera) {
        if (!job.unsubscribe) {
          job.unsubscribe = camera((...args) => observe(job, ...args));
        }
        if (job.hasScore && job.gate.read(now(job)).value === null) {
          job.hasScore = job.eligible = false;
          meter(null, 'Signal lost · reset');
          status.textContent = hint;
        }
      } else {
        // Use deterministic sample timestamps. Skip missed ticks on a busy
        // main thread instead of filling an observation gap with fake data.
        const tick = Math.floor(t * cfg.fps);
        if (tick !== job.tick) {
          job.tick = tick;
          observe(job, example(tick), tick * 1000 / cfg.fps);
        }
      }
    }
    if (active === job) job.frame = requestAnimationFrame(() => update(job));
  }

  async function start() {
    if (active || panel.hidden || play.disabled) return;
    reset();
    const job = active = { gate: Valence.createGate({ ...cfg, holdMs }), nodes: [], raised: false, eligible: false };
    panel.dataset.phase = 'loading';
    running(true);
    status.textContent = 'Loading audio…';
    try {
      await prepare();
      if (active !== job) return;
      const first = source(job, 0);
      job.normal = source(job, 1);
      job.start = ctx.currentTime + .025;
      first.start(job.start);
      job.normal.onended = () => { if (active === job) stop(true); };
      job.normal.start(job.start + follow);
      status.textContent = hint;
      decide(job);
      update(job);
    } catch {
      if (active !== job) return;
      stop();
      status.textContent = 'Audio unavailable. Press play to try again.';
    }
  }

  function disconnected(reason) {
    if (!active || !camera) return false;
    active.failure = reason;
    active.unsubscribe?.();
    active.unsubscribe = null;
    el('input-kind').textContent = 'Camera stopped';
    if (!active.locked) meter(null, 'No trigger');
    status.textContent = reason;
    return true;
  }

  function connect(subscribe) {
    camera = subscribe;
    play.disabled = false;
    start();
  }

  play.addEventListener('click', () => active ? stop() : start());
  for (const button of patterns) {
    button.addEventListener('click', () => {
      if (active || camera) return;
      pattern = button.dataset.pattern;
      patterns.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
      reset();
    });
  }
  return { show, hide, stop, prepare, setup, connect, disconnected };
})();
