# Voice coach

[Try the demo](https://mikotokuroko.github.io/voice-coach-demo/)

**Choose a face** to hear a reply. Selecting any test button stops camera mode. The seven expression buttons each play one example.

**Choose Confusion** to hear the same simulator task twice, first as a direct instruction and then as a coach might rephrase it if a learner were confused. Both scripts stay visible. Use **Play** on either version to listen to it alone, or **Play both** to compare them again. Click **Confusion** or **Next example** for another pair. Each shuffled round covers eight situations before any repeat. Confusion is a manual demonstration only.

The cards show the intended tone and explain the change in wording. Pitch is the median frequency of the voiced parts of the recording in Hz. Pace is words per minute including pauses within each response. These measurements describe the coach’s audio. They say nothing about the learner.

**Start camera** loads the detection tools, then asks for video access. Keep one face centered and well lit. A steady expression label triggers one matching reply. Choose **Stop** to interrupt the voice or **Replay** to hear a completed reply again. Use **Stop camera**, **Clear**, Escape, or a test button to end capture. Hiding the tab also stops capture. If you cancel while a browser permission prompt is open, dismiss the prompt too.

## Privacy and limits

Use the camera only with consent. The app requests video only. Face detection and classification run in a browser worker. The demo does not identify people, record video, store frames or send video or predictions to a server. It loads the model and all seven possible live replies from this site before starting capture. As with any GitHub Pages site, the host receives normal file requests.

The labels describe model outputs for visible expressions. They cannot establish a person's feelings or confusion. Lighting, framing and head position can change a prediction. This is a demonstration with synthetic test inputs. It has no validated driving or teaching policy.

## How it works

- OpenCV.js uses a frontal face cascade to find a single fully visible face. Empty, multiple, poorly lit, partial or uncertain inputs clear the reply.
- The crop is normalized, resized to 224 × 224, converted to grayscale and resized to 48 × 48. OpenCV DNN runs the [DeepFace expression model](https://github.com/serengil/deepface_models/releases/tag/v1.0) in WebAssembly. The label order follows [DeepFace](https://github.com/serengil/deepface/blob/master/deepface/models/demography/DemographyUtils.py). The web crop omits eye alignment, so it can differ from the Python pipeline.
- The demo samples up to four frames per second. It requires a top score of at least 0.60 and three consecutive matching readings. Automatic replies start at least four seconds apart. A held label stays quiet until another label speaks or no face has been detected for two seconds. These are demo controls for repetition and noise. The scores are uncalibrated.
- The first camera start fetches roughly 18 MB of model and runtime files before compression and caching. Manual examples work independently.

## Assets and local use

The drawings are original synthetic illustrations. The English replies were synthesized offline with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M), using the `af_heart` voice through [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx). The comparison clips use longer pauses and slower speech in the second reading. [Praat via Parselmouth](https://parselmouth.readthedocs.io/) adjusts its pitch up or down depending on the example. A short gap separates the two readings.

The [upstream ONNX file](https://github.com/serengil/deepface_models/releases/download/v1.0/facial_expression_model_weights.onnx) has SHA-256 `2131942f16003c515f6b1fb09827f9eef111048f033bcc477fbb71f0d446f2a9`. The bundled version accepts channels-first input by removing the initial NHWC-to-NCHW transpose. All 16 parameter tensors are unchanged. See the [DeepFace license](engine/DEEPFACE-LICENSE.txt) and [upstream model notes](https://github.com/serengil/deepface_models).

[OpenCV.js 4.11.0](https://www.npmjs.com/package/@techstark/opencv-js/v/4.11.0-release.1) is included under [Apache 2.0](engine/OPENCV-LICENSE.txt). The [cascade XML](engine/frontalface.xml) contains its original copyright and license.

Run `python3 -m http.server 8000 --bind 127.0.0.1` from this folder and open [localhost](http://127.0.0.1:8000/). Camera access needs a modern browser and HTTPS or localhost.
