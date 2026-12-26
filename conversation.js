'use strict';

const Conversation = (() => {
  const el = id => document.getElementById(id);
  const panel = el('conversation');
  const stage = el('interview-stage');
  const fallback = el('interview-fallback');
  const retry = el('interview-retry');
  const toggle = el('clip-toggle');
  const replay = el('clip-replay');
  const strip = el('speaker-strip');
  const head = el('clip-head');
  const phase = el('clip-phase');
  const rows = [...panel.querySelectorAll('[data-example]')];
  const sequence = [...el('test-sequence').children];
  const status = el('test-status');
  const words = el('test-words');
  const cue = el('test-cue');
  const prompt = phase.textContent;
  const initial = [status.textContent, words.textContent, cue.textContent];
  const text = (node, value) => { if (node.textContent !== value) node.textContent = value; };

  const script = el('stand-in');
  const speakers = strip.querySelectorAll('.speaker-labels span');
  const interval = strip.getAttribute('aria-label');
  // ~03:03 + 43.59–44.09 s on the studio stream. The video position is approximate.
  const original = { start: 219, gap: 7.59, length: 12, replay: 6 };
  const illustration = { start: 0, gap: 2.80, length: 5.5, replay: 1.45 };
  let clip, frame, example, timeout, animation, live = false, coach = null;
  let nextRun, pauseTimeout;
  const send = command => frame?.contentWindow?.postMessage(command, location.origin);
  const percent = t => (100 * t / clip.length) + '%';

  function controls(verb, enabled = true) {
    live = verb === 'Pause';
    toggle.classList.toggle('in-play', live);
    text(toggle.querySelector('span'), verb);
    toggle.disabled = replay.disabled = !enabled;
  }

  function mark(time, active) {
    const at = Math.min(clip.length, Math.max(0, time - clip.start));
    const part = at < clip.gap ? 'question' : at < clip.gap + .5 ? 'gap' : 'answer';
    strip.dataset.now = active ? part : '';
    script.dataset.now = strip.dataset.now;
    head.hidden = !active;
    head.style.left = percent(at);
    text(el('clip-time'), at.toFixed(1) + ' / ' + clip.length + ' s');
    if (active) text(phase, {
      question: example ? 'Example · Question' : 'Krista Tippett · Question',
      gap: example ? '500 ms example · As heard near 03:47' : 'Speaker change · 500 ms of quiet',
      answer: example ? 'Example · Answer' : 'Walter Brueggemann · Answer'
    }[part]);
  }

  function setup(spec) {
    clip = spec;
    const alt = clip === illustration;
    strip.style.setProperty('--question', percent(clip.gap));
    strip.style.setProperty('--pause', percent(.5));
    strip.setAttribute('aria-label', alt ? 'Example pause from 2.8 to 3.3 seconds' : interval);
    text(speakers[0], alt ? 'Question' : 'Tippett');
    text(speakers[1], alt ? 'Answer' : 'Brueggemann');
    replay.title = alt ? 'Replay the example speaker change' : 'Replay the speaker change from 03:45';
    script.hidden = retry.hidden = !alt;
    text(phase, alt ? 'Example · Matches the pause near 03:47' : prompt);
    controls(alt ? 'Play example' : 'Play clip', alt);
    mark(spec.start, false);
  }

  function release() {
    clearTimeout(timeout);
    clearTimeout(pauseTimeout);
    nextRun = null;
    cancelAnimationFrame(animation);
    frame?.remove();
    frame = null;
    example?.pause();
    example = null;
    live = false;
  }

  function failed() {
    release();
    fallback.hidden = false;
    text(el('interview-message'), 'Video unavailable here · AI-voiced example');
    setup(illustration);
    example = new Audio();
    example.preload = 'none';
    example.src = 'audio/speaker-change.wav';
    const audio = example;
    example.onended = () => {
      if (audio !== example) return;
      cancelAnimationFrame(animation);
      controls('Replay');
      mark(clip.length, false);
      text(phase, 'Example · 500 ms between speakers');
    };
  }

  function load() {
    release();
    setup(original);
    fallback.hidden = false;
    text(el('interview-message'), 'Loading the YouTube player…');
    frame = document.createElement('iframe');
    frame.title = 'On Being · 12-second interview clip';
    frame.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture; camera 'none'; microphone 'none'";
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.src = 'interview.html?v=1';
    frame.hidden = true;
    stage.append(frame);
    timeout = setTimeout(failed, 16000);
  }

  function stopCoach() {
    clearTimeout(pauseTimeout);
    nextRun = null;
    if (coach) lesson.stop();
  }

  function playExample(command) {
    cancelAnimationFrame(animation);
    const audio = example;
    if (command === 'pause') {
      audio.pause();
      controls('Resume');
      mark(audio.currentTime, true);
      text(phase, 'Paused · ' + phase.textContent);
      return;
    }
    if (command === 'replay') audio.currentTime = clip.replay;
    else if (audio.ended) audio.currentTime = 0;
    const update = () => {
      if (audio !== example || audio.paused) return;
      mark(audio.currentTime, true);
      animation = requestAnimationFrame(update);
    };
    controls('Pause');
    audio.play().then(update).catch(error => {
      if (audio !== example || error.name === 'AbortError') return;
      controls('Play example');
      text(phase, 'Audio unavailable. Open the original on YouTube.');
    });
  }

  window.addEventListener('message', ({ origin, source, data }) => {
    if (!frame || panel.hidden || source !== frame.contentWindow ||
        origin !== location.origin || data?.source !== 'on-being') return;
    const { state, time } = data;
    if (nextRun && (state === 'playing' || state === 'buffering')) return;
    const run = nextRun;
    if (state === 'error') failed();
    else if (state === 'ready') {
      clearTimeout(timeout);
      fallback.hidden = true;
      frame.hidden = false;
      controls('Play clip');
      text(phase, prompt);
      mark(clip.start, false);
    } else if (state === 'blocked') {
      controls('Play clip');
      text(phase, 'Press Play in the YouTube player to start the clip.');
    } else if (state === 'playing' || state === 'buffering') {
      if (document.hidden) return send('pause');
      if (!live) stopCoach();
      controls('Pause');
      if (state === 'buffering') text(phase, 'Loading clip…');
      else mark(time, true);
    } else if (state === 'paused') {
      controls('Resume');
      mark(time, true);
      text(phase, 'Paused · ' + phase.textContent);
    } else if (state === 'done') {
      controls('Replay clip');
      mark(clip.start + clip.length, false);
      text(phase, 'Speaker change near 03:47 · 500 ms of quiet');
    }
    if (run && !live) {
      stopCoach();
      lesson.listenExample(run, report);
    }
  });

  function runClip(command) {
    stopCoach();
    if (example) return playExample(command);
    send(command);
    if (command !== 'pause') {
      controls('Pause');
      text(phase, 'Loading clip…');
    }
  }
  toggle.addEventListener('click', () => runClip(live ? 'pause' : 'play'));
  replay.addEventListener('click', () => runClip('replay'));
  retry.addEventListener('click', load);

  // These quiet intervals include the recorded tails and onsets. The 200 ms
  // between buffers is only one part of the measured break.
  const measured = [[2120, 2420], [4560, 4910], [6720, 7110]];
  const afterB = [7580, 7990];
  function report(state, ms, job, part) {
    const pattern = job.pattern;
    const playing = state === 'playing';
    const paused = state === 'paused';
    const pending = state === 'loading';
    const done = state === 'done';
    const usedB = job.delivered.includes(3);
    const quiet = measured.findIndex((pair, i) => {
      const [from, to] = usedB && i === 2 ? afterB : pair;
      return ms >= from && ms < to;
    });
    const rest = state === 'stopped' || state === 'error';
    coach = playing || paused || pending ? pattern : null;
    const timer = el('test-time');
    text(timer, rest ? '' : (ms / 1000).toFixed(1) + ' s');
    const inB = usedB && ms >= 5680 && ms < 6060;
    const key = [pattern, state, part, quiet, inB, job.pending, job.delivered.join()].join('/');
    if (panel.dataset.playback === key) return;
    panel.dataset.playback = key;
    rows.forEach(row => {
      const match = !rest && row.dataset.example === pattern;
      const button = row.querySelector('button');
      const action = !match ? 'Play' : pending ? 'Cancel' : playing ? 'Pause' : paused ? 'Resume' : 'Replay';
      const title = action + (row.dataset.example === 'neutral' ? ' A only' : ' A to B to A · B on sentence 3');
      button.setAttribute('aria-label', title);
      button.title = title;
      button.classList.toggle('in-play', match && playing);
      button.classList.toggle('waiting', match && pending);
      row.classList.toggle('selected-run', match);
      [...row.cells].slice(1).forEach((cell, i) => {
        cell.classList.toggle('quiet-now', match && quiet === i);
      });
    });
    sequence.forEach((tag, i) => {
      const b = job.delivered.includes(i + 1);
      text(tag, rest ? (i === 2 ? 'A / B' : 'A') : b || job.pending === i + 1 ? 'B' : 'A');
      tag.classList.toggle('now', playing && quiet < 0 && i === part);
      tag.classList.toggle('selected-b', !rest && b);
      tag.classList.toggle('queued-b', !rest && job.pending === i + 1);
    });
    if (rest) {
      [status, words, cue].forEach((n, i) => text(n, initial[i]));
      if (state === 'error') text(status, 'Audio unavailable. Press play to retry.');
      return;
    }
    if (pending) {
      text(status, 'Loading coach audio…');
      text(words, '');
      text(cue, 'Both versions load before speech begins.');
      return;
    }
    if (paused) return text(status, 'Paused · Press play to resume');
    if (done) {
      text(status, usedB ? 'Finished · Sentence 3 switched to B' : 'Finished · All four used A');
      text(words, usedB || pattern === 'neutral' ? initial[1] : 'No cue was applied in this run. Play again to retry.');
      text(cue, usedB ? 'B took 0.89 s longer to say. The scheduled gap stayed at 200 ms.' : initial[2]);
      return;
    }
    const version = job.delivered.includes(part + 1) ? 'B' : 'A';
    const row = rows[pattern === 'neutral' ? 0 : 1];
    const gapLabel = quiet >= 0 && (pattern === 'neutral' || usedB || quiet < 2) ?
      row.cells[quiet + 1].textContent + ' · Between sentences ' + (quiet + 1) + ' and ' + (quiet + 2) : '';
    text(status, gapLabel || (inB ? '380 ms · Inside sentence 3' : 'Sentence ' + (part + 1) + ' · Version ' + version));
    text(words, Delivery.pairs[part][version].text);
    text(cue, job.pending ? 'Score cue received · B queued for sentence ' + job.pending :
      usedB ? 'The coach chose B for sentence 3 and returns to A for sentence 4.' :
      pattern === 'neutral' ? 'Neutral scores · Keep A throughout.' : 'Simulated scores · Waiting for a cue.');
  }

  rows.forEach(row => row.querySelector('button').addEventListener('click', () => {
    const pattern = row.dataset.example;
    if (live && frame) {
      // Wait for the external player to confirm silence. If it stops responding,
      // unload it before handing the output to the coach.
      nextRun = pattern;
      send('pause');
      clearTimeout(pauseTimeout);
      pauseTimeout = setTimeout(() => {
        load();
        lesson.listenExample(pattern, report);
      }, 750);
      return;
    }
    if (live && example) playExample('pause');
    lesson.listenExample(pattern, report);
  }));
  function stop() {
    TurnTest.stop();
    if (live && example) playExample('pause');
    else if (live) send('pause');
    stopCoach();
  }
  for (const link of panel.querySelectorAll('a')) link.addEventListener('click', stop);
  const comparison = el('clip-comparison');
  function switchMode(compare) {
    stop();
    el('turn-test').hidden = compare;
    comparison.hidden = !compare;
    el('listen-mode').setAttribute('aria-pressed', String(!compare));
    el('compare-mode').setAttribute('aria-pressed', String(compare));
    if (!compare) release();
    else if (!frame && !example) load();
  }
  el('listen-mode').addEventListener('click', () => { if (!comparison.hidden) switchMode(false); });
  el('compare-mode').addEventListener('click', () => { if (comparison.hidden) switchMode(true); });
  function show(visible) {
    panel.hidden = !visible;
    if (!visible) { TurnTest.stop(); release(); }
    else if (!comparison.hidden && !frame && !example) load();
  }
  return { show, stop };
})();
