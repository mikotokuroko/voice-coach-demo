'use strict';

// Both takes share the same waveform through the end of the pause. The
// alternative take raises voiced F0 in the planned second sentence only.
const pitchTrial = (() => {
  const rate = 24000;
  const scenes = [
    {"key":"stop-line","title":"Finding the stop line","first":"Find the stop line in the replay.","second":"Mark where the car should stop.","endFirst":44735,"split":49535,"frames":88685,"firstHz":187,"normalHz":201,"higherHz":226},
    {"key":"lane-arrows","title":"Choosing a turn lane","first":"Find the lane for a left turn.","second":"Use the arrows painted on the road.","endFirst":41105,"split":45905,"frames":93706,"firstHz":195,"normalHz":190,"higherHz":212},
    {"key":"following-gap","title":"Measuring the following gap","first":"Measure the following gap in seconds.","second":"Use a fixed point beside the road.","endFirst":46471,"split":51271,"frames":97924,"firstHz":181,"normalHz":188,"higherHz":211},
    {"key":"blind-spot","title":"Finding the blind spot","first":"Find the blind spot in this replay.","second":"Explain why the mirror misses the cyclist.","endFirst":47087,"split":51887,"frames":108931,"firstHz":189,"normalHz":181,"higherHz":204},
    {"key":"crossing","title":"Spotting a pedestrian","first":"Find the first sign that someone might cross.","second":"Mark that moment in the replay.","endFirst":51621,"split":56421,"frames":97707,"firstHz":188,"normalHz":190,"higherHz":214},
    {"key":"speed-limit","title":"Reading a speed limit","first":"Compare the speedometer with the speed limit sign.","second":"Tell me if we’re over the limit.","endFirst":62037,"split":66837,"frames":105344,"firstHz":192,"normalHz":191,"higherHz":213},
    {"key":"mirrors","title":"Checking the mirrors","first":"Compare the two mirrors in the paused scene.","second":"Identify which one shows the blue van.","endFirst":51807,"split":56607,"frames":111455,"firstHz":190,"normalHz":185,"higherHz":207},
    {"key":"parking","title":"Centering the car in a bay","first":"Check the car’s position in the parking bay.","second":"Decide whether the car is centered.","endFirst":54994,"split":59794,"frames":102710,"firstHz":192,"normalHz":187,"higherHz":209}
  ];
  const el = id => document.getElementById(id);
  const panel = el('pitch-test');
  const first = el('sentence-one');
  const second = el('sentence-two');
  const play = el('play-trial');
  const detect = el('confusion-cue');
  const status = el('pitch-status');
  const hint = 'Play normally or simulate confusion during sentence 1.';
  let bag = [];
  let scene = null;
  let engine = null;
  let buffers = null;
  let pending = null;

  function draw() {
    if (!bag.length) {
      bag = scenes.slice();
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      const end = bag.length - 1;
      if (bag[end] === scene) [bag[0], bag[end]] = [bag[end], bag[0]];
    }
    return bag.pop();
  }

  function controls(playing) {
    play.classList.toggle('running', playing);
    play.title = playing ? 'Stop playback' : 'Play both sentences at normal pitch';
    play.setAttribute('aria-label', play.title);
  }

  function phase(value) {
    panel.dataset.phase = value;
    first.classList.toggle('audible', value === 'first');
    second.classList.toggle('audible', value === 'second');
  }

  function displayPitch(raised) {
    panel.dataset.raised = String(raised);
    el('second-hz').textContent = raised ? scene.normalHz + ' → ' + scene.higherHz + ' Hz' : scene.normalHz + ' Hz';
    el('second-shift').textContent = raised ? '+2 semitones' : 'Original pitch';
  }

  function stop(complete = false) {
    const job = pending;
    if (!job) return;
    pending = null;
    job.abort.abort();
    cancelAnimationFrame(job.frame);
    for (const node of job.nodes) {
      node.onended = null;
      try { node.stop(); } catch { /* source has ended */ }
      node.disconnect();
    }
    controls(false);
    detect.disabled = false;
    phase(complete ? 'done' : 'ready');
    if (complete) {
      status.textContent = job.raised ? 'Only sentence 2 was raised. Play again to compare at normal pitch.'
        : 'Both sentences played at normal pitch.';
    } else {
      displayPitch(false);
      status.textContent = hint;
    }
  }

  function hide() {
    stop();
    panel.hidden = true;
    buffers = null;
    if (engine) engine.close().catch(() => {});
    engine = null;
  }

  function show() {
    stop();
    scene = draw();
    buffers = null;
    panel.hidden = false;
    panel.dataset.scenario = scene.key;
    el('ordinal').textContent = (scenes.length - bag.length) + ' / ' + scenes.length;
    el('pitch-topic').textContent = scene.title;
    first.querySelector('.line').textContent = scene.first;
    second.querySelector('.line').textContent = scene.second;
    el('first-hz').textContent = scene.firstHz + ' Hz';
    displayPitch(false);
    controls(false);
    phase('ready');
    detect.disabled = false;
    status.textContent = hint;
  }

  async function prepare(job) {
    if (!engine) engine = new (window.AudioContext || window.webkitAudioContext)();
    const ctx = engine;
    const sample = scene;
    // Unlock playback in the click gesture and decode both alternatives before
    // starting. Network speed cannot change the pause or extend the window.
    const ready = ctx.resume();
    const load = async suffix => {
      const url = 'audio/comparisons/' + sample.key + suffix + '.wav?v=6';
      const response = await fetch(url, {
        signal: job.abort.signal, credentials: 'omit', mode: 'same-origin'
      });
      if (!response.ok) throw new Error('Audio unavailable');
      const clip = await ctx.decodeAudioData(await response.arrayBuffer());
      if (clip.numberOfChannels !== 1 || Math.abs(clip.duration - sample.frames / rate) > .001) {
        throw new Error('Unexpected clip');
      }
      return clip;
    };
    const [audio] = await Promise.all([buffers || Promise.all([load(''), load('-up')]), ready]);
    if (pending !== job) return;
    buffers = audio;
    if (ctx.state !== 'running') throw new Error('Audio blocked');
  }

  function source(job, index) {
    const node = engine.createBufferSource();
    node.buffer = buffers[index];
    node.connect(engine.destination);
    job.nodes.push(node);
    node.onended = () => { if (pending === job) stop(true); };
    return node;
  }

  function fail(job) {
    if (pending !== job) return;
    stop();
    buffers = null;
    status.textContent = 'Audio unavailable. Try again.';
  }

  // Called by the manual control or the timed simulation. Accept at most one
  // event while sentence 1 is being spoken. Never edit a sentence in progress.
  function signal(job) {
    if (!job || pending !== job || job.raised || job.start == null) return;
    const elapsed = engine.currentTime - job.start;
    if (elapsed < .05 || elapsed >= scene.endFirst / rate) return;
    try {
      // Replace the continuation at the midpoint of a verified silent gap.
      // Both times use the audio clock. The first sentence is never restarted.
      const offset = (scene.endFirst + scene.split) / (2 * rate);
      const when = job.start + offset;
      const raised = source(job, 1);
      raised.start(when, offset);
      job.normal.onended = null;
      job.normal.stop(when);
      job.raised = true;
      detect.disabled = true;
      displayPitch(true);
      status.textContent = 'Signal received. Sentence 2 will be two semitones higher.';
    } catch { fail(job); }
  }

  function update(job) {
    if (pending !== job) return;
    const t = engine.currentTime - job.start;
    const end = scene.endFirst / rate;
    if (t >= scene.split / rate) {
      if (panel.dataset.phase !== 'second') {
        phase('second');
        detect.disabled = true;
        status.textContent = job.raised ? 'Sentence 2 · Raised pitch' : 'Sentence 2 · Original pitch';
      }
    } else if (t >= end) {
      phase('gap');
      detect.disabled = true;
    } else if (t >= .05) {
      if (panel.dataset.phase !== 'first') {
        phase('first');
        detect.disabled = job.timed;
        status.textContent = job.timed ? 'Simulating confusion during sentence 1…' : 'Press Confusion detected now to raise sentence 2.';
      }
      if (job.timed && !job.raised && t >= (.05 + end) / 2) signal(job);
    }
    if (pending === job) job.frame = requestAnimationFrame(() => update(job));
  }

  async function start(timed) {
    if (panel.hidden || pending || !scene) return;
    const job = pending = { timed, raised:false, start:null, nodes:[], abort:new AbortController() };
    displayPitch(false);
    controls(true);
    phase('loading');
    detect.disabled = true;
    status.textContent = 'Loading audio…';
    try {
      await prepare(job);
      if (pending !== job) return;
      job.normal = source(job, 0);
      job.start = engine.currentTime + .025;
      job.normal.start(job.start);
      update(job);
    } catch { fail(job); }
  }

  play.addEventListener('click', () => pending ? stop() : start(false));
  detect.addEventListener('click', () => pending ? signal(pending) : start(true));
  el('another').addEventListener('click', show);
  // The valence trial reuses the same recordings, timings and transcript.
  return { show, stop, hide, sceneFor: key => scenes.find(item => item.key === key) };
})();
