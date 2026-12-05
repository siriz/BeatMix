import { triggerTrack } from './sampler.js';
import { isTrackAudible, trackGainDb } from '../state/store.js';
import { stepSeconds, swingOffset, totalSteps } from './timing.js';
import { createChain, loadWorklets } from './fx/index.js';

const LOOKAHEAD_MS = 25;
const SCHEDULE_AHEAD_S = 0.12;

export function dbToGain(db) {
  return Math.pow(10, db / 20);
}

// Signal flow:  trigger → track gain → pan → track FX chain → masterIn → master FX chain → master → limiter → analyser → out
export class Engine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.masterIn = null;
    this.masterChain = null;
    this.masterFxKey = null;
    this.analyser = null;
    this.trackNodes = new Map(); // id -> { gain, pan, chain, fxKey }
    this.buffers = new Map();    // sample path -> AudioBuffer
    this.getState = () => null;
    this.onStep = () => {};
    this.workletsReady = false;
    this.workletsLoading = null;

    this.playing = false;
    this.currentStep = 0;
    this.nextNoteTime = 0;
    this.timer = null;
    this.stopTimer = null;
    this.uiQueue = [];
    this.raf = 0;
  }

  init() {
    if (this.ctx) return;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.masterIn = this.ctx.createGain();
    this.masterChain = createChain(this.ctx);
    this.masterIn.connect(this.masterChain.input);
    this.masterChain.output.connect(this.master);

    const limiter = this.ctx.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.1;

    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyserData = new Float32Array(this.analyser.fftSize);

    this.master.connect(limiter).connect(this.analyser).connect(this.ctx.destination);
  }

  async resume() {
    this.init();
    if (this.ctx.state !== 'running') await this.ctx.resume();
    if (!this.workletsLoading) {
      this.workletsLoading = loadWorklets(this.ctx).then((ok) => {
        this.workletsReady = ok;
        if (ok) this.rebuildFx(); // chains built before the processors registered used pass-through stand-ins
      });
    }
  }

  // Keeps per-track gain/pan/chain nodes in sync with state.
  syncTracks(tracks, state = this.getState()) {
    const seen = new Set();
    for (const t of tracks) {
      seen.add(t.id);
      let n = this.trackNodes.get(t.id);
      if (!n) {
        n = { gain: this.ctx.createGain(), pan: this.ctx.createStereoPanner(), chain: createChain(this.ctx), fxKey: null };
        n.gain.connect(n.pan).connect(n.chain.input);
        n.chain.output.connect(this.masterIn);
        this.trackNodes.set(t.id, n);
      }
      const now = this.ctx.currentTime;
      n.gain.gain.setTargetAtTime(dbToGain(trackGainDb(t, state)), now, 0.01);
      n.pan.pan.setTargetAtTime(t.pan, now, 0.01);
    }
    for (const [id, n] of this.trackNodes) {
      if (!seen.has(id)) {
        n.chain.dispose();
        n.pan.disconnect();
        n.gain.disconnect();
        this.trackNodes.delete(id);
      }
    }
  }

  // Makes every live FX chain match the serialized chains in state (cheap when nothing changed).
  syncFx(state) {
    if (!this.ctx) return;
    for (const t of state.tracks) {
      const n = this.trackNodes.get(t.id);
      if (!n) continue;
      const list = t.fxChain ?? [];
      const key = JSON.stringify(list);
      if (key !== n.fxKey) {
        n.chain.sync(list);
        n.fxKey = key;
      }
    }
    const masterList = state.masterFxChain ?? [];
    const mkey = JSON.stringify(masterList);
    if (mkey !== this.masterFxKey) {
      this.masterChain.sync(masterList);
      this.masterFxKey = mkey;
    }
  }

  rebuildFx() {
    for (const n of this.trackNodes.values()) n.fxKey = null;
    this.masterFxKey = null;
    const s = this.getState();
    if (s) this.syncFx(s);
  }

  trigger(track, velocity = 1, time = null) {
    let n = this.trackNodes.get(track.id);
    if (!n) {
      this.syncTracks(this.getState()?.tracks ?? []);
      n = this.trackNodes.get(track.id);
      if (!n) return;
    }
    triggerTrack(this.ctx, n.gain, track, time ?? this.ctx.currentTime, velocity, this.bufferFor(track));
  }

  // The decoded sample for a track, unless it has been switched to the synth.
  bufferFor(track) {
    return track.useSynth ? undefined : this.buffers.get(track.sample);
  }

  // Fetch + decode every distinct sample path; resolves with the number newly loaded.
  // `resolveUrl(path)` lets user-uploaded samples (stored locally) be resolved to object URLs.
  async loadSamples(tracks, resolveUrl = null) {
    this.init();
    const paths = [...new Set(tracks.map((t) => t.sample).filter(Boolean))].filter((p) => !this.buffers.has(p));
    const results = await Promise.allSettled(paths.map(async (p) => {
      const url = resolveUrl ? await resolveUrl(p) : p;
      if (!url) throw new Error(`${p}: not found`);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${p}: ${res.status}`);
      const buf = await this.ctx.decodeAudioData(await res.arrayBuffer());
      this.buffers.set(p, buf);
    }));
    const failed = results.filter((r) => r.status === 'rejected').map((r) => r.reason?.message);
    return { loaded: paths.length - failed.length, failed };
  }

  start(fromStep = 0) {
    if (this.playing) return;
    this.playing = true;
    this.currentStep = Math.max(0, Math.min(fromStep, totalSteps(this.getState()) - 1));
    this.nextNoteTime = this.ctx.currentTime + 0.05;
    this.uiQueue.length = 0;
    this.scheduler();
    this.timer = setInterval(() => this.scheduler(), LOOKAHEAD_MS);
    this.raf = requestAnimationFrame(() => this.uiLoop());
  }

  stop() {
    if (!this.playing) return;
    this.playing = false;
    clearInterval(this.timer);
    clearTimeout(this.stopTimer);
    cancelAnimationFrame(this.raf);
    this.uiQueue.length = 0;
    this.onStep(-1);
    this.onStop?.();
  }

  scheduler() {
    const state = this.getState();
    const total = totalSteps(state);
    while (this.nextNoteTime < this.ctx.currentTime + SCHEDULE_AHEAD_S) {
      if (this.currentStep >= total) {
        if (state.song.loop) {
          this.currentStep = 0;
        } else {
          // Reached the end: stop once the last scheduled note has sounded.
          const ms = Math.max(0, (this.nextNoteTime - this.ctx.currentTime) * 1000) + 400;
          clearInterval(this.timer);
          this.stopTimer = setTimeout(() => this.stop(), ms);
          return;
        }
      }
      const dur = stepSeconds(state);
      this.scheduleStep(state, this.currentStep, this.nextNoteTime + swingOffset(state, this.currentStep, dur));
      this.nextNoteTime += dur;
      this.currentStep++;
    }
  }

  scheduleStep(state, step, time) {
    this.uiQueue.push({ step, time });
    for (const t of state.tracks) {
      const s = t.steps[step];
      if (!s || !s.on) continue;
      if (!isTrackAudible(t, state.tracks, state)) continue;
      this.trigger(t, s.velocity, time);
    }
  }

  uiLoop() {
    if (!this.playing) return;
    const now = this.ctx.currentTime;
    let last = null;
    while (this.uiQueue.length && this.uiQueue[0].time <= now) last = this.uiQueue.shift();
    if (last) this.onStep(last.step);
    this.raf = requestAnimationFrame(() => this.uiLoop());
  }

  // Returns RMS level 0..1 and whether it clipped.
  readLevel() {
    if (!this.analyser) return { level: 0, clip: false };
    this.analyser.getFloatTimeDomainData(this.analyserData);
    let sum = 0, peak = 0;
    for (const v of this.analyserData) {
      sum += v * v;
      const a = Math.abs(v);
      if (a > peak) peak = a;
    }
    const rms = Math.sqrt(sum / this.analyserData.length);
    return { level: Math.min(1, rms * 2.5), clip: peak >= 0.98 };
  }
}
