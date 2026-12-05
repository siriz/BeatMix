// Parses and validates a pasted AI reply (beatmix-ai format, guide §5.3) against the current state.
// Nothing here executes anything: JSON.parse + explicit field checks. Partial problems become warnings
// so the valid parts can still be applied; fatal problems throw.
import { extractJson, decodeSteps, fitSteps } from '../state/storage.js';
import { normalizeChain } from '../audio/fx/index.js';
import { ALL_INSTRUMENTS, uniqueTrackId, pickColor } from '../data/kit.js';
import { t } from '../i18n/index.js';

const MODES = ['full', 'parts', 'layer', 'variation', 'fx'];

// "new:<name>" → the closest built-in or extra instrument.
const NEW_TRACK_RULES = [
  [/shaker|maraca|cabasa|egg/i, 'shaker'], [/tambour|jingle/i, 'tamb'], [/cowbell|agogo/i, 'cowbell'], [/clave|block|wood/i, 'clave'],
  [/808|sub|boom/i, 'subkick'], [/riser|sweep|noise|whoosh|uplift/i, 'riser'], [/zap|laser|blip|drop/i, 'zap'],
  [/open/i, 'hhopen'], [/hat|tick/i, 'hhclosed'], [/clap|snap/i, 'clap'],
  [/rim|stick|side|click|guiro/i, 'stick'], [/low|floor|surdo|djembe/i, 'tomlo'],
  [/conga|bongo|tom|perc|timbale|tabla/i, 'tomhi'], [/kick|bass/i, 'kick'], [/snare/i, 'snare'],
  [/crash|cymbal|splash|china|fx/i, 'crash'], [/ride|bell/i, 'ride'],
];
export function mapNewTrack(name) {
  for (const [re, id] of NEW_TRACK_RULES) if (re.test(name)) return id;
  return 'stick';
}

/**
 * @returns {{ mode, bpm?, swing?, layerName?, tracks: [{ id, isNew, name, kitId, steps }], fx?: { master, tracks }, warnings: string[] }}
 */
export function parseAiResponse(text, state) {
  const data = extractJson(text);
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error(t('parse.notObject'));
  const warnings = [];
  if (data.format !== 'beatmix-ai') warnings.push(t('ai.parse.badFormat', { format: data.format ?? '-' }));
  const mode = MODES.includes(data.mode) ? data.mode : (data.fx && !data.tracks ? 'fx' : 'full');
  if (!MODES.includes(data.mode)) warnings.push(t('ai.parse.badMode', { mode }));
  const total = state.stepsPerBar * state.bars;
  const result = { mode, warnings, tracks: [] };

  if (Number.isFinite(+data.bpm) && +data.bpm >= 40 && +data.bpm <= 240) result.bpm = Math.round(+data.bpm);
  if (Number.isFinite(+data.swing) && +data.swing >= 0 && +data.swing <= 100) result.swing = Math.round(+data.swing);
  if (typeof data.layerName === 'string' && data.layerName.trim()) result.layerName = data.layerName.trim().slice(0, 40);

  if (mode !== 'fx') {
    if (!Array.isArray(data.tracks)) throw new Error(t('parse.noTracks'));
    const seen = new Set();
    data.tracks.forEach((raw, i) => {
      const id = typeof raw?.id === 'string' ? raw.id.trim() : '';
      if (!id) { warnings.push(t('parse.trackNoId', { i: i + 1 })); return; }
      if (seen.has(id)) { warnings.push(t('parse.trackDupId', { id })); return; }
      seen.add(id);
      let entry;
      if (id.startsWith('new:')) {
        const name = id.slice(4).trim() || 'Percussion';
        const kitId = mapNewTrack(name);
        entry = { id, isNew: true, name: name.charAt(0).toUpperCase() + name.slice(1), kitId };
      } else if (state.tracks.some((t) => t.id === id)) {
        entry = { id, isNew: false };
      } else {
        // Unknown id: try to interpret it as an instrument name so the reply is still usable.
        const kitId = mapNewTrack(id);
        warnings.push(t('ai.parse.unknownTrack', { id, kitId }));
        entry = { id: `new:${id}`, isNew: true, name: id, kitId };
      }
      const decoded = decodeSteps(raw.steps);
      if (!decoded.length) { warnings.push(t('ai.parse.noSteps', { id })); return; }
      if (decoded.length !== total) warnings.push(t(decoded.length < total ? 'ai.parse.stepsTiled' : 'ai.parse.stepsCut', { id, n: decoded.length, total }));
      entry.steps = fitSteps(decoded, total);
      result.tracks.push(entry);
    });
    if (!result.tracks.length) throw new Error(t('ai.parse.noUsableTracks'));
  }

  if (data.fx && typeof data.fx === 'object') {
    const fx = { master: normalizeChain(data.fx.master, warnings, 'FX master: '), tracks: {} };
    for (const [id, chain] of Object.entries(data.fx.tracks ?? {})) {
      if (!state.tracks.some((x) => x.id === id)) { warnings.push(t('ai.parse.fxTrackMissing', { id })); continue; }
      fx.tracks[id] = normalizeChain(chain, warnings, `FX ${id}: `);
    }
    result.fx = fx;
  } else if (mode === 'fx') {
    throw new Error(t('ai.parse.noFx'));
  }
  return result;
}

