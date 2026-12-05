// Common FX wrapper. Every effect exposes the same shape (guide §5.4):
//   { type, input, output, params, set(name, v), get(name), setEnabled(bool), serialize(), dispose() }
// The graph is  input → dry → output  and  input → (effect) → wet → output; bypass and Mix are an
// equal-power crossfade between dry and wet, so toggling never re-patches nodes (no clicks).

export const dbToGain = (db) => Math.pow(10, db / 20);
export const SMOOTH = 0.015;

export function defaultParams(def) {
  const out = {};
  for (const [k, p] of Object.entries(def.params)) out[k] = p.default;
  return out;
}

export function clampParam(p, value) {
  let v = Number.isFinite(+value) ? +value : p.default;
  v = Math.min(p.max, Math.max(p.min, v));
  if (p.step) v = Math.round(v / p.step) * p.step;
  return +v.toFixed(6);
}

// Smoothly set an AudioParam on any context (offline contexts start at 0).
export function ramp(param, value, ctx, tc = SMOOTH) {
  param.setTargetAtTime(value, ctx.currentTime, tc);
}

export function createFxInstance(ctx, def, options = {}) {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  input.connect(dry).connect(output);
  wet.connect(output);

  const params = { ...defaultParams(def), ...(options.params ?? {}) };
  for (const [k, p] of Object.entries(def.params)) params[k] = clampParam(p, params[k]);
  let enabled = options.enabled !== false;
  const hasMix = 'mix' in def.params;

  function applyMix() {
    const mix = hasMix ? params.mix : 1;
    ramp(dry.gain, enabled ? Math.cos((mix * Math.PI) / 2) : 1, ctx);
    ramp(wet.gain, enabled ? Math.sin((mix * Math.PI) / 2) : 0, ctx);
  }

  let impl;
  let unavailable = false;
  try {
    impl = def.build(ctx, input, wet, params, options);
  } catch (err) {
    // e.g. an AudioWorklet module that isn't loaded: pass the signal through and flag it.
    console.warn(`fx ${def.type} unavailable:`, err?.message ?? err);
    input.connect(wet);
    impl = { apply() {}, dispose() { input.disconnect(wet); } };
    unavailable = true;
  }

  const fx = {
    type: def.type,
    def,
    input,
    output,
    params: def.params,
    unavailable,
    get: (name) => params[name],
    getAll: () => ({ ...params }),
    set(name, value) {
      const p = def.params[name];
      if (!p) return;
      const v = clampParam(p, value);
      if (params[name] === v) return;
      params[name] = v;
      if (name === 'mix') applyMix();
      else impl.apply?.(name, v, params);
    },
    setEnabled(on) {
      if (enabled === !!on) return;
      enabled = !!on;
      applyMix();
    },
    isEnabled: () => enabled,
    serialize: () => ({ type: def.type, enabled, params: { ...params } }),
    dispose() {
      impl.dispose?.();
      for (const n of [input, output, dry, wet]) n.disconnect();
    },
  };
  applyMix();
  return fx;
}

// ---- Small DSP helpers shared by effect builders ----

// Oscillator-driven LFO into an AudioParam: { setRate, setDepth, dispose }. depthScale maps 0..1 → units.
export function createLfo(ctx, target, { rate = 1, depth = 0, depthScale = 1, type = 'sine', phase = 0 } = {}) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = rate;
  const gain = ctx.createGain();
  gain.gain.value = depth * depthScale;
  osc.connect(gain).connect(target);
  osc.start(ctx.currentTime + phase);
  return {
    setRate: (r) => ramp(osc.frequency, r, ctx, 0.05),
    setDepth: (d) => ramp(gain.gain, d * depthScale, ctx, 0.05),
    dispose() {
      try { osc.stop(); } catch { /* already stopped */ }
      osc.disconnect();
      gain.disconnect();
    },
  };
}

export function disconnectAll(...nodes) {
  for (const n of nodes) {
    try { n.disconnect(); } catch { /* ignore */ }
  }
}
