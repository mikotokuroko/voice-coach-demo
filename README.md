# Voice coach

[Valence](https://mikotokuroko.github.io/voice-coach-demo/) · [Emotions](https://mikotokuroko.github.io/voice-coach-demo/#emotions) · [Confusion simulation](https://mikotokuroko.github.io/voice-coach-demo/#confusion) · [Angry comparison](https://mikotokuroko.github.io/voice-coach-demo/#angry)

**Valence** opens on a synthetic example called **Crossing**. Press **Play** to hear four sentences. The first cue arrives at 3.5 s during sentence 2. Sentence 2 finishes unchanged. Sentence 3 plays two semitones higher with the default settings. **Emotions** keeps the separate manual examples. Switching tabs stops playback and releases the camera.

## Compare one change at a time

Choose **Reset voice**, adjust one control, then use **Original** and **Adapted** to hear the selected sentence. The **Compare** menu is for listening only. In the lesson, the time of the cue determines which sentence changes.

| Control | Range | Neutral | Default |
| --- | --- | --- | --- |
| Pitch | 0 to +6 semitones, step 1 | 0 | +2 |
| Speed | 0.80× to 1.20×, step 0.05× | 1.00× | 1.00× |
| Volume | −6 to +6 dB, step 1 dB | 0 dB | 0 dB |
| Wording | Keep original or Replace words | Keep original | Keep original |

Try **Replace words** on sentence 3 to compare “Find the blind spot in this replay” with “Mark the blind spot in this replay.” Sentence 2 swaps “Identify” for “Decide” and sentence 4 swaps “Explain” for “Tell me.” For the synthetic “two mirrors” / “three mirrors” test, select sentence 1. Its alternative is preview-only because the opening sentence starts before any evidence is available. Use factually accurate instructions in real driving contexts.

Combine settings to test them together. With all four neutral, the cue still appears and the original audio plays. Settings lock during setup, playback and pause. Stop with the square to edit them. **Reset voice** leaves the window length unchanged.

## How a cue is calculated

This is a prototype facial-expression proxy. It does not measure internal feelings or confusion or reproduce iMotions AFFDEX. There is no established conversion between the two scores. No threshold, classification accuracy or driving outcome has been validated in a participant study. The [scoring code](valence.js) and [camera worker](engine/detect.js) use the same validity rules.

### 1. Label each valid reading

OpenCV.js runs the DeepFace expression ONNX model locally in WebAssembly. It detects one complete face, scales the crop to 224 × 224, converts to grayscale and resizes to 48 × 48. The browser crop omits eye alignment. The seven model outputs must be finite, in [0, 1], and sum to 1 ± 0.005. Divide each by that sum, in [DeepFace label order](https://github.com/serengil/deepface/blob/master/deepface/models/demography/DemographyUtils.py).

```text
[angry, disgust, fear, happy, sad, surprise, neutral]
N = angry + disgust + fear + sad
P = happy
V = P − N
lead = max(angry, disgust, fear, sad) − max(happy, surprise, neutral)
```

**Negative** requires all three conditions together, including equality. **V ≤ −0.50**, **N ≥ 0.65** and **lead ≥ 0.05**. Every other valid reading is **Other**. Neutral and surprise have zero weight in V, but either can veto a negative label through the lead test. The rules use unrounded values with a floating-point allowance at equality.

| Synthetic scores in the order above (%) | N | V | Lead | Label |
| --- | ---: | ---: | ---: | --- |
| 28, 8, 24, 6, 23, 3, 8 | 0.83 | 0.06 − 0.83 = −0.77 | 0.28 − 0.08 = 0.20 | Negative |
| 20, 16, 15, 5, 14, 4, 26 | 0.65 | 0.05 − 0.65 = −0.60 | 0.20 − 0.26 = −0.06 | Other, neutral leads |

### 2. Measure time in the rolling window

Set **Window length** to 1–5 s in 0.1 s steps, default 3 s. Each pair of consecutive valid captures closes an interval. The **earlier** reading labels that interval. At capture time `t`, clip each interval to `[t − W, t)`. Sum the lengths labelled Negative, then divide by **W**, the full window duration. Uneven intervals count by elapsed time. There is no extrapolation after the latest capture. A partial window cannot trigger. A full window must be **strictly over 50%** negative, allowing 0.000001 ms for timing roundoff.

Open **How scores work**, select **3.0 s** in the diagram, then press **→** on the timeline to inspect **3.5 s**. In Crossing each cell lasts 0.5 s. N here means Negative and O means Other.

| At | Window | Closed intervals | Negative time | Decision |
| --- | --- | --- | --- | --- |
| 3.0 s | [0, 3.0) | O O N N O N | 1.5 / 3 = 50% | No cue |
| 3.5 s | [0.5, 3.5) | O N N O N N | 2 / 3 ≈ 67% | Queue sentence 3 |

The 3.0 s sample labels the 3.0–3.5 s interval. At 3.5 s the latest reading is already Other. It starts the next interval. The table and timeline show the last **closed** interval.

The camera targets three measurements per second with one inference in flight. All synthetic patterns except Crossing use that cadence. A missing, multiple, partial or poorly lit face, an invalid reading, a duplicate or reversed timestamp, or a gap or sample age over 750 ms clears evidence and cancels a pending cue. Unknown time counts toward neither label. A new full window is required. A model error stops analysis.

### 3. Queue once, then lock the next sentence

The first qualifying window queues the selected settings for the first sentence still open **when the result arrives**. Each choice locks at the start of the preceding 200 ms gap. At normal speed, sentences 2, 3 and 4 lock at 2.159, 4.644 and 6.806 s and begin at 2.359, 4.844 and 7.006 s. A cue at or beyond the last lock shows **No sentence left** and never carries into a replay.

A queued cue survives valid dips and expires 3 s after receipt. A callback more than 65 ms late leaves the scheduled original in place. The unexpired cue may move to the next open sentence with the same deadline. A sustained majority fires once. Following application or expiry, at least 1 s of full valid windows at or below half must precede a new majority.

## Playback and review

The [player](lesson.js) preloads synthetic WAVs and schedules original sentences on the Web Audio clock. It uses no browser speech synthesis or installed voices. Pitch variants use offline [Praat resynthesis](https://praat.org/manual/Manipulation.html) with the pitch tier scaled by `2^(semitones/12)` and RMS level restored. Hz labels are rounded median voiced F0 of the source takes. The [speed control](delivery.js) uses waveform-similarity overlap-add at unity playback rate and restores RMS before applying gain `10^(dB/20)`. A soft limiter above 0.90 protects peaks. Perceived pitch, timbre and loudness can vary.

Only a committed speed change moves later starts and locks. All three gaps remain 200 ms. For example, at 0.80×, sentence 3 grows from 1.962 to 2.452 s and sentence 4 begins at 7.496 s. Seek to 7.1 s to hear the rest of sentence 3.

**Pause** or drag to inspect the outlined window. Coral marks Negative, slate marks Other and blank space means no evidence. With the timeline focused, **← / →** step by measurement, **Home / End** jump to either end and **Space** pauses or resumes. Seeking rebuilds the synthetic decisions in time order. Rewinding before a cue removes its marker and edits. Replay starts a fresh trial.

| Synthetic pattern | Outcome at default settings |
| --- | --- |
| Crossing | Tie at 3.0 s, cue for sentence 3 at 3.5 s |
| Mixed | Two negative readings in every three, cue for sentence 3 |
| Late signal | Negative from 4 s, cue for sentence 4 |
| Too late | Negative from about 6.33 s, no sentence left |
| Sustained | Negative throughout, one cue for sentence 3 |
| Brief dip | One negative interval, no cue |
| Neutral | All Other, no cue |

**Start camera** loads the model and all voice options before asking for video permission. Use one well-lit face. Pausing stops analysis while the preview stays on. Review is limited to elapsed time, using only temporary interval labels and cue decisions in this tab. No video or scores are replayed. Returning to live input requires a fresh window. Committed choices stay fixed. The square stops the current lesson. **Stop camera**, Escape or leaving the tab ends capture.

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

Use the camera only with consent. The app requests video only. The worker processes frames locally during the listening window. The app does not identify people, store frames, record video or upload images or scores. Camera mode loads its model and all lesson audio before capture so that scores never select network requests. The host receives ordinary requests for site files. Lighting, head position and cropping can affect predictions.

## Assets and local use

The drawings are original synthetic illustrations. The original English replies were synthesized offline with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M), using the `af_heart` voice through [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx). The alternative takes reuse synthetic speech from this demo, with a new synthetic “three” from Sound in the opening comparison. Pitch adjustments were rendered offline with [Praat via Parselmouth](https://parselmouth.readthedocs.io/).

The [upstream ONNX file](https://github.com/serengil/deepface_models/releases/download/v1.0/facial_expression_model_weights.onnx) has SHA-256 `2131942f16003c515f6b1fb09827f9eef111048f033bcc477fbb71f0d446f2a9`. The bundled version accepts channels-first input by removing the initial NHWC-to-NCHW transpose. All 16 parameter tensors are unchanged. See the [DeepFace license](engine/DEEPFACE-LICENSE.txt) and [upstream model notes](https://github.com/serengil/deepface_models).

[OpenCV.js 4.11.0](https://www.npmjs.com/package/@techstark/opencv-js/v/4.11.0-release.1) is included under [Apache 2.0](engine/OPENCV-LICENSE.txt). The [cascade XML](engine/frontalface.xml) contains its original copyright and license.

Run `python3 -m http.server 8000 --bind 127.0.0.1` from this folder and open [localhost](http://127.0.0.1:8000/). Camera access needs a modern browser and HTTPS or localhost.

## Reproduce the checks

With Node 20 or later, run `node --test tests/*.test.cjs` from the repository root. This checks the thresholds, missing inputs, deadlines, all synthetic patterns across the window and speed ranges, audio levels and pitch preservation.

With the local server running, install Playwright in a test environment (`npm install --no-save --package-lock=false playwright`, then `npx playwright install chromium`). Run `node tests/browser.cjs` locally or `node tests/browser.cjs --live` against the published site. Use `--webkit` for an installed Playwright WebKit browser. The browser must support Web Audio. The test compares decoded samples, follows the clock through the slowed third sentence and its 200 ms gap, then checks the manual examples. A canvas streaming the bundled synthetic illustration exercises the real camera worker without a physical camera.
