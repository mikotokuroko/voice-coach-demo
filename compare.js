'use strict';

// Each clip contains both readings, separated by a short silence. Pitch is
// median voiced F0 and pace includes the pauses within that individual reading.
const comparison = (() => {
  const pairs = [
    {"key":"stop-line","title":"Finding the stop line","tone":"Reassuring","change":"Describes the line before asking where to stop.","before":{"text":"Find the stop line in the replay. Mark where the car should stop.","duration":3.69521,"wpm":211,"hz":189,"bars":[2,5,10,31,29,30,28,25,25,24,23,29,24,21,8,17,24,23,23,24,26,26,24,20,22,25,18,9,15,17,14,13,11,4,3,2,2,2,21,33,33,31,20,9,29,28,26,11,15,24,24,25,22,19,22,17,23,19,23,23,18,16,12,4,9,4,3,2]},"after":{"text":"Take your time. See the thick white line across our lane? Mark a spot just before it.","duration":6.34075,"wpm":161,"hz":171,"bars":[13,21,31,15,26,16,24,25,20,17,14,4,3,3,3,3,3,22,29,29,11,13,26,9,19,29,24,21,23,22,23,17,13,25,22,23,20,25,22,14,12,5,3,3,3,3,3,26,33,26,24,22,19,25,22,11,22,22,15,20,12,22,23,18,14,11,5,3]},"offset":4.47521},
    {"key":"lane-arrows","title":"Choosing a turn lane","tone":"Encouraging","change":"Turns a lane choice into a question about one arrow.","before":{"text":"Find the lane for a left turn. Use the arrows painted on the road.","duration":3.90442,"wpm":215,"hz":193,"bars":[3,6,21,28,28,27,25,24,25,25,25,25,24,13,17,22,22,17,23,22,10,11,21,20,19,14,11,12,8,3,2,2,2,10,27,33,23,21,24,20,21,24,25,26,25,22,20,19,5,12,22,23,16,22,22,23,22,21,16,22,20,14,12,10,9,4,3,2]},"after":{"text":"Let’s look at one arrow at a time. Which arrow bends to the left? That’s the lane we want.","duration":6.44675,"wpm":177,"hz":210,"bars":[7,28,33,25,25,26,24,18,28,28,22,25,27,26,22,20,17,23,18,12,12,4,3,3,3,3,3,7,32,23,19,28,29,31,22,26,27,22,20,23,23,25,16,10,13,7,3,3,3,3,3,3,18,31,22,25,26,25,27,29,25,21,22,18,12,18,6,3]},"offset":4.68442},
    {"key":"following-gap","title":"Measuring the following gap","tone":"Patient","change":"Names a landmark and separates when to start and stop counting.","before":{"text":"Measure the following gap in seconds. Use a fixed point beside the road.","duration":4.08017,"wpm":191,"hz":184,"bars":[3,22,30,30,20,28,21,22,9,28,24,24,24,23,24,20,21,21,19,5,16,23,20,17,23,11,13,12,11,17,16,5,3,2,2,3,24,33,23,26,20,8,26,15,18,14,9,10,29,26,23,12,12,22,19,26,21,22,18,24,24,18,15,12,9,5,3,2]},"after":{"text":"Let’s use that lamp post. Start counting as the red car passes it. Stop when our car reaches it.","duration":7.14946,"wpm":159,"hz":166,"bars":[17,33,29,21,30,24,28,24,26,28,12,22,16,19,13,4,3,3,3,3,16,31,28,23,33,29,26,21,16,4,29,24,30,31,27,16,28,24,14,23,23,22,21,18,12,9,3,3,3,3,8,23,32,30,19,31,28,15,27,26,25,25,24,21,20,13,7,3]},"offset":4.86017},
    {"key":"blind-spot","title":"Finding the blind spot","tone":"Supportive","change":"Shows where to look before naming the blind spot.","before":{"text":"Find the blind spot in this replay. Explain why the mirror misses the cyclist.","duration":4.53879,"wpm":185,"hz":185,"bars":[3,7,29,28,29,28,30,20,26,25,27,28,24,17,25,22,20,10,22,27,23,21,21,21,8,16,15,12,6,3,2,2,20,21,21,14,21,29,30,33,30,26,29,26,26,28,25,23,23,23,25,23,17,23,17,15,18,17,26,20,8,16,13,13,14,10,3,2]},"after":{"text":"Look beside the car in this paused frame. See the cyclist just outside the mirror’s view? That space is the blind spot.","duration":8.45746,"wpm":156,"hz":170,"bars":[18,33,10,27,29,26,19,24,23,19,28,20,17,25,20,20,26,16,14,4,3,3,3,3,17,30,28,27,24,21,18,15,8,19,28,27,23,24,24,27,25,24,19,22,19,12,3,3,3,3,16,31,24,19,31,22,13,25,22,23,25,27,19,21,19,14,10,3]},"offset":5.31879},
    {"key":"crossing","title":"Spotting a pedestrian","tone":"Reassuring","change":"Offers another look and points out a specific movement.","before":{"text":"Find the first sign that someone might cross. Mark that moment in the replay.","duration":4.07113,"wpm":206,"hz":189,"bars":[3,5,30,32,33,31,11,21,30,25,21,18,25,22,22,23,22,19,21,18,24,27,27,27,26,23,11,10,20,25,18,11,13,16,14,3,2,2,2,12,30,32,29,9,14,28,27,18,28,28,27,27,23,19,27,25,18,25,23,10,12,19,15,13,10,5,3,2]},"after":{"text":"We can watch it again. Notice the person turning towards the road? Try pausing right there.","duration":6.30442,"wpm":152,"hz":168,"bars":[7,28,17,27,28,27,25,19,22,21,16,20,15,13,8,3,3,3,3,3,15,33,32,27,24,21,19,13,23,20,22,19,19,24,23,15,20,23,20,19,19,25,22,12,12,7,3,3,3,3,3,15,23,28,22,20,29,25,27,22,24,22,9,21,15,13,5,3]},"offset":4.85112},
    {"key":"speed-limit","title":"Reading a speed limit","tone":"Curious","change":"Reads out both numbers and offers a choice.","before":{"text":"Compare the speedometer with the speed limit sign. Tell me if we’re over the limit.","duration":4.38933,"wpm":205,"hz":189,"bars":[3,14,33,20,24,29,26,23,19,14,25,24,26,25,21,17,18,15,8,3,20,14,21,20,19,5,22,24,22,25,26,22,12,19,22,16,12,10,11,4,2,2,2,16,17,28,28,29,26,16,23,22,11,22,24,24,14,22,20,18,22,18,13,9,17,9,3,2]},"after":{"text":"Let’s compare two numbers. The limit is fifty and our speed is forty. Are we above or below the limit?","duration":7.32483,"wpm":164,"hz":210,"bars":[14,32,26,19,29,21,26,16,26,27,26,21,15,17,5,3,3,3,3,17,31,33,32,18,24,14,25,10,20,17,5,4,19,31,28,19,24,25,25,13,24,24,16,12,5,3,3,3,3,17,32,26,28,26,25,23,18,10,24,22,25,23,23,26,15,22,15,3]},"offset":5.16933},
    {"key":"mirrors","title":"Checking the mirrors","tone":"Guiding","change":"Checks one mirror at a time, then asks what the learner sees.","before":{"text":"Compare the two mirrors in the paused scene. Identify which one shows the blue van.","duration":4.64396,"wpm":194,"hz":187,"bars":[3,22,33,16,28,31,23,23,20,28,29,26,22,21,21,20,18,26,26,15,12,27,25,16,16,20,24,21,14,11,8,3,2,2,3,28,24,33,30,23,22,27,24,22,22,14,17,18,25,29,26,21,24,23,22,20,21,16,27,27,16,24,15,12,11,8,3,2]},"after":{"text":"Start with the inside mirror. Now check the left mirror. Where can you see the blue van?","duration":6.34646,"wpm":161,"hz":171,"bars":[4,19,24,33,26,23,15,24,24,26,21,24,24,21,27,23,17,14,7,3,3,3,3,3,3,13,31,30,28,22,25,25,9,22,21,25,12,25,23,17,15,11,4,3,3,3,3,3,3,23,31,24,22,30,26,24,23,23,22,20,24,17,26,20,16,12,6,3]},"offset":5.42396},
    {"key":"parking","title":"Centering the car in a bay","tone":"Inviting","change":"Offers a different view and a concrete way to judge the gaps.","before":{"text":"Check the car’s position in the parking bay. Decide whether the car is centered.","duration":4.27958,"wpm":196,"hz":189,"bars":[3,15,21,33,15,9,25,11,22,30,29,27,20,10,26,21,27,19,20,25,23,22,26,14,12,28,23,9,27,26,20,20,16,13,12,6,3,2,2,3,30,24,19,30,27,29,20,26,24,28,20,19,14,23,25,24,22,19,19,22,22,14,14,13,11,6,3,2]},"after":{"text":"Would a view from above help? Compare the gaps on each side of the car. Do they look equal?","duration":7.65225,"wpm":149,"hz":207,"bars":[15,28,33,25,19,28,27,15,22,25,21,25,14,17,26,16,8,6,3,3,3,3,3,6,33,31,22,30,28,19,24,17,15,18,26,16,27,22,24,23,24,21,18,12,22,20,14,9,3,3,3,3,3,12,24,30,31,27,26,12,19,24,10,22,20,19,11,3]},"offset":5.05958}
  ];
  const find = id => document.getElementById(id);
  const panel = find('compare');
  const failure = find('pair-error');
  const sides = ['before', 'after'];
  const buttons = [...panel.querySelectorAll('[data-play]')];
  const labels = { before: 'original response', after: 'response after confusion', both: 'both responses' };
  let pile = [];
  let item = null;
  let ctx = null;
  let active = null;
  let decoded = null;
  let frame = 0;

  function draw() {
    if (!pile.length) {
      pile = pairs.slice();
      for (let i = pile.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pile[i], pile[j]] = [pile[j], pile[i]];
      }
      const last = pile.length - 1;
      if (pile[last] === item) [pile[0],pile[last]] = [pile[last],pile[0]];
    }
    return pile.pop();
  }

  function highlight(side) {
    for (const id of sides) {
      const card = find(id);
      card.classList.toggle('audible', side === id);
      card.querySelector('h3').setAttribute('aria-current', String(side === id));
    }
    for (const button of buttons) {
      const mode = button.dataset.play;
      const running = active && active.mode === mode;
      button.classList.toggle('running', !!running);
      button.querySelector('span').textContent = running ? 'Stop' : mode === 'both' ? 'Play both' : 'Play';
      button.setAttribute('aria-label', (running ? 'Stop ' : 'Play ') + labels[mode]);
    }
  }

  function bar(id, fraction) {
    find(id).querySelector('.played').setAttribute('width', String(340 * Math.min(1, Math.max(0,fraction))));
  }

  function stop() {
    const job = active;
    if (!job) return;
    active = null;
    cancelAnimationFrame(frame);
    job.abort.abort();
    if (job.audio) {
      job.audio.onended = null;
      try { job.audio.stop(); } catch { /* a failed or ended clip */ }
      job.audio.disconnect();
    }
    panel.removeAttribute('aria-busy');
    highlight(null);
  }

  function hide() {
    stop();
    panel.hidden = true;
    decoded = null;
    if (ctx) ctx.close().catch(() => {});
    ctx = null;
  }

  function show() {
    stop();
    decoded = null;
    item = draw();
    panel.hidden = false;
    panel.dataset.scenario = item.key;
    failure.hidden = true;
    find('ordinal').textContent = (pairs.length - pile.length) + ' / ' + pairs.length;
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
      const bars = line.bars.map((v,i) => 'M' + (i*5 + 2.5) + ' ' + (19 - v/2) + 'v' + v);
      find(id+'-trace').setAttribute('d', bars.join(' '));
      bar(id, 0);
    }
    highlight(null);
  }

  async function play(mode = 'both') {
    if (panel.hidden || !item) return;
    stop();
    const job = active = { mode, abort: new AbortController() };
    failure.hidden = true;
    panel.setAttribute('aria-busy', 'true');
    for (const id of sides) bar(id, 0);
    highlight(null);
    try {
      if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
      const context = ctx;
      // Unlock audio directly in the click handler, before fetching the WAV.
      await context.resume();
      if (active !== job) return;
      if (!decoded) {
        const clip = await fetch('audio/comparisons/' + item.key + '.wav', {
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
      const start = mode === 'after' ? item.offset : 0;
      const duration = mode === 'both' ? decoded.duration : item[mode].duration;
      const began = context.currentTime;
      let last;
      function update() {
        if (active !== job) return;
        const time = context.currentTime - began + start;
        const side = time < item.before.duration ? 'before' : time >= item.offset ? 'after' : null;
        if (side !== last) { highlight(side); last = side; }
        if (mode !== 'after') bar('before', time / item.before.duration);
        if (mode !== 'before') bar('after', (time-item.offset) / item.after.duration);
        frame = requestAnimationFrame(update);
      }
      audio.onended = () => {
        if (active !== job) return;
        for (const id of sides) bar(id, mode === 'both' || id === mode ? 1 : 0);
        stop();
      };
      audio.start(0,start,duration);
      panel.removeAttribute('aria-busy');
      update();
    } catch {
      if (active !== job) return;
      stop();
      failure.textContent = 'Couldn’t play the comparison. Press Play to try again.';
      failure.hidden = false;
    }
  }

  buttons.forEach(button => button.addEventListener('click', () => {
    const mode = button.dataset.play;
    if (active?.mode === mode) stop();
    else play(mode);
  }));
  find('another').addEventListener('click', () => { show(); play(); });
  return { show, play, stop, hide };
})();
