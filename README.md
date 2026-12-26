# Voice coach

[Play the lesson](https://mikotokuroko.github.io/voice-coach-demo/) · [Formulas](https://mikotokuroko.github.io/voice-coach-demo/#scores) · [Watch the video](https://mikotokuroko.github.io/voice-coach-demo/#video) · [Conversation Test](https://mikotokuroko.github.io/voice-coach-demo/#conversation) · [Driving feedback](https://mikotokuroko.github.io/voice-coach-demo/#dashboard) · [Emotions](https://mikotokuroko.github.io/voice-coach-demo/#emotions) · [Confusion simulation](https://mikotokuroko.github.io/voice-coach-demo/#confusion) · [Angry comparison](https://mikotokuroko.github.io/voice-coach-demo/#angry)

## Watch the walkthrough

[How the coach chooses B](https://mikotokuroko.github.io/voice-coach-demo/#video) follows the equations through one synthetic replay. The **6:00** ManimGL film has English captions and ten chapters. Jump to **2:57** to see the window cross 50% or **4:36** to hear both versions.

The [MP4](video/the-next-sentence.mp4), [captions](video/english.vtt) and poster are hosted with the demo. The video starts only when you press play or choose a chapter. Switching tabs stops playback and keeps your place in memory. The film uses synthetic narration and the demo’s example recordings.

## Listen for a live turn

Open [Conversation Test](https://mikotokuroko.github.io/voice-coach-demo/#conversation) and choose **Start microphone**. Speak in English, pause midway for three seconds, then continue. Use **3-second hesitation** to run the same detector on an original synthetic question with an extended pause. The app shows the words, quiet time, return of speech and basis for any marked end. **Stop**, Escape, hiding the page or switching modes clears the session.

- **Speech and quiet.** Every 20 ms the app compares filtered audio energy with an adaptive noise floor. It looks for three active frames to label speech and starts showing a pause after 280 ms. A single active frame immediately blocks coach playback.
- **Possible end.** Starting at 280 ms of quiet, the app can propose a boundary from an English question, explicit closing or plausible finished clause. The proposal alone never enables playback. Silence, punctuation, a single partial result or an unfinished lead-in cannot authorize a reply. A return of speech cancels the proposal.
- **Supported end.** A strong question or closing that stays unchanged across 300 ms of recent recognition results can qualify early if the final voiced pitch moves by 2–8 semitones. The earliest decision is 400 ms for a closing or question tag and 600 ms for a direct question. An early mark can be withdrawn if the transcript changes. Without the pitch cue, stable words need a high-confidence local final result and at least 1.1 s of quiet. Weaker finalized cues require at least 380 ms of stability plus 3.6 s of quiet for questions or closings, or 4.5 s for statements. This heuristic can still miss quick replies or mistake a complete-sounding fragment for an ending. **Mark end** records a listener’s judgment during quiet. If recognition is unavailable, manual marking is the only way to release a line.
- **Coach.** Set **Simulate cue** before starting. The existing three-second score window sees sustained synthetic negative or neutral readings, independently of speech. At a marked end the current majority selects the lesson’s complete third line in B or A. Press Play to request that line. Another 240 ms of quiet is required, and detected activity cancels or stops playback. Use headphones to reduce feedback. The live test uses no camera. The lesson’s cue queue and its 200 ms gaps between recordings are separate.

**Open audio file** processes up to eight minutes of permitted audio locally. **6-minute podcast** requests 00:00–06:00 of Dave Morriss and MrX’s [Hacker Public Radio 2905](https://hackerpublicradio.org/eps/hpr2905/index.html) from the [Internet Archive source recording](https://archive.org/details/hpr2905) under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The publisher describes noise reduction and amplification. No interview media is included in this repository. These recordings are for timing review. Play the sample or select a marker for surrounding speech. The recording runs through the same rules in audio time. One 100 ms chunk is processed at a time, with its decision made before the next chunk enters the recognizer. This omits live device and worker delays. Review flags for possible handoffs use later words only after the scan ends and can never authorize an earlier reply. Energy can confuse background noise with speech. The app cannot identify speakers, infer intent or reliably separate overlaps.

## Compare pauses

Choose **Podcast & coach comparison** within Conversation Test to open the official YouTube player for [The On Being Project’s studio interview, 03:39–03:51](https://www.youtube.com/watch?v=qAMnq4vdDvE&t=219s). A premarked 500 ms break near 03:47 separates a question from the reply. Only this comparison loads YouTube’s player API and privacy-enhanced embed. If unavailable, an [original AI-voiced exchange](audio/speaker-change.wav) made with Sound illustrates the same gap at 2.80–3.30 s. The interview stays on YouTube.

The two buttons play the lesson’s Neutral and Crossing examples at default settings. The three quiet periods in earlier playback measured 300 / 350 / 390 ms and 300 / 350 / 410 ms respectively, including the 200 ms scheduled between takes. We marked contiguous 10 ms frames below −45 dBFS. Video alignment is approximate. This comparison illustrates timing only. The coach uses simulated scores and known sentence boundaries. It does not analyze the interview or use a camera or microphone here.

## Hear the decision

1. Open **Demo** and press **Play**. The default **Crossing** example uses synthetic readings and needs no camera.
2. At 3.0 s exactly half the window is Negative. At 3.5 s the share reaches about 67%. Sentence 2 finishes in A. The cue queues B for sentence 3, which locks at 4.644 s and starts at 4.844 s. The sequence is **A → A → B → A**.
3. Choose **View feedback** after playback. Select a sentence to see when it locked, which instruction played and why. Try **Neutral** for four A versions or **Too late** for a cue after the final lock.

## Compare instructions

Each [pair](delivery.js) asks for the same action in a fictional replay. A gives a direct instruction and B asks a question. Both are complete, pre-authored recordings. The choice is automatic. In **Compare instructions**, select a sentence and press A or B to listen without affecting the lesson. Sentence 1 always starts in A, so its B version is available only for preview.

| Sentence | A · Default | B · On an eligible cue |
| --- | --- | --- |
| 1 | Compare the two mirrors in the paused scene. | In this paused scene, how do the two mirror views compare? |
| 2 | Identify which one shows the blue van. | Which of the two mirrors shows the blue van? |
| 3 | Find the blind spot in this replay. | In the replay, where is the driver’s blind spot? |
| 4 | Explain why the mirror misses the cyclist. | Why can’t the driver see the cyclist in the mirror? |

The optional voice controls apply only to B. They start neutral so you can hear the alternative instruction on its own. These are exploratory controls. No experimental treatment or benefit has been established.

| Control | Range | Default |
| --- | --- | --- |
| Pitch | 0 to +6 semitones, step 1 | 0 |
| Speed | 0.80× to 1.20×, step 0.05× | 1.00× |
| Volume | −6 to +6 dB, step 1 dB | 0 dB |

To isolate one voice control, preview B, adjust that control and preview B again. Settings lock during setup, playback and pause. Stop with the square to edit them. **Reset voice** preserves the window length and automatic A/B selection.

## Driving feedback dashboard

**Lane changes** shows six fictional manoeuvres. Mirror checks occur on 5 of 6, signals on 6 of 6 and shoulder checks on 4 of 6. The example feedback highlights missed shoulder checks on lane changes 2 and 5. These values stay fixed across runs. There is no connection to a vehicle, simulator or participant record.

**Instruction timeline** shows decisions calculated from synthetic readings. The initial **Illustrated example** uses the default Crossing pattern. After a synthetic lesson finishes, **Last synthetic playback** shows the choices and timing from that run. **Synthetic timeline review** identifies a run reconstructed by seeking. The triangle marks cue receipt, which can be a few milliseconds after the scoring window ends. Select any segment to compare both scripts and see the reason for the selection. The gaps represent 200 ms of silence.

The dashboard keeps only the last completed synthetic run in this tab’s memory. Reloading restores the illustrated example. Camera use and single-sentence previews never populate the dashboard. The driving example cannot show whether an instruction improved performance.

## How a cue is calculated

[Open **Formulas**](https://mikotokuroko.github.io/voice-coach-demo/#scores). Each valid interval gets a binary label. A cue requires **more than half of a full window’s duration** to be labelled Negative.

This prototype uses DeepFace facial-expression scores as a proxy. The thresholds are experimental. They have no scientific validation, and there is no established conversion to iMotions AFFDEX. These scores cannot establish feelings, confusion or driving outcomes.

### 1. Normalize the seven scores

Each model score $r_k$ must be finite and in $[0,1]$. Accept a sum within 0.005 of 1, then divide each score by that sum.

```math
S = \sum_{k=1}^{7} r_k,\qquad |S-1|\le 0.005,\qquad p_k = \frac{r_k}{S}
```

The letters below name the seven normalized probabilities $p_k$ in [DeepFace order](https://github.com/serengil/deepface/blob/master/deepface/models/demography/DemographyUtils.py). Both rows are synthetic.

| Reading | Angry $a$ | Disgust $d$ | Fear $f$ | Happy $h$ | Sad $s$ | Surprise $u$ | Neutral $n$ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Crossing at 3.0 s | 0.28 | 0.08 | 0.24 | 0.06 | 0.23 | 0.03 | 0.08 |
| Neutral leads | 0.20 | 0.16 | 0.15 | 0.05 | 0.14 | 0.04 | 0.26 |

### 2. Give each valid interval a binary label

$N$ sums four negative probabilities. Valence $V$ subtracts that sum from happy, the only positive term. The margin $M$ compares the strongest individual negative class with the strongest of happy, surprise and neutral.

```math
\begin{aligned}
 N &= a+d+f+s \\
 V &= h-N \\
 M &= \max(a,d,f,s)-\max(h,u,n)
\end{aligned}
```

All three tests are inclusive. Use the unrounded scores. The [scoring code](valence.js) allows for floating-point roundoff at equality.

```math
b_i=\begin{cases}
1 & \text{if } N\ge 0.65 \ \land\ V\le -0.50 \ \land\ M\ge 0.05 \\
0 & \text{otherwise}
\end{cases}
```

| Reading | Negative sum $N$ | Valence $V$ | Class margin $M$ | Label $b_i$ |
| --- | ---: | ---: | ---: | --- |
| Crossing at 3.0 s | 0.83 | 0.06 − 0.83 = −0.77 | 0.28 − 0.08 = 0.20 | 1 · Negative |
| Neutral leads | 0.65 | 0.05 − 0.65 = −0.60 | 0.20 − 0.26 = −0.06 | 0 · Other |

Every second labelled Negative contributes one full second, regardless of how far the scores exceed the thresholds. The second reading passes the sum and valence tests. Its margin fails because neutral exceeds every negative class.

### 3. Weight by time in the rolling window

At capture time $t$, look back $W$ seconds (1–5 in 0.1 s steps, default 3). The **earlier** of two consecutive valid readings labels the interval between them. Let $\Delta t_i$ be its duration inside $[t-W,t)$. A longer interval contributes more. No time is added after the latest capture.

Compute the Negative share $R(t)$ only with full coverage. Exactly 50% never qualifies.

```math
\sum_i \Delta t_i=W,\qquad R(t)=\frac{\sum_i b_i\,\Delta t_i}{W},\qquad R(t)>0.50
```

In **Crossing**, each interval lasts 0.5 s. The 3.0 s reading labels the interval ending at 3.5 s. The new Other reading at 3.5 s starts the next interval.

| At | Window (s) | Labels in time order | Negative time / window | Decision |
| --- | --- | --- | --- | --- |
| 3.0 s | [0, 3.0) | 0 0 1 1 0 1 | 1.5 / 3 = 50% | No cue |
| 3.5 s | [0.5, 3.5) | 0 1 1 0 1 1 | 2 / 3 ≈ 67% | Queue B for sentence 3 |

Select **3.0 s** in the demo and press **→** on the timeline to check **3.5 s**. Open **Formulas** and choose **Inspect demo timeline** to check the paused example. **Neutral leads** changes only the 3.0 s reading in the worked example. It produces a final 0, a 50% tie at 3.5 s and version A for sentence 3. Return to **Demo** to resume from the same point. The timing comparison allows 0.000001 ms for roundoff.

**Gaps and resets.** The [camera worker](engine/detect.js) runs the DeepFace ONNX model locally using OpenCV.js and WebAssembly. It scales one complete face to 224 × 224, converts to grayscale and resizes to 48 × 48 without eye alignment. The camera targets three readings per second with one inference in flight. Synthetic patterns other than Crossing use this cadence too.

A missing, multiple, partial or poorly lit face, an invalid reading, a duplicate or reversed timestamp, or a gap or sample age over 750 ms clears the window and cancels any pending cue. Unknown time counts toward neither label. A fresh full window is required. A model error stops analysis.

### 4. Queue the next unlocked sentence

The first qualifying window queues **version B** for the next sentence still unlocked **when the result arrives**. A plays by default. Each later sentence locks 200 ms before it starts. With all A, sentences 2, 3 and 4 lock at 2.159, 4.644 and 6.806 s and start at 2.359, 4.844 and 7.006 s. In Crossing, choosing the longer B recording for sentence 3 moves the fourth lock to 7.694 s and its start to 7.894 s at 1.00×.

A cue survives valid dips and expires 3 s after receipt. If scheduling is over 65 ms late, A plays and the unexpired cue can move to the next open sentence with the same deadline. **No sentence left** ends the cue. It never carries into a replay. After application or expiry, full valid windows must stay at or below 50% for at least 1 s before another majority can trigger.

## Playback and review

The [player](lesson.js) preloads one synthetic recording and schedules complete sentences on the Web Audio clock. It uses no browser speech synthesis or installed voices. Each take is level-matched with an 8 ms fade at the edges. For a speed change, [delivery.js](delivery.js) uses waveform-similarity overlap-add (WSOLA) to keep the original pitch. For an intentional pitch change it stretches the audio before resampling by `2^(semitones/12)`. It restores RMS before applying gain `10^(dB/20)` and limits peaks above 0.90. Pitch shifts are approximate and perceived loudness can vary.

Only a locked B selection moves subsequent starts and locks. At 0.80×, sentence 3 in B lasts 3.563 s and sentence 4 begins at 8.606 s. Seek to 7.1 s to hear the rest of sentence 3. All three gaps stay at 200 ms.

**Pause** or drag to inspect the outlined window. Coral marks Negative, blue marks Other and blank space means no evidence. With the timeline focused, **← / →** step by measurement, **Home / End** jump to either end and **Space** pauses or resumes. Seeking rebuilds the synthetic decisions in time order. Rewinding before a cue removes its marker and restores A. Replay starts a fresh trial.

| Synthetic pattern | Outcome at default settings |
| --- | --- |
| Crossing | Tie at 3.0 s, cue for B on sentence 3 at 3.5 s |
| Mixed | Two negative readings in every three, cue for B on sentence 3 |
| Late signal | Negative from 4 s, cue for B on sentence 4 |
| Too late | Negative from about 6.33 s, no sentence left |
| Sustained | Negative throughout, one cue for B on sentence 3 |
| Brief dip | One negative interval, no cue |
| Neutral | All Other, no cue |

**Start camera** loads the model and all voice options before asking for video permission. Use one well-lit face. Pausing stops analysis while the preview stays on. Review is limited to elapsed time, using only temporary interval labels and cue decisions in this tab. No video or scores are replayed. Returning to live input requires a fresh window. Committed choices stay fixed. The square stops the current lesson. **Stop camera**, Escape, switching demos or leaving the browser tab ends capture.

## Confusion simulation

Both sentences are fixed before playback. Choose **Confusion** to draw one of eight shuffled scenarios. **Next example** draws another. A round uses every scenario once.

- Select the triangle to hear both planned sentences at their original pitch.
- During sentence 1, select **Confusion detected**. The first sentence finishes normally. Only sentence 2 rises by two semitones relative to its own original pitch.
- For a timed demonstration, select **Confusion detected** before playback. This simulates the signal halfway through sentence 1.
- Use the triangle again to hear the original version of the same scenario. The square or Escape stops playback.

There are no added words, extra explanations or speed changes. The signal is simulated. DeepFace has no confusion label.

Each pair uses the same synthetic speaker and the same source recording. Both files have identical length, sentence 1 samples and 200 ms pause. The second sentence uses a [Praat](https://praat.org/manual/Manipulation.html) overlap-add resynthesis with a pitch tier multiplied by `2^(2/12)` and its original RMS level restored. Pitch readouts are the rounded median voiced F0 in each recording. These estimates can differ slightly from the target ratio. Both files load before speech starts. The player switches at the midpoint of the silent gap on the Web Audio clock. A repeated signal or one after sentence 1 has ended cannot change the current trial. A new trial starts at normal pitch. The two-semitone shift is a demonstration setting. Perceived effects require listener testing.

## Other manual examples

Select **Angry** and then **Anger detected** to reveal and hear the reworded response. **Reset** restores the original. This manual comparison varies the words and the delivery. **Intended tone** describes a design choice. Pace is words per minute including pauses. The six other face buttons each play one short reply. Live camera scores never select these responses.

## Privacy and limits

Use the camera only with consent. The Demo camera requests video only. The worker processes frames locally during the listening window. The app does not identify people, store frames, record video or upload images or scores. Camera mode loads its model and all lesson audio before capture so that scores never select network requests. The host receives ordinary requests for site files. Lighting, head position and cropping can affect predictions.

Only **Start microphone** requests microphone access. Use it with consent. Live turns uses the bundled [Vosk English US 0.15 model and browser worker](turn-model/LICENSE.txt) on the device, about 45 MB on first use. Audio and recognized words are never submitted to a speech service or stored persistently by the app. Selected recordings remain in tab memory for replay until cleared. The optional podcast contacts Internet Archive only when selected.

## Assets and local use

The drawings are original synthetic illustrations. The eight Valence instructions use one synthetic speaker in the unedited [Sound recording](audio/valence/instructions.wav). The offsets and durations in [delivery.js](delivery.js) select whole utterances at playback. The separate manual examples use offline [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) speech with the `af_heart` voice through [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) and offline pitch adjustments with [Praat via Parselmouth](https://parselmouth.readthedocs.io/).

The [upstream ONNX file](https://github.com/serengil/deepface_models/releases/download/v1.0/facial_expression_model_weights.onnx) has SHA-256 `2131942f16003c515f6b1fb09827f9eef111048f033bcc477fbb71f0d446f2a9`. The bundled version accepts channels-first input by removing the initial NHWC-to-NCHW transpose. All 16 parameter tensors are unchanged. See the [DeepFace license](engine/DEEPFACE-LICENSE.txt) and [upstream model notes](https://github.com/serengil/deepface_models).

[OpenCV.js 4.11.0](https://www.npmjs.com/package/@techstark/opencv-js/v/4.11.0-release.1) is included under [Apache 2.0](engine/OPENCV-LICENSE.txt). The [cascade XML](engine/frontalface.xml) contains its original copyright and license.

Run `python3 -m http.server 8000 --bind 127.0.0.1` from this folder and open [localhost](http://127.0.0.1:8000/). Camera and microphone access need a modern browser and HTTPS or localhost. Live turns uses AudioWorklet and WebAssembly.

## Reproduce the checks

With Node 20 or later, run `node --test tests/*.test.cjs` from the repository root. This checks the thresholds, missing inputs, deadlines, the A/B schedule for all synthetic patterns across the window and speed ranges, every recorded take, audio levels, pitch preservation and the turn decision rules. The turn unit tests use deterministic audio levels and recognizer messages. Try the hesitation and podcast in the browser to exercise actual recognition.

With the local server running, install Playwright in a test environment (`npm install --no-save --package-lock=false playwright`, then `npx playwright install chromium`). Run `node tests/browser.cjs` locally or `node tests/browser.cjs --live` against the published site. Use `--webkit` for an installed Playwright WebKit browser. The browser must support Web Audio. With H.264/AAC support, the test also checks video playback, chapter jumps and the caption track. The test compares both previews with the scheduled audio, pauses and seeks within a slowed B sentence, checks the following 200 ms gap, verifies the dashboard against the playback decisions and exercises the manual examples. A canvas streaming the bundled synthetic illustration exercises the real camera worker without a physical camera.
