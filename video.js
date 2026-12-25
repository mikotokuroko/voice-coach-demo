'use strict';

// Keep the movie off the lesson's network and audio paths until someone plays it.
const Film = (() => {
  const panel = document.getElementById('video');
  const movie = document.getElementById('walkthrough');
  const start = document.getElementById('start-film');
  const error = document.getElementById('film-error');
  const chapters = [...panel.querySelectorAll('[data-seconds]')];
  let position = 0;
  let activeChapter;

  function highlight(seconds) {
    const current = chapters.filter(button => Number(button.dataset.seconds) <= seconds).pop();
    if (current === activeChapter) return;
    activeChapter?.removeAttribute('aria-current');
    current?.setAttribute('aria-current', 'time');
    activeChapter = current;
  }

  function show(visible) {
    panel.hidden = !visible;
    if (visible) {
      if (!movie.poster) movie.poster = 'video/poster.webp?v=2';
      highlight(position);
    } else if (movie.hasAttribute('src')) {
      // Stop outstanding media requests before a possible camera session.
      if (movie.readyState) position = movie.ended ? 0 : movie.currentTime;
      movie.removeAttribute('src');
      movie.replaceChildren();
      movie.load();
      movie.controls = false;
      movie.classList.remove('with-captions');
      start.hidden = false;
      start.setAttribute('aria-label', position ? 'Resume video' : 'Play video');
      error.hidden = true;
    }
  }

  function play(seconds) {
    error.hidden = true;
    position = seconds;
    highlight(position);
    if (!movie.hasAttribute('src') || movie.error) {
      movie.src = document.getElementById('download-film').href;
    }
    movie.controls = true;
    if (document.activeElement === start) movie.focus({ preventScroll: true });
    start.hidden = true;
    // A seek before metadata sets the default playback start position.
    movie.currentTime = position;
    movie.play().catch(reason => {
      if (!panel.hidden && reason.name !== 'AbortError') error.hidden = false;
    });
  }

  function fitCaptions() {
    const showing = [...movie.textTracks].some(track =>
      ['captions', 'subtitles'].includes(track.kind) && track.mode === 'showing');
    movie.classList.toggle('with-captions', showing && movie.hasAttribute('src'));
  }
  movie.textTracks.addEventListener('change', fitCaptions);
  movie.textTracks.addEventListener('addtrack', fitCaptions);
  movie.addEventListener('loadedmetadata', () => {
    if (position) movie.currentTime = position;
    // Safari can surface the embedded MP4 subtitles. Offer WebVTT elsewhere.
    if ([...movie.textTracks].some(track => ['captions', 'subtitles'].includes(track.kind))) return;
    const track = document.createElement('track');
    track.kind = 'captions';
    track.label = 'English';
    track.srclang = 'en';
    track.src = 'video/english.vtt?v=2';
    movie.append(track);
  });
  movie.addEventListener('timeupdate', () => {
    if (!panel.hidden && movie.readyState) highlight(movie.currentTime);
  });
  movie.addEventListener('error', () => {
    if (!panel.hidden && movie.hasAttribute('src')) {
      error.hidden = false;
      start.hidden = false;
      start.setAttribute('aria-label', 'Retry video');
    }
  });
  start.addEventListener('click', () => play(position));
  for (const chapter of chapters) {
    chapter.addEventListener('click', () => {
      play(Number(chapter.dataset.seconds));
      if (movie.getBoundingClientRect().top < 0) movie.scrollIntoView({ block: 'nearest' });
    });
  }
  return { show, pause: () => { if (!movie.paused) movie.pause(); } };
})();
