// Sample playback with synthesized fallbacks. All synths are context-agnostic so they
// can also render into an OfflineAudioContext for waveform previews.

const noiseCache = new WeakMap();

function getNoise(ctx) {
  let buf = noiseCache.get(ctx);
  if (!buf) {
    buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noiseCache.set(ctx, buf);
  }
  return buf;
}

function env(ctx, t, peak, decay, attack = 0.002) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  return g;
}

function noiseVoice(ctx, dest, t, vel, decay, filterType, freq, q = 1, freqEnd = null, attack = 0.002) {
  const src = ctx.createBufferSource();
  src.buffer = getNoise(ctx);
  const f = ctx.createBiquadFilter();
  f.type = filterType;
  f.frequency.setValueAtTime(freq, t);
  if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + decay);
  f.Q.value = q;
  const g = env(ctx, t, vel, decay, attack);
  src.connect(f).connect(g).connect(dest);
  src.start(t);
  src.stop(t + decay + 0.05);
}

function toneDrum(ctx, dest, t, vel, fStart, fEnd, sweep, decay, type = 'sine') {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(fStart, t);
  o.frequency.exponentialRampToValueAtTime(fEnd, t + sweep);
  const g = env(ctx, t, vel, decay);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + decay + 0.05);
}

// Bank of square oscillators through a high-pass: the classic analog cymbal core.
function metalVoice(ctx, dest, t, vel, freqs, decay, hpFreq) {
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = hpFreq;
  const g = env(ctx, t, vel, decay, 0.001);
  hp.connect(g).connect(dest);
  for (const f of freqs) {
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = f;
    o.connect(hp);
    o.start(t);
    o.stop(t + decay + 0.05);
  }
}

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Dense cloud of detuned sine partials (log-spaced, higher = quieter and shorter).
// No harmonic series is present, so it reads as "metal plate" rather than "synth tone".
function partialCloud(ctx, dest, t, vel, { count, fMin, fMax, decayMin, decayMax, lp, seed = 7, detune: spread = 0.006, attack = 0.004, tilt = 0.6 }) {
  const rand = seeded(seed);
  const out = ctx.createBiquadFilter();
  out.type = 'lowpass';
  out.frequency.value = lp;
  out.connect(dest);
  const span = Math.log(fMax / fMin);
  for (let i = 0; i < count; i++) {
    const u = rand();
    const f = fMin * Math.exp(span * u);
    const amp = (vel / Math.sqrt(count)) * (0.3 + 0.7 * rand()) * Math.pow(1 - u, tilt);
    const decay = decayMax - (decayMax - decayMin) * u * (0.6 + 0.4 * rand());
    const detune = 1 + (rand() - 0.5) * spread;
    for (const mult of [1, detune]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f * mult;
      const g = env(ctx, t, amp * 0.5, decay, attack);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + decay + 0.05);
    }
  }
}

