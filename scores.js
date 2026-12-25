'use strict';

// Replay the existing scoring and scheduling code without touching the player.
// The comparison changes only the synthetic reading at 3.0 s.
(() => {
  const byId = id => document.getElementById(id);
  const panel = byId('scores');
  const crossing = byId('use-crossing');
  const neutral = byId('use-neutral');
  const number = n => n.toFixed(2).replace('-', '−');
  const neutralReading = [.20, .16, .15, .05, .14, .04, .26];

  function check(id, terms, value, passes) {
    const row = byId('check-' + id);
    const mark = row.querySelector('.mark');
    row.querySelector('.substitution').textContent = terms + ' = ' + number(value);
    row.classList.toggle('failed', !passes);
    mark.textContent = passes ? '✓' : '×';
    mark.setAttribute('role', 'img');
    mark.setAttribute('aria-label', passes ? 'Pass' : 'Fail');
  }

  function drawWindow(row, state, offset) {
    const segments = row.querySelector('.segments');
    segments.replaceChildren();
    const labels = [];
    for (const [i, interval] of state.intervals.entries()) {
      const cell = document.createElement('i');
      if (i === 0 && offset) cell.className = 'shift';
      if (interval.negative) cell.classList.add('neg');
      cell.textContent = interval.negative ? '1' : '0';
      labels.push(interval.negative ? 'Negative' : 'Other');
      segments.append(cell);
    }
    segments.setAttribute('aria-label', labels.join(', '));
    row.querySelector('strong').textContent = state.pending ? 'Queue B' : 'No cue';
    row.classList.toggle('crossed', !!state.pending);
  }

  function calculate(compare) {
    crossing.setAttribute('aria-pressed', String(!compare));
    neutral.setAttribute('aria-pressed', String(compare));
    const scores = compare ? neutralReading : Valence.example('crossing', 6);
    const result = Valence.breakdown(scores);
    const p = result.normalized.map(number);
    const { minNegative, cutoff, minLead } = Valence.settings;
    panel.querySelectorAll('#probabilities div > div span').forEach((el, i) => { el.textContent = p[i]; });
    check('neg', [p[0], p[1], p[2], p[4]].join(' + '), result.mass, result.mass >= minNegative);
    check('val', p[3] + ' − ' + number(result.mass), result.value, result.value <= cutoff);
    check('margin', number(result.topNegative) + ' − ' + number(result.topOther), result.lead, result.lead >= minLead);

    const { locks } = Delivery.plan();
    const trial = Valence.createTrial(locks);
    const period = Valence.examplePeriod('crossing');
    const rows = panel.querySelectorAll('.window-pair');
    // Close intervals through the final reading before sentence 3 locks.
    for (let tick = 0; tick * period < locks[1]; tick++) {
      const ms = tick * period;
      if (ms - period < locks[0] && ms >= locks[0]) trial.commit(2, locks[0], locks[0]);
      const vector = tick === 6 ? scores : Valence.example('crossing', tick);
      const state = trial.observe(vector, ms, ms, ms);
      if (tick === 6 || tick === 7) drawWindow(rows[tick - 6], state, tick === 7);
      if (tick === 7) {
        byId('cross-fraction').hidden = !state.majority;
        byId('neutral-fraction').hidden = state.majority;
        byId('choice-queue').textContent = state.pending ? 'Queue B' : 'No cue';
      }
    }
    const version = trial.commit(3, locks[1], locks[1]) ? 'B' : 'A';
    byId('choice-lock').textContent = 'Lock ' + version;
    byId('choice-play').textContent = 'Play 3' + version;
    byId('window-note').textContent = result.negative ?
      'The 3.0 s reading adds 0.5 s of Negative time. The new 0 at 3.5 s starts the next interval.' :
      'Neutral leads by 6 percentage points. The last 0.5 s counts as Other, so the window stays at 50%.';
    byId('label-outcome').textContent = result.negative ? 'All pass · Negative' : 'Margin fails · Other';
    panel.dataset.label = result.negative ? 'negative' : 'other';
  }

  crossing.addEventListener('click', () => calculate(false));
  neutral.addEventListener('click', () => calculate(true));
  calculate(false);

  const inspect = byId('inspect-scores');
  const inspector = byId('score-inspector');
  const copy = byId('copy-scores');
  const link = byId('scores-url');
  const anchor = '#' + panel.id;
  const url = new URL(location.href);
  url.search = '';
  url.pathname = url.pathname.replace(/\/index\.html$/, '/');
  url.hash = anchor;
  link.value = url.href;

  inspect.addEventListener('click', () => {
    inspector.hidden = !inspector.hidden;
    inspect.setAttribute('aria-expanded', String(!inspector.hidden));
    inspect.textContent = inspector.hidden ? 'Inspect demo timeline' : 'Hide demo timeline';
  });

  let feedback;
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(link.value);
      const label = copy.querySelector('span');
      label.textContent = 'Link copied';
      clearTimeout(feedback);
      feedback = setTimeout(() => { label.textContent = 'Copy link'; }, 2000);
    } catch {
      // Clipboard policy varies by browser. Keep a selectable URL available.
      link.hidden = false;
      link.focus();
      link.select();
    }
  });
})();
