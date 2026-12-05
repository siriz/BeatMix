import { triggerTrack } from './sampler.js';
import { isTrackAudible, trackGainDb } from '../state/store.js';
import { dbToGain } from './engine.js';
import { timelineSeconds, stepSeconds, swingOffset, totalSteps } from './timing.js';
import { createChain, loadWorklets } from './fx/index.js';

// A single bar is exported as 4 repetitions so the file is usable as a loop.
export function exportPasses(state) {
  return state.bars > 1 ? 1 : 4;
}

export function exportSeconds(state) {
  return timelineSeconds(state) * exportPasses(state);
}

// Silence appended after the last note so delay/reverb tails aren't cut off.
export function tailSeconds(state) {
  let tail = 1.5;
  const chains = [state.masterFxChain ?? [], ...state.tracks.map((t) => t.fxChain ?? [])];
  for (const chain of chains) {
    for (const fx of chain) {
      if (fx.enabled === false) continue;
      if (fx.type === 'reverb') tail = Math.max(tail, (fx.params?.decay ?? 1) + 0.5);
      if (fx.type === 'delay') tail = Math.max(tail, Math.min(8, ((fx.params?.time ?? 250) / 1000) * (2 + (fx.params?.feedback ?? 0.3) * 12)));
    }
  }
  return Math.min(8, tail);
}

// Renders the whole timeline through the same track/master FX chains as live playback.
export async function renderSong(state, buffers, { onProgress = () => {}, sampleRate = 44100 } = {}) {
  const passes = exportPasses(state);
  const passSec = timelineSeconds(state);
  const musicSec = passSec * passes;
  const octx = new OfflineAudioContext(2, Math.ceil((musicSec + tailSeconds(state)) * sampleRate), sampleRate);
  await loadWorklets(octx);

  const master = octx.createGain();
  master.gain.value = 0.9;
  const limiter = octx.createDynamicsCompressor();
  limiter.threshold.value = -3;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.1;
  master.connect(limiter).connect(octx.destination);

  const masterIn = octx.createGain();
  const masterChain = createChain(octx);
  masterIn.connect(masterChain.input);
  masterChain.output.connect(master);
  masterChain.sync(state.masterFxChain ?? []);

  const nodes = new Map();
  for (const t of state.tracks) {
    const gain = octx.createGain();
    gain.gain.value = dbToGain(trackGainDb(t, state));
    const pan = octx.createStereoPanner();
    pan.pan.value = t.pan;
    const chain = createChain(octx);
    chain.sync(t.fxChain ?? []);
    gain.connect(pan).connect(chain.input);
    chain.output.connect(masterIn);
    nodes.set(t.id, gain);
  }

  const stepDur = stepSeconds(state);
  const n = totalSteps(state);
  for (let pass = 0; pass < passes; pass++) {
    for (const t of state.tracks) {
      if (!isTrackAudible(t, state.tracks, state)) continue;
      for (let i = 0; i < n; i++) {
        const s = t.steps[i];
        if (!s?.on) continue;
        const time = pass * passSec + i * stepDur + swingOffset(state, i, stepDur);
        triggerTrack(octx, nodes.get(t.id), t, time, s.velocity, t.useSynth ? undefined : buffers.get(t.sample));
      }
    }
  }

  // Suspend at 10% marks to report progress; must be registered before startRendering.
  for (let k = 1; k < 10; k++) {
    const at = (musicSec * k) / 10;
    octx.suspend(at).then(() => {
      onProgress(k / 10);
      octx.resume();
    }).catch(() => {});
  }

  const buffer = await octx.startRendering();
  onProgress(1);
  return buffer;
}

export function encodeWav(buffer) {
  const ch = buffer.numberOfChannels;
  const len = buffer.length;
  const out = new DataView(new ArrayBuffer(44 + len * ch * 2));
  const str = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };

  str(0, 'RIFF');
  out.setUint32(4, 36 + len * ch * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, ch, true);
  out.setUint32(24, buffer.sampleRate, true);
  out.setUint32(28, buffer.sampleRate * ch * 2, true);
  out.setUint16(32, ch * 2, true);
  out.setUint16(34, 16, true);
  str(36, 'data');
  out.setUint32(40, len * ch * 2, true);

  const chans = Array.from({ length: ch }, (_, c) => buffer.getChannelData(c));
  let o = 44;
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < ch; c++) {
      const v = Math.max(-1, Math.min(1, chans[c][i]));
      out.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      o += 2;
    }
  }
  return new Blob([out], { type: 'audio/wav' });
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
