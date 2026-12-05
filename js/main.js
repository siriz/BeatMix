import { createStore, docChanged } from './state/store.js';
import { Engine } from './audio/engine.js';
import { createSequencer } from './ui/sequencer.js';
import { createTransport, loadPattern } from './ui/transport.js';
import { createControls } from './ui/controls.js';
import { createLibrary } from './ui/library.js';
import { createShortcuts, openShortcutHelp } from './ui/shortcuts.js';
import { createDrawer } from './ui/drawer.js';
import { createFxPanel } from './ui/fxPanel.js';
import { createAiPanel } from './ui/aiPanel.js';
import { createLayers } from './ui/layers.js';
import { createTrackTools } from './ui/tracks.js';
import { shouldOnboard, startOnboarding } from './ui/onboarding.js';
import { showMenu } from './ui/menu.js';
import { icon } from './ui/icons.js';
import { PATTERNS } from './data/presets.js';
import { readAutosave, writeAutosave, deserialize, decodeShare } from './state/storage.js';
import { resolveSampleUrl } from './state/samples.js';
import { toast } from './ui/toast.js';
import { t, LOCALES, getLocale, setLocale, localeName, onLocaleChange, applyStatic } from './i18n/index.js';

// Static HTML strings first: every module below reads t() while it builds its DOM.
applyStatic();
const appEl = document.getElementById('app');
appEl.dataset.tooSmall = t('app.tooSmall');

const store = createStore({
  patternName: 'Untitled',
  bpm: 120,
  swing: 0,
  timeSignature: '4/4',
  resolution: 16,
  stepsPerBar: 16,
  bars: 1,
  playing: false,
  playFrom: 0,        // position marker: where Play starts (ruler click / ⏮ / Home)
  locked: false,
  dirty: false,
  selectedTrackId: null,
  selectedStep: 0,
  savedId: null,
  tracks: [],
  layers: [],
  masterFxChain: [],
  song: { mode: 'buildup', loop: true, seed: 0 },
  previewing: false,
  previewIds: [],
});

const engine = new Engine();
engine.getState = store.get;
window.beatmix = { store, engine }; // debugging / browser checks

const drawer = createDrawer();
const fxPanel = createFxPanel({ store, drawer });
const aiPanel = createAiPanel({ store, engine, drawer });
drawer.initDock(); // wide screens: Master FX docked on the right; narrow: collapsed to the edge tab
const layers = createLayers({ store });
const trackTools = createTrackTools({ store, engine });

const sequencer = createSequencer({
  root: document.getElementById('grid'),
  scroller: document.getElementById('gridScroll'),
  rulerTrack: document.getElementById('rulerTrack'),
  playheadEl: document.getElementById('playhead'),
  emptyEl: document.getElementById('gridEmpty'),
  store,
  engine,
  // Ruler click: pause (if playing) and move the position marker there; Play resumes from it.
  onSeek: (step) => {
    if (engine.playing) engine.stop();
    store.set({ playFrom: step, playing: false });
  },
  onTrackFx: (id) => { store.set({ selectedTrackId: id }); fxPanel.openTrack(); },
  extraMenuItems: (track) => layers.trackMenuItems(track),
  onAddTrack: (anchor) => trackTools.addMenu(anchor),
  onSampleMenu: (track, anchor) => trackTools.sampleMenu(track, anchor),
  onDropFile: (trackId, file) => trackTools.importFile(file, trackId),
});
const transport = createTransport({ store, engine });
const controls = createControls({ store, engine });
const library = createLibrary({ store });
createShortcuts({ store, engine, transport, sequencer, library, drawer, ai: aiPanel });
document.getElementById('helpBtn').addEventListener('click', openShortcutHelp);
document.getElementById('trackFxBtn').addEventListener('click', () => drawer.toggle('track'));

