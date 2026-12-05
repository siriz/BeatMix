// Pub/sub store with undo/redo over the "document" part of the state.
// Document keys are what gets saved/exported; the rest (playing, locked, selection…) is UI state.

export const DOC_KEYS = ['patternName', 'bpm', 'swing', 'timeSignature', 'resolution', 'stepsPerBar', 'bars', 'song', 'tracks', 'masterFxChain', 'layers'];
const HISTORY_LIMIT = 100;
const MERGE_WINDOW_MS = 1500;

export function pickDocument(state) {
  const doc = {};
  for (const k of DOC_KEYS) doc[k] = state[k];
  return doc;
}

export function docChanged(a, b) {
  return DOC_KEYS.some((k) => a[k] !== b[k]);
}

export function createStore(initialState) {
  let state = initialState;
  const listeners = new Set();
  const undoStack = [];
  const redoStack = [];
  let lastTag = null;
  let lastChangeAt = 0;

  function emit(prev) {
    for (const fn of listeners) fn(state, prev);
  }

  // Keep the selection valid after tracks/steps change.
  function fixSelection(s) {
    const total = s.stepsPerBar * s.bars;
    const selectedTrackId = s.tracks.some((t) => t.id === s.selectedTrackId) ? s.selectedTrackId : s.tracks[0]?.id ?? null;
    const selectedStep = Math.max(0, Math.min(s.selectedStep ?? 0, total - 1));
    if (selectedTrackId === s.selectedTrackId && selectedStep === s.selectedStep) return s;
    return { ...s, selectedTrackId, selectedStep };
  }

  const store = {
    get: () => state,

    /**
     * opts.merge   tag — consecutive edits with the same tag (within 1.5 s) collapse into one undo step
     * opts.history false — don't record (used when restoring / previewing)
     * opts.dirty   override the automatic dirty flag (document edits mark dirty by default)
     */
    update(fn, opts = {}) {
      const prev = state;
      let next = fn(prev);
      if (next === prev) return;
      if (docChanged(prev, next)) {
        if (opts.history !== false) {
          const now = performance.now();
          const merge = opts.merge && opts.merge === lastTag && now - lastChangeAt < MERGE_WINDOW_MS && undoStack.length > 0;
          if (!merge) {
            undoStack.push(pickDocument(prev));
            if (undoStack.length > HISTORY_LIMIT) undoStack.shift();
            redoStack.length = 0;
          }
          lastTag = opts.merge ?? null;
          lastChangeAt = now;
        }
        next = fixSelection({ ...next, dirty: opts.dirty ?? true });
      } else if (opts.dirty !== undefined) {
        next = { ...next, dirty: opts.dirty };
      }
      state = next;
      emit(prev);
    },
    set(patch, opts) {
      store.update((s) => ({ ...s, ...patch }), opts);
    },
    updateTrack(id, fn, opts) {
      store.update((s) => ({ ...s, tracks: s.tracks.map((t) => (t.id === id ? fn(t) : t)) }), opts);
    },

    undo() {
      if (!undoStack.length) return false;
      const prev = state;
      redoStack.push(pickDocument(prev));
      state = fixSelection({ ...prev, ...undoStack.pop(), dirty: true });
      lastTag = null;
      emit(prev);
      return true;
    },
    redo() {
      if (!redoStack.length) return false;
      const prev = state;
      undoStack.push(pickDocument(prev));
      state = fixSelection({ ...prev, ...redoStack.pop(), dirty: true });
      lastTag = null;
      emit(prev);
      return true;
    },
    canUndo: () => undoStack.length > 0,
    canRedo: () => redoStack.length > 0,
    clearHistory() {
      undoStack.length = 0;
      redoStack.length = 0;
      lastTag = null;
    },

    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
  return store;
}

// ---- Layer-aware audibility / gain (layers: [{ id, name, colorIndex, mute, solo, gain }], track.layerId) ----

export function layerOf(track, state) {
  return track?.layerId && state?.layers ? state.layers.find((l) => l.id === track.layerId) ?? null : null;
}

export function isTrackAudible(track, tracks, state = null) {
  const layers = state?.layers ?? [];
  const layer = layerOf(track, state);
  if (layer?.mute) return false;
  const anyLayerSolo = layers.some((l) => l.solo);
  if (anyLayerSolo && !layer?.solo) return false;
  const anySolo = tracks.some((t) => t.solo);
  return anySolo ? track.solo : !track.mute;
}

export function trackGainDb(track, state = null) {
  return track.gain + (layerOf(track, state)?.gain ?? 0);
}
