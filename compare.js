'use strict';

// Only "angry" can be selected by the camera. Confusion is always simulated.
// Pitch is median voiced F0. Pace includes pauses within each reading.
const comparison = (() => {
  const pairs = [
    {"key":"stop-line","title":"Finding the stop line","tone":"Reassuring","change":"Describes the line before asking where to stop.","before":{"text":"Find the stop line in the replay. Mark where the car should stop.","duration":3.69521,"wpm":211,"hz":189},"after":{"text":"Take your time. See the thick white line across our lane? Mark a spot just before it.","duration":6.34075,"wpm":161,"hz":171},"offset":4.47521},
    {"key":"lane-arrows","title":"Choosing a turn lane","tone":"Encouraging","change":"Turns a lane choice into a question about one arrow.","before":{"text":"Find the lane for a left turn. Use the arrows painted on the road.","duration":3.90442,"wpm":215,"hz":193},"after":{"text":"Let’s look at one arrow at a time. Which arrow bends to the left? That’s the lane we want.","duration":6.44675,"wpm":177,"hz":210},"offset":4.68442},
    {"key":"following-gap","title":"Measuring the following gap","tone":"Patient","change":"Names a landmark and separates when to start and stop counting.","before":{"text":"Measure the following gap in seconds. Use a fixed point beside the road.","duration":4.08017,"wpm":191,"hz":184},"after":{"text":"Let’s use that lamp post. Start counting as the red car passes it. Stop when our car reaches it.","duration":7.14946,"wpm":159,"hz":166},"offset":4.86017},
    {"key":"blind-spot","title":"Finding the blind spot","tone":"Supportive","change":"Shows where to look before naming the blind spot.","before":{"text":"Find the blind spot in this replay. Explain why the mirror misses the cyclist.","duration":4.53879,"wpm":185,"hz":185},"after":{"text":"Look beside the car in this paused frame. See the cyclist just outside the mirror’s view? That space is the blind spot.","duration":8.45746,"wpm":156,"hz":170},"offset":5.31879},
    {"key":"crossing","title":"Spotting a pedestrian","tone":"Reassuring","change":"Offers another look and points out a specific movement.","before":{"text":"Find the first sign that someone might cross. Mark that moment in the replay.","duration":4.07113,"wpm":206,"hz":189},"after":{"text":"We can watch it again. Notice the person turning towards the road? Try pausing right there.","duration":6.30442,"wpm":152,"hz":168},"offset":4.85112},
    {"key":"speed-limit","title":"Reading a speed limit","tone":"Curious","change":"Reads out both numbers and offers a choice.","before":{"text":"Compare the speedometer with the speed limit sign. Tell me if we’re over the limit.","duration":4.38933,"wpm":205,"hz":189},"after":{"text":"Let’s compare two numbers. The limit is fifty and our speed is forty. Are we above or below the limit?","duration":7.32483,"wpm":164,"hz":210},"offset":5.16933},
    {"key":"mirrors","title":"Checking the mirrors","tone":"Guiding","change":"Checks one mirror at a time, then asks what the learner sees.","before":{"text":"Compare the two mirrors in the paused scene. Identify which one shows the blue van.","duration":4.64396,"wpm":194,"hz":187},"after":{"text":"Start with the inside mirror. Now check the left mirror. Where can you see the blue van?","duration":6.34646,"wpm":161,"hz":171},"offset":5.42396},
    {"key":"parking","title":"Centering the car in a bay","tone":"Inviting","change":"Offers a different view and a concrete way to judge the gaps.","before":{"text":"Check the car’s position in the parking bay. Decide whether the car is centered.","duration":4.27958,"wpm":196,"hz":189},"after":{"text":"Would a view from above help? Compare the gaps on each side of the car. Do they look equal?","duration":7.65225,"wpm":149,"hz":207},"offset":5.05958}
  ];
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
  let pile = [], previous = null;
  let item = null, live = null, active = null;
  let ctx = null, decoded = null;

  function draw() {
    if (!pile.length) {
      pile = pairs.slice();
      for (let i = pile.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pile[i], pile[j]] = [pile[j], pile[i]];
      }
      const last = pile.length - 1;
      if (pile[last] === previous) [pile[0],pile[last]] = [pile[last],pile[0]];
    }
    previous = pile.pop();
    return previous;
  }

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
    const trigger = item === angry ? 'Anger detected' : 'Confusion detected';
    panel.dataset.phase = revealed ? 'adapted' : 'original';
    find('source').textContent = live ? 'Live camera · Angry expression detected'
      : revealed ? 'Simulation · ' + trigger : 'Manual simulation';
    find('trigger-panel').hidden = revealed;
    detect.textContent = trigger;
    detect.title = 'Simulate ' + (item === angry ? 'an Angry expression' : 'confusion');
    find('after').hidden = !revealed;
    wording.hidden = !revealed;
    again.hidden = !revealed || !!live;
    failure.hidden = true;
    highlight(null);
  }

  function show(key, camera = null) {
    if (camera && key !== 'angry') return;
    stop();
    live = camera;
    decoded = live ? live.voices.get('angry') : null;
    item = key === 'angry' ? angry : draw();
    panel.hidden = false;
    panel.dataset.scenario = item.key;
    panel.dataset.expression = key;
    panel.dataset.live = String(!!live);
    find('another').hidden = item === angry;
    find('ordinal').textContent = item === angry ? '' : (pairs.length - pile.length) + ' / ' + pairs.length;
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
  find('another').addEventListener('click', () => { if (!live && item !== angry) show('confusion'); });
  return { show, play, stop, hide, angryFile: filename(angry), get busy() { return !!active; } };
})();
