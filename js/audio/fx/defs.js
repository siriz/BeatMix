// Effect definitions: metadata, parameter ranges and the Web Audio graph for each type.
// Builders connect  input → … → wet  and return { apply(name, value, params), dispose() }.
import { dbToGain, ramp, createLfo, disconnectAll } from './base.js';

const HZ = (label, def, min = 20, max = 20000) => ({ label, min, max, default: def, step: 1, unit: 'Hz', scale: 'log' });
const PCT = (label, def) => ({ label, min: 0, max: 1, default: def, step: 0.01, unit: '%' });
const DB = (label, def, min, max) => ({ label, min, max, default: def, step: 0.1, unit: 'dB' });
const MIX = (def) => PCT('Mix', def);
const Q = (label, def) => ({ label, min: 0.1, max: 20, default: def, step: 0.1, unit: 'Q', scale: 'log' });

// ---------------------------------------------------------------- Utility
const volume = {
  type: 'volume', name: 'Volume', category: 'utility',
  params: { gain: DB('Gain', 0, -40, 12) },
  build(ctx, input, wet, p) {
    const g = ctx.createGain();
    g.gain.value = dbToGain(p.gain);
    input.connect(g).connect(wet);
    return { apply: (n, v) => ramp(g.gain, dbToGain(v), ctx), dispose: () => disconnectAll(g) };
  },
};

const pan = {
  type: 'pan', name: 'Pan', category: 'utility',
  params: { pan: { label: 'Pan', min: -1, max: 1, default: 0, step: 0.01, unit: 'pan' } },
  build(ctx, input, wet, p) {
    const n = ctx.createStereoPanner();
    n.pan.value = p.pan;
    input.connect(n).connect(wet);
    return { apply: (k, v) => ramp(n.pan, v, ctx), dispose: () => disconnectAll(n) };
  },
};

// ---------------------------------------------------------------- Time
const delay = {
  type: 'delay', name: 'Delay', category: 'time',
  params: { time: { label: 'Time', min: 10, max: 1500, default: 250, step: 1, unit: 'ms', scale: 'log' }, feedback: PCT('Feedback', 0.3), tone: HZ('Tone', 6000, 200, 20000), mix: MIX(0.25) },
  build(ctx, input, wet, p) {
    const d = ctx.createDelay(2);
    d.delayTime.value = p.time / 1000;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = p.tone;
    const fb = ctx.createGain();
    fb.gain.value = p.feedback;
    input.connect(d).connect(wet);
    d.connect(tone).connect(fb).connect(d);
    return {
      apply(n, v) {
        if (n === 'time') ramp(d.delayTime, v / 1000, ctx, 0.03);
        else if (n === 'feedback') ramp(fb.gain, v, ctx);
        else if (n === 'tone') ramp(tone.frequency, v, ctx);
      },
      dispose: () => disconnectAll(d, tone, fb),
    };
  },
};

function makeImpulse(ctx, decay, damping) {
  const sr = ctx.sampleRate;
  const len = Math.max(1, Math.floor(sr * Math.min(8, decay)));
  const buf = ctx.createBuffer(2, len, sr);
  const k = Math.log(1000) / len; // −60 dB at the end of the tail
  const a = 1 - Math.exp((-2 * Math.PI * damping) / sr); // one-pole low-pass for damping
  let seed = 1234567;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 - 0.5; };
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      lp += a * (rnd() * 2 - lp);
      d[i] = lp * Math.exp(-k * i);
    }
  }
  return buf;
}

const reverb = {
  type: 'reverb', name: 'Reverb', category: 'time',
  params: { decay: { label: 'Decay', min: 0.1, max: 8, default: 1.2, step: 0.05, unit: 's', scale: 'log' }, predelay: { label: 'Pre-delay', min: 0, max: 200, default: 10, step: 1, unit: 'ms' }, damping: HZ('Damping', 6000, 500, 20000), mix: MIX(0.25) },
  build(ctx, input, wet, p) {
    const pre = ctx.createDelay(0.25);
    pre.delayTime.value = p.predelay / 1000;
    const conv = ctx.createConvolver();
    conv.buffer = makeImpulse(ctx, p.decay, p.damping);
    input.connect(pre).connect(conv).connect(wet);
    let timer = 0;
    const regen = () => { conv.buffer = makeImpulse(ctx, p.decay, p.damping); };
    return {
      apply(n, v) {
        if (n === 'predelay') { ramp(pre.delayTime, v / 1000, ctx, 0.03); return; }
        // Regenerating the impulse is a few ms of work: debounce while knobs are dragged (live only).
        if (typeof OfflineAudioContext !== 'undefined' && ctx instanceof OfflineAudioContext) regen();
        else { clearTimeout(timer); timer = setTimeout(regen, 80); }
      },
      dispose: () => { clearTimeout(timer); disconnectAll(pre, conv); },
    };
  },
};

