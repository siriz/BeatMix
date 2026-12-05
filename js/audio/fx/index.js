// FX registry + factory + chain. Chains are used both live (engine.js) and offline (render.js).
import { FX_DEFS, FX_CATEGORIES } from './defs.js';
import { createFxInstance, clampParam, defaultParams } from './base.js';
import { t } from '../../i18n/index.js';

export { FX_DEFS, FX_CATEGORIES };

export const WORKLET_TYPES = Object.values(FX_DEFS).filter((d) => d.worklet).map((d) => d.type);
const WORKLET_FILES = ['bitcrusher', 'gate', 'deesser', 'pitchshift'].map((n) => new URL(`../worklets/${n}.js`, import.meta.url).href);
const loaded = new WeakMap(); // ctx -> Promise<boolean>

// Registers the AudioWorklet processors on a context (once). Resolves false when unavailable.
export function loadWorklets(ctx) {
  if (!loaded.has(ctx)) {
    const p = (async () => {
      if (!ctx.audioWorklet) return false;
      try {
        await Promise.all(WORKLET_FILES.map((f) => ctx.audioWorklet.addModule(f)));
        return true;
      } catch (err) {
        console.warn('AudioWorklet modules failed to load:', err);
        return false;
      }
    })();
    loaded.set(ctx, p);
  }
  return loaded.get(ctx);
}

export function fxDefaults(type) {
  return FX_DEFS[type] ? defaultParams(FX_DEFS[type]) : {};
}

export function newFxId() {
  return `fx_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

// A serialized chain item with a fresh id and clamped params (used by presets, paste, import).
export function normalizeFxItem(raw, warnings = [], label = '') {
  if (!raw || typeof raw !== 'object' || !FX_DEFS[raw.type]) {
    if (raw?.type) warnings.push(t('parse.unknownFx', { label, type: raw.type }));
    return null;
  }
  const def = FX_DEFS[raw.type];
  const params = defaultParams(def);
  for (const [k, v] of Object.entries(raw.params ?? {})) if (def.params[k]) params[k] = clampParam(def.params[k], v);
  return { id: typeof raw.id === 'string' && raw.id ? raw.id : newFxId(), type: raw.type, enabled: raw.enabled !== false, params };
}

export function normalizeChain(list, warnings = [], label = '') {
  if (!Array.isArray(list)) return [];
  return list.map((raw) => normalizeFxItem(raw, warnings, label)).filter(Boolean).slice(0, 12);
}

export function createFx(ctx, type, options) {
  const def = FX_DEFS[type];
  if (!def) throw new Error(`unknown fx type ${type}`);
  return createFxInstance(ctx, def, options);
}

/**
 * Ordered chain of effects between `input` and `output`. `sync(list)` makes the live graph match a
 * serialized list ([{ id, type, enabled, params }]) — instances are reused by id, params updated in place.
 */
export function createChain(ctx) {
  const input = ctx.createGain();
  const output = ctx.createGain();
  let items = []; // [{ id, fx }]
  input.connect(output);

  function rewire() {
    input.disconnect();
    for (const it of items) it.fx.output.disconnect();
    let prev = input;
    for (const it of items) {
      prev.connect(it.fx.input);
      prev = it.fx.output;
    }
    prev.connect(output);
  }

  function sync(list = []) {
    const same = list.length === items.length && list.every((l, i) => items[i].id === l.id && items[i].fx.type === l.type && !items[i].fx.unavailable);
    if (!same) {
      const byId = new Map(items.map((it) => [it.id, it]));
      const next = list.map((l) => {
        const ex = byId.get(l.id);
        if (ex && ex.fx.type === l.type && !ex.fx.unavailable) {
          byId.delete(l.id);
          return ex;
        }
        return { id: l.id, fx: createFx(ctx, l.type, { enabled: l.enabled, params: l.params }) };
      });
      for (const it of byId.values()) it.fx.dispose();
      items = next;
      rewire();
    }
    list.forEach((l, i) => {
      const fx = items[i].fx;
      fx.setEnabled(l.enabled !== false);
      for (const [k, v] of Object.entries(l.params ?? {})) fx.set(k, v);
    });
  }

  return {
    input,
    output,
    sync,
    items: () => items,
    dispose() {
      for (const it of items) it.fx.dispose();
      items = [];
      input.disconnect();
      output.disconnect();
    },
  };
}
