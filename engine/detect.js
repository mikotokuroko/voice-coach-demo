'use strict';

// Dedicated worker. All inputs are RGBA pixels. No identity models or network
// inference. OpenCV.js loads the bundled cascade and the DeepFace ONNX graph.
const labels = ['angry', 'disgust', 'fear', 'happy', 'sad', 'surprise', 'neutral'];
let cvApi, detector, network;

async function load(name) {
  const response = await fetch(name, { credentials: 'omit', mode: 'same-origin' });
  if (!response.ok) throw new Error('Missing camera asset');
  return new Uint8Array(await response.arrayBuffer());
}

async function start() {
  importScripts('opencv.js');
  const [cv, xml, weights] = await Promise.all([
    self.cv, load('frontalface.xml'), load('expression.onnx')
  ]);
  cvApi = cv;
  cv.FS_createDataFile('/', 'faces.xml', xml, true, false, false);
  cv.FS_createDataFile('/', 'expression.onnx', weights, true, false, false);
  detector = new cv.CascadeClassifier();
  if (!detector.load('faces.xml') || detector.empty()) throw new Error('Missing cascade');
  network = cv.readNetFromONNX('expression.onnx');
  cv.FS_unlink('/faces.xml');
  cv.FS_unlink('/expression.onnx');
  // Test the network with synthetic pixels before requesting camera access.
  const warm = new cv.Mat(48, 48, cv.CV_32F);
  try {
    warm.data32F.fill(0.5);
    const scores = predict(warm);
    if (Math.abs(scores[6] - 0.800694) > 0.003) throw new Error('Unexpected model output');
  } finally {
    warm.delete();
  }
}

function predict(gray) {
  const blob = cvApi.blobFromImage(gray);
  let scores;
  try {
    network.setInput(blob);
    scores = network.forward();
    const values = Array.from(scores.data32F);
    if (values.length !== labels.length || !values.every(x => Number.isFinite(x) && x >= 0) ||
        Math.abs(values.reduce((total,x) => total+x,0)-1) > .005) {
      throw new Error('Bad expression output');
    }
    return values;
  } finally {
    scores?.delete();
    blob.delete();
  }
}

function analyze({ width, height, buffer }) {
  const cv = cvApi;
  const owned = [];
  function keep(mat) { owned.push(mat); return mat; }
  try {
    const raw = keep(new cv.Mat(height, width, cv.CV_8UC4));
    raw.data.set(new Uint8Array(buffer));
    const gray = keep(new cv.Mat());
    cv.cvtColor(raw, gray, cv.COLOR_RGBA2GRAY);
    const px = Math.floor(width/2), py = Math.floor(height/2);
    const padded = keep(new cv.Mat());
    cv.copyMakeBorder(gray, padded, py, py, px, px, cv.BORDER_CONSTANT, new cv.Scalar(0));
    const faces = keep(new cv.RectVector());
    const min = Math.max(64, Math.round(Math.min(width,height) * .17));
    detector.detectMultiScale(padded, faces, 1.1, 10, 0, new cv.Size(min,min), new cv.Size());
    if (faces.size() === 0) return { state: 'empty' };
    if (faces.size() > 1) return { state: 'multiple' };
    const face = faces.get(0);
    const x = face.x - px, y = face.y - py, w = face.width, h = face.height;
    if (x < 0 || y < 0 || x+w > width || y+h > height) return { state: 'partial' };

    // Single complete face only. Normalize and resize as in the expression client.
    const crop = keep(raw.roi(new cv.Rect(x,y,w,h)));
    const normalized = keep(new cv.Mat());
    crop.convertTo(normalized, cv.CV_32F, 1/255);
    const square = keep(new cv.Mat());
    const luma = keep(new cv.Mat());
    const patch = keep(new cv.Mat());
    cv.resize(normalized, square, new cv.Size(224,224), 0, 0, cv.INTER_LINEAR);
    cv.cvtColor(square, luma, cv.COLOR_RGBA2GRAY);
    cv.resize(luma, patch, new cv.Size(48,48), 0, 0, cv.INTER_LINEAR);
    const pixels = patch.data32F;
    let sum = 0, squares = 0;
    for (const v of pixels) { sum += v; squares += v*v; }
    const mean = sum/pixels.length;
    if (mean < .10 || mean > .94 || squares/pixels.length - mean*mean < .0025) {
      return { state:'lighting' };
    }
    const scores = predict(patch);
    const best = Math.max(...scores);
    const label = labels[scores.indexOf(best)];
    // Conservative demo filter. Scores are uncalibrated expression outputs.
    if (best < .60) return { state:'unclear' };
    return { state: 'match', label };
  } finally {
    while (owned.length) owned.pop().delete();
  }
}

start().then(() => {
  self.onmessage = ({ data }) => {
    try { self.postMessage(analyze(data)); }
    catch { self.postMessage({state:'failed'}); }
  };
  self.postMessage({state:'ready'});
}).catch(() => self.postMessage({state:'failed'}));