// ---- Language switch (footer): persisted, applied live without a reload ----
const langBtn = document.getElementById('langBtn');
function renderLangBtn() {
  langBtn.innerHTML = `${icon('globe')}<span>${localeName()}</span>`;
  langBtn.title = t('lang.title');
  langBtn.setAttribute('aria-label', t('lang.title'));
}
langBtn.addEventListener('click', () => showMenu(langBtn, LOCALES.map((l) => ({
  label: l.name, icon: l.id === getLocale() ? 'check' : undefined, meta: l.id.toUpperCase(), onSelect: () => setLocale(l.id),
}))));
renderLangBtn();
onLocaleChange(() => {
  applyStatic();
  appEl.dataset.tooSmall = t('app.tooSmall');
  renderLangBtn();
  transport.relabel();
  controls.relabel();
  sequencer.relabel();
  layers.relabel();
  fxPanel.relabel();
  aiPanel.relabel();
  lastBar = -1;
  store.update((s) => ({ ...s })); // re-render everything that reads t() during render
  drawer.render(store.get());
});

// Playhead / progress bypass the store (16th-note rate). The live region announces bars only.
const liveBar = document.getElementById('liveBar');
let lastBar = -1;
engine.onStep = (step) => {
  sequencer.setPlayhead(step);
  const state = store.get();
  controls.setProgress(step, state);
  const bar = step < 0 ? -1 : Math.floor(step / state.stepsPerBar) + 1;
  if (bar !== lastBar) {
    lastBar = bar;
    liveBar.textContent = bar > 0 ? t('live.bar', { n: bar }) : '';
  }
};
engine.onStop = () => store.set({ playing: false });

const trackFxBadge = document.getElementById('trackFxBadge');
const failedSamples = new Set();
// The bundled sample pack (drum-assets/) is optional: public copies ship without it and play the synth voices.
// When none of it loads that is a normal state, not an error — say so once, calmly, and stay quiet afterwards.
let samplePackMissing = false;
const isBundled = (f) => String(f).startsWith('drum-assets/');
function notePackMissing(failed) {
  const missing = failed.some(isBundled) && ![...engine.buffers.keys()].some(isBundled);
  if (missing && !samplePackMissing) toast(t('sample.packMissing'), 'info', 5000);
  if (missing) samplePackMissing = true;
  return missing;
}
let loadingSamples = false;
store.subscribe((state) => {
  if (engine.ctx) {
    engine.syncTracks(state.tracks, state);
    engine.syncFx(state);
    loadMissingSamples(state);
  }
  sequencer.render(state);
  transport.render(state);
  controls.render(state);
  library.render(state);
  layers.render(state);
  drawer.render(state);
  const trackCount = state.tracks.find((x) => x.id === state.selectedTrackId)?.fxChain?.length ?? 0;
  trackFxBadge.hidden = !trackCount;
  trackFxBadge.textContent = trackCount;
});

// Samples referenced by the document but not decoded yet (after import / share link / sample swap).
async function loadMissingSamples(state) {
  if (loadingSamples) return;
  const missing = state.tracks.filter((x) => x.sample && !engine.buffers.has(x.sample) && !failedSamples.has(x.sample));
  if (!missing.length) return;
  loadingSamples = true;
  try {
    const { failed } = await engine.loadSamples(missing, resolveSampleUrl);
    for (const f of failed) { console.warn('sample load failed:', f); failedSamples.add(String(f).split(':')[0]); }
    for (const x of missing) if (!engine.buffers.has(x.sample)) failedSamples.add(x.sample);
    const packMissing = notePackMissing(failed);
    const reportable = packMissing ? failed.filter((f) => !isBundled(f)) : failed;
    if (reportable.length) toast(t('sample.missingFallback', { n: reportable.length }), 'warning');
  } finally {
    loadingSamples = false;
  }
  store.update((s) => ({ ...s })); // redraw waveforms
}

