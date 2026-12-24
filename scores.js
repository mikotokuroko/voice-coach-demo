'use strict';

// The lesson still owns the sample table and rolling equation. This panel
// only opens the explanation, exposes its link and reveals those readings.
(() => {
  const byId = id => document.getElementById(id);
  const details = byId('calculation');
  const panel = byId('scores');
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

  function reveal() {
    if (location.hash !== anchor) return;
    details.open = true;
    requestAnimationFrame(() => {
      if (details.open && location.hash === anchor) panel.scrollIntoView({ block: 'start' });
    });
  }

  // Updating the address without a hashchange avoids resetting playback
  // when a reader opens or closes the panel while inspecting a sentence.
  details.addEventListener('toggle', () => {
    if (details.open && !panel.closest('[hidden]')) history.replaceState(null, '', anchor);
    else if (!details.open && location.hash === anchor) history.replaceState(null, '', location.pathname + location.search);
    link.hidden = true;
  });
  window.addEventListener('hashchange', reveal);
  reveal();

  inspect.addEventListener('click', () => {
    inspector.hidden = !inspector.hidden;
    inspect.setAttribute('aria-expanded', String(!inspector.hidden));
    inspect.textContent = inspector.hidden ? 'Inspect timeline values' : 'Hide timeline values';
  });
  byId('close-scores').addEventListener('click', () => {
    details.open = false;
    details.querySelector('summary').focus({ preventScroll: true });
    byId('valence').scrollIntoView({ block: 'start' });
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