// ---------------------------------------------------------------- Modulation
const chorus = {
  type: 'chorus', name: 'Chorus', category: 'modulation',
  params: { rate: { label: 'Rate', min: 0.05, max: 5, default: 0.8, step: 0.01, unit: 'Hz', scale: 'log' }, depth: PCT('Depth', 0.5), mix: MIX(0.5) },
  build(ctx, input, wet, p) {
    const merger = ctx.createChannelMerger(2);
    const dl = ctx.createDelay(0.1), dr = ctx.createDelay(0.1);
    dl.delayTime.value = 0.018; dr.delayTime.value = 0.024;
    input.connect(dl).connect(merger, 0, 0);
    input.connect(dr).connect(merger, 0, 1);
    merger.connect(wet);
    const l1 = createLfo(ctx, dl.delayTime, { rate: p.rate, depth: p.depth, depthScale: 0.004 });
    const l2 = createLfo(ctx, dr.delayTime, { rate: p.rate * 1.07, depth: p.depth, depthScale: 0.004, phase: 0.3 });
    return {
      apply(n, v) {
        if (n === 'rate') { l1.setRate(v); l2.setRate(v * 1.07); }
        if (n === 'depth') { l1.setDepth(v); l2.setDepth(v); }
      },
      dispose: () => { l1.dispose(); l2.dispose(); disconnectAll(dl, dr, merger); },
    };
  },
};

const flanger = {
  type: 'flanger', name: 'Flanger', category: 'modulation',
  params: { rate: { label: 'Rate', min: 0.05, max: 5, default: 0.3, step: 0.01, unit: 'Hz', scale: 'log' }, depth: PCT('Depth', 0.6), feedback: { label: 'Feedback', min: 0, max: 0.9, default: 0.4, step: 0.01, unit: '%' }, mix: MIX(0.5) },
  build(ctx, input, wet, p) {
    const d = ctx.createDelay(0.05);
    d.delayTime.value = 0.004;
    const fb = ctx.createGain();
    fb.gain.value = p.feedback;
    input.connect(d).connect(wet);
    d.connect(fb).connect(d);
    const lfo = createLfo(ctx, d.delayTime, { rate: p.rate, depth: p.depth, depthScale: 0.0025 });
    return {
      apply(n, v) {
        if (n === 'rate') lfo.setRate(v);
        if (n === 'depth') lfo.setDepth(v);
        if (n === 'feedback') ramp(fb.gain, v, ctx);
      },
      dispose: () => { lfo.dispose(); disconnectAll(d, fb); },
    };
  },
};

const phaser = {
  type: 'phaser', name: 'Phaser', category: 'modulation',
  params: { rate: { label: 'Rate', min: 0.05, max: 8, default: 0.5, step: 0.01, unit: 'Hz', scale: 'log' }, depth: PCT('Depth', 0.6), stages: { label: 'Stages', min: 2, max: 8, default: 4, step: 2, unit: '' }, feedback: { label: 'Feedback', min: 0, max: 0.8, default: 0.2, step: 0.01, unit: '%' }, mix: MIX(0.5) },
  build(ctx, input, wet, p) {
    let nodes = [];
    let lfo = null;
    const fb = ctx.createGain();
    fb.gain.value = p.feedback;
    const rebuild = () => {
      if (lfo) lfo.dispose();
      disconnectAll(...nodes, fb);
      input.disconnect();
      nodes = Array.from({ length: p.stages }, () => {
        const ap = ctx.createBiquadFilter();
        ap.type = 'allpass';
        ap.frequency.value = 900;
        ap.Q.value = 0.7;
        return ap;
      });
      let prev = input;
      for (const ap of nodes) { prev.connect(ap); prev = ap; }
      prev.connect(wet);
      prev.connect(fb).connect(nodes[0]);
      const sum = ctx.createGain(); // one LFO fanned out to every stage
      lfo = createLfo(ctx, sum, { rate: p.rate, depth: p.depth, depthScale: 700 });
      for (const ap of nodes) sum.connect(ap.frequency);
      nodes.push(sum);
    };
    rebuild();
    return {
      apply(n, v) {
        if (n === 'stages') rebuild();
        if (n === 'rate') lfo.setRate(v);
        if (n === 'depth') lfo.setDepth(v);
        if (n === 'feedback') ramp(fb.gain, v, ctx);
      },
      dispose: () => { lfo?.dispose(); disconnectAll(...nodes, fb); },
    };
  },
};

