import { icon } from './icons.js';
import { showMenu } from './menu.js';
import { PATTERNS, parseSteps } from '../data/presets.js';
import { createTrack, DEFAULT_KIT } from '../data/kit.js';
import { toast } from './toast.js';
import { randomizePattern } from '../audio/randomizer.js';
import { resampleSteps, resizeSteps } from '../audio/arranger.js';
import { renderSong, encodeWav, downloadBlob, exportSeconds } from '../audio/render.js';
import { formatTime, TIME_SIGNATURES, RESOLUTIONS, stepsPerBarFor, barsForDuration, timelineSeconds, totalSteps } from '../audio/timing.js';
import { serialize, encodeShare } from '../state/storage.js';
import { encodeMp3 } from '../audio/mp3.js';
import { t } from '../i18n/index.js';

// Built-in patterns are one bar of 4/4 at 1/16 with the default kit. Loading one keeps the timeline
// settings the user already made (duration in seconds, time signature, grid): the preset bar is
// re-gridded to the current meter and tiled across the whole length.
export function loadPattern(store, pattern) {
  store.update((s) => {
    const tracks = DEFAULT_KIT.map((def) => {
      const t0 = createTrack(def, 16);
      const str = pattern.tracks[def.id];
      if (str) t0.steps = parseSteps(str);
      return t0;
    });
    const bpm = pattern.bpm;
    const bars = Math.min(400, barsForDuration({ ...s, bpm }, timelineSeconds(s)));
    const regridded = resampleSteps(tracks, { fromSpb: 16, fromRes: 16, toSpb: s.stepsPerBar, toRes: s.resolution, bars: 1 });
    const tiled = resizeSteps(regridded, s.stepsPerBar, bars);
    return {
      ...s,
      patternName: pattern.name,
      bpm,
      swing: pattern.swing ?? 0,
      bars,
      tracks: tiled,
      savedId: null,
      selectedStep: 0,
      selectedTrackId: s.selectedTrackId && tiled.some((t0) => t0.id === s.selectedTrackId) ? s.selectedTrackId : tiled[tiled.length - 1].id,
    };
  }, { dirty: false });
}

export function newPattern(store) {
  loadPattern(store, { name: 'Untitled', bpm: 120, swing: 0, tracks: {} });
}

export function fileSafeName(name, fallback = 'beatmix') {
  return String(name).replace(/[^\w\-ㄱ-ㅣ가-힣ぁ-んァ-ヶ一-龠 ]+/g, '').trim() || fallback;
}

// The step playback starts from (the position marker), clamped to the timeline.
export function startStep(state) {
  return Math.max(0, Math.min(totalSteps(state) - 1, state.playFrom ?? 0));
}

