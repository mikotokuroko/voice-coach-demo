# Voice coach

[Try the demo](https://mikotokuroko.github.io/voice-coach-demo/)

Choose an illustrated expression to hear a short, prerecorded example. Pick another to interrupt it. Use **Stop**, **Replay**, or **Clear** at any time. The keyboard works with Tab and Enter or Space. Escape stops playback.

Each example is selected manually. Confusion is included as an illustrative scenario. This page performs no expression detection and requests no camera or microphone access.

## Run locally

Serve this folder as a static site with `python3 -m http.server 8000 --bind 127.0.0.1` and open [localhost](http://127.0.0.1:8000/). No build, API key or backend is needed.

The drawings are original synthetic illustrations. The English clips were synthesized offline using [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) with the `af_heart` voice through [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx). Each waveform reflects its corresponding WAV file.
