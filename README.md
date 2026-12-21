# Voice coach

[Open the valence preview](https://mikotokuroko.github.io/voice-coach-demo/#valence) · [Confusion simulation](https://mikotokuroko.github.io/voice-coach-demo/#confusion) · [Angry comparison](https://mikotokuroko.github.io/voice-coach-demo/#angry)

## Set the hold duration

Set **Hold duration** from 1.0 to 5.0 seconds in 0.1-second steps. The provisional default is **3.0 seconds**. Drag the slider, tap the track or use the arrow keys. Home and End select the minimum and maximum. Both camera and preview use the same setting. It locks during camera setup and playback. Stop or finish the instruction to adjust it. Changes clear the previous reading and cue. Switching modes preserves the value until you reload the page.

Press the triangle to play **Mirrors and blind spots**. All conditions have exactly the same words, speaker, timing and pauses. The only possible change is a two-semitone increase in the last sentence, “Explain why the mirror misses the cyclist.” Its median voiced pitch rises from 181 to 204 Hz.

| Synthetic preview | Score sequence | Expected last sentence |
| --- | --- | --- |
| Sustained negative | −0.77 with alternating top labels | Raised by two semitones |
| Brief dip | Two negative samples at 3 Hz, back to neutral within 0.67 s | Original pitch |
| Neutral | Zero throughout | Original pitch |

These previews use fixed seven-score vectors and the same gate and playback code as the camera. They require no video or model download. The meter shows the most recent score and the uninterrupted time between qualifying samples, capped at the selected duration. The display freezes at the decision for comparison. A replay starts with no evidence.

**Start camera** preloads the model and both voice options, asks for video permission and plays the lesson when the camera is ready. Use one fully visible, well-lit face. Press the triangle to repeat a trial. The preview stays on until **Stop camera**, **Valence preview**, a manual example, reset, Escape or leaving the tab. The square stops the current instruction only. Dismiss any browser permission prompt still open after cancellation.

## Experimental expression score

The worker runs the DeepFace expression **ONNX model** through OpenCV.js in WebAssembly. The Python package is not running in the browser. OpenCV detects a single complete face, scales its crop to 224 × 224, converts to grayscale and resizes to 48 × 48. The web crop omits eye alignment. The seven outputs follow the [DeepFace label order](https://github.com/serengil/deepface/blob/master/deepface/models/demography/DemographyUtils.py). They are bounded, checked to sum to approximately one, then normalized.

```text
[angry, disgust, fear, happy, sad, surprise, neutral]
N = angry + disgust + fear + sad
V = happy − N
```

V ranges from −1 to +1. Neutral and surprise contribute no signed weight. A sample qualifies only if **all three** checks in [valence.js](valence.js) pass.

- V is at most −0.50.
- N is at least 0.65.
- The largest of the four negative scores leads the largest of happy, neutral and surprise by at least 0.05. Ties and ambiguous leaders default to normal.

There is no single-label trigger. Negative labels can change during the run. These are adjustable engineering choices to reject weak and mixed evidence. The score is an experimental proxy for facial expressions. It does not measure internal feelings or confusion, reproduce iMotions/AFFDEX, or use a verified lab formula. This demo’s −0.50 cutoff and the AFFDEX −50 setting refer to different scores. There is no established conversion between them. No threshold, pitch effect, classification accuracy or driving outcome has been validated in a participant study.

## Timing and fallback

- The target is three **inference samples** per second (about 333 ms apart), with at most one frame in flight. The requested camera stream rate is separate. Timing uses monotonic capture timestamps. A qualifying run must span the selected duration, including a fresh observation at or beyond the threshold. At 3 Hz, choosing 2.4 s can mean waiting until the sample around 2.67 s. Even 15 evenly spaced samples at 3 Hz span only 4.67 seconds.
- Missing, multiple, partial or poorly lit faces, invalid scores, nonqualifying observations and sample gaps or result ages above 750 ms reset the run. A timer alone cannot complete it. A return to normal before the decision cancels eligibility.
- The eight existing first sentences last 1.71–2.58 s. To accommodate the full 1–5 second range, the valence trial keeps the same later decision point at every setting. It plays the existing mirrors and blind-spot pairs in sequence with a fixed 200 ms pause between the recordings. The manual examples are unchanged.
- Playback schedules the original audio immediately. The decision occurs once at the end of sentence three (about 6.806 s). On a timely qualifying result, Web Audio switches in the middle of the existing silent gap. The final sentence is scheduled at 7.006 s, and both versions end at 9.383 s. A late callback, stale signal or lost face leaves the normal continuation in place. There is no extra speech or wait for a prediction.
- The demo settings for score thresholds, default duration, freshness and sampling are grouped in `Valence.settings` in [valence.js](valence.js). Run `node --test tests/valence.test.cjs` with Node 20+ to check synthetic traces without a browser or camera.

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

The drawings are original synthetic illustrations. The English replies were synthesized offline with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M), using the `af_heart` voice through [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx). Pitch adjustments were rendered offline with [Praat via Parselmouth](https://parselmouth.readthedocs.io/).

The [upstream ONNX file](https://github.com/serengil/deepface_models/releases/download/v1.0/facial_expression_model_weights.onnx) has SHA-256 `2131942f16003c515f6b1fb09827f9eef111048f033bcc477fbb71f0d446f2a9`. The bundled version accepts channels-first input by removing the initial NHWC-to-NCHW transpose. All 16 parameter tensors are unchanged. See the [DeepFace license](engine/DEEPFACE-LICENSE.txt) and [upstream model notes](https://github.com/serengil/deepface_models).

[OpenCV.js 4.11.0](https://www.npmjs.com/package/@techstark/opencv-js/v/4.11.0-release.1) is included under [Apache 2.0](engine/OPENCV-LICENSE.txt). The [cascade XML](engine/frontalface.xml) contains its original copyright and license.

Run `python3 -m http.server 8000 --bind 127.0.0.1` from this folder and open [localhost](http://127.0.0.1:8000/). Camera access needs a modern browser and HTTPS or localhost.
