// Track tools: "+ Add track" menu (kit + extra percussion/FX synths + audio file), sample replacement
// (bundled library, user uploads kept in IndexedDB), drag & drop import.
import { showMenu } from './menu.js';
import { toast } from './toast.js';
import { confirmDialog } from './dialog.js';
import { DEFAULT_KIT, EXTRA_INSTRUMENTS, ALL_INSTRUMENTS, SAMPLE_LIBRARY, createTrack, uniqueTrackId, pickColor } from '../data/kit.js';
import { mapNewTrack } from '../ai/responseParser.js';
import { putSample, listSamples, deleteSample, newSampleId, resolveSampleUrl, isUserSample } from '../state/samples.js';
import { t } from '../i18n/index.js';

const MAX_SAMPLE_BYTES = 10 * 1024 * 1024;
const AUDIO_EXT = /\.(wav|mp3|ogg|oga|flac|m4a|aac|aiff?|webm)$/i;

export function createTrackTools({ store, engine }) {
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'audio/*,.wav,.mp3,.ogg,.flac,.m4a,.aif,.aiff';
  fileInput.hidden = true;
  fileInput.setAttribute('aria-hidden', 'true');
  document.body.appendChild(fileInput);
  let pendingTarget = null; // track id, or null for "new track from file"
  fileInput.addEventListener('change', () => {
    const f = fileInput.files?.[0];
    fileInput.value = '';
    if (f) importFile(f, pendingTarget);
  });

  async function loadSample(path) {
    if (!engine.ctx || engine.buffers.has(path)) return;
    const { failed } = await engine.loadSamples([{ sample: path }], resolveSampleUrl);
    if (failed.length) toast(t('sample.loadFailedSynth'), 'warning');
    else store.update((st) => ({ ...st })); // refresh mini waveforms
  }

  function addTrack(def, extra = {}) {
    const s = store.get();
    if (s.locked) { toast(t('common.locked'), 'warning'); return null; }
    const tr = createTrack(def, s.stepsPerBar * s.bars);
    tr.id = uniqueTrackId(def.id, s.tracks);
    tr.colorIndex = pickColor(s.tracks, def.colorIndex);
    Object.assign(tr, extra);
    store.update((st) => ({ ...st, tracks: [...st.tracks, tr], selectedTrackId: tr.id }));
    if (tr.sample) loadSample(tr.sample);
    toast(t('track.added', { name: tr.name }));
    return tr;
  }

  function addMenu(anchor) {
    const item = (def) => ({ label: def.name, icon: def.synth, onSelect: () => addTrack(def) });
    showMenu(anchor, [
      { header: t('track.addKit') },
      ...DEFAULT_KIT.map(item),
      { header: t('track.addExtra') },
      ...EXTRA_INSTRUMENTS.map(item),
      { sep: true },
      { label: t('track.addFromFile'), icon: 'upload', onSelect: () => pickFile(null) },
    ], { dense: true });
  }

  async function sampleMenu(track, anchor) {
    const base = track.id.replace(/-\d+$/, '');
    const fits = SAMPLE_LIBRARY.filter((s) => s.fits.includes(base));
    const others = SAMPLE_LIBRARY.filter((s) => !s.fits.includes(base));
    const users = await listSamples().catch(() => []);
    const use = (path, name) => {
      store.updateTrack(track.id, (x) => ({ ...x, sample: path, file: name, useSynth: false }));
      loadSample(path);
      toast(`${track.name}: ${name}`);
    };
    const entry = (s) => ({ label: s.name, icon: track.sample === s.path ? 'check' : undefined, onSelect: () => use(s.path, s.file) });
    showMenu(anchor, [
      ...(fits.length ? [{ header: t('sample.forInstrument') }, ...fits.map(entry)] : []),
      { header: fits.length ? t('sample.others') : t('sample.builtin') },
      ...others.map(entry),
      ...(users.length ? [{ header: t('sample.mine') }, ...users.map((u) => ({ label: u.name, icon: track.sample === u.id ? 'check' : 'music', onSelect: () => use(u.id, u.name) }))] : []),
      { sep: true },
      { label: t('sample.loadFile'), icon: 'upload', onSelect: () => pickFile(track.id) },
      ...(isUserSample(track.sample) ? [{ label: t('sample.deleteMine'), icon: 'trash', danger: true, onSelect: () => removeUserSample(track.sample) }] : []),
      { sep: true },
      { label: track.useSynth ? t('track.useSample') : t('track.useSynth'), icon: 'waveform', disabled: !track.sample, onSelect: () => store.updateTrack(track.id, (x) => ({ ...x, useSynth: !x.useSynth })) },
    ], { dense: true });
  }

  function pickFile(trackId) {
    pendingTarget = trackId;
    fileInput.click();
  }

  async function importFile(file, trackId = null) {
    if (!file.type.startsWith('audio/') && !AUDIO_EXT.test(file.name)) return toast(t('sample.audioOnly'), 'warning');
    if (file.size > MAX_SAMPLE_BYTES) return toast(t('sample.tooLarge'), 'warning');
    if (store.get().locked) return toast(t('common.locked'), 'warning');
    await engine.resume();
    let buffer;
    try {
      buffer = await engine.ctx.decodeAudioData(await file.arrayBuffer());
    } catch {
      return toast(t('sample.decodeFailed'), 'danger');
    }
    const id = newSampleId();
    const name = file.name.replace(/\.[^.]+$/, '').slice(0, 40);
    try {
      await putSample({ id, name, type: file.type, blob: file, addedAt: Date.now() });
    } catch (err) {
      console.warn('sample store failed:', err);
      toast(t('sample.storeFailed'), 'warning');
    }
    engine.buffers.set(id, buffer);
    if (trackId) {
      store.updateTrack(trackId, (x) => ({ ...x, sample: id, file: name, useSynth: false }));
      toast(t('sample.replaced', { name, secs: buffer.duration.toFixed(2) }), 'success');
    } else {
      const def = ALL_INSTRUMENTS.find((d) => d.id === mapNewTrack(name)) ?? DEFAULT_KIT[0];
      addTrack({ ...def, name }, { sample: id, file: name });
    }
  }

  async function removeUserSample(id) {
    const ok = await confirmDialog({ title: t('sample.deleteTitle'), message: t('sample.deleteMessage'), confirmLabel: t('common.delete'), danger: true });
    if (!ok) return;
    try { await deleteSample(id); } catch { /* ignore */ }
    engine.buffers.delete(id);
    store.update((st) => ({ ...st, tracks: st.tracks.map((x) => (x.sample === id ? { ...x, sample: null, file: null } : x)) }));
    toast(t('sample.deleted'));
  }

  return { addTrack, addMenu, sampleMenu, importFile, pickFile };
}
