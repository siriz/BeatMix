// Built-in FX chain presets. `target`: 'master' | 'track' | 'any'. Params not listed use the defaults.
export const FX_PRESET_CATEGORIES = ['Lo-fi', 'Club', 'Vintage', 'Dub', 'Space', 'Character', 'Clean'];

export const FX_PRESETS = [
  { id: 'clean', name: 'Clean', category: 'Clean', target: 'any', tags: ['bypass', 'reset'], chain: [] },
  {
    id: 'lofi-tape', name: 'Lo-fi Tape', category: 'Lo-fi', target: 'master', tags: ['warm', 'hiphop'],
    chain: [
      { type: 'bitcrusher', params: { bits: 11, reduction: 2, mix: 0.45 } },
      { type: 'lowpass', params: { freq: 5200, q: 0.8 } },
      { type: 'tone', params: { low: 2, mid: -1, high: -2 } },
      { type: 'compressor', params: { threshold: -20, ratio: 3, attack: 8, release: 150, knee: 8, makeup: 3 } },
    ],
  },
  {
    id: 'lofi-crush', name: 'Lo-fi Crush', category: 'Lo-fi', target: 'track', tags: ['8bit', 'retro'],
    chain: [
      { type: 'bitcrusher', params: { bits: 6, reduction: 6, mix: 0.8 } },
      { type: 'lowpass', params: { freq: 7000, q: 0.7 } },
    ],
  },
  {
    id: 'club-glue', name: 'Club Glue', category: 'Club', target: 'master', tags: ['punch', 'loud'],
    chain: [
      { type: 'compressor', params: { threshold: -16, ratio: 4, attack: 6, release: 110, knee: 6, makeup: 4 } },
      { type: 'tone', params: { low: 1.5, mid: 0, high: 1 } },
      { type: 'limiter', params: { threshold: -1, release: 60 } },
    ],
  },
  {
    id: 'club-pump', name: 'Pumping', category: 'Club', target: 'any', tags: ['sidechain', 'house'],
    chain: [{ type: 'compressor', params: { threshold: -30, ratio: 8, attack: 4, release: 160, knee: 2, makeup: 6 } }],
  },
  {
    id: 'club-kick', name: 'Big Kick', category: 'Club', target: 'track', tags: ['kick', 'punch'],
    chain: [
      { type: 'compressor', params: { threshold: -22, ratio: 6, attack: 12, release: 90, knee: 3, makeup: 4 } },
      { type: 'distortion', params: { drive: 0.2, tone: 4000, mix: 0.4 } },
      { type: 'lowpass', params: { freq: 9000, q: 0.7 } },
    ],
  },
  {
    id: 'vintage-console', name: 'Vintage Console', category: 'Vintage', target: 'master', tags: ['warm', 'saturation'],
    chain: [
      { type: 'tone', params: { low: 2, mid: -1, high: -3 } },
      { type: 'distortion', params: { drive: 0.12, tone: 8000, mix: 0.35 } },
      { type: 'reverb', params: { decay: 0.5, predelay: 5, damping: 4000, mix: 0.1 } },
    ],
  },
  {
    id: 'vintage-room', name: 'Vintage Room', category: 'Vintage', target: 'track', tags: ['snare', 'room'],
    chain: [
      { type: 'reverb', params: { decay: 0.9, predelay: 12, damping: 3500, mix: 0.3 } },
      { type: 'highpass', params: { freq: 150, q: 0.7 } },
    ],
  },
  {
    id: 'dub-echo', name: 'Dub Echo', category: 'Dub', target: 'track', tags: ['delay', 'snare', 'clap'],
    chain: [
      { type: 'delay', params: { time: 375, feedback: 0.55, tone: 2800, mix: 0.35 } },
      { type: 'highpass', params: { freq: 220, q: 0.7 } },
      { type: 'reverb', params: { decay: 2.4, predelay: 20, damping: 3000, mix: 0.25 } },
    ],
  },
  {
    id: 'dub-slapback', name: 'Slapback', category: 'Dub', target: 'track', tags: ['delay', 'rockabilly'],
    chain: [{ type: 'delay', params: { time: 95, feedback: 0.12, tone: 5000, mix: 0.3 } }],
  },
  {
    id: 'space-hall', name: 'Big Hall', category: 'Space', target: 'track', tags: ['reverb', 'ambient'],
    chain: [
      { type: 'reverb', params: { decay: 4.2, predelay: 35, damping: 5000, mix: 0.4 } },
      { type: 'highpass', params: { freq: 200, q: 0.7 } },
    ],
  },
  {
    id: 'space-gated', name: 'Gated Reverb', category: 'Space', target: 'track', tags: ['80s', 'snare'],
    chain: [
      { type: 'reverb', params: { decay: 2.0, predelay: 0, damping: 7000, mix: 0.45 } },
      { type: 'gate', params: { threshold: -28, ratio: 20, attack: 0.5, release: 120, range: -50 } },
    ],
  },
  {
    id: 'char-telephone', name: 'Telephone', category: 'Character', target: 'any', tags: ['bandpass', 'thin'],
    chain: [
      { type: 'bandpass', params: { freq: 1500, q: 3 } },
      { type: 'distortion', params: { drive: 0.35, tone: 6000, mix: 0.5 } },
    ],
  },
  {
    id: 'char-wide', name: 'Wide Hats', category: 'Character', target: 'track', tags: ['hihat', 'chorus', 'stereo'],
    chain: [
      { type: 'highpass', params: { freq: 400, q: 0.7 } },
      { type: 'chorus', params: { rate: 0.6, depth: 0.35, mix: 0.4 } },
    ],
  },
  {
    id: 'char-phase', name: 'Phase Sweep', category: 'Character', target: 'any', tags: ['phaser', 'movement'],
    chain: [{ type: 'phaser', params: { rate: 0.4, depth: 0.7, stages: 6, feedback: 0.3, mix: 0.5 } }],
  },
  {
    id: 'char-pitch-down', name: 'Fat Pitch', category: 'Character', target: 'track', tags: ['pitch', 'snare', 'tom'],
    chain: [
      { type: 'pitchshift', params: { semitones: -5, fine: 0, mix: 1 } },
      { type: 'compressor', params: { threshold: -20, ratio: 3, attack: 10, release: 120, knee: 6, makeup: 2 } },
    ],
  },
];
