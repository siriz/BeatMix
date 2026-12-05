// Shared timing math for the live scheduler, the ruler and the offline renderer.

export const TIME_SIGNATURES = ['4/4', '3/4', '2/4', '5/4', '6/8', '7/8'];
export const RESOLUTIONS = [8, 16, 32]; // note value per step: 1/8, 1/16, 1/32

export function parseSignature(sig) {
  const [num, den] = String(sig).split('/').map(Number);
  return { num: num > 0 ? num : 4, den: den > 0 ? den : 4 };
}

// Steps in one bar for a signature at a note resolution (4/4 @ 1/16 → 16, 6/8 @ 1/16 → 12).
export function stepsPerBarFor(timeSignature, resolution) {
  const { num, den } = parseSignature(timeSignature);
  return Math.max(1, Math.round((num * resolution) / den));
}

// Resolution implied by a legacy state that only knows stepsPerBar.
export function resolutionOf(state) {
  if (state.resolution) return state.resolution;
  const { num, den } = parseSignature(state.timeSignature);
  return Math.max(1, Math.round((state.stepsPerBar * den) / num));
}

// Steps per beat group (the shaded bands). Compound meters (x/8 with num % 3 == 0) group in threes.
export function stepsPerBeat(state) {
  const { num, den } = parseSignature(state.timeSignature);
  const perUnit = Math.max(1, Math.round(resolutionOf(state) / den));
  return den === 8 && num % 3 === 0 ? perUnit * 3 : perUnit;
}

export function barSeconds(state) {
  const { num, den } = parseSignature(state.timeSignature);
  return (60 / state.bpm) * num * (4 / den);
}

export function stepSeconds(state) {
  return barSeconds(state) / state.stepsPerBar;
}

export function totalSteps(state) {
  return state.stepsPerBar * state.bars;
}

// Length of the whole editable timeline (all bars).
export function timelineSeconds(state) {
  return barSeconds(state) * state.bars;
}

export function barsForDuration(state, seconds) {
  return Math.max(1, Math.round(seconds / barSeconds(state)));
}

// Swing delays every other 16th note; at 1/32 resolution both 32nds inside that 16th move together.
export function swingOffset(state, step, stepDur) {
  const unit = Math.max(1, Math.round(resolutionOf(state) / 16));
  if (Math.floor(step / unit) % 2 !== 1) return 0;
  return stepDur * unit * (state.swing / 100) * 0.5;
}

export function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function parseTime(str) {
  const m = String(str).trim().match(/^(?:(\d+):)?(\d+)$/);
  if (!m) return null;
  return (m[1] ? +m[1] * 60 : 0) + +m[2];
}