const tremolo = {
  type: 'tremolo', name: 'Tremolo', category: 'modulation',
  params: { rate: { label: 'Rate', min: 0.1, max: 20, default: 4, step: 0.1, unit: 'Hz', scale: 'log' }, depth: PCT('Depth', 0.5) },
  build(ctx, input, wet, p) {
    const g = ctx.createGain();
    g.gain.value = 1 - p.depth / 2;
    input.connect(g).connect(wet);
    const lfo = createLfo(ctx, g.gain, { rate: p.rate, depth: p.depth, depthScale: 0.5 });
    return {
      apply(n, v) {
        if (n === 'rate') lfo.setRate(v);
        if (n === 'depth') { lfo.setDepth(v); ramp(g.gain, 1 - v / 2, ctx); }
      },
      dispose: () => { lfo.dispose(); disconnectAll(g); },
    };
  },
};

const autowah = {
  type: 'autowah', name: 'Auto-Wah', category: 'modulation',
  params: { rate: { label: 'Rate', min: 0.1, max: 10, default: 2, step: 0.1, unit: 'Hz', scale: 'log' }, depth: PCT('Depth', 0.6), q: Q('Q', 4), base: HZ('Base', 600, 100, 4000) },
  build(ctx, input, wet, p) {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = p.base;
    bp.Q.value = p.q;
    input.connect(bp).connect(wet);
    const lfo = createLfo(ctx, bp.frequency, { rate: p.rate, depth: p.depth, depthScale: 1500 });
    return {
      apply(n, v) {
        if (n === 'rate') lfo.setRate(v);
        if (n === 'depth') lfo.setDepth(v);
        if (n === 'q') ramp(bp.Q, v, ctx);
        if (n === 'base') ramp(bp.frequency, v, ctx);
      },
      dispose: () => { lfo.dispose(); disconnectAll(bp); },
    };
  },
};

// ---------------------------------------------------------------- Distortion
function shaperCurve(drive) {
  const n = 2048;
  const curve = new Float32Array(n);
  const k = 1 + drive * 24;
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * k) / norm;
  }
  return curve;
}

const distortion = {
  type: 'distortion', name: 'Distortion', category: 'distortion',
  params: { drive: PCT('Drive', 0.3), tone: HZ('Tone', 6000, 500, 20000), mix: MIX(0.6) },
  build(ctx, input, wet, p) {
    const shaper = ctx.createWaveShaper();
    shaper.curve = shaperCurve(p.drive);
    shaper.oversample = '2x';
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = p.tone;
    const post = ctx.createGain();
    post.gain.value = 1 / (1 + p.drive * 1.5);
    input.connect(shaper).connect(tone).connect(post).connect(wet);
    return {
      apply(n, v) {
        if (n === 'drive') { shaper.curve = shaperCurve(v); ramp(post.gain, 1 / (1 + v * 1.5), ctx); }
        if (n === 'tone') ramp(tone.frequency, v, ctx);
      },
      dispose: () => disconnectAll(shaper, tone, post),
    };
  },
};

