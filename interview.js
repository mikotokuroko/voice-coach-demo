'use strict';

// Keep YouTube's official API in this disposable frame, off the camera page.
(() => {
  if (parent === window) return;
  const id = 'qAMnq4vdDvE';
  const start = 219, end = 231;
  let player, timer, ready = false, done = false;
  const send = (state, time) => parent.postMessage({ source: 'on-being', state, time }, location.origin);
  const fail = () => send('error');

  function finish() {
    clearInterval(timer);
    done = true;
    player.pauseVideo();
    send('done', end);
  }
  function tick() {
    const time = player.getCurrentTime();
    if (time >= end) return finish();
    // Native seeking can clear YouTube's endSeconds. Re-cue the excerpt
    // if the visitor moves outside it. Allow the initial keyframe lead-in.
    if (time > 0 && time < start - 2) {
      clearInterval(timer);
      player.cueVideoById({ videoId: id, startSeconds: start, endSeconds: end });
      send('ready', start);
      return;
    }
    if (time >= start - 2) send('playing', Math.max(time, start));
  }
  function stateChanged({ data }) {
    if (!ready) return;
    clearInterval(timer);
    if (data === YT.PlayerState.PLAYING) {
      done = false;
      timer = setInterval(tick, 40);
      tick();
    } else if (data === YT.PlayerState.ENDED) finish();
    else if (data === YT.PlayerState.PAUSED && !done) send('paused', player.getCurrentTime());
    else if (data === YT.PlayerState.BUFFERING && !done) send('buffering');
  }

  window.onYouTubeIframeAPIReady = () => {
    player = new YT.Player('on-being', {
      host: 'https://www.youtube-nocookie.com', videoId: id, width: '100%', height: '100%',
      playerVars: { origin: location.origin, start, end, autoplay: 0, playsinline: 1, rel: 0 },
      events: {
        onReady() {
          ready = true;
          player.getIframe().title = 'On Being interview at 03:39';
          send('ready', start);
        },
        onStateChange: stateChanged,
        onAutoplayBlocked: () => send('blocked'),
        onError: fail
      }
    });
  };
  window.addEventListener('message', ({ origin, source, data }) => {
    if (!ready || source !== parent || origin !== location.origin) return;
    if (data === 'pause') return player.pauseVideo();
    if (data === 'play' && !done) player.playVideo();
    else if (data === 'replay' || data === 'play') {
      done = false;
      player.loadVideoById({ videoId: id, startSeconds: data === 'replay' ? 225 : start, endSeconds: end });
    }
  });
  const api = document.createElement('script');
  api.onerror = fail;
  api.src = 'https://www.youtube.com/iframe_api';
  document.head.append(api);
})();
