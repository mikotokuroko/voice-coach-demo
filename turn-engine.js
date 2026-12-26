'use strict';

// Worker requests are ordered. Send exact audio offsets alongside recognition
// results so delayed words cannot release a coach line for an older pause.
const TurnEngine = (() => {
  const { rate, frameMs } = Turns;
  const block = rate * frameMs / 1000;
  function recognizer(session) {
    return new Promise(resolve => {
      const worker = session.worker = new Worker('turn-model/recognizer.js?v=1');
      const timer = session.timer = setTimeout(unavailable, 90000);
      function unavailable() {
        clearTimeout(timer);
        worker.terminate();
        session.worker = null;
        session.speechFailed?.();
        resolve(false);
      }
      worker.onerror = unavailable;
      worker.onmessage = ({data}) => {
        if (session.closed || !data) return;
        if (data.event === 'error') return unavailable();
        if (data.event === 'load') {
          clearTimeout(timer);
          if (!data.result) return unavailable();
          worker.postMessage({action:'create', recognizerId:'en', sampleRate:rate});
          worker.postMessage({action:'set', key:'words', value:true, recognizerId:'en'});
          resolve(true);
        } else if (data.result) session.onWords?.(data.result);
      };
      worker.postMessage({action:'load', modelUrl:'english-us-0.15.tar.gz'});
    });
  }

  function submit(session, samples) {
    if (!session.worker) return;
    const data = samples.map(x => x * 32768);
    session.worker.postMessage({ action:'audioChunk', data, sampleRate:rate, recognizerId:'en' }, [data.buffer]);
  }

  async function decode(input, maxSeconds) {
    const context = new OfflineAudioContext(1, 1, rate);
    const clip = await context.decodeAudioData(input);
    const length = Math.min(clip.length, maxSeconds * rate);
    const audio = new Float32Array(length);
    for (let c = 0; c < clip.numberOfChannels; c++) {
      const samples = clip.getChannelData(c);
      for (let i = 0; i < length; i++) audio[i] += samples[i] / clip.numberOfChannels;
    }
    return audio;
  }

  async function podcast(session) {
    const bytes = await new Promise((resolve,reject) => {
      const source = session.source = new Worker('podcast-source.js?v=1');
      const fail = () => reject(Error('Podcast unavailable. Try your own file or open the source.'));
      source.onerror = fail;
      source.onmessage = ({data}) => data ? resolve(data) : fail();
      source.postMessage('load');
    });
    const pcm = await decode(bytes, 360);
    if (pcm.length !== 360 * rate) throw Error('Incomplete podcast. Try again or use a local file.');
    return pcm;
  }

  // Feed 100 ms in order. No future words participate in prospective decisions.
  // A second retrospective annotation may identify a likely handoff after a reply.
  async function scan(session, pcm, progress) {
    const detector = session.detector = Turns.create();
    const step = block * 5, words = [];
    const total = Math.floor(pcm.length / block) * block;
    let i = 0;
    return new Promise((resolve,reject) => {
      session.speechFailed = () => reject(Error('Recognition stopped. Try again.'));
      const read = () => {
        const from = i;
        i = Math.min(i + step, total);
        for (let j = from; j < i; j += block) detector.frame(pcm.subarray(j, j + block));
        if (session.worker) submit(session, pcm.subarray(from, i));
      };
      const next = result => {
        if (session.closed) return;
        if (result?.result) words.push(...result.result);
        if (result) detector.recognize(result, i * 1000 / rate);
        if (i % (rate * 2) === 0 || i === total) progress(detector.snapshot(), total / rate);
        if (i < total) return;
        const finish = final => {
          if (final?.result) words.push(...final.result);
          const summary = detector.snapshot();
          resolve({ ...summary, words: '', events: annotate(summary.events, words) });
        };
        if (session.worker) {
          // Flush trailing words for review, without appending fake silence.
          session.onWords = finish;
          session.worker.postMessage({action:'retrieveFinalResult',recognizerId:'en'});
        } else finish();
      };
      if (!session.worker) {
        const chunk = () => {
          if (session.closed) return;
          for (let j = 0; j < 60 && i < total; j++) { read(); next(null); }
          if (i < total) session.timer = setTimeout(chunk, 0);
        };
        return chunk();
      }
      // One chunk in flight. The recognizer never sees later samples
      // until this chunk's acoustic and language decisions are complete.
      session.onWords = result => {
        next(result);
        if (!session.closed && i < total) read();
      };
      read();
    });
  }

  function annotate(events, words) {
    const reviewed = events.map(event => {
      if (!event.until || event.type === 'end') return event;
      const cut = (event.at + event.until) / 2000;
      const i = words.findIndex(w => w.start >= cut);
      if (i < 1 || words[i].start > event.until/1000 + .36 ||
          words[i-1].end < event.at/1000 - .36 || words[i].conf < .65 ||
          words[i - 1].conf < .6) return event;
      const recent = words.slice(Math.max(0,i - 12),i);
      const split = recent.findLastIndex((w,j) => j && w.start - recent[j-1].end > .32);
      const left = recent.slice(Math.max(0,split)).map(w=>w.word).join(' ');
      const right = words.slice(i,i+5).map(w=>w.word).join(' ');
      if (Turns.exchange(left, right)) return { ...event, review: true };
      return event;
    });
    // Fast responses can start before the acoustic pause threshold. Word
    // timings yield review points, never extra quiet or live authorizations.
    for (let i = 2; i < words.length - 1; i++) {
      const time = Math.round(1000 * words[i].start);
      if (words[i].conf < .76 || words[i-1].conf < .76 ||
          words[i].start - words[i-1].end < .06 ||
          reviewed.some(e=>e.review && Math.abs(e.at-time) < 750)) continue;
      const left = words.slice(Math.max(0,i-9),i).map(w=>w.word).join(' ');
      const right = words.slice(i,i+5).map(w=>w.word).join(' ');
      if (!Turns.exchange(left, right)) continue;
      const adjacent = reviewed.find(e=>Math.abs(e.at-time)<280 && e.type === 'resumed');
      if (adjacent) adjacent.review = true;
      else reviewed.push({at:time,until:time,type:'words',review:true,basis:'Possible reply from word timing only'});
    }
    return reviewed;
  }
  return { recognizer, submit, decode, podcast, scan };
})();
