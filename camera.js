'use strict';

const video = byID('live');
const cameraButton = byID('camera');
const waitText = {
  empty: 'No face detected',
  multiple: 'Multiple faces · reset',
  partial: 'Center your face',
  lighting: 'Check the lighting'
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

function endCamera(s, reason = '', returnToPreview = true) {
  if (s !== session) return;
  session = null;
  s.receive = null;
  clearTimeout(s.timer);
  clearTimeout(s.watch);
  s.worker?.terminate();
  s.stream?.getTracks().forEach(track => track.stop());
  video.pause();
  video.srcObject = null;
  video.hidden = true;
  if (s.canvas) s.canvas.width = s.canvas.height = 0;
  cameraAction('Start camera', false);
  if (!returnToPreview) return;
  // Losing the signal must not interrupt an instruction already in progress.
  if (reason && lesson.disconnected(reason)) return;
  select('valence');
  if (reason) byID('lesson-status').textContent = reason;
}

// Only one frame in flight. A replay gets a new receiver so an old, slow
// result cannot contribute to a new instruction. Never re-sample a frozen frame.
function subscribe(s, receive) {
  s.receive = receive;
  if (!s.inFlight) analyzeNext(s);
  return () => {
    if (s.receive !== receive) return;
    s.receive = null;
    clearTimeout(s.timer);
  };
}

function analyzeNext(s) {
  if (s !== session || !s.receive || s.inFlight) return;
  if (document.hidden) return endCamera(s);
  const stamp = video.getVideoPlaybackQuality?.().totalVideoFrames || video.currentTime;
  if (video.readyState < 2 || !video.videoWidth || stamp === s.stamp) {
    s.timer = setTimeout(() => analyzeNext(s), 50);
    return;
  }
  try {
    s.stamp = stamp;
    const captured = performance.now();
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
    s.inFlight = { receive: s.receive, captured };
    s.watch = setTimeout(() => endCamera(s, inferenceError), 4000);
    s.worker.postMessage({width, height, buffer}, [buffer]);
  } catch { endCamera(s, videoError); }
}

function prepareEngine(s) {
  return new Promise((resolve, reject) => {
    const worker = s.worker = new Worker('engine/detect.js?v=14');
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
        const request = s.inFlight;
        s.inFlight = null;
        if (!request || (data.state !== 'scores' && !Object.hasOwn(waitText, data.state))) {
          return endCamera(s, inferenceError);
        }
        if (!s.receive) return;
        if (s.receive === request.receive) {
          s.receive(data.scores ?? null, request.captured, waitText[data.state]);
        }
        // The target period is measured from capture, not added to inference.
        const wait = 1000 / Valence.settings.fps - (performance.now() - request.captured);
        s.timer = setTimeout(() => analyzeNext(s), Math.max(0, wait));
      };
      resolve();
    };
  });
}

async function beginCamera() {
  select('valence');
  const s = session = {};
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    return endCamera(s, 'Camera access requires HTTPS and a supported browser. You can still select an example.');
  }
  if (!window.Worker || !window.WebAssembly || !(window.AudioContext || window.webkitAudioContext)) {
    return endCamera(s, 'This browser can’t run camera mode. You can still select an example.');
  }
  cameraAction('Cancel', true);
  lesson.setup('Loading camera tools…');
  s.watch = setTimeout(() => endCamera(s, setupError), 90000);
  try {
    // Decode every possible continuation before asking for video. No face
    // or score can select a URL, even if the result changes during playback.
    await Promise.all([lesson.prepare(), prepareEngine(s)]);
  } catch { return endCamera(s, setupError); }
  if (s !== session) return;
  clearTimeout(s.watch);
  if (document.hidden) return endCamera(s);
  lesson.setup('Allow camera access to continue.');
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
  lesson.setup('Starting camera…');
  video.muted = true;
  // Attach the stream to a visible, laid-out preview. Some WebKit builds
  // can defer the first frame indefinitely when the element starts hidden.
  video.hidden = false;
  await new Promise(resolve => requestAnimationFrame(resolve));
  if (s !== session) return;
  video.srcObject = stream;
  try { await video.play(); }
  catch { return endCamera(s, videoError); }
  if (s !== session) return;
  clearTimeout(s.watch);
  s.canvas = document.createElement('canvas');
  s.pen = s.canvas.getContext('2d', {willReadFrequently:true, alpha:false});
  lesson.connect(receive => subscribe(s, receive));
}

cameraButton.addEventListener('click', () => {
  if (session) endCamera(session);
  else beginCamera();
});