// AudioWorklet-backed effects: the processor must be registered on the context first (see worklets.js).
function workletBuilder(name, mapping) {
  return (ctx, input, wet, p) => {
    const node = new AudioWorkletNode(ctx, name, { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
    for (const [param, fn] of Object.entries(mapping)) {
      const target = fn.target ?? param;
      const ap = node.parameters.get(target);
      if (ap) ap.value = (fn.map ?? ((v) => v))(p[param], p);
    }
    input.connect(node).connect(wet);
    return {
      apply(n, v, all) {
        for (const [param, fn] of Object.entries(mapping)) {
          if (param !== n && !(fn.deps ?? []).includes(n)) continue;
          const ap = node.parameters.get(fn.target ?? param);
          if (ap) ramp(ap, (fn.map ?? ((x) => x))(all[param], all), ctx);
        }
      },
      dispose: () => disconnectAll(node),
    };
  };
}

const bitcrusher = {
  type: 'bitcrusher', name: 'Bitcrusher', category: 'distortion', worklet: true,
  params: { bits: { label: 'Bits', min: 1, max: 16, default: 8, step: 1, unit: 'bit' }, reduction: { label: 'Rate ÷', min: 1, max: 40, default: 4, step: 1, unit: 'x' }, mix: MIX(1) },
  build: workletBuilder('beatmix-bitcrusher', { bits: {}, reduction: {} }),
};

// ---------------------------------------------------------------- EQ / Filter
function biquad(type, label, freqDef, qDef) {
  return {
    type, name: label, category: 'eq',
    params: { freq: HZ(type === 'lowpass' || type === 'highpass' ? 'Cutoff' : 'Center', freqDef), q: Q('Q', qDef) },
    build(ctx, input, wet, p) {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = p.freq;
      f.Q.value = p.q;
      input.connect(f).connect(wet);
      return { apply(n, v) { if (n === 'freq') ramp(f.frequency, v, ctx); if (n === 'q') ramp(f.Q, v, ctx); }, dispose: () => disconnectAll(f) };
    },
  };
}
const lowpass = biquad('lowpass', 'Low-pass', 8000, 0.7);
const highpass = biquad('highpass', 'High-pass', 120, 0.7);
const bandpass = biquad('bandpass', 'Band-pass', 1200, 2);
const notch = biquad('notch', 'Notch', 1200, 4);

const tone = {
  type: 'tone', name: 'Tone EQ', category: 'eq',
  params: { low: DB('Low', 0, -15, 15), mid: DB('Mid', 0, -15, 15), high: DB('High', 0, -15, 15) },
  build(ctx, input, wet, p) {
    const lo = ctx.createBiquadFilter(); lo.type = 'lowshelf'; lo.frequency.value = 200; lo.gain.value = p.low;
    const mi = ctx.createBiquadFilter(); mi.type = 'peaking'; mi.frequency.value = 1000; mi.Q.value = 0.9; mi.gain.value = p.mid;
    const hi = ctx.createBiquadFilter(); hi.type = 'highshelf'; hi.frequency.value = 4000; hi.gain.value = p.high;
    input.connect(lo).connect(mi).connect(hi).connect(wet);
    return {
      apply(n, v) { ramp({ low: lo, mid: mi, high: hi }[n].gain, v, ctx); },
      dispose: () => disconnectAll(lo, mi, hi),
    };
  },
};

// ---------------------------------------------------------------- Dynamics
const compressor = {
  type: 'compressor', name: 'Compressor', category: 'dynamics',
  params: {
    threshold: DB('Threshold', -18, -60, 0), ratio: { label: 'Ratio', min: 1, max: 20, default: 4, step: 0.1, unit: ':1' },
    attack: { label: 'Attack', min: 0.5, max: 300, default: 5, step: 0.5, unit: 'ms', scale: 'log' }, release: { label: 'Release', min: 10, max: 1000, default: 120, step: 1, unit: 'ms', scale: 'log' },
    knee: DB('Knee', 6, 0, 40), makeup: DB('Makeup', 2, 0, 24),
  },
  build(ctx, input, wet, p) {
    const c = ctx.createDynamicsCompressor();
    c.threshold.value = p.threshold; c.ratio.value = p.ratio; c.attack.value = p.attack / 1000; c.release.value = p.release / 1000; c.knee.value = p.knee;
    const mk = ctx.createGain();
    mk.gain.value = dbToGain(p.makeup);
    input.connect(c).connect(mk).connect(wet);
    return {
      apply(n, v) {
        if (n === 'threshold') ramp(c.threshold, v, ctx);
        if (n === 'ratio') ramp(c.ratio, v, ctx);
        if (n === 'attack') ramp(c.attack, v / 1000, ctx);
        if (n === 'release') ramp(c.release, v / 1000, ctx);
        if (n === 'knee') ramp(c.knee, v, ctx);
        if (n === 'makeup') ramp(mk.gain, dbToGain(v), ctx);
      },
      dispose: () => disconnectAll(c, mk),
    };
  },
};

const limiter = {
  type: 'limiter', name: 'Limiter', category: 'dynamics',
  params: { threshold: DB('Threshold', -3, -30, 0), release: { label: 'Release', min: 10, max: 1000, default: 80, step: 1, unit: 'ms', scale: 'log' } },
  build(ctx, input, wet, p) {
    const c = ctx.createDynamicsCompressor();
    c.threshold.value = p.threshold; c.knee.value = 0; c.ratio.value = 20; c.attack.value = 0.001; c.release.value = p.release / 1000;
    input.connect(c).connect(wet);
    return {
      apply(n, v) { if (n === 'threshold') ramp(c.threshold, v, ctx); if (n === 'release') ramp(c.release, v / 1000, ctx); },
      dispose: () => disconnectAll(c),
    };
  },
};

const gate = {
  type: 'gate', name: 'Gate / Expander', category: 'dynamics', worklet: true,
  params: {
    threshold: DB('Threshold', -35, -80, 0), ratio: { label: 'Ratio', min: 1, max: 20, default: 8, step: 0.1, unit: ':1' },
    attack: { label: 'Attack', min: 0.1, max: 100, default: 2, step: 0.1, unit: 'ms', scale: 'log' }, release: { label: 'Release', min: 5, max: 1000, default: 120, step: 1, unit: 'ms', scale: 'log' },
    range: DB('Range', -40, -80, 0),
  },
  build: workletBuilder('beatmix-gate', { threshold: {}, ratio: {}, attack: {}, release: {}, range: {} }),
};

const deesser = {
  type: 'deesser', name: 'De-esser', category: 'dynamics', worklet: true,
  params: { freq: HZ('Freq', 6000, 2000, 14000), threshold: DB('Threshold', -24, -60, 0), range: DB('Range', -12, -30, 0) },
  build: workletBuilder('beatmix-deesser', { freq: {}, threshold: {}, range: {} }),
};

// ---------------------------------------------------------------- Pitch
const pitchshift = {
  type: 'pitchshift', name: 'Pitch Shift', category: 'pitch', worklet: true,
  params: { semitones: { label: 'Semi', min: -24, max: 24, default: 0, step: 1, unit: 'st' }, fine: { label: 'Fine', min: -100, max: 100, default: 0, step: 1, unit: 'ct' }, mix: MIX(1) },
  build: workletBuilder('beatmix-pitchshift', {
    semitones: { target: 'ratio', deps: ['fine'], map: (v, p) => Math.pow(2, (p.semitones + p.fine / 100) / 12) },
  }),
};

export const FX_DEFS = {
  volume, pan, delay, reverb, chorus, flanger, phaser, tremolo, autowah, distortion, bitcrusher,
  lowpass, highpass, bandpass, notch, tone, compressor, limiter, gate, deesser, pitchshift,
};

export const FX_CATEGORIES = [
  { id: 'time', name: 'Time', types: ['delay', 'reverb'] },
  { id: 'modulation', name: 'Modulation', types: ['chorus', 'flanger', 'phaser', 'tremolo', 'autowah'] },
  { id: 'distortion', name: 'Distortion', types: ['distortion', 'bitcrusher'] },
  { id: 'eq', name: 'EQ / Filter', types: ['lowpass', 'highpass', 'bandpass', 'notch', 'tone'] },
  { id: 'dynamics', name: 'Dynamics', types: ['compressor', 'limiter', 'gate', 'deesser'] },
  { id: 'pitch', name: 'Pitch', types: ['pitchshift'] },
  { id: 'utility', name: 'Utility', types: ['volume', 'pan'] },
];