// ---- Audio gate (autoplay policy) ----
const gate = document.getElementById('audioGate');
async function unlockAudio() {
  await engine.resume();
  engine.syncTracks(store.get().tracks, store.get());
  engine.syncFx(store.get());
  gate.hidden = true;
  document.removeEventListener('pointerdown', unlockAudio, true);
  document.removeEventListener('keydown', unlockAudio, true);
  loadSamples();
  if (shouldOnboard()) setTimeout(startOnboarding, 700);
}

async function loadSamples() {
  const tracks = store.get().tracks;
  const { loaded, failed } = await engine.loadSamples(tracks, resolveSampleUrl);
  for (const f of failed) console.warn('sample load failed:', f);
  for (const x of tracks) if (x.sample && !engine.buffers.has(x.sample)) failedSamples.add(x.sample);
  if (notePackMissing(failed)) { /* announced once by notePackMissing */ }
  else if (failed.length) toast(t('sample.loadFailedN', { n: failed.length }), 'warning');
  else if (loaded) toast(t('sample.loadedN', { n: loaded }), 'success');
  store.update((s) => ({ ...s })); // re-render waveforms with the decoded audio
}
document.addEventListener('pointerdown', unlockAudio, true);
document.addEventListener('keydown', unlockAudio, true);

// ---- Master meter ----
const meterBars = [...document.querySelectorAll('.meter__bar')];
function meterLoop() {
  const { level, clip } = engine.readLevel();
  for (const bar of meterBars) {
    bar.querySelector('.meter__fill').style.height = `${Math.round(level * 100)}%`;
    bar.classList.toggle('meter__bar--clip', clip);
  }
  requestAnimationFrame(meterLoop);
}
meterLoop();

// ---- Initial pattern: a share link wins, then the autosaved session, else the first built-in ----
function applyDocument(doc, { dirty, ui = {} }) {
  store.update((s) => ({
    ...s,
    ...doc,
    locked: !!ui.locked,
    savedId: ui.savedId ?? null,
    selectedStep: 0,
    playFrom: 0,
    selectedTrackId: doc.tracks.some((x) => x.id === ui.selectedTrackId) ? ui.selectedTrackId : doc.tracks[doc.tracks.length - 1].id,
  }), { history: false, dirty });
}

async function loadFromShareLink() {
  const m = location.hash.match(/^#p=([\w-]+)$/);
  if (!m) return false;
  try {
    const { doc, warnings } = deserialize(await decodeShare(m[1]));
    applyDocument(doc, { dirty: true });
    history.replaceState(null, '', location.pathname + location.search);
    toast(t('share.opened', { name: doc.patternName }), 'success', 5000);
    if (warnings.length) console.warn('share link warnings:', warnings);
    return true;
  } catch (err) {
    console.warn('share link failed:', err);
    toast(t('share.openFailed', { error: err.message }), 'danger', 5000);
    return false;
  }
}

function restoreSession() {
  const saved = readAutosave();
  if (!saved) return false;
  try {
    const { doc, warnings } = deserialize(saved.data);
    applyDocument(doc, { dirty: !!saved.ui?.dirty, ui: saved.ui ?? {} });
    if (warnings.length) console.warn('autosave restore warnings:', warnings);
    toast(t('session.restored', { name: doc.patternName }));
    return true;
  } catch (err) {
    console.warn('autosave restore failed:', err);
    return false;
  }
}

if (!(await loadFromShareLink()) && !restoreSession()) loadPattern(store, PATTERNS[0]);
store.clearHistory();

// ---- Autosave (debounced) whenever the document or its save state changes ----
let autosaveTimer = 0;
let autosaveWarned = false;
store.subscribe((state, prev) => {
  if (state.previewing) return; // AI preview is temporary; never persist it
  if (!docChanged(prev, state) && prev.dirty === state.dirty && prev.locked === state.locked && prev.savedId === state.savedId) return;
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    try {
      writeAutosave(store.get());
    } catch (err) {
      if (!autosaveWarned) toast(t('session.autosaveFailed'), 'warning');
      autosaveWarned = true;
      console.warn('autosave failed:', err);
    }
  }, 400);
});