export function createTransport({ store, engine }) {
  const actionsEl = document.getElementById('toolbarActions');
  const bpmInput = document.getElementById('bpmInput');
  const swingInput = document.getElementById('swingInput');
  const tapBtn = document.getElementById('tapBtn');
  const titleEl = document.getElementById('patternTitle');
  const sigSelect = document.getElementById('sigSelect');
  const resSelect = document.getElementById('resSelect');

  const tools = {};
  const toolDefs = [];
  const mkTool = (key, name, label, handler, titleKey = '') => {
    const b = document.createElement('button');
    b.className = 'tool' + (label ? '' : ' tool--icon');
    b.dataset.tool = key;
    b.innerHTML = label ? `${icon(name)}<span>${label}</span>` : icon(name);
    b.addEventListener('click', (e) => handler(e, b));
    actionsEl.appendChild(b);
    tools[key] = b;
    toolDefs.push({ b, label, titleKey });
    return b;
  };
  const sep = () => actionsEl.insertAdjacentHTML('beforeend', '<span class="toolbar__sep"></span>');
  const locked = () => { toast(t('common.locked'), 'warning'); };

  mkTool('toStart', 'skipBack', '', () => toStart(), 'transport.toStart');
  mkTool('play', 'play', 'Play', () => togglePlay(), 'transport.play');
  mkTool('random', 'shuffle', 'Randomize', () => {
    if (store.get().locked) return locked();
    store.update((st) => ({ ...st, tracks: randomizePattern(st) }));
  }, 'transport.randomize');
  mkTool('clear', 'x', 'Clear', () => {
    if (store.get().locked) return locked();
    store.update((st) => ({ ...st, tracks: st.tracks.map((tr) => ({ ...tr, steps: tr.steps.map((x) => ({ ...x, on: false })) })) }));
  }, 'transport.clear');
  mkTool('export', 'export', 'Export', (e, b) => showMenu(b, [
    { header: t('export.audio') },
    { label: t('export.wav'), icon: 'waveform', meta: '.wav', onSelect: () => exportAudio('wav') },
    { label: t('export.mp3'), icon: 'music', meta: '.mp3', onSelect: () => exportAudio('mp3') },
    { header: t('export.pattern') },
    { label: t('export.jsonFile'), icon: 'file', meta: '.json', onSelect: exportJson },
    { label: t('export.jsonClipboard'), icon: 'copy', onSelect: copyJson },
    { label: t('export.shareLink'), icon: 'link', meta: 'URL', onSelect: copyShareLink },
  ]), 'transport.export');
  mkTool('lock', 'unlock', 'Lock', () => store.set({ locked: !store.get().locked }), 'transport.lock');
  sep();
  mkTool('undo', 'undo', '', () => store.undo(), 'transport.undo');
  mkTool('redo', 'redo', '', () => store.redo(), 'transport.redo');

  function relabel() {
    for (const { b, label, titleKey } of toolDefs) {
      const title = titleKey ? t(titleKey) : label;
      b.title = title;
      b.setAttribute('aria-label', title);
    }
    render(store.get());
  }
  relabel();

  // ---- Export (progress shown on the button itself)
  let exporting = false;
  async function exportAudio(format = 'wav') {
    if (exporting) return;
    exporting = true;
    const btn = tools.export;
    const state = store.get();
    const setLabel = (txt) => { btn.innerHTML = `${icon('export')}<span>${txt}</span>`; };
    btn.classList.add('tool--busy');
    setLabel('Rendering 0%');
    try {
      const buffer = await renderSong(state, engine.buffers, {
        onProgress: (p) => setLabel(`Rendering ${Math.round(p * 100)}%`),
      });
      const secs = Math.round(exportSeconds(state));
      const base = `${fileSafeName(state.patternName)} (${formatTime(secs).replace(':', 'm')}s)`;
      if (format === 'mp3') {
        setLabel('MP3 0%');
        const blob = await encodeMp3(buffer, { kbps: 192, onProgress: (p) => setLabel(`MP3 ${Math.round(p * 100)}%`) });
        downloadBlob(blob, `${base}.mp3`);
        toast(t('export.mp3Done', { time: formatTime(secs) }), 'success');
      } else {
        setLabel('Encoding…');
        downloadBlob(encodeWav(buffer), `${base}.wav`);
        toast(t('export.wavDone', { time: formatTime(secs) }), 'success');
      }
    } catch (err) {
      console.error(err);
      toast(t('export.failed', { error: err.message ?? err }), 'danger');
    } finally {
      exporting = false;
      btn.classList.remove('tool--busy');
      setLabel('Export');
    }
  }
  const exportWav = () => exportAudio('wav');
  async function copyShareLink() {
    try {
      const payload = await encodeShare(store.get());
      const url = `${location.origin}${location.pathname}#p=${payload}`;
      await navigator.clipboard.writeText(url);
      if (url.length > 8000) toast(t('export.shareCopiedLong', { n: url.length.toLocaleString() }), 'warning', 5000);
      else toast(t('export.shareCopied'), 'success', 4000);
    } catch (err) {
      console.error(err);
      toast(t('export.shareFailed'), 'danger');
    }
  }
  function exportJson() {
    const state = store.get();
    const json = JSON.stringify(serialize(state), null, 2);
    downloadBlob(new Blob([json], { type: 'application/json' }), `${fileSafeName(state.patternName)}.beatmix.json`);
    toast(t('export.jsonDone'), 'success');
  }
  async function copyJson() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(serialize(store.get())));
      toast(t('export.jsonCopied'), 'success');
    } catch {
      toast(t('common.clipboardDenied'), 'danger');
    }
  }

  // ---- Play / Stop keep the position marker (state.playFrom): Stop returns the playhead to it and
  // Play starts from it again. Clicking the ruler moves the marker (and pauses, see main.js onSeek).
  async function togglePlay() {
    await engine.resume();
    if (engine.playing) engine.stop();
    else engine.start(startStep(store.get()));
    store.set({ playing: engine.playing });
  }
  // ⏮ / Home: marker back to the first step; while playing this jumps without stopping.
  async function toStart() {
    if (engine.playing) {
      engine.stop();
      await engine.resume();
      engine.start(0);
    }
    store.set({ playFrom: 0, playing: engine.playing });
  }

  // ---- BPM / swing fields: commit on change, also drag-to-adjust. Drags collapse into one undo step.
  const bindField = (input, key, min, max) => {
    const commit = (v) => store.set({ [key]: v }, { merge: `field:${key}` });
    input.addEventListener('change', () => {
      const v = Math.min(max, Math.max(min, Math.round(+input.value) || min));
      input.value = v;
      commit(v);
    });
    let startY = 0, startVal = 0, dragging = false;
    input.addEventListener('pointerdown', (e) => {
      startY = e.clientY;
      startVal = +input.value;
      dragging = false;
    });
    input.addEventListener('pointermove', (e) => {
      if (e.buttons !== 1) return;
      const dy = startY - e.clientY;
      if (!dragging && Math.abs(dy) < 4) return;
      dragging = true;
      const v = Math.min(max, Math.max(min, Math.round(startVal + dy / 2)));
      if (v !== +input.value) {
        input.value = v;
        commit(v);
      }
    });
    input.addEventListener('wheel', (e) => {
      e.preventDefault();
      const v = Math.min(max, Math.max(min, +input.value + (e.deltaY < 0 ? 1 : -1)));
      input.value = v;
      commit(v);
    }, { passive: false });
  };
  bindField(bpmInput, 'bpm', 40, 240);
  bindField(swingInput, 'swing', 0, 100);

  // Tap tempo: average of the last 4 intervals.
  const taps = [];
  tapBtn.addEventListener('click', () => {
    const now = performance.now();
    if (taps.length && now - taps[taps.length - 1] > 2000) taps.length = 0;
    taps.push(now);
    if (taps.length > 5) taps.shift();
    if (taps.length >= 2) {
      const intervals = taps.slice(1).map((x, i) => x - taps[i]);
      const avg = intervals.reduce((a, b) => a + b, 0) / intervals.length;
      const bpm = Math.min(240, Math.max(40, Math.round(60000 / avg)));
      store.set({ bpm }, { merge: 'field:bpm' });
    }
  });

  // ---- Time signature / step resolution. Existing notes keep their musical position.
  for (const sig of TIME_SIGNATURES) sigSelect.add(new Option(sig, sig));
  for (const res of RESOLUTIONS) resSelect.add(new Option(`1/${res}`, res));
  function applyMeter({ timeSignature, resolution }) {
    const s = store.get();
    const sig = timeSignature ?? s.timeSignature;
    const res = resolution ?? s.resolution;
    if (sig === s.timeSignature && res === s.resolution) return;
    if (s.locked) { render(s); return locked(); }
    const toSpb = stepsPerBarFor(sig, res);
    store.update((st) => ({
      ...st,
      timeSignature: sig,
      resolution: res,
      stepsPerBar: toSpb,
      tracks: resampleSteps(st.tracks, { fromSpb: st.stepsPerBar, fromRes: st.resolution, toSpb, toRes: res, bars: st.bars }),
    }));
    toast(t('meter.changed', { sig, res, n: toSpb }));
  }
  sigSelect.addEventListener('change', () => applyMeter({ timeSignature: sigSelect.value }));
  resSelect.addEventListener('change', () => applyMeter({ resolution: +resSelect.value }));

  // ---- Inline title editing.
  titleEl.addEventListener('click', () => {
    if (titleEl.querySelector('input')) return;
    const input = document.createElement('input');
    input.className = 'pattern-title__input';
    input.value = store.get().patternName;
    titleEl.textContent = '';
    titleEl.appendChild(input);
    input.focus();
    input.select();
    let finished = false;
    const done = (apply) => {
      if (finished) return;
      finished = true;
      const name = input.value.trim();
      input.remove();
      if (apply && name) store.set({ patternName: name });
      else render(store.get());
    };
    input.addEventListener('blur', () => done(true));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') input.blur();
      if (e.key === 'Escape') done(false);
      e.stopPropagation();
    });
  });

  function render(state) {
    if (!titleEl.querySelector('input')) titleEl.textContent = state.patternName;
    titleEl.classList.toggle('pattern-title--dirty', !!state.dirty);
    if (document.activeElement !== bpmInput) bpmInput.value = state.bpm;
    if (document.activeElement !== swingInput) swingInput.value = state.swing;
    sigSelect.value = state.timeSignature;
    resSelect.value = String(state.resolution);

    tools.play.classList.toggle('tool--active', state.playing);
    tools.play.innerHTML = state.playing ? `${icon('stop')}<span>Stop</span>` : `${icon('play')}<span>Play</span>`;
    tools.toStart.disabled = !state.playing && !(state.playFrom > 0);
    tools.lock.classList.toggle('tool--warn', !!state.locked);
    tools.lock.innerHTML = `${icon(state.locked ? 'lock' : 'unlock')}<span>${state.locked ? 'Locked' : 'Lock'}</span>`;
    tools.undo.disabled = !store.canUndo() || !!state.previewing;
    tools.redo.disabled = !store.canRedo() || !!state.previewing;
  }

  return { render, relabel, togglePlay, toStart, exportWav, exportJson, copyJson, applyMeter };
}
