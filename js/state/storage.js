// Pattern serialization (JSON export/import), autosave and the named-pattern library (localStorage).
// Everything pasted or loaded is treated as data only: JSON.parse + validation, never executed.
//
// Format history:  v1 — pattern/tempo/song/tracks.  v2 — + tracks[].fxChain, masterFxChain, layers, tracks[].layerId.
// Older files load with defaults for the missing fields.

import { DEFAULT_KIT } from '../data/kit.js';
import { parseSteps } from '../data/presets.js';
import { SYNTHS } from '../audio/sampler.js';
import { TIME_SIGNATURES, RESOLUTIONS, stepsPerBarFor } from '../audio/timing.js';
import { normalizeChain } from '../audio/fx/index.js';
import { t } from '../i18n/index.js';

export const FORMAT = 'beatmix';
export const FORMAT_VERSION = 2;
const AUTOSAVE_KEY = 'beatmix:autosave';
const LIBRARY_KEY = 'beatmix:library';

const num = (v, lo, hi, def) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : def);
const OFF = () => ({ on: false, velocity: 0.8 });

// Steps are stored as a velocity array: 0 = off, otherwise 0.01–1 (same shape as the AI exchange format).
export function encodeSteps(steps) {
  return steps.map((s) => (s.on ? +num(s.velocity, 0.01, 1, 0.8).toFixed(2) : 0));
}

// Accepts the velocity array, the "x.oX" notation, or the verbose [{on, velocity}] form.
export function decodeSteps(value) {
  if (typeof value === 'string') return parseSteps(value);
  if (!Array.isArray(value)) return [];
  return value.map((v) => {
    if (typeof v === 'number') return v > 0 ? { on: true, velocity: num(v, 0.01, 1, 0.8) } : OFF();
    if (v && typeof v === 'object') return { on: !!v.on, velocity: num(v.velocity, 0.01, 1, 0.8) };
    return OFF();
  });
}

// Tile a shorter pattern / truncate a longer one so it fits `length` steps.
export function fitSteps(steps, length) {
  if (!steps.length) return Array.from({ length }, OFF);
  return Array.from({ length }, (_, i) => ({ ...steps[i % steps.length] }));
}

const serializeFx = (chain) => (chain ?? []).map((fx) => ({ id: fx.id, type: fx.type, enabled: fx.enabled !== false, params: { ...fx.params } }));

export function serialize(state) {
  return {
    format: FORMAT,
    version: FORMAT_VERSION,
    name: state.patternName,
    bpm: state.bpm,
    swing: state.swing,
    timeSignature: state.timeSignature,
    resolution: state.resolution,
    stepsPerBar: state.stepsPerBar,
    bars: state.bars,
    song: { mode: state.song.mode, loop: !!state.song.loop, seed: state.song.seed ?? 0 },
    layers: (state.layers ?? []).map((l) => ({ id: l.id, name: l.name, colorIndex: l.colorIndex, mute: !!l.mute, solo: !!l.solo, gain: l.gain ?? 0 })),
    tracks: state.tracks.map((t) => ({
      id: t.id, name: t.name, file: t.file ?? null, sample: t.sample ?? null, useSynth: !!t.useSynth, synth: t.synth,
      colorIndex: t.colorIndex, gain: t.gain, pan: t.pan, pitch: t.pitch, mute: !!t.mute, solo: !!t.solo,
      layerId: t.layerId ?? null,
      fxChain: serializeFx(t.fxChain),
      steps: encodeSteps(t.steps),
    })),
    masterFxChain: serializeFx(state.masterFxChain),
  };
}

