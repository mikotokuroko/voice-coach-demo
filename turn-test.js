'use strict';

const TurnTest = (() => {
  const get = name => document.getElementById('turn-' + name);
  const wave = get('wave'), ink = wave.getContext('2d');
  const mic = get('mic'), stopButton = get('stop'), choose = get('file'), file = get('upload');
  const score = get('score'), confirm = get('confirm'), play = get('play');
  const sources = [mic, choose, get('hesitation'), get('podcast')];
  const stages = { waiting: 'Listening', speaking: 'Speaking', pause: 'Thinking pause?',
    candidate: 'Possible end', uncertain: 'Still open', resumed: 'Speech resumed', end: 'End marked' };
  const label = (node, value) => { if (node.textContent !== value) node.textContent = value; };
  const time = ms => Math.floor(ms/60000) + ':' + String(Math.floor(ms/1000)%60).padStart(2,'0');
  const duration = ms => (ms/1000).toFixed(2) + ' s';
  const { rate, frameMs } = Turns;
  let active = null;

  function display(state, title, reason) {
    get('panel').dataset.state = state;
    label(get('stage'), title);
    label(get('reason'), reason);
  }

  function draw(levels = [], range = 10000, events = [], at = 0, cursor) {
    const w = wave.width, h = wave.height;
    ink.clearRect(0,0,w,h);
    ink.fillStyle = '#566271';
    ink.fillRect(0,h/2,w,1);
    const x = t => (t - Math.max(0,at-range)) / range * w;
    ink.fillStyle = '#a6c9ed';
    levels.forEach((db,i) => {
      const height = Math.min(h-6,Math.max(0,(db+54)*2.5));
      const b = w * 40/range;
      if (height > 2) ink.fillRect(x(at-levels.length*40+i*40), (h-height)/2, Math.max(1,b-1),height);
    });
    for (const e of events) {
      const last = e.until || at;
      if (last < at - range) continue;
      const review = range > 10000;
      const emphasis = e.review || e.type === 'end';
      ink.fillStyle = emphasis ? '#68e0c7' : e.type === 'resumed' ? '#8498af' : '#ffcd84';
      const height = review ? (emphasis ? 90 : Math.min(70,(last-e.at)*.074)) : 9;
      ink.fillRect(x(e.at),review ? (h-height)/2 : h-13,Math.max(emphasis ? 5 : 2,x(last)-x(e.at)),height);
    }
    if (cursor != null) {
      ink.fillStyle = 'white';
      ink.fillRect(x(cursor),0,3,h);
    }
  }

  function haltOutput(s) {
    if (!s) return;
    if (s.output) {
      s.output.onended = null;
      try { s.output.stop(); } catch {}
      s.output.disconnect();
      s.output = null;
    }
    cancelAnimationFrame(s.reviewFrame);
    get('review-stop').hidden = true;
    label(get('full'),'Play sample');
    s.reviewing = false;
    s.pending = null;
  }
  function release(s) {
    s.closed = true;
    clearTimeout(s.timer);
    clearInterval(s.health);
    clearTimeout(s.limit);
    s.abort.abort();
    haltOutput(s);
    s.source?.terminate();
    s.worker?.terminate();
    s.worker = null;
    s.input?.disconnect();
    clearTimeout(s.playTimer);
    if (s.input) s.input.onended = null;
    if (s.tap) { s.tap.port.onmessage = null; s.tap.port.close(); s.tap.disconnect(); }
    s.stream?.getTracks().forEach(t => t.stop());
    s.context.close().catch(() => {});
    s.samples = s.review = s.detector = s.onWords = s.stream = s.summary = null;
  }

  function stop(message) {
    if (!active && !message) return;
    const previous = active;
    active = null;
    if (previous) release(previous);
    for (const button of sources) button.disabled = false;
    score.disabled = false;
    confirm.disabled = play.disabled = stopButton.disabled = true;
    file.value = '';
    get('events').replaceChildren();
    get('results').hidden = true;
    display(message ? 'error' : 'idle', message ? 'Test unavailable' : 'Stopped',
      message || 'Mic off. Audio and words cleared.');
    label(get('clock'), '0:00');
    label(get('quiet'), 'Quiet 0.0 s');
    label(get('total'), '');
    label(get('words'), 'Recognized words will appear here.');
    label(get('axis'), 'Last 10 seconds');
    label(get('mode-label'), 'Mic off');
    label(get('gate'), 'The score and the end of a turn are separate decisions.');
    label(play, 'Play next line');
    label(stopButton, 'Stop');
    draw();
  }

  async function examples(s) {
    const response = await fetch('audio/valence/instructions.wav?v=17',
      { credentials:'omit', mode:'same-origin', signal:s.abort.signal });
    if (!response.ok) throw Error('Coach audio unavailable');
    const audio = await s.context.decodeAudioData(await response.arrayBuffer());
    const channels = [audio.getChannelData(0),audio.getChannelData(1)];
    const buffers = {};
    for (const key of ['A','B']) {
      const pcm = Delivery.excerpt(channels, audio.sampleRate, Delivery.pairs[2][key]);
      buffers[key] = s.context.createBuffer(1,pcm.length,audio.sampleRate);
      buffers[key].copyToChannel(pcm,0);
    }
    return buffers;
  }

  function render(s, now) {
    if (s !== active) return;
    label(get('clock'), time(now.at));
    label(get('quiet'), 'Quiet ' + (now.quiet/1000).toFixed(1) + ' s');
    const prior = now.events.findLast(e=>e.type === 'resumed');
    label(get('total'), (prior ? 'Resumed after ' + duration(prior.until - prior.at) + ' · ' : '') +
      now.confirmed + ' marked');
    label(get('words'), now.words || (s.hasWords ? 'Listening for words…' : 'Audio levels only · mark ends manually'));
    const reason = now.ready ? now.basis + ' · marked after ' + duration(now.confirmedAt - now.last) :
      now.basis || 'Start speaking when ready.';
    display(now.state, stages[now.state], reason);
    draw(s.levels, 10000, now.events, now.at);
    const canMark = !now.voice && !!now.current && !now.ready && now.quiet >= Turns.candidateMs;
    confirm.disabled = !canMark || !!s.output;
    const choice = s.version;
    play.disabled = !now.ready || !choice || !!s.taken || !!s.pending || !!s.output || !s.takes;
    label(play, s.output ? 'Playing ' + choice : s.pending ? 'Waiting…' : choice ? 'Play ' + choice : 'Play next line');
    label(get('gate'), !s.takes ? 'Coach audio unavailable. Detection is still running.' :
      s.canceledUntil > now.at ? s.cancelReason + ' · coach canceled' : s.output ? 'Playing one complete line · ' + choice :
      s.taken ? 'Line played. Waiting for new speech.' :
      s.pending ? 'Checking that the speaker is still quiet…' :
      choice ? 'Next line ' + choice + ' · ' + (choice === 'B' ? 'simulated score crossed' : 'no qualifying cue') :
      (s.majority ? 'Simulated cue ready · ' : 'No score cue · ') + 'waiting for an end');
  }

  function lock(s, now) {
    if (!now.ready || s.version) return;
    s.version = s.majority ? 'B' : 'A';
    s.taken = false;
  }
  function frame(s, input) {
    if (s !== active || !s.detector) return;
    const d = s.detector;
    const {at,db,hot} = d.frame(input);
    if (at % 40 === 0) {
      s.levels.push(db);
      if (s.levels.length > 250) s.levels.shift();
    }
    if ((s.pending || s.output) && (hot || !d.snapshot().ready)) {
      haltOutput(s);
      s.cancelReason = hot ? 'Speech returned' : 'End withdrawn';
      s.canceledUntil = at + 1000;
      s.taken = true;
    }
    if (s.worker) {
      s.chunk.set(input, s.filled);
      s.filled += input.length;
      if (s.filled === s.chunk.length) {
        TurnEngine.submit(s, s.chunk);
        s.filled = 0;
        s.sent += 100;
      }
    }
    if (at >= s.nextScore) {
      const values = Valence.example(score.checked ? 'sustained' : 'neutral', s.tick++);
      s.majority = s.gate.observe(values, at, at).majority;
      s.nextScore += 1000 / Valence.settings.fps;
    }
    const now = d.snapshot();
    if (now.state !== 'end') {
      s.version = null;
      s.taken = false;
    }
    lock(s,now);
    if (s.pending && at >= s.pending) playTake(s);
    if (at % 100 === 0 || s.state !== now.state) render(s,now);
    s.state = now.state;
  }

  function playTake(s) {
    if (s !== active || !s.pending || !s.detector.snapshot().ready || document.hidden) return;
    const node = s.output = s.context.createBufferSource();
    node.buffer = s.takes[s.version];
    node.connect(s.context.destination);
    node.onended = () => {
      if (s !== active || node !== s.output) return;
      haltOutput(s);
      render(s,s.detector.snapshot());
    };
    s.pending = null;
    s.taken = true;
    node.start();
    render(s,s.detector.snapshot());
  }

  async function live(s) {
    const { context } = s;
    await context.audioWorklet.addModule('turn-input.js?v=1');
    if (s !== active) return;
    Object.assign(s, { detector:Turns.create(), gate:Valence.createGate(), tick:0, nextScore:0,
      chunk:new Float32Array(1600), filled:0, sent:0, seen:0, levels:[], lastFrame:performance.now() });
    s.onWords = result => {
      s.seen += 100;
      if (active === s && s.sent - s.seen < 1000) {
        s.detector.recognize(result, s.seen);
        if (s.version && !s.detector.snapshot().ready) {
          haltOutput(s);
          s.version = null;
          s.cancelReason = 'End withdrawn';
          s.canceledUntil = s.detector.snapshot().at + 1000;
        }
      }
    };
    s.speechFailed = () => {
      if (active !== s) return;
      s.hasWords = false;
      s.detector?.lost();
      label(get('mode-label'),'Local audio levels only');
    };
    s.tap = new AudioWorkletNode(context,'turn-input',{channelCount:1,channelCountMode:'explicit'});
    s.tap.port.onmessage = ({data}) => {
      if (s !== active) return;
      if (context.currentTime - data.clock > .3 || context.state !== 'running')
        return stop('Audio fell behind. Please restart the test.');
      s.lastFrame = performance.now();
      if (s.sent - s.seen > 2000 && s.worker) {
        s.worker.terminate(); s.worker = null; s.speechFailed();
      }
      frame(s,data.frame);
    };
    s.tap.onprocessorerror = () => { if (s === active) stop('Audio input failed. Try again.'); };
    s.tap.connect(context.destination); // worklet outputs zeros
    if (s.type === 'mic') {
      display('waiting','Waiting for permission','Allow microphone access in your browser to begin.');
      const stream = await navigator.mediaDevices.getUserMedia({
        audio:{channelCount:1,echoCancellation:true,noiseSuppression:true}, video:false
      });
      if (s !== active) { stream.getTracks().forEach(t=>t.stop()); return; }
      s.stream = stream;
      const track = stream.getAudioTracks()[0];
      track.onended = track.onmute = () => { if (s === active) stop('Microphone input stopped. Start again to continue.'); };
      s.input = context.createMediaStreamSource(stream);
    } else {
      s.input = context.createBufferSource();
      s.input.buffer = context.createBuffer(1,s.samples.length,rate);
      s.input.buffer.copyToChannel(s.samples,0);
      s.input.connect(context.destination);
      s.samples = null;
    }
    s.lastFrame = performance.now();
    s.health = setInterval(() => {
      if (s === active && (performance.now() - s.lastFrame > 1300 || context.state !== 'running'))
        stop('Input interrupted. Please restart the test.');
    },500);
    s.input.connect(s.tap);
    if (s.type !== 'mic') {
      s.input.onended = () => {
        if (s !== active) return;
        // Keep the measured example on screen without counting extra quiet.
        s.finished = true;
        s.tap.port.onmessage = null;
        s.tap.disconnect();
        s.worker?.terminate();
        s.worker = s.onWords = null;
        clearInterval(s.health);
        label(get('mode-label'), 'Synthetic · complete');
        const now = s.detector.snapshot();
        if (s.pending) s.playTimer = setTimeout(()=>playTake(s), Math.max(0,s.pending - now.at));
        render(s,now);
      };
      s.input.start();
    }
    label(get('mode-label'), (s.type === 'mic' ? 'Mic on' : 'Synthetic') + (s.hasWords ? ' · local English' : ' · levels only'));
    render(s, s.detector.snapshot());
  }

  async function hesitation(s) {
    const r = await fetch('audio/speaker-change.wav', { signal:s.abort.signal, credentials:'omit' });
    if (!r.ok) throw Error('Example unavailable');
    const pcm = await TurnEngine.decode(await r.arrayBuffer(), 3);
    const samples = new Float32Array(rate * 12);
    const split = Math.round(rate * 1.50);
    samples.set(pcm.subarray(0,split));
    // The source has 200 ms of quiet at this phrase break. Extend to ~3 s.
    samples.set(pcm.subarray(split), split + Math.round(2.80 * rate));
    return samples;
  }

  function review(s, event = null, offset = 0) {
    haltOutput(s);
    s.pausedAt = null;
    s.reviewing = !event;
    s.context.resume().catch(()=>{});
    if (!event) label(get('full'),'Pause');
    const source = s.output = s.context.createBufferSource();
    source.buffer = s.review;
    source.connect(s.context.destination);
    const start = event ? Math.max(0,event.at/1000 - 2.2) : offset;
    const end = event ? Math.min(s.review.duration, (event.until || event.at)/1000 + 2.2) : s.review.duration;
    source.onended = () => { if (active === s && source === s.output) endReplay(s); };
    const began = s.context.currentTime;
    s.reviewZero = began - start;
    source.start(0,start,end - start);
    get('review-stop').hidden = false;
    s.lastDetail = null;
    const show = () => {
      const position = 1000 * (start + s.context.currentTime - began);
      draw([],s.summary.at,s.summary.events,s.summary.at,position);
      label(get('clock'),time(position));
      const quiet = s.summary.events.find(e=>position >= e.at && position < e.until);
      const handoff = s.summary.events.some(e=>e.review && position >= e.at && position < e.at + 650);
      const details = handoff ? 'Review only · based on later words' : quiet ?
        'Quiet for ' + duration(quiet.until - quiet.at) : 'Playing the selected recording';
      const state = quiet || handoff ? 'candidate' : 'speaking';
      if (s.lastDetail !== details) {
        display(state, handoff ? 'Possible handoff' : quiet ? 'Measured quiet' : 'Replaying audio', details);
        s.lastDetail = details;
      }
      s.reviewFrame = requestAnimationFrame(show);
    };
    show();
  }
  function endReplay(s) {
    haltOutput(s);
    s.pausedAt = null;
    const r = s.summary;
    draw([],r.at,r.events,r.at);
    label(get('clock'),time(r.at));
    const n = r.events.filter(e=>e.review).length;
    display('done','Analysis complete', r.pauses + (r.pauses===1?' pause':' pauses') + ' · ' +
      r.confirmed + (r.confirmed===1?' supported end':' supported ends') + ' · ' + n +
      (n===1?' review flag':' review flags'));
  }

  function results(s, summary) {
    s.summary = summary;
    s.review = s.context.createBuffer(1,s.samples.length,rate);
    s.review.copyToChannel(s.samples,0);
    s.samples = null;
    s.worker?.terminate();
    s.worker = s.onWords = s.detector = null;
    const longest = Math.max(0, ...summary.events.filter(e=>e.until).map(e=>e.until-e.at));
    const canceled = summary.events.filter(e=>e.proposed && e.type !== 'end').length;
    label(get('words'), longest ? 'Longest closed pause ' + duration(longest) +
      '. ' + canceled + (canceled === 1 ? ' candidate cleared.' : ' candidates cleared.') +
      ' Fast replies can arrive before a decision.' : 'No complete pause to review.');
    label(get('axis'), 'Whole sample');
    label(get('quiet'), 'Green · review flag or end');
    label(get('total'), summary.resumed + ' resumed');
    label(get('mode-label'), s.hasWords ? 'On-device English' : 'Levels only');
    label(stopButton, 'Clear');
    label(get('gate'), 'Review only. Start the mic to try a coach line.');
    get('results').hidden = false;
    label(get('review-note'), summary.events.some(e=>e.until) ?
      'Select a time to listen. Candidates are provisional. Review flags use later words and can be wrong.' :
      'No closed pauses found. Play the sample to check.');
    const list = get('events');
    const ordered = summary.events.filter(e=>e.until).sort((a,b) =>
      Number(!!b.review)-Number(!!a.review) || Number(!!b.proposed)-Number(!!a.proposed) ||
      (b.until-b.at)-(a.until-a.at));
    for (const event of ordered) {
      const button = document.createElement('button');
      button.type = 'button';
      const decision = event.type === 'end' ? 'End after ' + duration(event.decided-event.at) :
        event.proposed ? 'Candidate at +' + duration(event.proposed-event.at) + ' cleared' :
        event.review ? 'No live end' : 'Speech resumed';
      const title = decision + (event.review ? ' · review flag' : '');
      const timing = event.type === 'words' ? 'word timing' : duration(event.until - event.at);
      button.textContent = '▶  ' + time(event.at) + '  ·  ' + timing + '  ·  ' + title;
      button.onclick = () => review(s,event);
      list.append(button);
    }
    endReplay(s);
  }

  async function start(type, input) {
    stop();
    if (document.hidden || get('test').hidden || document.getElementById('conversation').hidden) return;
    if (type === 'mic' && !navigator.mediaDevices?.getUserMedia) return stop('Microphone access requires a supported secure browser.');
    if (input && input.size > 80 * 1024 * 1024) return stop('Choose a smaller file, up to 80 MB.');
    let s;
    try {
      const context = new (window.AudioContext || window.webkitAudioContext)();
      s = active = {context,type,abort:new AbortController()};
      stopButton.disabled = false;
      for (const button of sources) button.disabled = true;
      score.disabled = true;
      const listen = type === 'mic' || type === 'hesitation';
      display('waiting','Preparing audio', type === 'podcast' ? 'Loading the first six minutes from Internet Archive…' : 'Loading local English recognition…');
      label(get('words'), 'You can stop at any time.');
      label(get('gate'), listen ? 'Waiting for speech.' : 'Analysis only · coach off');
      s.limit = setTimeout(()=>{if (active===s) stop('Loading took too long. Please retry or use a smaller file.');},120000);
      const pcm = type === 'podcast' ? TurnEngine.podcast(s) : type === 'file' ?
        input.arrayBuffer().then(b=>TurnEngine.decode(b,480)) : type === 'hesitation' ? hesitation(s) : null;
      const [ready,samples,takes] = await Promise.all([TurnEngine.recognizer(s).catch(()=>false),pcm,
        listen ? examples(s).catch(()=>null) : null,context.resume()]);
      if (s !== active) return;
      clearTimeout(s.limit);
      Object.assign(s,{ hasWords:ready, samples, takes });
      if (listen) return await live(s);
      if (!samples || samples.length < rate/2) throw Error('Too short');
      display('waiting','Analyzing locally','Finding speech and quiet stretches…');
      label(get('mode-label'), ready ? 'Local English' : 'Levels only');
      label(get('words'), 'Audio stays in this tab for replay. Clear it when finished.');
      const summary = await TurnEngine.scan(s,samples,(r,total)=>{
        label(get('clock'),time(r.at)+' / '+time(total*1000));
        label(get('reason'),r.pauses+' pauses found · '+Math.round(100*r.at/1000/total)+'%');
        label(get('total'),r.confirmed+' ends marked');
        draw([],total*1000,r.events,r.at,r.at);
      });
      if (active === s) results(s,summary);
    } catch (error) {
      if (!s || s === active) stop(error.name === 'NotAllowedError' ? 'Mic access declined. Try a recording instead.' :
        type === 'podcast' ? 'Podcast unavailable. Retry or open an authorized local file.' :
        type === 'mic' ? 'Microphone unavailable. Check access or try a recording.' : 'Could not read this audio. Try WAV or MP3.');
    }
  }
  choose.onclick = () => file.click();
  file.onchange = () => { const input = file.files[0]; file.value = ''; if (input) start('file',input); };
  mic.onclick = () => start('mic');
  get('hesitation').onclick = () => start('hesitation');
  get('podcast').onclick = () => start('podcast');
  stopButton.onclick = () => stop();
  get('review-stop').onclick = () => { if (active?.summary) endReplay(active); };
  get('full').onclick = () => {
    const s = active;
    if (!s?.summary) return;
    if (s.pausedAt >= s.review.duration) s.pausedAt = 0;
    if (!s.reviewing) return review(s,null,s.pausedAt || 0);
    s.pausedAt = s.context.currentTime - s.reviewZero;
    haltOutput(s);
    label(get('full'),'Resume');
    display('idle','Paused','Resume to continue from this point.');
  };
  confirm.onclick = () => {
    const s = active;
    if (s?.detector?.manual()) {
      const now = s.detector.snapshot();
      lock(s,now); render(s,now);
    }
  };
  play.onclick = () => {
    const s = active, now = s?.detector?.snapshot();
    if (!now?.ready || !s.version || !s.takes || s.taken || s.pending || document.hidden) return;
    s.pending = now.at + 240;
    if (s.finished) s.playTimer = setTimeout(()=>playTake(s),240);
    render(s,now);
  };
  draw();
  return {stop};
})();