// ---- Applying a parsed result to the document ----------------------------------------------

function makeTrackFromKit(kitId, name, state, steps) {
  const def = ALL_INSTRUMENTS.find((d) => d.id === kitId) ?? ALL_INSTRUMENTS[0];
  const existing = state.tracks.find((t) => t.id === kitId);
  const base = existing ?? {
    id: def.id, name: def.name, file: def.file, sample: def.sample ?? null, useSynth: false, synth: def.synth,
    colorIndex: def.colorIndex, gain: 0, pan: 0, pitch: 0, mute: false, solo: false, layerId: null, fxChain: [],
  };
  return {
    ...base, id: uniqueTrackId(kitId, state.tracks), name: name ?? base.name, mute: false, solo: false, layerId: null, fxChain: [],
    colorIndex: pickColor(state.tracks, existing ? null : def.colorIndex),
    steps: steps.map((s) => ({ ...s })),
  };
}

/**
 * @param {'replace'|'layer'|'emptyOnly'} how
 * @returns partial document { tracks, layers?, bpm?, swing?, masterFxChain? } and the ids of touched tracks
 */
export function applyAiResult(state, result, { how = 'replace', applyTempo = false } = {}) {
  let tracks = state.tracks.map((t) => ({ ...t }));
  let layers = state.layers ?? [];
  const touched = [];
  const skipped = [];
  const nextState = () => ({ ...state, tracks, layers });

  if (result.tracks.length) {
    let layerId = null;
    if (how === 'layer') {
      const n = layers.length + 1;
      layerId = `layer_${Date.now().toString(36)}${n}`;
      layers = [...layers, { id: layerId, name: result.layerName ?? `AI Layer ${n}`, colorIndex: (7 + n) % 12, mute: false, solo: false, gain: 0 }];
    }
    for (const r of result.tracks) {
      const existing = !r.isNew && tracks.find((t) => t.id === r.id);
      if (how === 'layer') {
        // Layer mode never touches existing tracks: every result becomes a new track in the new layer.
        const src = existing ?? null;
        const nt = src
          ? { ...src, id: uniqueTrackId(src.id, tracks), layerId, mute: false, solo: false, fxChain: [], steps: r.steps.map((s) => ({ ...s })) }
          : { ...makeTrackFromKit(r.kitId, r.name, nextState(), r.steps), layerId };
        tracks.push(nt);
        touched.push(nt.id);
      } else if (existing) {
        if (how === 'emptyOnly' && existing.steps.some((s) => s.on)) { skipped.push(existing.name); continue; }
        tracks = tracks.map((t) => (t.id === r.id ? { ...t, steps: r.steps.map((s) => ({ ...s })) } : t));
        touched.push(r.id);
      } else {
        const nt = makeTrackFromKit(r.kitId, r.name, nextState(), r.steps);
        tracks.push(nt);
        touched.push(nt.id);
      }
    }
  }

  const doc = { tracks, layers };
  if (applyTempo) {
    if (result.bpm) doc.bpm = result.bpm;
    if (result.swing != null) doc.swing = result.swing;
  }
  if (result.fx && result.mode === 'fx') {
    doc.masterFxChain = result.fx.master;
    doc.tracks = doc.tracks.map((t) => (result.fx.tracks[t.id] ? { ...t, fxChain: result.fx.tracks[t.id] } : t));
    touched.push(...Object.keys(result.fx.tracks));
  }
  return { doc, touched: [...new Set(touched)], skipped };
}