function normalizeLayers(raw, warnings) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  raw.forEach((l, i) => {
    const id = typeof l?.id === 'string' && l.id.trim() ? l.id.trim() : '';
    if (!id || seen.has(id)) { warnings.push(t('parse.layerNoId', { i: i + 1 })); return; }
    seen.add(id);
    out.push({
      id,
      name: typeof l.name === 'string' && l.name.trim() ? l.name.trim().slice(0, 40) : `Layer ${out.length + 1}`,
      colorIndex: Math.round(num(l.colorIndex, 0, 11, (out.length + 8) % 12)),
      mute: !!l.mute,
      solo: !!l.solo,
      gain: num(l.gain, -40, 12, 0),
    });
  });
  return out.slice(0, 16);
}

/**
 * Validates + normalizes a parsed JSON object into document fields.
 * @returns {{ doc: object, warnings: string[] }}  throws Error(message) when unusable
 */
export function deserialize(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error(t('parse.notObject'));
  const warnings = [];
  if (data.version != null && +data.version > FORMAT_VERSION) warnings.push(t('parse.newerVersion', { v: data.version, cur: FORMAT_VERSION }));
  if (!Array.isArray(data.tracks) || !data.tracks.length) throw new Error(t('parse.noTracks'));

  let timeSignature = String(data.timeSignature ?? '4/4');
  if (!TIME_SIGNATURES.includes(timeSignature)) { warnings.push(t('parse.badSignature', { sig: timeSignature })); timeSignature = '4/4'; }
  let resolution = +data.resolution;
  if (!RESOLUTIONS.includes(resolution)) {
    // Older/foreign files: infer from stepsPerBar (4/4 with 16 steps → 1/16).
    const spb = num(data.stepsPerBar, 1, 128, 16);
    resolution = RESOLUTIONS.find((r) => stepsPerBarFor(timeSignature, r) === spb) ?? 16;
    if (stepsPerBarFor(timeSignature, resolution) !== spb) warnings.push(t('parse.badSpb', { spb }));
  }
  const stepsPerBar = stepsPerBarFor(timeSignature, resolution);
  const bars = Math.round(num(data.bars, 1, 400, 1));
  const total = stepsPerBar * bars;
  const mode = ['loop', 'buildup', 'variation', 'both'].includes(data.song?.mode) ? data.song.mode : 'buildup';
  const layers = normalizeLayers(data.layers, warnings);
  const layerIds = new Set(layers.map((l) => l.id));

  const seen = new Set();
  const tracks = [];
  data.tracks.forEach((raw, i) => {
    if (!raw || typeof raw !== 'object') { warnings.push(t('parse.trackBadShape', { i: i + 1 })); return; }
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    if (!id) { warnings.push(t('parse.trackNoId', { i: i + 1 })); return; }
    if (seen.has(id)) { warnings.push(t('parse.trackDupId', { id })); return; }
    seen.add(id);
    const def = DEFAULT_KIT.find((d) => d.id === id || d.id === id.replace(/-\d+$/, '')) ?? {};
    let synth = typeof raw.synth === 'string' ? raw.synth : def.synth;
    if (!SYNTHS[synth]) { warnings.push(t('parse.unknownSynth', { id, synth: raw.synth ?? '-', fallback: def.synth ?? 'kick' })); synth = def.synth ?? 'kick'; }
    const decoded = decodeSteps(raw.steps);
    if (raw.steps != null && decoded.length !== total) warnings.push(t('parse.stepsFitted', { id, n: decoded.length, total }));
    const layerId = typeof raw.layerId === 'string' && layerIds.has(raw.layerId) ? raw.layerId : null;
    if (raw.layerId && !layerId) warnings.push(t('parse.missingLayer', { id, layer: raw.layerId }));
    tracks.push({
      id,
      name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 40) : def.name ?? id,
      file: typeof raw.file === 'string' ? raw.file : def.file ?? null,
      sample: typeof raw.sample === 'string' ? raw.sample : raw.sample === null ? null : def.sample ?? null,
      useSynth: !!raw.useSynth,
      synth,
      colorIndex: Math.round(num(raw.colorIndex, 0, 11, def.colorIndex ?? i % 12)),
      gain: num(raw.gain, -40, 6, 0),
      pan: num(raw.pan, -1, 1, 0),
      pitch: Math.round(num(raw.pitch, -12, 12, 0)),
      mute: !!raw.mute,
      solo: !!raw.solo,
      layerId,
      fxChain: normalizeChain(raw.fxChain, warnings, t('parse.trackPrefix', { id })),
      steps: fitSteps(decoded, total),
    });
  });
  if (!tracks.length) throw new Error(t('parse.noUsableTracks'));

  return {
    doc: {
      patternName: typeof data.name === 'string' && data.name.trim() ? data.name.trim().slice(0, 80) : 'Imported',
      bpm: Math.round(num(data.bpm, 40, 240, 120)),
      swing: Math.round(num(data.swing, 0, 100, 0)),
      timeSignature, resolution, stepsPerBar, bars,
      song: { mode, loop: data.song?.loop !== false, seed: Math.round(num(data.song?.seed, 0, 1e9, 0)) },
      layers,
      tracks,
      masterFxChain: normalizeChain(data.masterFxChain, warnings, t('parse.masterPrefix')),
    },
    warnings,
  };
}

