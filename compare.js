'use strict';

// Only "angry" can be selected by the camera. Confusion is always simulated.
// Pitch is median voiced F0. Pace includes pauses within each reading.
const comparison = (() => {
  const angry = {"key":"retry-stop","title":"Trying the stop again","tone":"Calm","change":"Offers a pause and lets the learner choose when to retry.","before":{"text":"The car stopped past the line. Restart the exercise and try again.","duration":4.06275,"wpm":177,"hz":194},"after":{"text":"We can pause here. Would a replay help? You can try again when you’re ready.","duration":6.62908,"wpm":136,"hz":174},"offset":4.84275};
  const find = id => document.getElementById(id);
  const panel = find('compare');
  const detect = find('detect');
  const again = find('reset-pair');
  const failure = find('pair-error');
  const sides = ['before', 'after'];
  const labels = {before:'original response', after:'adapted response'};
  const wording = panel.querySelector('.wording');
  const filename = row => 'audio/comparisons/' + row.key + '.wav';
  let item = null, live = null, active = null;
  let ctx = null, decoded = null;

  function highlight(audible) {
    for (const id of sides) {
      const card = find(id);
      const control = card.querySelector('button');
      const playing = active?.side === id;
      card.classList.toggle('audible', audible === id);
      control.classList.toggle('running', playing);
      control.title = (playing ? 'Stop ' : 'Play ') + labels[id];
      control.setAttribute('aria-label', control.title);
    }
  }

  function stop() {
    const job = active;
    if (!job) return;
    active = null;
    job.abort.abort();
    if (job.audio) {
      job.audio.onended = null;
      try { job.audio.stop(); } catch { /* already ended */ }
      job.audio.disconnect();
    }
    panel.removeAttribute('aria-busy');
    highlight(null);
  }

  function hide() {
    stop();
    panel.hidden = true;
    decoded = null;
    item = null;
    live = null;
    if (ctx) ctx.close().catch(() => {});
    ctx = null;
  }

  function stage(revealed) {
    stop();
    const trigger = 'Anger detected';
    panel.dataset.phase = revealed ? 'adapted' : 'original';
    find('source').textContent = live ? 'Live camera · Angry expression detected'
      : revealed ? 'Simulation · ' + trigger : 'Manual simulation';
    find('trigger-panel').hidden = revealed;
    detect.textContent = trigger;
    detect.title = 'Simulate an Angry expression';
    find('after').hidden = !revealed;
    wording.hidden = !revealed;
    again.hidden = !revealed || !!live;
    failure.hidden = true;
    highlight(null);
  }

  function show(key, camera = null) {
    if (key !== 'angry') return;
    stop();
    live = camera;
    decoded = live ? live.voices.get('angry') : null;
    item = angry;
    panel.hidden = false;
    panel.dataset.scenario = item.key;
    panel.dataset.expression = key;
    panel.dataset.live = String(!!live);
    find('topic').textContent = item.title;
    find('word-change').textContent = item.change;
    for (const id of sides) {
      const line = item[id];
      const card = find(id);
      card.querySelector('.line').textContent = line.text;
      card.querySelector('.tone').textContent = id === 'before' ? 'Direct' : item.tone;
      card.querySelector('.pitch').textContent = line.hz + ' Hz';
      card.querySelector('.pitch').previousElementSibling.textContent = id === 'before' ?
        'Pitch' : line.hz < item.before.hz ? 'Lower pitch' : 'Higher pitch';
      card.querySelector('.pace').textContent = line.wpm + ' wpm';
      card.querySelector('.pace').previousElementSibling.textContent = id === 'before' ? 'Pace' : 'Slower pace';
    }
    stage(!!live);
  }

  async function play(side) {
    if (!item || panel.hidden || !sides.includes(side) || find(side).hidden) return;
    stop();
    const job = active = { side, abort: new AbortController() };
    failure.hidden = true;
    panel.setAttribute('aria-busy','true');
    highlight(null);
    try {
      if (live) {
        // Reuse the stream's unlocked context and preloaded audio. A live
        // prediction must never cause an additional network request.
        live.lastSpoken = 'angry';
        live.nextSpeech = performance.now() + 4000;
      } else if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
      const context = live ? live.context : ctx;
      if (context.state !== 'running') await context.resume();
      if (active !== job) return;
      if (!decoded) {
        if (live) throw new Error('Missing preloaded clip');
        const clip = await fetch(filename(item), {
          signal: job.abort.signal, mode: 'same-origin', credentials: 'omit'
        });
        if (!clip.ok) throw new Error('Missing comparison audio');
        const data = await clip.arrayBuffer();
        if (active !== job) return;
        const buffer = await context.decodeAudioData(data);
        if (active !== job) return;
        decoded = buffer;
      }
      const audio = job.audio = context.createBufferSource();
      audio.buffer = decoded;
      audio.connect(context.destination);
      audio.onended = () => { if (active === job) stop(); };
      audio.start(0, side === 'after' ? item.offset : 0, item[side].duration);
      panel.removeAttribute('aria-busy');
      highlight(side);
    } catch {
      if (active !== job) return;
      stop();
      failure.textContent = 'Audio unavailable. Use the play button to retry.';
      failure.hidden = false;
    }
  }

  for (const button of panel.querySelectorAll('[data-play]')) {
    button.addEventListener('click', () => {
      const side = button.dataset.play;
      if (active?.side === side) stop();
      else play(side);
    });
  }
  detect.addEventListener('click', () => {
    if (live || !item || find('trigger-panel').hidden) return;
    stage(true);
    play('after');
    find('after').querySelector('button').focus({preventScroll:true});
  });
  again.addEventListener('click', () => {
    if (live || !item) return;
    stage(false);
    detect.focus({preventScroll:true});
  });
  return { show, play, stop, hide, angryFile: filename(angry), get busy() { return !!active; } };
})();
