'use strict';

// Only these seven labels can arrive from the model. Confusion stays manual.
const liveKeys = ['angry', 'disgust', 'fear', 'happy', 'sad', 'surprise', 'neutral'];
const video = byID('live');
const cameraButton = byID('camera');
const hint = byID('directions').textContent;
const waitText = {
  empty: 'No face detected.',
  multiple: 'Keep just one face in view.',
  partial: 'Center your face in the frame.',
  lighting: 'Try more even lighting.',
  unclear: 'Expression unclear.',
  checking: 'Checking expression…'
};
const cameraErrors = {
  NotAllowedError: 'Camera access was denied. Allow it in your browser to try again.',
  SecurityError: 'Your browser blocked camera access.',
  NotFoundError: 'No camera is available on this device.',
  NotReadableError: 'The camera is busy or unavailable. Close other camera apps and try again.',
  OverconstrainedError: 'This camera doesn’t support the requested video settings.'
};
const setupError = 'Couldn’t load the camera tools. Check your connection or try another browser.';
const inferenceError = 'Couldn’t analyze the video. Start the camera again to retry.';
const videoError = 'The camera stopped sending video. Start it again to retry.';

function cameraAction(name, on) {
  byID('camera-action').textContent = name;
  cameraButton.setAttribute('aria-label', name);
  cameraButton.setAttribute('aria-pressed', String(on));
}

function cameraStatus(text) {
  if (selected === null && !result.hidden && byID('reply').textContent === text) return;
  stop();
  comparison.hide();
  selected = null;
  result.hidden = false;
  result.dataset.key = 'camera';
  error.hidden = true;
  byID('label').textContent = video.hidden ? 'Camera setup' : 'Live camera';
  byID('reply').textContent = text;
  document.querySelector('.player').hidden = true;
}

function endCamera(s, reason = '') {
  if (s !== session) return;
  session = null;
  stop();
  clearTimeout(s.timer);
  clearTimeout(s.watch);
  s.cancel.abort();
  s.worker?.terminate();
  s.stream?.getTracks().forEach(track => track.stop());
  video.pause();
  video.srcObject = null;
  video.hidden = true;
  if (s.canvas) s.canvas.width = s.canvas.height = 0;
  if (s.context) s.context.close().catch(() => {});
  s.voices.clear();
  byID('waiting').hidden = true;
  byID('portrait').hidden = false;
  result.classList.remove('live');
  byID('directions').textContent = hint;
  cameraAction('Start camera', false);
  select(null);
  if (reason) {
    byID('empty').textContent = reason;
    clear.disabled = false;
  }
}

// Load all possible replies before capture. Neither a prediction nor a camera
// frame selects a network request. The microphone is never requested.
async function prepareVoices(s) {
  const AudioEngine = window.AudioContext || window.webkitAudioContext;
  const ctx = s.context = new AudioEngine();
  // Run resume synchronously with the Start camera gesture (including Safari).
  const unlock = ctx.resume();
  const loads = liveKeys.map(async key => {
    const path = key === 'angry' ? comparison.angryFile : 'audio/' + key + '.wav';
    const response = await fetch(path, {
      signal: s.cancel.signal, mode: 'same-origin', credentials: 'omit'
    });
    if (!response.ok) throw new Error('Voice unavailable');
    const clip = await ctx.decodeAudioData(await response.arrayBuffer());
    if (session === s) s.voices.set(key, clip);
  });
  await Promise.all([unlock, ...loads]);
}

function speakLive(s, key) {
  if (key === 'angry') return comparison.play('after');
  const ctx = s.context;
  const source = ctx.createBufferSource();
  source.buffer = s.voices.get(key);
  source.connect(ctx.destination);
  current = source;
  setVerb('Stop');
  s.lastSpoken = key;
  s.nextSpeech = performance.now() + 4000;
  source.onended = () => { if (current === source) stop(true); };
  function fail() {
    if (current !== source) return;
    stop();
    error.hidden = false;
    error.textContent = 'Press Play to enable audio.';
  }
  function start() {
    if (current !== source || session !== s) return;
    if (ctx.state !== 'running') return fail();
    const then = ctx.currentTime;
    source.start();
    function tick() {
      if (current !== source) return;
      progress((ctx.currentTime - then) / source.buffer.duration);
      animation = requestAnimationFrame(tick);
    }
    tick();
  }
  if (ctx.state === 'running') start();
  else ctx.resume().then(start).catch(fail);
}

// These timings keep a held expression from generating a stream of replies.
// The outputs are illustrative labels, not estimates of someone's feelings.
function receiveResult(s, reading, now) {
  if (reading.state !== 'match') {
    const text = waitText[reading.state];
    if (!text) return endCamera(s, inferenceError);
    s.candidate = null;
    s.count = 0;
    if (reading.state === 'empty') {
      s.absentSince ??= now;
      if (now - s.absentSince >= 2000) s.lastSpoken = null;
    } else {
      s.absentSince = null;
    }
    cameraStatus(text);
    return;
  }
  const key = reading.label;
  if (!liveKeys.includes(key)) return endCamera(s, inferenceError);
  s.absentSince = null;
  s.count = s.candidate === key && now - s.lastSample < 1200 ? s.count + 1 : 1;
  s.lastSample = now;
  s.candidate = key;
  s.mismatches = selected && selected !== key ? s.mismatches + 1 : 0;
  if (s.count < 3) {
    if (!selected || s.mismatches >= 3) cameraStatus(waitText.checking);
    return;
  }
  if (selected !== key) {
    stop();
    showReply(key, true);
  }
  if (!current && !comparison.busy && s.lastSpoken !== key && now >= s.nextSpeech) play();
}

