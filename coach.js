'use strict';

// These are manually selected examples. Each waveform comes from its own audio clip.
const examples = {
  happy: {"reply":"Nice work! Ready for the next step?","seconds":2.03,"bars":[3,4,5,28,34,36,38,36,34,35,33,33,27,25,26,22,12,8,26,34,33,32,32,29,26,19,8,5,8,12,7,6,5,4,5,19,32,36,34,27,39,35,29,14,13,13,30,32,21,28,32,31,32,33,31,30,19,7,18,25,24,23,24,21,7,25,27,23,20,18,15,8,5,4,12,8,5,4,3,3,3,2,2]},
  neutral: {"reply":"Continue when you’re ready.","seconds":1.523,"bars":[2,3,13,15,16,23,39,36,37,34,29,11,7,37,37,29,20,16,14,33,35,31,34,35,35,36,37,35,35,34,31,29,26,27,27,24,17,13,19,29,28,28,28,27,25,25,26,28,26,24,20,15,19,32,32,32,33,35,31,19,12,20,19,16,15,13,13,15,12,12,10,9,7,5,4,4,3,3,3,3,2,2,2]},
  sad: {"reply":"Want to try that step together?","seconds":1.772,"bars":[3,3,4,18,26,31,36,36,39,36,34,34,33,31,25,11,16,24,20,17,17,32,29,29,29,30,31,34,28,17,29,32,27,27,26,23,13,6,21,28,26,24,20,11,26,31,27,25,12,5,4,10,9,20,19,32,22,10,21,32,28,28,27,20,10,20,18,17,16,15,15,13,16,11,6,5,4,4,3,3,3,2,2]},
  fear: {"reply":"Let’s take it one step at a time.","seconds":1.952,"bars":[3,3,12,26,32,37,39,38,30,11,5,23,26,23,15,16,20,25,35,32,25,7,13,28,35,29,20,13,14,20,21,21,24,29,33,32,32,33,37,37,32,26,24,23,20,11,28,31,30,26,11,5,16,28,22,22,26,23,11,11,19,14,16,27,27,23,22,20,17,17,16,13,15,17,14,12,6,5,4,3,3,2,2]},
  surprise: {"reply":"Would you like to see a replay?","seconds":1.615,"bars":[2,3,3,6,16,29,38,39,26,15,21,25,32,35,32,30,25,28,35,38,37,33,27,17,6,7,4,17,20,18,26,23,25,25,22,21,23,16,28,26,27,27,28,26,26,23,17,18,26,29,28,27,26,21,8,5,12,12,9,15,23,23,21,20,20,18,15,16,16,14,16,12,7,6,5,4,4,3,3,3,3,2,2]},
  disgust: {"reply":"Want to try a different example?","seconds":1.872,"bars":[3,3,4,19,24,32,36,38,39,35,32,32,31,26,17,10,26,27,20,16,27,33,31,29,29,29,31,30,30,29,29,24,13,11,21,30,23,15,8,24,31,32,22,13,14,12,27,33,31,30,30,28,22,17,16,24,29,24,31,28,28,30,29,28,22,8,5,15,21,18,18,12,13,14,7,5,4,4,3,3,3,2,2]},
};
const byID = name => document.getElementById(name);
const choices = [...document.querySelectorAll('.pick')];
const result = byID('result');
const listen = byID('listen');
const error = byID('error');
const clear = byID('clear');
let session = null;
let selected = 'angry';
let current = null;
let animation = 0;

function setVerb(verb) {
  listen.dataset.action = verb;
  listen.setAttribute('aria-label', verb + ' reply');
  listen.title = verb + ' reply';
  listen.classList.toggle('playing', verb === 'Stop');
}

function progress(fraction) {
  byID('progress').setAttribute('width', String(415 * Math.min(1, fraction)));
}

function stop(finished = false) {
  comparison.stop();
  pitchTrial.stop();
  cancelAnimationFrame(animation);
  const prior = current;
  current = null;
  if (prior) {
    prior.onended = prior.onerror = null;
    if (prior instanceof HTMLAudioElement) {
      prior.pause();
      prior.removeAttribute('src');
      prior.load();
    } else {
      try { prior.stop(); } catch { /* already ended */ }
      prior.disconnect();
    }
  }
  progress(finished ? 1 : 0);
  setVerb(finished ? 'Replay' : 'Play');
}

function select(key) {
  if (session) endCamera(session);
  stop();
  byID('empty').textContent = 'Pick a face to play a new reply.';
  document.querySelector('.player').hidden = false;
  selected = key;
  error.hidden = true;
  choices.forEach(button => button.setAttribute('aria-pressed', String(key === button.dataset.key)));
  const comparing = key === 'confusion' || key === 'angry';
  if (key !== 'angry') comparison.hide();
  if (key !== 'confusion') pitchTrial.hide();
  result.hidden = !key || comparing;
  byID('empty').hidden = Boolean(key);
  clear.disabled = !key;
  if (!key) return;
  if (key === 'confusion') { pitchTrial.show(); return; }
  if (key === 'angry') { comparison.show(key); return; }
  byID('portrait').src = 'art/' + key + '.png';
  showReply(key, false);
}

function showReply(key, live) {
  selected = key;
  result.dataset.key = key;
  if (live && key === 'angry') {
    comparison.show(key, session);
    return;
  }
  comparison.hide();
  const clip = examples[key];
  error.hidden = true;
  document.querySelector('.player').hidden = false;
  const name = key[0].toUpperCase() + key.slice(1);
  byID('label').textContent = live ? 'Live camera · ' + name : name + ' example';
  byID('reply').textContent = clip.reply;
  byID('duration').textContent = clip.seconds.toFixed(1) + 's';
  const bars = clip.bars.map((height, i) => 'M' + (i * 5 + 2.5) + ' ' + (23 - height / 2) + 'v' + height);
  byID('bars').setAttribute('d', bars.join(' '));
}

function play() {
  if (!selected) return;
  stop();
  error.hidden = true;
  if (session) return speakLive(session, selected);
  if (selected === 'confusion' || selected === 'angry') return;
  const audio = new Audio('audio/' + selected + '.wav');
  current = audio;
  setVerb('Stop');
  function failed() {
    if (current !== audio) return;
    stop();
    setVerb('Retry');
    error.textContent = 'Audio couldn’t play. Check your connection and try again.';
    error.hidden = false;
  }
  function update() {
    if (current !== audio) return;
    progress(audio.currentTime / (audio.duration || examples[selected].seconds));
    animation = requestAnimationFrame(update);
  }
  audio.onerror = failed;
  audio.onended = () => { if (current === audio) stop(true); };
  // Keep play() inside the user's gesture for mobile browsers.
  audio.play().then(update).catch(failed);
}

choices.forEach(button => button.addEventListener('click', () => {
  select(button.dataset.key);
  if (examples[selected]) play();
}));
listen.addEventListener('click', () => current ? stop() : play());
clear.addEventListener('click', () => select(null));
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  if (session) endCamera(session);
  else stop();
});
function suspend() {
  if (session) endCamera(session);
  else stop();
}
window.addEventListener('pagehide', suspend);
document.addEventListener('visibilitychange', () => { if (document.hidden) suspend(); });
select(location.hash === '#confusion' ? 'confusion' : selected);
window.addEventListener('hashchange', () => {
  if (location.hash === '#confusion' && selected !== 'confusion') select('confusion');
});
