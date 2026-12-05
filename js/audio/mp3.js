// MP3 encoding through lamejs (LGPL, vendored unmodified in vendor/lamejs and loaded on demand).
import { t } from '../i18n/index.js';

let lamePromise = null;

export function loadLame() {
  if (window.lamejs) return Promise.resolve(window.lamejs);
  if (!lamePromise) {
    lamePromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'vendor/lamejs/lame.min.js';
      s.async = true;
      s.onload = () => (window.lamejs ? resolve(window.lamejs) : reject(new Error('lamejs did not initialise')));
      s.onerror = () => reject(new Error(t('export.lameFailed')));
      document.head.appendChild(s);
    }).catch((err) => { lamePromise = null; throw err; });
  }
  return lamePromise;
}

function toInt16(f32) {
  const out = new Int16Array(f32.length);
  for (let i = 0; i < f32.length; i++) {
    const v = Math.max(-1, Math.min(1, f32[i]));
    out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return out;
}

// Encodes an AudioBuffer to an MP3 Blob, yielding to the UI every few hundred frames for progress.
export async function encodeMp3(buffer, { kbps = 192, onProgress = () => {} } = {}) {
  const lame = await loadLame();
  const encoder = new lame.Mp3Encoder(2, buffer.sampleRate, kbps);
  const left = toInt16(buffer.getChannelData(0));
  const right = buffer.numberOfChannels > 1 ? toInt16(buffer.getChannelData(1)) : left;
  const block = 1152;
  const parts = [];
  for (let i = 0, n = 0; i < left.length; i += block, n++) {
    const chunk = encoder.encodeBuffer(left.subarray(i, i + block), right.subarray(i, i + block));
    if (chunk.length) parts.push(new Uint8Array(chunk));
    if (n % 150 === 0) {
      onProgress(i / left.length);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  const tail = encoder.flush();
  if (tail.length) parts.push(new Uint8Array(tail));
  onProgress(1);
  return new Blob(parts, { type: 'audio/mpeg' });
}