// One transferable frame in flight, sampled at most four times per second.
function analyzeNext(s) {
  if (s !== session) return;
  if (document.hidden) return endCamera(s);
  if (video.readyState < 2 || !video.videoWidth || video.currentTime === s.lastTime) {
    if (performance.now() - s.lastFrame > 3500) return endCamera(s, videoError);
    s.timer = setTimeout(() => analyzeNext(s), 100);
    return;
  }
  try {
    s.lastFrame = performance.now();
    s.lastTime = video.currentTime;
    const scale = Math.min(1, 448 / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.round(video.videoWidth * scale);
    const height = Math.round(video.videoHeight * scale);
    if (s.canvas.width !== width || s.canvas.height !== height) {
      s.canvas.width = width;
      s.canvas.height = height;
    }
    s.pen.drawImage(video, 0, 0, width, height);
    const {buffer} = s.pen.getImageData(0, 0, width, height).data;
    s.pen.clearRect(0, 0, width, height);
    s.watch = setTimeout(() => endCamera(s, inferenceError), 4000);
    s.worker.postMessage({width, height, buffer}, [buffer]);
  } catch { endCamera(s, videoError); }
}

function prepareEngine(s) {
  return new Promise((resolve, reject) => {
    const worker = s.worker = new Worker('engine/detect.js');
    worker.onerror = event => {
      event.preventDefault();
      if (s === session) endCamera(s, s.stream ? inferenceError : setupError);
      reject(new Error('Worker unavailable'));
    };
    worker.onmessage = ({ data }) => {
      if (s !== session) return;
      if (data.state !== 'ready') return reject(new Error('Initialization failed'));
      worker.onmessage = ({ data }) => {
        if (s !== session) return;
        clearTimeout(s.watch);
        if (performance.now() - s.lastFrame > 1500) return endCamera(s, inferenceError);
        try { receiveResult(s, data, performance.now()); }
        catch { return endCamera(s, inferenceError); }
        if (s !== session) return;
        const delay = Math.max(0, 250 - (performance.now() - s.lastFrame));
        s.timer = setTimeout(() => analyzeNext(s), delay);
      };
      resolve();
    };
  });
}

async function beginCamera() {
  select(null);
  const s = session = {
    cancel: new AbortController(), voices: new Map(),
    count: 0, mismatches: 0, nextSpeech: 0, lastTime: -1, lastSpoken: null
  };
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    return endCamera(s, 'Camera access requires HTTPS and a supported browser. The test buttons still work.');
  }
  if (!window.Worker || !window.WebAssembly || !(window.AudioContext || window.webkitAudioContext)) {
    return endCamera(s, 'This browser can’t run camera mode. You can still use the test buttons.');
  }
  cameraAction('Cancel', true);
  byID('directions').textContent = 'Video stays on your device. Choosing a test face stops the camera.';
  clear.disabled = false;
  byID('empty').hidden = true;
  byID('portrait').hidden = true;
  byID('waiting').hidden = false;
  result.classList.add('live');
  cameraStatus('Loading camera tools…');
  s.watch = setTimeout(() => endCamera(s, setupError), 90000);
  try {
    await Promise.all([prepareVoices(s), prepareEngine(s)]);
  } catch { return endCamera(s, setupError); }
  if (s !== session) return;
  clearTimeout(s.watch);
  if (document.hidden) return endCamera(s);
  cameraStatus('Allow camera access to continue.');
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {facingMode: {ideal:'user'}, width:{ideal:640}, height:{ideal:480}, frameRate:{ideal:15}}
    });
  } catch (e) {
    return endCamera(s, cameraErrors[e.name] || 'Couldn’t start your camera. Check browser permissions and try again.');
  }
  if (s !== session || document.hidden) {
    stream.getTracks().forEach(track => track.stop());
    return endCamera(s);
  }
  s.stream = stream;
  const track = stream.getVideoTracks()[0];
  if (!track || track.readyState === 'ended') return endCamera(s, videoError);
  track.addEventListener('ended', () => endCamera(s, videoError), { once:true });
  track.addEventListener('mute', () => endCamera(s, videoError), { once:true });
  s.watch = setTimeout(() => endCamera(s, videoError), 10000);
  cameraAction('Stop camera', true);
  cameraStatus('Starting camera…');
  video.muted = true;
  video.srcObject = stream;
  try { await video.play(); }
  catch { return endCamera(s, videoError); }
  if (s !== session) return;
  clearTimeout(s.watch);
  byID('waiting').hidden = true;
  video.hidden = false;
  s.canvas = document.createElement('canvas');
  s.pen = s.canvas.getContext('2d', {willReadFrequently:true, alpha:false});
  cameraStatus('Looking for a face…');
  s.lastFrame = performance.now();
  analyzeNext(s);
}
cameraButton.addEventListener('click', () => {
  if (session) endCamera(session);
  else beginCamera();
});
