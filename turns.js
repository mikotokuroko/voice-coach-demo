'use strict';

// Audio time in ms. A Vosk segment boundary, a quiet stretch and a finished
// turn are different events. Only a supported ending can unlock a coach line.
const Turns = (() => {
  const frameMs = 20, rate = 16000, pauseMs = 280, candidateMs = 650;
  const wordsOf = phrase => phrase.toLowerCase().replace(/[^a-z' ]/g, ' ').trim().split(/\s+/).filter(Boolean);
  const dangling = /^(a|about|after|although|am|an|and|are|as|at|be|because|been|before|being|between|but|by|can|could|did|do|does|doing|don't|er|erm|for|from|going|had|has|have|he|her|here's|his|how|i|i'm|if|in|into|is|it’s|it's|just|like|may|might|my|of|on|or|our|really|said|say|she|should|so|some|such|than|that|the|their|then|they|think|this|to|uh|um|was|we|were|what|when|where|which|while|who|why|will|with|would|you|your)$/;
  const subject = /^(i|i'm|i've|he|she|we|it|they|you|we're|it's|that's|there|this|that|my|the|our|his|her)$/;
  const verb = /^(am|are|is|was|were|have|had|has|can|could|will|would|did|do|does|should|want|see|saw|think|believe|like|need|know|got|found|went|feel|makes?|looks?|seems?|sounds?|works?|means?|[a-z]{3,}ed)$/;
  const startsQuestion = /^(who|what|how|when|where|which|why|is|was|are|were|do|did|does|can|could|would|will|have|has|should)$/;
  const reply = /^(yeah|yes|no|nope|well|okay|ok|sure|right|actually|absolutely|exactly|definitely|i|we|it|it's|that's|there)$/;

  // A deliberately narrow English heuristic. The recognizer supplies words,
  // never permission to infer a speaker's emotion or intention.
  function completion(phrase, confidence = 1) {
    const w = wordsOf(phrase), s = w.join(' ');
    if (!w.length || confidence < .68) return null;
    if (/(^| )(that's all|that is all|i am finished|i'm finished|i'm done|over to you|your turn|end of turn|i have finished)$/.test(s))
      return { basis: 'Explicit closing words', wait: 3600 };
    if (dangling.test(w.at(-1)) || /\b(let me think|give me a second|hold on|hang on|one moment|in the middle|i mean|you know|kind of|sort of)$/.test(s)) return null;
    const start = w.findIndex(x => !/^(so|well|yes|yeah|okay|right|um|uh|and|but)$/.test(x));
    let core = w.slice(Math.max(0, start));
    // A lead-in such as “When you look …” is incomplete on its own. A
    // following interrogative with its own auxiliary starts a new clause.
    const question = core.findLastIndex((x,i) =>
      /^(what|when|where|who|which|how|why)$/.test(x) && verb.test(core[i+1]) && subject.test(core[i+2]));
    if (question > 0 && /^(when|if|so|well|after|before)$/.test(core[0])) core = core.slice(question);
    const subordinate = /^(when|where|while|how|why|what)$/.test(core[0]) && subject.test(core[1]);
    if (!subordinate && core.length >= 4 && startsQuestion.test(core[0]) &&
        core.slice(0, 4).some(x => verb.test(x) || /^(what's|where's)$/.test(x)) &&
        core.slice(1).some(x => subject.test(x) || x === 'there'))
      return { basis: 'Question with a subject and verb', wait: 3600 };
    if (subordinate || core.length < 3 || /^(if|although|because|while|before|after|when|unless)$/.test(core[0])) return null;
    const who = core.findIndex(x => subject.test(x));
    const action = core.findIndex((x,i) => i > who && (verb.test(x) || /^(i'm|it's|that's|we're)$/.test(core[who])));
    if (who >= 0 && who < 4 && action >= 1 && action < core.length - 1 && confidence >= .78)
      return { basis: 'Possible complete clause', wait: 4500 };
    return null;
  }

  // Return a review annotation only. A plausible response heard later never
  // reopens an earlier opportunity to speak. There is no speaker identification.
  function exchange(left, right) {
    const l = wordsOf(left), r = wordsOf(right);
    if (!l.length || !r.length || l.at(-1) === r[0]) return false;
    const prefix = /^(well|so|and|but)$/.test(r[0]) ? 1 : 0;
    const next = r[prefix];
    const tail = l.slice(-9).join(' ');
    const tag = /\b(isn't|didn't|wasn't|don't|wouldn't|aren't|doesn't) (it|you|they|we|he|she)$/.test(tail);
    const followUp = startsQuestion.test(next) && r.slice(prefix+1,prefix+4).some(w=>verb.test(w));
    const asked = /\b(what|where|why|when|how|who|which)( [a-z']+){0,2} (did|do|are|have|can|will|would|were|is|was) (you|we|he|she|it|they)\b/.test(tail);
    if (tag && (followUp || reply.test(next))) return true;
    if (!reply.test(next)) return false;
    const firstPerson = /^(i|we)$/.test(next) && verb.test(r[prefix+1]);
    if (asked && firstPerson) return true;
    const cue = completion(left);
    return !!cue && (cue.basis.startsWith('Question') || cue.basis.startsWith('Explicit') ||
      /^(yes|yeah|no|right|exactly|okay|sure|absolutely)$/.test(next));
  }

  function create() {
    let at = 0, last = 0, voice = false, onset = 0, hold = 0, floor = -60;
    const levels = [];
    let state = 'waiting', basis = '', words = '', evidence, resumeUntil = 0;
    let current = null, previous = 0, high = 0;
    let confirmed = 0, resumed = 0, pauses = 0, confirmedAt = 0;
    const events = [];
    const transition = (next, why) => { state = next; basis = why; };
    const remember = ev => {
      events.push(ev);
      if (events.length > 600) events.shift();
    };
    const invalidate = () => { evidence = null; confirmedAt = 0; };
    function confirm(reason) {
      if (!current || voice || at - last < candidateMs || onset || state === 'end') return false;
      confirmedAt = at;
      confirmed++;
      Object.assign(current, { type: 'end', basis: reason, decided: at });
      transition('end', reason);
      return true;
    }
    function assess() {
      if (!current || state === 'end' || onset) return;
      const quiet = at - last;
      if (quiet < candidateMs) return;
      if (!evidence) {
        transition(words ? 'uncertain' : 'candidate', words ? 'Words inconclusive · keep listening' : 'Quiet alone is insufficient');
        return;
      }
      if (quiet >= evidence.wait && at - evidence.received >= 380) confirm(evidence.basis);
      else transition('candidate', evidence.basis + ' · waiting for more speech');
    }

    function speech() {
      if (current) {
        current.until = at - onset * frameMs;
        if (current.type !== 'end') {
          current.type = 'resumed';
          current.basis = 'Speech returned · no end committed';
          resumed++;
          resumeUntil = at + 700;
        } else {
          resumeUntil = 0;
          words = '';
        }
        current = null;
      }
      last = at;
      invalidate();
      transition(at < resumeUntil ? 'resumed' : 'speaking', at < resumeUntil ? 'Pause canceled' : 'Listening for a break');
    }

    // High-pass, adaptive energy threshold and short onset debounce. Speech-like
    // energy is an estimate. A missing frame must never count as extra quiet.
    function frame(samples) {
      let sum = 0;
      for (const v of samples) {
        high = v - previous + .965 * high;
        previous = v;
        sum += high * high;
      }
      const db = 10 * Math.log10(sum / samples.length + 1e-12);
      levels.push(db);
      if (levels.length > 125) levels.shift();
      if (at % 200 === 0 && levels.length >= 20) {
        const sorted = [...levels].sort((a,b) => a-b);
        floor = sorted[Math.floor(levels.length * .1)];
      }
      const threshold = Math.max(-49, Math.min(-30, floor + 8));
      const hot = db >= threshold - (voice ? 2 : 0);
      at += frameMs;
      onset = hot ? Math.min(onset + 1, 3) : 0;
      if (hot && (voice || onset === 3)) {
        hold = 2;
        voice = true;
        speech();
      } else if (voice && --hold <= 0) voice = false;
      if (last && !voice && !hot && at - last >= pauseMs) {
        if (!current) {
          current = { at: last, type: 'pause', basis: 'Pause still open' };
          remember(current);
          pauses++;
          transition('pause', 'The speaker may be thinking');
        }
        assess();
      }
      return { hot, db, at };
    }

    function recognize(result, through) {
      if (!result || through > at || !last) return;
      const final = Array.isArray(result.result) && !!result.text;
      const phrase = final ? result.text : result.partial;
      if (!phrase) return;
      if (final) {
        const tokens = result.result;
        // Reject a delayed result for an earlier fragment after speech resumed.
        const endsAt = tokens.at(-1)?.end * 1000;
        const confidence = tokens.reduce((total, t) => total + (t.conf || 0), 0) / tokens.length;
        if (!Number.isFinite(endsAt) || endsAt < last - 420 || through < last) return;
        words = phrase;
        const clue = completion(words, confidence);
        evidence = clue && tokens.at(-1).conf >= .58 ? { ...clue, received: at } : null;
      } else {
        if (through < last - 600) return;
        if (phrase !== words && state !== 'end') evidence = null;
        words = phrase;
      }
      assess();
    }
    function snapshot() {
      const quiet = last && !voice ? at - last : 0;
      return { at, quiet, state, basis, words, voice:voice || !!onset, last, confirmedAt,
        ready:state === 'end' && !voice && !onset && quiet >= candidateMs,
        confirmed, resumed, pauses, current, events };
    }
    return { frame, recognize, snapshot, manual: () => confirm('Marked by listener'),
      lost: () => { if (state !== 'end') { invalidate(); words = ''; } } };
  }
  return { rate, frameMs, pauseMs, candidateMs, create, completion, exchange };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Turns;
