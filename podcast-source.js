'use strict';

// Public CC BY-SA 3.0 source master (no show intro). Only a fixed, read-only
// request for the first six minutes, never participant speech or text.
self.onmessage = async () => {
  try {
    const response = await fetch('https://archive.org/download/hpr2905/hpr2905_source.mp3', {
      headers: { Range: 'bytes=0-5642502' }, credentials: 'omit', referrerPolicy: 'no-referrer'
    });
    if (response.status !== 206) throw Error('Range unavailable');
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength !== 5642503) throw Error('Source changed');
    self.postMessage(bytes, [bytes]);
  } catch {
    self.postMessage(null);
  } finally { self.close(); }
};
