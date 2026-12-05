// Default drum kit. Samples come from drum-assets/ (sampleswap.org — Pearl Real Kit); tracks without
// a sample, or with useSynth on, fall back to the synth.
const S = (f) => `drum-assets/pearlkit-${f}.wav`;
export const DEFAULT_KIT = [
  { id: 'crash',  name: 'Crash',         file: 'ridecrash', sample: S('ridecrash'), synth: 'crash',      colorIndex: 0 },
  { id: 'ride',   name: 'Ride',          file: 'ride1',     sample: S('ride1'),     synth: 'ride',       colorIndex: 9 },
  { id: 'hhopen', name: 'Hi-hat Open',   file: 'hihatO',    sample: S('hihatO'),    synth: 'hihatOpen',  colorIndex: 1 },
  { id: 'hhclosed', name: 'Hi-hat Closed', file: 'hihat',   sample: S('hihat'),     synth: 'hihatClosed', colorIndex: 4 },
  { id: 'clap',   name: 'Clap',          file: null,        sample: null,           synth: 'clap',       colorIndex: 5 },
  { id: 'stick',  name: 'Stick',         file: 'wood-stick', sample: 'drum-assets/wood-drum-stick-hit_garage-raw-101388.mp3', synth: 'stick', colorIndex: 8 },
  { id: 'tomhi',  name: 'Tom High',      file: 'hitom1',    sample: S('hitom1'),    synth: 'tomHigh',    colorIndex: 3 },
  { id: 'tomlo',  name: 'Tom Low',       file: 'lowtom1',   sample: S('lowtom1'),   synth: 'tomLow',     colorIndex: 2 },
  { id: 'snare',  name: 'Snare',         file: 'snare1',    sample: S('snare1'),    synth: 'snare',      colorIndex: 6 },
  { id: 'kick',   name: 'Kick',          file: 'kick',      sample: S('kick'),      synth: 'kick',       colorIndex: 7 },
];

// Extra instruments (synth only) offered by "+ Add track" and used for AI "new:" tracks.
export const EXTRA_INSTRUMENTS = [
  { id: 'shaker', name: 'Shaker', file: null, sample: null, synth: 'shaker', colorIndex: 9 },
  { id: 'tamb', name: 'Tambourine', file: null, sample: null, synth: 'tambourine', colorIndex: 0 },
  { id: 'cowbell', name: 'Cowbell', file: null, sample: null, synth: 'cowbell', colorIndex: 10 },
  { id: 'clave', name: 'Clave', file: null, sample: null, synth: 'clave', colorIndex: 3 },
  { id: 'subkick', name: 'Sub Kick', file: null, sample: null, synth: 'subkick', colorIndex: 7 },
  { id: 'riser', name: 'Riser (FX)', file: null, sample: null, synth: 'riser', colorIndex: 11 },
  { id: 'zap', name: 'Zap (FX)', file: null, sample: null, synth: 'zap', colorIndex: 10 },
];
export const ALL_INSTRUMENTS = [...DEFAULT_KIT, ...EXTRA_INSTRUMENTS];

// Bundled sample library (drum-assets/) for the "Replace sample" menu.
export const SAMPLE_LIBRARY = [
  { file: 'kick', name: 'Kick', path: S('kick'), fits: ['kick'] },
  { file: 'snare1', name: 'Snare 1', path: S('snare1'), fits: ['snare'] },
  { file: 'snare2', name: 'Snare 2', path: S('snare2'), fits: ['snare'] },
  { file: 'snareroll', name: 'Snare roll', path: S('snareroll'), fits: ['snare'] },
  { file: 'hihat', name: 'Hi-hat closed', path: S('hihat'), fits: ['hhclosed'] },
  { file: 'hihatO', name: 'Hi-hat open', path: S('hihatO'), fits: ['hhopen'] },
  { file: 'hitom1', name: 'High tom 1', path: S('hitom1'), fits: ['tomhi'] },
  { file: 'hitom2', name: 'High tom 2', path: S('hitom2'), fits: ['tomhi'] },
  { file: 'lowtom1', name: 'Low tom 1', path: S('lowtom1'), fits: ['tomlo'] },
  { file: 'lowtom2', name: 'Low tom 2', path: S('lowtom2'), fits: ['tomlo'] },
  { file: 'ride1', name: 'Ride 1', path: S('ride1'), fits: ['ride'] },
  { file: 'ride2', name: 'Ride 2', path: S('ride2'), fits: ['ride'] },
  { file: 'ridebell', name: 'Ride bell', path: S('ridebell'), fits: ['ride'] },
  { file: 'ridecrash', name: 'Ride crash', path: S('ridecrash'), fits: ['crash'] },
  { file: 'wood-stick', name: 'Wood stick', path: 'drum-assets/wood-drum-stick-hit_garage-raw-101388.mp3', fits: ['stick'] },
];

// The least-used track colour (so added tracks stay distinguishable).
export function pickColor(tracks, preferred = null) {
  const used = new Map();
  for (const t of tracks) used.set(t.colorIndex, (used.get(t.colorIndex) ?? 0) + 1);
  if (preferred != null && !used.has(preferred)) return preferred;
  let best = 0, min = Infinity;
  for (let i = 0; i < 12; i++) { const n = used.get(i) ?? 0; if (n < min) { min = n; best = i; } }
  return best;
}

export function createTrack(def, steps = 16) {
  return {
    id: def.id,
    name: def.name,
    file: def.file,
    sample: def.sample ?? null,
    useSynth: false,
    synth: def.synth,
    colorIndex: def.colorIndex,
    gain: 0,
    pan: 0,
    pitch: 0,
    mute: false,
    solo: false,
    layerId: null,
    fxChain: [],
    steps: Array.from({ length: steps }, () => ({ on: false, velocity: 0.8 })),
  };
}

// A track id that isn't in use yet: "snare" → "snare-2", "snare-3", …
export function uniqueTrackId(baseId, tracks) {
  const base = String(baseId).replace(/-\d+$/, '');
  const used = new Set(tracks.map((t) => t.id));
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}
