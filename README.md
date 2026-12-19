# Voice coach

[Try the pitch demo](https://mikotokuroko.github.io/voice-coach-demo/#confusion) or [open the main demo](https://mikotokuroko.github.io/voice-coach-demo/).

## Confusion simulation

Both sentences are fixed before playback. Choose **Confusion** to draw one of eight shuffled scenarios. **Next example** draws another. A round uses every scenario once.

- Select the triangle to hear both planned sentences at their original pitch.
- During sentence 1, select **Confusion detected**. The first sentence finishes normally. Only sentence 2 rises by two semitones relative to its own original pitch.
- For a timed demonstration, select **Confusion detected** before playback. This simulates the signal halfway through sentence 1.
- Use the triangle again to hear the original version of the same scenario. The square or Escape stops playback.

There are no added words, extra explanations or speed changes. The signal is simulated. DeepFace has no confusion label.

Each pair uses the same synthetic speaker and the same source recording. Both files have identical length, sentence 1 samples and 200 ms pause. The second sentence uses a [Praat](https://praat.org/manual/Manipulation.html) overlap-add resynthesis with a pitch tier multiplied by `2^(2/12)` and its original RMS level restored. Pitch readouts are the rounded median voiced F0 in each recording. These estimates can differ slightly from the target ratio. Both files load before speech starts. The player switches at the midpoint of the silent gap on the Web Audio clock. A repeated signal or one after sentence 1 has ended cannot change the current trial. A new trial starts at normal pitch. The two-semitone shift is a demonstration setting. Perceived effects require listener testing.

## Other examples

The main demo opens silently on **Angry**. Select **Anger detected** to reveal and hear a reworded response. **Reset** restores the original instruction. This one example varies both the words and the delivery. **Intended tone** describes a design choice. Pitch is the median voiced frequency in Hz. Pace is words per minute including pauses within each reading. The six other buttons each play a short reply. Any test button ends camera mode.

**Start camera** loads the detection tools, then asks for video access. Keep one face centered and well lit. A steady expression label triggers one matching response. When DeepFace returns `angry`, the demo shows the same comparison automatically and plays only the adapted response. The camera cannot detect confusion. Use **Stop camera**, the reset icon, Escape or a test button to end capture. Hiding the tab also stops capture. If you cancel while a browser permission prompt is open, dismiss the prompt too.

## Privacy and limits

Use the camera only with consent. The app requests video only. Face detection and classification run in a browser worker. The demo does not identify people, record video, store frames or send video or predictions to a server. It loads the model and all seven possible live replies from this site before starting capture. As with any GitHub Pages site, the host receives normal file requests.

The labels describe model outputs for visible expressions. They cannot establish a person's feelings or confusion. Lighting, framing and head position can change a prediction. This is a demonstration with synthetic test inputs. It has no validated driving or teaching policy.

## How it works

- OpenCV.js uses a frontal face cascade to find a single fully visible face. Empty, multiple, poorly lit, partial or uncertain inputs clear the reply.
- The crop is normalized, resized to 224 × 224, converted to grayscale and resized to 48 × 48. OpenCV DNN runs the [DeepFace expression model](https://github.com/serengil/deepface_models/releases/tag/v1.0) in WebAssembly. The label order follows [DeepFace](https://github.com/serengil/deepface/blob/master/deepface/models/demography/DemographyUtils.py). The web crop omits eye alignment, so it can differ from the Python pipeline.
- The demo samples up to four frames per second. It requires a top score of at least 0.60 and three consecutive matching readings. Automatic replies start at least four seconds apart. A held label stays quiet until another label speaks or no face has been detected for two seconds. These are demo controls for repetition and noise. The scores are uncalibrated.
- The first camera start fetches roughly 18 MB of model and runtime files before compression and caching. Manual examples work independently.

## Assets and local use

The drawings are original synthetic illustrations. The English replies were synthesized offline with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M), using the `af_heart` voice through [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx). Pitch adjustments were rendered offline with [Praat via Parselmouth](https://parselmouth.readthedocs.io/).

The [upstream ONNX file](https://github.com/serengil/deepface_models/releases/download/v1.0/facial_expression_model_weights.onnx) has SHA-256 `2131942f16003c515f6b1fb09827f9eef111048f033bcc477fbb71f0d446f2a9`. The bundled version accepts channels-first input by removing the initial NHWC-to-NCHW transpose. All 16 parameter tensors are unchanged. See the [DeepFace license](engine/DEEPFACE-LICENSE.txt) and [upstream model notes](https://github.com/serengil/deepface_models).

[OpenCV.js 4.11.0](https://www.npmjs.com/package/@techstark/opencv-js/v/4.11.0-release.1) is included under [Apache 2.0](engine/OPENCV-LICENSE.txt). The [cascade XML](engine/frontalface.xml) contains its original copyright and license.

Run `python3 -m http.server 8000 --bind 127.0.0.1` from this folder and open [localhost](http://127.0.0.1:8000/). Camera access needs a modern browser and HTTPS or localhost.