export const SYNTHS = {
  kick(ctx, dest, t, vel, p) {
    toneDrum(ctx, dest, t, vel * 1.2, 160 * p, 45 * p, 0.12, 0.45);
    noiseVoice(ctx, dest, t, vel * 0.25, 0.03, 'lowpass', 3000);
  },
  snare(ctx, dest, t, vel, p) {
    toneDrum(ctx, dest, t, vel * 0.5, 240 * p, 150 * p, 0.05, 0.12, 'triangle');
    noiseVoice(ctx, dest, t, vel * 0.9, 0.22, 'bandpass', 2200 * p, 0.6);
    noiseVoice(ctx, dest, t, vel * 0.4, 0.3, 'highpass', 6000, 0.7);
  },
  hihatClosed(ctx, dest, t, vel, p) {
    noiseVoice(ctx, dest, t, vel * 0.6, 0.06, 'highpass', 7000 * p, 1);
    noiseVoice(ctx, dest, t, vel * 0.3, 0.04, 'bandpass', 10000 * p, 2);
  },
  hihatOpen(ctx, dest, t, vel, p) {
    noiseVoice(ctx, dest, t, vel * 0.5, 0.35, 'highpass', 6500 * p, 1);
    noiseVoice(ctx, dest, t, vel * 0.25, 0.3, 'bandpass', 9000 * p, 2);
  },
  clap(ctx, dest, t, vel, p) {
    for (let i = 0; i < 3; i++) {
      noiseVoice(ctx, dest, t + i * 0.011, vel * 0.5, 0.03, 'bandpass', 1400 * p, 1.2);
    }
    noiseVoice(ctx, dest, t + 0.03, vel * 0.7, 0.25, 'bandpass', 1600 * p, 0.8);
  },
  tomLow(ctx, dest, t, vel, p) {
    toneDrum(ctx, dest, t, vel, 130 * p, 70 * p, 0.2, 0.45);
    noiseVoice(ctx, dest, t, vel * 0.15, 0.04, 'lowpass', 2000);
  },
  tomHigh(ctx, dest, t, vel, p) {
    toneDrum(ctx, dest, t, vel, 260 * p, 150 * p, 0.15, 0.35);
    noiseVoice(ctx, dest, t, vel * 0.15, 0.04, 'lowpass', 3000);
  },
  // Crash, tuned against a reference recording: ~100 ms bloom, energy centred on 2.5–5 kHz,
  // a real 300–1 kHz body, dense partials 1.6–6 kHz, and very little above 8 kHz.
  crash(ctx, dest, t, vel, p) {
    // Stick contact: short low knock + bright tick.
    toneDrum(ctx, dest, t, vel * 0.22, 640 * p, 520 * p, 0.05, 0.12, 'triangle');
    noiseVoice(ctx, dest, t, vel * 0.18, 0.06, 'bandpass', 3000 * p, 1.0);
    // Wash that swells in and slowly darkens.
    noiseVoice(ctx, dest, t, vel * 0.4, 1.6, 'bandpass', 3600 * p, 0.9, 3000 * p, 0.06);
    // Main shimmer (blooms over ~90 ms); flat tilt keeps the 2.5–5 kHz region dominant.
    partialCloud(ctx, dest, t, vel * 0.95, {
      count: 52, fMin: 2000 * p, fMax: 6500 * p, decayMin: 1.8, decayMax: 2.3, lp: 8500 * p, seed: 11, detune: 0.01, attack: 0.09, tilt: 0,
    });
    // Body.
    partialCloud(ctx, dest, t, vel * 0.22, {
      count: 12, fMin: 320 * p, fMax: 1500 * p, decayMin: 0.7, decayMax: 1.4, lp: 3000 * p, seed: 29, attack: 0.05,
    });
    // Air above (kept modest — the reference has little energy past 8 kHz).
    partialCloud(ctx, dest, t, vel * 0.2, {
      count: 12, fMin: 5000 * p, fMax: 8500 * p, decayMin: 1.2, decayMax: 1.6, lp: 10000 * p, seed: 5, attack: 0.07, tilt: 0.3,
    });
  },
  // Wooden stick click: light, slightly hollow. A resonant noise "ping" carries the woody ring;
  // two inharmonic partials add the body, with very little low-end knock.
  stick(ctx, dest, t, vel, p) {
    noiseVoice(ctx, dest, t, vel * 0.4, 0.005, 'bandpass', 4600 * p, 1.0);
    noiseVoice(ctx, dest, t, vel * 0.45, 0.065, 'bandpass', 1800 * p, 7);
    toneDrum(ctx, dest, t, vel * 0.42, 1780 * p, 1720 * p, 0.03, 0.075, 'sine');
    toneDrum(ctx, dest, t, vel * 0.22, 2650 * p, 2600 * p, 0.02, 0.05, 'sine');
    toneDrum(ctx, dest, t, vel * 0.18, 960 * p, 900 * p, 0.03, 0.06, 'sine');
  },
  // Ride cymbal: inharmonic metallic partials with a long shimmer and a soft bell ping.
  ride(ctx, dest, t, vel, p) {
    metalVoice(ctx, dest, t, vel * 0.22, [263, 400, 421, 474, 587, 845].map((f) => f * p), 1.6, 2600);
    noiseVoice(ctx, dest, t, vel * 0.22, 1.1, 'highpass', 7500 * p, 0.7);
    noiseVoice(ctx, dest, t, vel * 0.18, 0.5, 'bandpass', 5200 * p, 1.4);
    toneDrum(ctx, dest, t, vel * 0.14, 3300 * p, 3250 * p, 0.05, 0.45, 'sine');
  },
  // ---- Percussion / FX one-shots (added with "+ Add track")
  shaker(ctx, dest, t, vel, p) {
    noiseVoice(ctx, dest, t, vel * 0.45, 0.07, 'bandpass', 7000 * p, 1.4, null, 0.012);
    noiseVoice(ctx, dest, t + 0.025, vel * 0.22, 0.05, 'highpass', 8500 * p, 0.8);
  },
  tambourine(ctx, dest, t, vel, p) {
    metalVoice(ctx, dest, t, vel * 0.18, [2600, 3400, 4150, 5200].map((f) => f * p), 0.14, 2200);
    noiseVoice(ctx, dest, t, vel * 0.35, 0.16, 'bandpass', 6500 * p, 1.2);
    metalVoice(ctx, dest, t + 0.035, vel * 0.1, [3000, 4600].map((f) => f * p), 0.1, 2500);
  },
  cowbell(ctx, dest, t, vel, p) {
    metalVoice(ctx, dest, t, vel * 0.22, [587 * p, 845 * p], 0.32, 380);
    toneDrum(ctx, dest, t, vel * 0.2, 1200 * p, 1150 * p, 0.02, 0.08, 'triangle');
  },
  clave(ctx, dest, t, vel, p) {
    toneDrum(ctx, dest, t, vel * 0.8, 2500 * p, 2350 * p, 0.02, 0.075, 'sine');
    noiseVoice(ctx, dest, t, vel * 0.2, 0.012, 'bandpass', 2600 * p, 2);
  },
  subkick(ctx, dest, t, vel, p) {
    toneDrum(ctx, dest, t, vel * 0.9, 120 * p, 42 * p, 0.08, 0.9);
    noiseVoice(ctx, dest, t, vel * 0.15, 0.02, 'lowpass', 2500);
  },
  // Rising filtered-noise sweep: swells over most of a second and falls off.
  riser(ctx, dest, t, vel, p) {
    noiseVoice(ctx, dest, t, vel * 0.6, 1.1, 'bandpass', 350 * p, 2.2, 6500 * p, 0.85);
    noiseVoice(ctx, dest, t + 0.3, vel * 0.25, 0.8, 'highpass', 3000 * p, 0.7, null, 0.55);
  },
  zap(ctx, dest, t, vel, p) {
    toneDrum(ctx, dest, t, vel * 0.35, 1900 * p, 55 * p, 0.14, 0.18, 'sawtooth');
    toneDrum(ctx, dest, t, vel * 0.25, 900 * p, 40 * p, 0.1, 0.14, 'square');
  },
};