// Pulls a JSON object out of free text (a ```json fence or the outermost braces), as guide §2.8 describes.
export function extractJson(text) {
  const src = String(text ?? '').trim();
  if (!src) throw new Error(t('parse.empty'));
  const fence = src.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fence ? fence[1] : src.slice(src.indexOf('{'), src.lastIndexOf('}') + 1);
  if (!candidate) throw new Error(t('parse.noJson'));
  try {
    return JSON.parse(candidate);
  } catch (err) {
    throw new Error(t('parse.jsonFailed', { error: err.message }));
  }
}

// ---- Share links: #p=<z|r><base64url payload>  (z = deflate-raw compressed JSON, r = raw JSON) ----
function toB64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64Url(str) {
  const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export async function encodeShare(state) {
  const bytes = new TextEncoder().encode(JSON.stringify(serialize(state)));
  if (typeof CompressionStream !== 'undefined') {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return `z${toB64Url(new Uint8Array(await new Response(stream).arrayBuffer()))}`;
  }
  return `r${toB64Url(bytes)}`;
}
export async function decodeShare(payload) {
  const flag = payload[0];
  const bytes = fromB64Url(payload.slice(1));
  if (flag === 'z') {
    if (typeof DecompressionStream === 'undefined') throw new Error(t('share.noDecompress'));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return JSON.parse(await new Response(stream).text());
  }
  if (flag === 'r') return JSON.parse(new TextDecoder().decode(bytes));
  throw new Error(t('share.unknownFormat'));
}

// ---- localStorage helpers (quota / privacy-mode errors propagate to the caller) ----
export function readJson(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}
export function writeJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

export function writeAutosave(state) {
  writeJson(AUTOSAVE_KEY, {
    version: FORMAT_VERSION,
    savedAt: new Date().toISOString(),
    data: serialize(state),
    ui: { locked: !!state.locked, dirty: !!state.dirty, selectedTrackId: state.selectedTrackId, savedId: state.savedId ?? null },
  });
}
export function readAutosave() {
  const v = readJson(AUTOSAVE_KEY);
  return v && v.data ? v : null;
}

export function loadLibrary() {
  const list = readJson(LIBRARY_KEY);
  return Array.isArray(list) ? list.filter((e) => e && e.id && e.data) : [];
}
export function saveLibrary(list) {
  writeJson(LIBRARY_KEY, list);
}
export function upsertEntry(entry) {
  const list = loadLibrary();
  const i = list.findIndex((e) => e.id === entry.id);
  if (i >= 0) list[i] = entry; else list.unshift(entry);
  saveLibrary(list);
  return list;
}
export function deleteEntry(id) {
  const list = loadLibrary().filter((e) => e.id !== id);
  saveLibrary(list);
  return list;
}
export function newEntryId(prefix = 'p') {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
