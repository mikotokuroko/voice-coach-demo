# Voice coach

[Valence](https://mikotokuroko.github.io/voice-coach-demo/) · [Emotions](https://mikotokuroko.github.io/voice-coach-demo/#emotions) · [Confusion simulation](https://mikotokuroko.github.io/voice-coach-demo/#confusion) · [Angry comparison](https://mikotokuroko.github.io/voice-coach-demo/#angry)

**Valence** opens by default. Press play to try **Crossing** without a camera. Watch the window move from 50% to 67% negative as sentence 2 plays. Listen for the higher pitch on sentence 3. Selecting **Emotions** opens a separate set of manual examples, including the Angry and Confusion comparisons. Switching tabs stops playback and releases the camera. Use Left and Right arrows on the tabs to switch with the keyboard.

## Try the rolling window

For a quick comparison, click **3.0 s** in the opening diagram, then press **→** once to see **3.5 s**. These two shortcuts are available on **Crossing** with the default 3-second window. Neither starts audio.

Press **Play** to listen. Use **Pause** or drag the white handle to inspect the diagram. Dragging pauses playback and seeks in tenths of a second. With the timeline focused, **← / →** step by one measurement, **Home / End** jump to either end and **Space** resumes or pauses. Resume plays from the chosen point, including the middle of a sentence. You can still drag after playback ends. The square button resets the lesson.

The white cursor follows the audio. The mint outline advances as each new measurement closes an interval. Coral is qualifying negative time and slate is other observed time. Older blocks dim as they leave the window. The vertical tick on the lower meter marks 50%.

With the default **Crossing** example, three of six half-second intervals are negative at 3.0 s (50%, no cue). At 3.5 s the first interval has dropped out and a new negative interval brings the count to four of six (67%). A mint marker records when the cue arrived. The diagram shows the current sentence and the next unlocked one, first queued and then playing. The crossing time and target stay visible after playback. Stop, replay, change settings or switch tabs to clear the run. With reduced motion enabled, the outline updates without sliding between measurements.

For simulated examples, seeking rebuilds the chosen window and all sentence choices up to that time in chronological order. Moving back before a cue removes its marker, pending choice and pitch highlight. Resuming preserves the original sentence boundaries and silent gaps.

In camera mode, review is limited to elapsed time. The camera preview stays on while paused. Analysis stops during pause and review. Only the displayed interval classifications and cue decisions remain temporarily in this tab for review. Video and score values are never replayed. Returning to live input starts a fresh window and clears any uncommitted cue. Already chosen audio stays unchanged. Stop the camera or switch tabs to clear this history.

Set **Window length** from 1.0 to 5.0 seconds in 0.1-second steps (default **3.0 s**). Set **Pitch change** from 0 to +6 semitones in steps of one (default **+2**). Zero is an original-pitch control. Drag either slider, tap the track or use the arrow keys. Home and End select the minimum and maximum. Both settings apply to the preview and the camera. They lock during setup and playback. A change clears earlier evidence. Switching modes keeps the settings until you reload.

Use **Hear sentence 3** to compare **Original** with the selected pitch, without a camera. Both play “Find the blind spot in this replay.” The median voiced pitch is 189 Hz at 0, 213 Hz at +2 and 268 Hz at +6. The options illustrate different shifts. Audibility and perceived tone require listener testing.

On **Valence**, choose a simulated pattern from **Example** and press the large triangle to play **Mirrors and blind spots**. The underline follows the current sentence. **Queued** marks the next available sentence, and the Hz readout shows any applied change. The four sentences keep the same speaker, wording, start times and pauses.

| Synthetic preview | Input | Result at the defaults |
| --- | --- | --- |
| Crossing | Half-second blocks from the diagram | Tie at 3.0 s, cue at 3.5 s. Raise sentence 3. |
| Mixed | Two negative readings, one neutral, repeating | 2.0 of 3.0 seconds are negative during sentence 2. Raise sentence 3. |
| Late signal | Negative from 4 seconds onward | A majority arrives during sentence 3. Raise sentence 4. |
| Too late | Negative from about 6.33 seconds onward | The final choice is locked. No sentence remains. |
| Sustained | Negative throughout, alternating top labels | Raise sentence 3 once. |
| Brief dip | A single negative reading lasting about 0.33 seconds | Original pitch throughout |
| Neutral | Nonqualifying throughout | Original pitch throughout |

These camera-free examples use fixed seven-score vectors with the same scoring, window and playback code as live input. They require no model download. **Crossing** uses a 500 ms interval to match the illustration. The six other examples keep their 3 Hz cadence. Shorter windows can move the first change earlier. For example, **Mixed** reaches sentence 2 with a 1 s window and sentence 4 with a 5 s window. The meter shows the latest score and negative time within the current window. The diagram uses the gate’s actual closed intervals, including a clipped left edge for fractional windows. Live input can lag behind the playback cursor. Cue placement uses result arrival, when the sentence choice is made. Missing data clears the measured window and cancels a pending cue. Incomplete windows cannot trigger a cue.

**Start camera** preloads the model and all voice options, asks for video permission and plays the lesson when the camera is ready. Use one fully visible, well-lit face. Press the triangle to repeat a trial. The preview stays on until **Stop camera**, switching to **Emotions**, pressing Escape or leaving the browser tab. The square stops the current instruction only. Dismiss any browser permission prompt still open after cancellation.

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

- The target is three inference samples per second with one frame in flight. The video stream rate is separate. Use monotonic capture times. Each pair of consecutive valid readings closes an interval, attributed to the earlier reading. Clip the interval at the left edge of the rolling window. A timer alone adds no evidence.
- Require a full window of valid coverage. Trigger on the first window with **more than half** its duration qualifying. Exactly 50% stays normal. Neutral, positive and other nonqualifying readings count toward observed time. Brief interruptions can coexist with a majority. With a 2.4 s window and ideal 3 Hz samples, the first full window arrives at about 2.67 s.
- A missing, multiple, partial or poorly lit face, invalid scores, duplicate or out-of-order captures, a sample or result older than 750 ms, or a gap above 750 ms clears history and cancels a pending change. Fresh input must fill the window again. Stopping, switching modes and replaying also clear the trial.
- On a fresh majority, queue **one** change for the first sentence still open when the result arrives. The cue survives valid dips and expires after 3 seconds. A continuous majority cannot change a second sentence. After the cue is consumed or expires, require at least 1 second of valid full windows at or below half, then a new crossing. A cue after the last choice displays “No sentence left” and ends with this lesson.
- The original audio is scheduled in advance. Sentences 2, 3 and 4 lock at 2.159, 4.644 and 6.806 seconds respectively, at the start of each fixed 200 ms silent gap. Their onsets are 2.359, 4.844 and 7.006 seconds. The lesson ends at 9.383 seconds. An audio callback over 65 ms late leaves the scheduled original intact. A fresh pending cue may move to the next open choice without extending its expiry. Playback never waits for a prediction or revises a committed sentence.
- The six raised variants use offline [Praat overlap-add resynthesis](https://praat.org/manual/Manipulation.html) of the original sentences with the pitch tier multiplied by `2^(semitones/12)`, preserving sample count and restoring RMS level. Every clip plays at its original rate. Valence readouts use rounded median voiced F0 measured at 5 ms intervals with a 75–500 Hz pitch range. Resynthesis may affect timbre, especially at larger shifts.
- See `Valence.settings` in [valence.js](valence.js) for the provisional parameters. Run `node --test tests/valence.test.cjs` with Node 20+ to check synthetic traces without a browser or camera.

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
