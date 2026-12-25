'use strict';

// Start the static server first. See README for Playwright setup.
// Probe only the player's synthetic audio buffers. Never use a physical device.
const assert = require('node:assert/strict');
const { chromium, firefox, webkit } = require('playwright');
const engine = process.argv.includes('--firefox') ? firefox : process.argv.includes('--webkit') ? webkit : chromium;
const live = process.argv.includes('--live');
const url = live ? 'https://mikotokuroko.github.io/voice-coach-demo/' : 'http://127.0.0.1:8000/';
const near = (a,b,tol = .0001) => assert.ok(Math.abs(a-b) < tol, a + ' vs ' + b);

async function run() {
  const browser = await engine.launch({
    executablePath: engine === chromium ? process.env.CHROMIUM_BIN : engine === webkit ? process.env.WEBKIT_BIN : undefined,
    proxy: live && process.env.TEST_PROXY ? { server: process.env.TEST_PROXY } : undefined
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [], requests = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => requests.push(r.url()));
    await page.addInitScript(() => {
      window.notes = [];
      const proto = AudioBufferSourceNode.prototype, start = proto.start, stop = proto.stop;
      proto.start = function(when, offset, duration) {
        const rate = this.buffer.sampleRate;
        const x = this.buffer.getChannelData(0).subarray(Math.round(offset * rate),
          Math.round((offset + duration) * rate));
        let square = 0, peak = 0, check = 0;
        for (let i = 0; i < x.length; i++) {
          square += x[i] ** 2;
          peak = Math.max(peak, Math.abs(x[i]));
          check += x[i] * (i % 337);
        }
        this.entry = { when, offset, duration, peak, check, rms: Math.sqrt(square / x.length),
          rate: this.playbackRate.value };
        notes.push(this.entry);
        return start.apply(this, arguments);
      };
      proto.stop = function(when) {
        if (this.entry && when != null) this.entry.cancelAt = when;
        return stop.apply(this, arguments);
      };
      window.cameraCalls = 0;
      window.mockCamera = async options => {
        if (!window.fake || options.audio !== false) throw new Error('Expected a video-only test');
        window.cameraCalls++;
        window.stream = fake.captureStream(15);
        window.refresh = setInterval(() => fake.getContext('2d').fillRect(0,0,2,2), 50);
        return stream;
      };
    });
    await page.goto(url, { waitUntil: 'load', timeout: 90000 });
    console.log(url, engine.name(), browser.version());
    const id = key => page.locator('#' + key);
    const click = key => id(key).click();
    const key = value => id('seek-time').press(value);
    const data = name => id('valence').getAttribute('data-' + name);
    const phase = name => page.locator('#valence[data-phase="' + name + '"]').waitFor({ timeout: 60000 });
    const notes = () => page.evaluate(() => window.notes);
    const clear = () => page.evaluate(() => { window.notes = []; });
    const line = i => id('script-lines li:nth-child(' + i + ') .words').textContent();
    const set = async (name, n) => {
      const control = id(name);
      await control.fill(String(n));
      assert.equal(+await control.inputValue(), n);
    };
    const seek = ms => id('seek-time').evaluate((range, ms) => {
      range.value = ms;
      range.dispatchEvent(new Event('input', { bubbles:true }));
    }, ms);
    const jump = () => page.locator('.jump').last().click();
    assert.equal(await id('valence-tab').getAttribute('aria-selected'), 'true');
    assert.equal(+await id('hold-duration').inputValue(), 3);
    assert.equal(await id('pitch-change').inputValue(), '0');
    assert.equal(await id('speed-change').inputValue(), '100');
    assert.equal(await id('volume-change').inputValue(), '0');
    assert.ok(await id('neutral-settings').isDisabled());
    const versions = () => id('script-lines li').evaluateAll(rows => rows.map(row => row.dataset.version).join(''));
    assert.equal(await versions(), 'AAAA');
    assert.equal(await id('sample-sentence').inputValue(), '3');
    assert.equal(await id('preview-a').textContent(), 'Find the blind spot in this replay.');
    assert.equal(await id('preview-b').textContent(), 'In the replay, where is the driver’s blind spot?');
    await click('dashboard-tab');
    assert.equal(new URL(page.url()).hash, '#dashboard');
    assert.match(await id('review-source').textContent(), /Illustrated example.*Crossing/);
    assert.match(await id('choice-heading').textContent(), /Sentence 3 · Version B/);
    const driving = await id('drive-metrics').innerText();
    assert.deepEqual(await id('drive-metrics tbody tr td:last-child').allTextContents(), ['5 / 6', '6 / 6', '4 / 6']);
    assert.equal(await id('drive-metrics .missed').count(), 3);
    await click('back-to-lesson');
    assert.match(await id('window-equation').textContent(), /3\.0 s, 1\.5 s ÷ 3\.0 s = 50%.*3\.5 s, 2 s ÷ 3\.0 s ≈ 67%/);
    await page.locator('.jump').first().click();
    assert.match(await id('window-result').textContent(), /3 of 6.*50%.*No cue/);
    assert.equal(await data('queued'), '');
    await key('ArrowRight');
    assert.match(await id('window-result').textContent(), /4 of 6.*67%/);
    assert.equal(await data('queued'), '3');
    assert.equal(await id('run-time').textContent(), '2.0 / 3.0 s');
    assert.equal(await id('sample-class').textContent(), 'Other');
    assert.equal(await versions(), 'AAAA');
    assert.equal(await line(3), await id('preview-a').textContent());
    assert.match(await id('pair-note').textContent(), /B queued/);
    await page.locator('a.see-formulas').click();
    await page.waitForURL(url + '#scores');
    await id('scores').waitFor({ state: 'visible' });
    assert.equal(await id('scores-url').inputValue(), url + '#scores');
    assert.equal(await data('queued'), '3');
    const blocks = await id('scores .segments').evaluateAll(rows => rows.map(row => row.textContent.trim()));
    assert.deepEqual(blocks, ['001101', '011011']);
    assert.equal(await id('scores-tab').getAttribute('aria-selected'), 'true');
    assert.ok(await id('valence').isHidden());
    const formula = name => id(name + ' .substitution').textContent();
    assert.equal(await formula('check-neg'), '0.28 + 0.08 + 0.24 + 0.23 = 0.83');
    assert.equal(await formula('check-val'), '0.06 − 0.83 = −0.77');
    assert.equal(await formula('check-margin'), '0.28 − 0.08 = 0.20');
    assert.equal(await id('choice-play').textContent(), 'Play 3B');
    assert.ok(await id('cross-fraction').isVisible());
    await click('use-neutral');
    assert.equal(await formula('check-margin'), '0.20 − 0.26 = −0.06');
    assert.equal(await id('scores .failed').count(), 1);
    assert.equal(await id('scores .failed').getAttribute('id'), 'check-margin');
    assert.equal(await id('choice-play').textContent(), 'Play 3A');
    assert.equal(await id('scores .segments').last().textContent(), '011010');
    assert.ok(await id('neutral-fraction').isVisible());
    assert.equal(await data('queued'), '3');
    for (const width of [320, 390, 781, 960, 1280]) {
      await page.setViewportSize({ width, height: 720 });
      assert.ok(await page.evaluate(() => {
        const cells = document.querySelectorAll('#scores .definition, #scores .substitution, #scores .segments');
        return document.documentElement.scrollWidth <= innerWidth &&
          [...cells].every(cell => cell.scrollWidth <= cell.clientWidth + 2);
      }), 'Formula layout at ' + width + ' px');
    }
    await click('use-crossing');
    assert.equal(await id('scores .failed').count(), 0);
    await click('inspect-scores');
    assert.ok(await id('window-equation').isVisible());
    const rows = await id('score-rows tr').allTextContents();
    assert.match(rows[0], /3\.0–3\.5 s28%8%24%6%23%3%8%0\.83−0\.770\.20Negative/);
    assert.match(rows[1], /0\.65−0\.60−0\.06Other/);
    assert.match(await id('window-equation').textContent(), /2 s ÷ 3.0 s ≈ 67%/);
    await click('close-scores');
    assert.equal(await data('phase'), 'paused');
    assert.equal(await data('queued'), '3');
    await key('ArrowLeft');
    assert.equal(await data('queued'), '');
    assert.equal(await id('cue-marks path').count(), 0);
    assert.ok(!requests.some(x => x.includes('.wav')));
    await seek(4700);
    assert.equal(await data('speaking'), '');
    assert.equal(await data('cued'), '3');
    assert.match(await id('guide-pitch').textContent(), /Locked.*Version B/);
    assert.equal(await versions(), 'AABA');
    assert.equal(await line(3), await id('preview-b').textContent());
    await click('stop-lesson');
    await set('hold-duration', 2.4);
    assert.match(await id('window-equation').textContent(), /÷ 2\.4 s/);
    await set('hold-duration', 3);
    console.log('PASS chart, scoring table, equality, crossing and rewind');

    const sample = async (adapted = true) => {
      const button = adapted ? 'sample-selected' : 'sample-original';
      await click(button);
      await phase('sample');
      assert.equal(await data('cued'), '');
      assert.equal(await data('raised'), 'false');
      assert.match(await id('pair-note').textContent(), /Preview only/);
      assert.equal(await page.locator('#script-lines .cued').count(), 0);
      const clip = (await notes()).at(-1);
      const text = await line(await id('sample-sentence').inputValue());
      assert.equal(clip.rate, 1);
      assert.ok(clip.peak > .01 && clip.peak < 1);
      await click(button);
      await phase('ready');
      return { ...clip, text };
    };
    const original = await sample(false);
    const alternative = await sample();
    assert.notEqual(original.text, alternative.text);
    assert.notEqual(original.check, alternative.check);
    assert.ok(alternative.duration > original.duration);
    await set('pitch-change', 2);
    const pitch = await sample();
    near(pitch.duration, alternative.duration);
    near(pitch.rms, alternative.rms, .0001);
    assert.notEqual(pitch.check, alternative.check);
    await click('neutral-settings');
    assert.equal((await sample()).check, alternative.check);
    for (const percent of [80, 120]) {
      await set('speed-change', percent);
      const clip = await sample();
      near(clip.duration, alternative.duration * 100 / percent);
      near(clip.rms, alternative.rms, .0001);
      assert.equal(clip.text, alternative.text);
      assert.equal((await sample(false)).check, original.check);
    }
    await click('neutral-settings');
    for (const gain of [-6,6]) {
      await set('volume-change', gain);
      const clip = await sample();
      near(20 * Math.log10(clip.rms / alternative.rms), gain, .08);
      near(clip.duration, alternative.duration);
    }
    await click('neutral-settings');
    for (const i of [1, 2, 3, 4]) {
      await id('sample-sentence').selectOption(String(i));
      const a = await sample(false), b = await sample();
      assert.equal(await id('preview-a').textContent(), a.text);
      assert.equal(await id('preview-b').textContent(), b.text);
      assert.match(b.text, /\?$/);
      assert.notEqual(a.check, b.check);
      assert.ok(b.duration > a.duration);
      near(20 * Math.log10(b.rms / a.rms), 0, .03);
      assert.equal(await versions(), 'AAAA');
      assert.equal(await data('queued'), '');
    }
    console.log('PASS independent pitch, speed and volume plus eight complete instruction previews');

    await id('sample-sentence').selectOption('3');
    await set('pitch-change', 2);
    await set('volume-change', -3);
    await set('speed-change', 80);
    const selected = await sample();
    await clear();
    await click('play-lesson');
    await page.locator('#valence[data-queued="3"]').waitFor({timeout: 60000});
    assert.equal(await data('speaking'), '2');
    assert.equal(await line(3), original.text);
    for (const k of ['pitch-change','speed-change','volume-change','hold-duration']) {
      assert.ok(await id(k).isDisabled());
    }
    await page.locator('#valence[data-speaking="3"]').waitFor();
    assert.equal(await data('cued'), '3');
    assert.equal(await line(3), selected.text);
    const scheduled = await notes();
    assert.equal(scheduled.length, 6);
    const [one,two,three,four,edited,following] = scheduled;
    assert.equal(one.cancelAt, undefined);
    assert.equal(two.cancelAt, undefined);
    assert.ok(three.cancelAt < three.when && four.cancelAt < four.when);
    near(edited.when, three.when);
    near(edited.when - two.when - two.duration, .2);
    near(edited.duration, alternative.duration / .8);
    near(following.when - edited.when - edited.duration, .2);
    assert.equal(edited.check, selected.check);
    assert.equal(four.check, following.check);
    await click('play-lesson');
    await phase('paused');
    await seek(7100); // beyond sentence 3's original end, inside the slowed take
    assert.equal(await data('speaking'), '3');
    assert.equal(await line(3), selected.text);
    await clear();
    await key('Space');
    await page.locator('#valence[data-speaking="4"]').waitFor();
    const [tail, last] = await notes();
    near(tail.offset, 7.1 - (edited.when - one.when));
    near(tail.duration + tail.offset, edited.duration);
    near(last.when - tail.when - tail.duration, .2);
    assert.equal(last.check, four.check);
    await phase('done');
    near(+await id('seek-time').getAttribute('max') / 1000, following.when - one.when + following.duration);
    await seek(3000);
    assert.equal(await data('cued'), '');
    assert.equal(await line(3), original.text);
    await key('End');
    assert.equal(await data('cued'), '3');
    await key('Space');
    await phase('listening');
    assert.equal(await data('cued'), '');
    await click('stop-lesson');
    console.log('PASS full cue, longer version B, untouched neighbors, 200 ms gaps, late seek and replay');

    for (const [pattern, window, expected] of [['mixed',1,'2'],['late',2.4,'4'],['last',3,''],
      ['neutral',3,''],['brief',3,''],['sustained',5,'4']]) {
      await set('hold-duration', window);
      await id('signals').selectOption(pattern);
      await jump();
      await key('End');
      assert.equal(await data('cued'), expected);
      if (pattern === 'last') assert.equal(await id('cue-target').textContent(), 'No sentence left');
      await click('stop-lesson');
    }
    console.log('PASS early, late, no remaining sentence, neutral and brief traces');

    await id('signals').selectOption('crossing');
    await set('hold-duration', 3);
    await click('neutral-settings');
    const review = async (pattern, letters, description, initial, speed = 100) => {
      await id('signals').selectOption(pattern);
      await set('speed-change', speed);
      await click('play-lesson');
      await phase('done');
      assert.equal(await versions(), letters);
      assert.ok(await id('open-feedback').isVisible());
      await click('open-feedback');
      assert.equal(await id('dashboard-tab').getAttribute('aria-selected'), 'true');
      assert.equal(await id('drive-metrics').innerText(), driving);
      assert.match(await id('review-source').textContent(), /Last synthetic playback/);
      assert.match(await id('review-description').textContent(), description);
      assert.match(await id('choice-heading').textContent(), initial);
      const entries = id('decision-track button');
      assert.equal(await id('decision-track .review-cue').count(), pattern === 'neutral' ? 0 : 1);
      assert.equal(await entries.evaluateAll(btns=>btns.map(btn=>btn.dataset.version).join('')), letters);
      if (pattern === 'crossing') {
        assert.match(await id('review-description').textContent(), /ending at 3\.5 s.*67% Negative.*Cue received at 3\./);
        assert.match(await id('choice-reason').textContent(), /2.0 s of 3.0 s.*67%.*already playing/);
        assert.match(await id('decision-times').textContent(), /4\.644 s locked.*4\.844 s start/);
        assert.equal(await id('review-b p').textContent(), alternative.text);
      }
      for (let i = 0; i < 4; i++) {
        await entries.nth(i).click();
        assert.equal(await id('choice-heading').textContent(), 'Sentence ' + (i+1) + ' · Version ' + letters[i]);
        assert.ok((await id('choice-reason').textContent()).length > 20);
        assert.equal(await id('choice-detail .chosen .version-tag').textContent(), letters[i]);
      }
      await click('back-to-lesson');
      await phase('ready');
    };
    await review('crossing', 'AABA', /B selected for sentence 3/, /Sentence 3 · Version B/);
    await review('neutral', 'AAAA', /No cue/, /Version A/);
    await review('last', 'AAAA', /No sentence left/, /Sentence 4 · Version A/);
    await review('late', 'AAAB', /B selected for sentence 4/, /Sentence 4 · Version B/, 120);
    console.log('PASS post-lesson dashboard, selections, invariant mock metrics and no-next case');

    await id('signals').selectOption('crossing');
    await set('pitch-change', 2);
    await set('volume-change', -3);
    await set('speed-change', 80);
    assert.equal(await page.evaluate(() => cameraCalls), 0);
    await page.evaluate(async () => {
      // Some engines expose mediaDevices only after document initialization.
      // Confirm the synthetic route before the app can request a device.
      Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: window.mockCamera } });
      if (navigator.mediaDevices.getUserMedia !== window.mockCamera) throw new Error('Camera mock failed');
      const img = new Image();
      img.src = 'art/disgust.png';
      await img.decode();
      window.fake = document.createElement('canvas');
      fake.width = 640; fake.height = 480;
      const ctx = fake.getContext('2d');
      ctx.fillStyle = '#bbbbbb';
      ctx.fillRect(0,0,640,480);
      ctx.drawImage(img,152,72,336,336);
    });
    await clear();
    await click('camera');
    await id('live').waitFor({ timeout: 95000 });
    assert.ok(await id('audition').isHidden());
    assert.ok(await id('open-feedback').isHidden());
    const count = requests.length;
    await page.locator('#valence[data-cued="3"]').waitFor({ timeout: 8000 });
    assert.equal((await notes())[4].check, selected.check);
    assert.equal(await line(3), selected.text);
    assert.match(await id('window-result').textContent(), /100%/);
    await click('play-lesson');
    assert.equal(await id('valence-score').textContent(), '—');
    assert.equal(await id('sample-class').textContent(), '');
    assert.equal(requests.length, count);
    await click('dashboard-tab');
    assert.ok(await page.evaluate(() => {
      clearInterval(refresh);
      return cameraCalls === 1 && stream.getTracks().every(t => t.readyState === 'ended');
    }));
    assert.match(await id('review-source').textContent(), /Last synthetic playback.*Late signal/);
    assert.match(await id('choice-heading').textContent(), /Sentence 4 · Version B/);
    await click('emotions-tab');
    console.log('PASS synthetic video through actual detector and ONNX model, no requests during capture, release, no camera data in dashboard');

    await page.locator('[data-key="angry"].pick').click();
    await click('detect');
    await page.locator('#after.audible').waitFor();
    await click('reset-pair');
    assert.ok(await id('after').isHidden());
    await page.locator('[data-key="confusion"].pick').click();
    await click('confusion-cue');
    await page.locator('#pitch-test[data-raised="true"]').waitFor();
    await click('another');
    assert.equal(await id('pitch-test').getAttribute('data-raised'), 'false');
    for (const example of ['neutral','disgust','happy','fear','sad','surprise']) {
      await page.locator('.pick[data-key="' + example + '"]').click();
      await page.waitForFunction(() => document.querySelector('#progress').getAttribute('width') > 0);
      assert.equal(await id('result').getAttribute('data-key'), example);
    }
    await click('valence-tab');
    assert.equal(await data('phase'), 'ready');
    assert.equal(await data('cued'), '');
    assert.equal(await id('speed-change').inputValue(), '80');
    console.log('PASS Angry, Confusion, six manual examples and tab reset');

    // A stream can be active while a hidden video has received no frames.
    // Require real decoded frames on repeated starts, including after a tab switch.
    for (let call = 2; call <= 3; call++) {
      await click('camera');
      await id('live').waitFor({ timeout: 95000 });
      const loaded = requests.length;
      await page.waitForFunction(() => {
        const video = document.getElementById('live');
        return video.readyState >= 2 && video.videoWidth > 0 &&
          document.getElementById('valence').dataset.phase === 'listening';
      }, null, { timeout: 10000 });
      assert.equal(requests.length, loaded);
      if (call === 3) {
        await click('scores-tab');
        assert.ok(await id('scores').isVisible());
        assert.equal(await id('valence-score').textContent(), '—');
        assert.equal(await data('mode'), 'synthetic');
        await click('valence-tab');
      } else await click('camera');
      assert.ok(await page.evaluate(n => {
        clearInterval(refresh);
        return cameraCalls === n && stream.getTracks().every(t => t.readyState === 'ended');
      }, call));
      await phase('ready');
      assert.ok(await id('live').isHidden());
    }
    console.log('PASS repeated camera starts, first frames and stream release');

    // Metadata and captions must wait for a deliberate play action.
    const film = id('walkthrough');
    assert.ok(!requests.some(x => x.includes('/video/')));
    await id('valence-tab').press('End');
    assert.equal(new URL(page.url()).hash, '#video');
    assert.ok(await film.isVisible());
    assert.equal(await film.getAttribute('src'), null);
    assert.equal(await page.locator('.chapters button').count(), 10);
    assert.ok(!requests.some(x => /\.(mp4|vtt)(?:\?|$)/.test(x)));
    if (await film.evaluate(v => v.canPlayType('video/mp4; codecs="avc1.640028, mp4a.40.2"'))) {
      await page.locator('[data-seconds="177"]').click();
      await page.waitForFunction(() => {
        const v = document.getElementById('walkthrough');
        return !v.paused && v.readyState >= 2 && v.currentTime > 177.1;
      });
      near(await film.evaluate(v => v.duration), 360, 0.1);
      assert.equal(await page.locator('.chapters [aria-current]').getAttribute('data-seconds'), '177');
      await page.locator('[data-seconds="39"]').click();
      await page.waitForFunction(() => {
        const v = document.getElementById('walkthrough');
        return !v.seeking && v.currentTime > 39.1 && v.currentTime < 77;
      });
      await film.evaluate(v => {
        const track = [...v.textTracks].find(t => t.kind === 'subtitles' || t.kind === 'captions');
        track.mode = 'showing';
      });
      await page.waitForFunction(() => {
        const v = document.getElementById('walkthrough');
        return v.classList.contains('with-captions') &&
          [...v.textTracks].some(track => track.mode === 'showing' && track.cues?.length >= 73);
      });
      console.log('PASS video playback, direct chapter start, backward seek and caption track');
    }
    await page.locator('.film-info a').click();
    await id('scores').waitFor();
    assert.equal(new URL(page.url()).hash, '#scores');
    assert.ok(await film.evaluate(v => v.paused && !v.hasAttribute('src')));
    console.log('PASS on-demand video, keyboard navigation, return to scoring and media release');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
