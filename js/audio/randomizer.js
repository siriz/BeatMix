// Role-aware randomizer: each instrument gets a musically sensible part instead of
// independent coin flips. Works in 16th-note positions and maps them to the grid.

const clamp01 = (v) => Math.min(1, Math.max(0.1, +v.toFixed(2)));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const chance = (p) => Math.random() < p;
const jitter = (v, amt = 0.12) => clamp01(v + (Math.random() - 0.5) * amt);

/**
 * @param {object} state  store state (tracks, stepsPerBar, bars)
 * @param {string[]|null} ids  tracks to regenerate (null = all). Others are kept as context.
 * @returns new tracks array
 */
export function randomizePattern(state, ids = null) {
  const n = state.stepsPerBar;
  const bars = state.bars;
  const target = new Set(ids ?? state.tracks.map((t) => t.id));
  const at = (x16) => Math.round((x16 * n) / 16) % n; // 16th index -> grid index

  // Fresh empty step arrays for targeted tracks; existing steps for the rest.
  const steps = new Map(state.tracks.map((t) => [
    t.id,
    target.has(t.id) ? t.steps.map(() => ({ on: false, velocity: 0.8 })) : t.steps.map((s) => ({ ...s })),
  ]));
  const bySynth = (synth) => state.tracks.find((t) => t.synth === synth);
  const has = (synth) => !!bySynth(synth);
  const isTarget = (synth) => { const t = bySynth(synth); return t && target.has(t.id); };
  const put = (synth, bar, x16, vel) => {
    const t = bySynth(synth);
    if (!t || !target.has(t.id)) return;
    const i = bar * n + at(x16);
    steps.get(t.id)[i] = { on: true, velocity: jitter(vel) };
  };
  const isOn = (synth, bar, x16) => {
    const t = bySynth(synth);
    return !!t && steps.get(t.id)[bar * n + at(x16)]?.on;
  };

  // One stylistic decision set for the whole pattern so bars feel related.
  const kickStyle = pick(['four', 'rock', 'rock', 'synco', 'halfTime']);
  const hatFeel = pick(['straight8', 'straight8', 'straight16', 'offbeat8', 'sparse']);
  const hatsMode = has('ride') && chance(0.3) ? 'ride' : 'hihat';
  const useClap = chance(0.45);
  const useStick = chance(0.45);
  const useOpenHat = chance(0.6);

  for (let bar = 0; bar < bars; bar++) {
    const phraseEnd = bars > 1 && bar % 4 === 3;
    const phraseStart = bar % 4 === 0;

    // ---- Kick
    if (isTarget('kick')) {
      const k = { four: [0, 4, 8, 12], rock: [0, 8], synco: [0, 6, 10], halfTime: [0] }[kickStyle];
      for (const x of k) put('kick', bar, x, x === 0 ? 1 : 0.85);
      if (kickStyle === 'rock' && chance(0.5)) put('kick', bar, pick([10, 6]), 0.75);
      if (kickStyle === 'synco' && chance(0.4)) put('kick', bar, pick([14, 3]), 0.7);
      if (kickStyle === 'halfTime' && chance(0.6)) put('kick', bar, 10, 0.8);
      if (bar > 0 && chance(0.25)) put('kick', bar, 15, 0.55); // pickup into next bar
    }

    // ---- Snare (backbeat + ghosts)
    if (isTarget('snare')) {
      if (kickStyle === 'halfTime') put('snare', bar, 8, 0.95);
      else { put('snare', bar, 4, 0.9); if (chance(0.8)) put('snare', bar, 12, 0.9); }
      if (kickStyle === 'synco' && chance(0.3)) put('snare', bar, 11, 0.6);
      for (const x of [3, 7, 11, 15]) if (chance(0.15) && !isOn('snare', bar, x)) put('snare', bar, x, 0.35);
    }

    // ---- Hats / Ride
    if (hatsMode === 'ride') {
      if (isTarget('ride')) for (let x = 0; x < 16; x += 2) put('ride', bar, x, x % 4 === 0 ? 0.85 : 0.6);
      if (isTarget('hihatClosed') && chance(0.5)) for (const x of [4, 12]) put('hihatClosed', bar, x, 0.5);
    } else if (isTarget('hihatClosed')) {
      if (hatFeel === 'straight8') for (let x = 0; x < 16; x += 2) put('hihatClosed', bar, x, x % 4 === 0 ? 0.8 : 0.55);
      if (hatFeel === 'straight16') for (let x = 0; x < 16; x++) put('hihatClosed', bar, x, [0.85, 0.4, 0.6, 0.4][x % 4]);
      if (hatFeel === 'offbeat8') for (const x of [2, 6, 10, 14]) put('hihatClosed', bar, x, 0.7);
      if (hatFeel === 'sparse') for (const x of [0, 8]) put('hihatClosed', bar, x, 0.65);
    }
    if (useOpenHat && isTarget('hihatOpen') && hatsMode === 'hihat') {
      const spots = pick([[6, 14], [2, 10], [14], [7, 15]]);
      for (const x of spots) {
        if (!chance(0.7)) continue;
        put('hihatOpen', bar, x, 0.7);
        // Choke: no closed hat on the open step, a soft closed hat right after.
        const hc = bySynth('hihatClosed');
        if (hc && target.has(hc.id)) {
          steps.get(hc.id)[bar * n + at(x)].on = false;
          put('hihatClosed', bar, x + 1, 0.5);
        }
      }
    }

    // ---- Crash on phrase starts
    if (isTarget('crash') && phraseStart && chance(bar === 0 ? 0.6 : 0.4)) put('crash', bar, 0, 0.9);

    // ---- Clap layered on the backbeat
    if (useClap && isTarget('clap')) for (const x of [4, 12]) if (isOn('snare', bar, x) || kickStyle === 'halfTime') put('clap', bar, x, 0.7);

    // ---- Stick (side-stick / percussion) on off-beats
    if (useStick && isTarget('stick')) {
      const spots = pick([[2, 6, 10, 14], [6, 14], [3, 11], [1, 5, 9, 13]]);
      for (const x of spots) if (chance(0.6)) put('stick', bar, x, 0.6);
    }

    // ---- Toms: sparse colour hits, plus a fill at phrase ends
    for (const synth of ['tomHigh', 'tomLow']) {
      if (!isTarget(synth)) continue;
      for (let x = 0; x < 16; x++) {
        if (chance(0.04) && !isOn('snare', bar, x) && !isOn('kick', bar, x)) put(synth, bar, x, 0.7);
      }
    }
    if (phraseEnd && chance(0.75)) {
      const fill = pick([
        [['snare', 12, 0.6], ['snare', 13, 0.7], ['tomHigh', 14, 0.85], ['tomLow', 15, 1]],
        [['snare', 12, 0.7], ['tomHigh', 13, 0.8], ['tomLow', 14, 0.9], ['tomLow', 15, 1]],
        [['tomHigh', 12, 0.8], ['tomHigh', 13, 0.7], ['tomLow', 14, 0.9], ['snare', 15, 1]],
      ]);
      for (const [synth, x, v] of fill) put(synth, bar, x, v);
    }
  }

  return state.tracks.map((t) => ({ ...t, steps: steps.get(t.id) }));
}