export function semitoneToRatio(st) {
  return Math.pow(2, st / 12);
}

export function triggerTrack(ctx, dest, track, time, velocity, buffer) {
  const ratio = semitoneToRatio(track.pitch || 0);
  if (buffer) {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = ratio;
    const g = ctx.createGain();
    g.gain.value = velocity;
    src.connect(g).connect(dest);
    src.start(time);
    return;
  }
  const synth = SYNTHS[track.synth];
  if (synth) synth(ctx, dest, time, velocity, ratio);
}

// Renders ~1s of the track's sound offline and returns per-bin peaks for drawing.
const previewCache = new Map();
export async function renderPreviewPeaks(track, buffer, bins = 240) {
  const key = buffer ? `buf:${track.sample}:${track.pitch}` : `syn:${track.synth}:${track.pitch}`;
  if (previewCache.has(key)) return previewCache.get(key);

  const sr = 22050;
  const len = buffer ? Math.min(buffer.duration * sr, sr * 2) : sr;
  const octx = new OfflineAudioContext(1, Math.ceil(len), sr);
  triggerTrack(octx, octx.destination, track, 0, 1, buffer);
  const rendered = await octx.startRendering();
  const data = rendered.getChannelData(0);
  // Trim trailing silence so short hits fill the preview width.
  let end = data.length - 1;
  while (end > sr * 0.05 && Math.abs(data[end]) < 0.01) end--;
  const length = Math.min(data.length, Math.ceil(end * 1.05));
  const peaks = new Float32Array(bins);
  const per = Math.max(1, Math.floor(length / bins));
  for (let b = 0; b < bins; b++) {
    let max = 0;
    for (let i = b * per; i < (b + 1) * per; i++) {
      const v = Math.abs(data[i]);
      if (v > max) max = v;
    }
    peaks[b] = max;
  }
  previewCache.set(key, peaks);
  return peaks;
}
