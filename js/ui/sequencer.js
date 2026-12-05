import { icon } from './icons.js';
import { showMenu } from './menu.js';
import { toast } from './toast.js';
import { isTrackAudible } from '../state/store.js';
import { TRACK_PATTERNS, parseSteps } from '../data/presets.js';
import { uniqueTrackId } from '../data/kit.js';
import { randomizePattern } from '../audio/randomizer.js';
import { renderPreviewPeaks } from '../audio/sampler.js';
import { stepSeconds, stepsPerBeat, formatTime } from '../audio/timing.js';
import { copyTrack, readTrackClip, clipSteps } from '../state/clipboard.js';
import { t, tn } from '../i18n/index.js';
import { startStep } from './transport.js';

const VEL_LEVELS = [
  { label: 'Accent', value: 1.0 },
  { label: 'Normal', value: 0.8 },
  { label: 'Ghost', value: 0.4 },
];
const VEL_MIN = 0.1;
const DRAG_PX_FULL_RANGE = 90; // vertical drag distance for ghost → accent
const DRAG_THRESHOLD = 5;

const pct = (v) => `${Math.round(v * 100)}%`;
const clampVel = (v) => Math.min(1, Math.max(VEL_MIN, +v.toFixed(2)));

export function createSequencer({ root, scroller, rulerTrack, playheadEl, emptyEl, store, engine, onSeek, onTrackFx, extraMenuItems, onAddTrack, onSampleMenu, onDropFile }) {
  const rows = new Map(); // trackId -> { el, steps: HTMLElement[] , ... }
  // "+ Add track" row (sticky in the frozen label column); also a drop target for audio files.
  const addRow = document.createElement('div');
  addRow.className = 'grid__add';
  const labelAddRow = () => {
    addRow.innerHTML = `<button class="btn btn--ghost btn--xs grid__add-btn" title="${t('track.addTitle')}">${icon('plus')} ${t('track.add')}</button><span class="grid__add-hint">${t('track.dropHint')}</span>`;
    addRow.querySelector('button').addEventListener('click', (e) => onAddTrack?.(e.currentTarget));
  };
  labelAddRow();
  bindFileDrop(addRow, (file) => onDropFile?.(null, file));

  function bindFileDrop(el, handler) {
    el.addEventListener('dragover', (e) => {
      if (![...e.dataTransfer.types].includes('Files')) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      el.classList.add('is-drop');
    });
    el.addEventListener('dragleave', (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove('is-drop'); });
    el.addEventListener('drop', (e) => {
      if (![...e.dataTransfer.types].includes('Files')) return;
      e.preventDefault();
      el.classList.remove('is-drop');
      const file = e.dataTransfer.files?.[0];
      if (file) handler(file);
    });
  }
  let gesture = null;     // pad drag in progress (see onPadDown)
  let lastPlayhead = -1;
  let rulerKey = '';
  let layoutKey = '';

  const cssPx = (name) => parseFloat(getComputedStyle(root).getPropertyValue(name)) || 0;
  const pitch = () => cssPx('--step-pitch');
  const frozenLeft = () => cssPx('--track-label-w') + cssPx('--track-ms-w');
  const frozenRight = () => cssPx('--track-actions-w');
  const trackById = (id) => store.get().tracks.find((t) => t.id === id);
  const stepOf = (id, i) => trackById(id)?.steps[i];
  const locked = () => store.get().locked;

  // ---- Velocity tooltip (one shared element, positioned over the pad)
  const tip = document.createElement('div');
  tip.className = 'step-tip';
  tip.hidden = true;
  document.body.appendChild(tip);
  function showTip(el, text) {
    const r = el.getBoundingClientRect();
    tip.textContent = text;
    tip.style.left = `${r.left + r.width / 2}px`;
    tip.style.top = `${r.top - 6}px`;
    tip.hidden = false;
  }
  const hideTip = () => { tip.hidden = true; };

  // ---- Track-level edits
  function randomizeTrack(id) {
    if (locked()) return;
    store.update((s) => ({ ...s, tracks: randomizePattern(s, [id]) }));
  }
  // tile=true repeats a one-bar pattern across the whole timeline.
  function setSteps(id, steps, tile = false) {
    if (locked()) return;
    store.updateTrack(id, (t) => ({
      ...t,
      steps: t.steps.map((s, i) => (tile ? steps[i % steps.length] : steps[i]) ?? s),
    }));
  }
  function clearTrack(id) {
    if (locked()) return;
    store.updateTrack(id, (t) => ({ ...t, steps: t.steps.map((s) => ({ ...s, on: false })) }));
  }
  function deleteTrack(id) {
    store.update((s) => ({ ...s, tracks: s.tracks.filter((t) => t.id !== id) }));
  }
  function moveTrack(id, dir) {
    store.update((s) => {
      const i = s.tracks.findIndex((t) => t.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= s.tracks.length) return s;
      const tracks = [...s.tracks];
      [tracks[i], tracks[j]] = [tracks[j], tracks[i]];
      return { ...s, tracks };
    });
  }
  function copyName(name, tracks) {
    const base = name.replace(/\s\d+$/, '');
    let n = 2;
    while (tracks.some((t) => t.name === `${base} ${n}`)) n++;
    return `${base} ${n}`;
  }
  function duplicateTrack(id) {
    store.update((s) => {
      const i = s.tracks.findIndex((t) => t.id === id);
      if (i < 0) return s;
      const src = s.tracks[i];
      const copy = { ...src, id: uniqueTrackId(src.id, s.tracks), name: copyName(src.name, s.tracks), solo: false, steps: src.steps.map((x) => ({ ...x })) };
      const tracks = [...s.tracks];
      tracks.splice(i + 1, 0, copy);
      return { ...s, tracks, selectedTrackId: copy.id };
    });
  }
  function copyTrackById(id) {
    const tr = trackById(id);
    if (!tr) return;
    copyTrack(tr);
    toast(t('track.copied', { name: tr.name }));
  }
  async function pasteInto(id) {
    if (locked()) return toast(t('common.locked'), 'warning');
    const clip = await readTrackClip();
    if (!clip) return toast(t('track.nothingToPaste'), 'warning');
    const target = trackById(id);
    if (!target) return;
    store.updateTrack(id, (t) => ({ ...t, steps: clipSteps(clip, t.steps.length) }));
    toast(t('track.pasted', { from: clip.name, to: target.name }));
  }

  function toggleStep(id, index, forceOn = null, velocity = null, opts) {
    if (locked()) return;
    store.updateTrack(id, (t) => ({
      ...t,
      steps: t.steps.map((s, i) => {
        if (i !== index) return s;
        const on = forceOn ?? !s.on;
        return { on, velocity: velocity ?? s.velocity };
      }),
    }), opts);
  }
  const setVelocity = (id, index, v, tag) => toggleStep(id, index, true, clampVel(v), { merge: tag });

  // ---- Menus
  function trackMenuItems(track) {
    return TRACK_PATTERNS.map((p) => ({
      label: p.name,
      meta: p.steps,
      onSelect: () => setSteps(track.id, parseSteps(p.steps), true),
    }));
  }

  function moreMenuItems(track) {
    const s = store.get();
    const index = s.tracks.findIndex((t) => t.id === track.id);
    return [
      ...(index > 0 ? [{ label: t('track.moveUp'), icon: 'arrowUp', onSelect: () => moveTrack(track.id, -1) }] : []),
      ...(index < s.tracks.length - 1 ? [{ label: t('track.moveDown'), icon: 'arrowDown', onSelect: () => moveTrack(track.id, 1) }] : []),
      { sep: true },
      { label: t('track.copyPattern'), icon: 'copy', meta: 'Ctrl+C', onSelect: () => copyTrackById(track.id) },
      { label: t('track.pastePattern'), icon: 'paste', meta: 'Ctrl+V', onSelect: () => pasteInto(track.id) },
      { label: t('track.duplicate'), icon: 'plus', meta: 'Ctrl+D', onSelect: () => duplicateTrack(track.id) },
      { sep: true },
      { label: t('track.fxMenu'), icon: 'sliders', meta: track.fxChain?.length ? tn('common.count', track.fxChain.length) : '', onSelect: () => onTrackFx?.(track.id) },
      { sep: true },
      ...(extraMenuItems?.(track) ?? []),
      { sep: true },
      { label: t('track.replaceSample'), icon: 'music', meta: track.sample ? (track.useSynth ? 'SYNTH' : track.file ?? 'SAMPLE') : 'SYNTH', onSelect: () => onSampleMenu?.(trackById(track.id), rows.get(track.id)?.el.querySelector('.btn--more') ?? rows.get(track.id)?.label) },
      ...(track.sample ? [{
        label: track.useSynth ? t('track.useSample') : t('track.useSynth'),
        icon: 'waveform',
        meta: track.useSynth ? 'SYNTH' : 'SAMPLE',
        onSelect: () => store.updateTrack(track.id, (t) => ({ ...t, useSynth: !t.useSynth })),
      }] : []),
      { sep: true },
      { label: t('track.clear'), icon: 'x', meta: 'Del', onSelect: () => clearTrack(track.id) },
      { label: t('track.randomize'), icon: 'shuffle', onSelect: () => randomizeTrack(track.id) },
      { sep: true },
      { label: t('track.delete'), icon: 'trash', danger: true, onSelect: () => deleteTrack(track.id) },
    ];
  }

  function padMenu(trackId, i, x, y) {
    const cur = stepOf(trackId, i);
    if (!cur) return;
    showMenu({ x, y }, [
      ...VEL_LEVELS.map((l) => ({
        label: l.label,
        meta: pct(l.value),
        icon: cur.on && Math.abs(cur.velocity - l.value) < 0.05 ? 'check' : undefined,
        onSelect: () => toggleStep(trackId, i, true, l.value),
      })),
      { sep: true },
      { label: 'Off', icon: 'x', disabled: !cur.on, onSelect: () => toggleStep(trackId, i, false) },
    ]);
  }

  // ---- Pad gestures: click toggles, horizontal drag paints, vertical drag sets velocity.
  function beginMode(mode) {
    if (!gesture || gesture.mode) return;
    gesture.mode = mode;
    // A drag that started on a lit pad paints "off", so the origin goes off too.
    if (mode === 'paint' && gesture.wasOn) toggleStep(gesture.trackId, gesture.index, false, null, { merge: gesture.tag });
    if (mode === 'velocity') showTip(gesture.el, pct(gesture.startVel));
  }
  function paintTo(trackId, i) {
    const cur = stepOf(trackId, i);
    if (cur && cur.on !== gesture.paintOn) toggleStep(trackId, i, gesture.paintOn, gesture.velocity, { merge: gesture.tag });
  }
  function onPadDown(e, trackId, i, el) {
    if (e.button !== 0) return;
    e.preventDefault();
    store.set({ selectedTrackId: trackId, selectedStep: i });
    if (locked()) return;
    const cur = stepOf(trackId, i);
    const accent = e.shiftKey ? 1 : null;
    const tag = `paint:${performance.now()}`;
    gesture = {
      trackId, index: i, el, tag,
      startX: e.clientX, startY: e.clientY,
      wasOn: cur.on, paintOn: !cur.on, velocity: accent,
      startVel: cur.on ? cur.velocity : accent ?? 0.8,
      mode: null,
    };
    if (!cur.on) toggleStep(trackId, i, true, accent, { merge: tag });
  }
  window.addEventListener('pointermove', (e) => {
    if (!gesture) return;
    const dx = e.clientX - gesture.startX, dy = e.clientY - gesture.startY;
    if (!gesture.mode) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < DRAG_THRESHOLD) return;
      beginMode(Math.abs(dy) > Math.abs(dx) * 1.5 ? 'velocity' : 'paint');
    }
    if (gesture.mode === 'velocity') {
      const v = clampVel(gesture.startVel + (-dy / DRAG_PX_FULL_RANGE) * (1 - VEL_MIN));
      setVelocity(gesture.trackId, gesture.index, v, gesture.tag);
      showTip(gesture.el, pct(v));
    }
  });
  const endGesture = () => {
    if (!gesture) return;
    // Plain click on a lit pad: turn it off (deferred so a vertical drag could adjust velocity instead).
    if (!gesture.mode && gesture.wasOn) toggleStep(gesture.trackId, gesture.index, false, null, { merge: gesture.tag });
    if (gesture.mode === 'velocity') hideTip();
    gesture = null;
  };
  window.addEventListener('pointerup', endGesture);
  window.addEventListener('pointercancel', endGesture);
  window.addEventListener('blur', endGesture);

  // ---- Rows
  function buildRow(track, state) {
    const el = document.createElement('div');
    el.className = 'track-row';
    el.setAttribute('role', 'row');
    el.dataset.trackId = track.id;

    const label = document.createElement('button');
    label.className = 'track-row__label';
    label.title = t('track.labelTitle');
    label.innerHTML = `<span class="track-row__layer" hidden></span><span class="track-chip"></span>
      <span class="track-row__text"><span class="track-row__name"></span>
      <canvas class="track-row__wave" width="192" height="32" aria-hidden="true"></canvas></span>`;
    label.addEventListener('click', () => store.set({ selectedTrackId: track.id }));
    label.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      store.set({ selectedTrackId: track.id });
      showMenu({ x: e.clientX, y: e.clientY }, moreMenuItems(trackById(track.id)));
    });
    const waveEl = label.querySelector('.track-row__wave');
    waveEl.title = t('track.waveTitle');
    waveEl.addEventListener('pointerdown', async (e) => {
      e.stopPropagation();
      await engine.resume();
      engine.trigger(trackById(track.id), 1);
    });

    const ms = document.createElement('div');
    ms.className = 'track-row__ms';
    const mute = document.createElement('button');
    mute.className = 'ms-btn ms-btn--mute';
    mute.textContent = 'M';
    mute.title = 'Mute (M)';
    mute.addEventListener('click', () => store.updateTrack(track.id, (t) => ({ ...t, mute: !t.mute })));
    const solo = document.createElement('button');
    solo.className = 'ms-btn ms-btn--solo';
    solo.textContent = 'S';
    solo.title = 'Solo (S)';
    solo.addEventListener('click', () => store.updateTrack(track.id, (t) => ({ ...t, solo: !t.solo })));
    ms.append(mute, solo);

    const stepsEl = document.createElement('div');
    stepsEl.className = 'steps';
    const stepEls = [];
    const total = track.steps.length;
    const spb = state.stepsPerBar;
    const spBeat = stepsPerBeat(state);
    for (let i = 0; i < total; i++) {
      const st = document.createElement('button');
      st.className = 'step' + (i % spBeat === 0 ? ' step--beat' : '') + (i % spb === 0 ? ' step--bar' : '');
      st.setAttribute('role', 'gridcell');
      st.dataset.step = i;
      st.innerHTML = '<span class="step__fill"></span>';
      st.addEventListener('pointerdown', (e) => onPadDown(e, track.id, i, st));
      st.addEventListener('pointerenter', () => {
        if (gesture) {
          if (!gesture.mode && (gesture.trackId !== track.id || gesture.index !== i)) beginMode('paint');
          if (gesture.mode === 'paint') paintTo(track.id, i);
          return;
        }
        const cur = stepOf(track.id, i);
        if (cur?.on) showTip(st, pct(cur.velocity));
      });
      st.addEventListener('pointerleave', () => {
        if (!gesture || gesture.mode !== 'velocity') hideTip();
      });
      st.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        store.set({ selectedTrackId: track.id, selectedStep: i });
        if (!locked()) padMenu(track.id, i, e.clientX, e.clientY);
      });
      st.addEventListener('wheel', (e) => {
        const cur = stepOf(track.id, i);
        if (!cur?.on) return;
        e.preventDefault();
        const v = clampVel(cur.velocity + (e.deltaY < 0 ? 0.1 : -0.1));
        setVelocity(track.id, i, v, `vel:${track.id}:${i}`);
        showTip(st, pct(v));
      }, { passive: false });
      stepsEl.appendChild(st);
      stepEls.push(st);
    }

    const actions = document.createElement('div');
    actions.className = 'track-row__actions';
    const mk = (name, title, cls, handler) => {
      const b = document.createElement('button');
      b.className = `btn btn--icon ${cls}`;
      b.title = title;
      b.setAttribute('aria-label', title);
      b.innerHTML = icon(name);
      b.addEventListener('click', (e) => handler(e, b));
      return b;
    };
    actions.append(
      mk('bars', t('track.presetPatterns'), '', (e, b) => showMenu(b, trackMenuItems(trackById(track.id)))),
      mk('shuffle', t('track.randomize'), '', () => randomizeTrack(track.id)),
      mk('x', t('track.clear'), '', () => clearTrack(track.id)),
      mk('copy', t('track.duplicate'), '', () => duplicateTrack(track.id)),
      mk('more', t('common.more'), 'btn--more', (e, b) => showMenu(b, moreMenuItems(trackById(track.id)))),
    );

    el.append(label, ms, stepsEl, actions);
    bindFileDrop(el, (file) => onDropFile?.(track.id, file));
    return {
      el, label, mute, solo, steps: stepEls,
      chip: label.querySelector('.track-chip'),
      layerDot: label.querySelector('.track-row__layer'),
      name: label.querySelector('.track-row__name'),
      wave: label.querySelector('.track-row__wave'),
      waveKey: '',
    };
  }

  async function drawMiniWave(row, track) {
    const buffer = engine.bufferFor(track);
    const key = `${track.synth}:${buffer ? track.sample : 'synth'}:${track.pitch}:${track.colorIndex}`;
    if (row.waveKey === key) return;
    row.waveKey = key;
    const peaks = await renderPreviewPeaks(track, buffer, 64);
    if (row.waveKey !== key) return;
    const c = row.wave;
    const ctx = c.getContext('2d');
    const w = c.width, h = c.height, mid = h / 2;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = getComputedStyle(row.el).getPropertyValue('--track-color').trim() || '#ff8a5b';
    const bw = w / peaks.length;
    for (let i = 0; i < peaks.length; i++) {
      // Percussive tails are tiny; compress the range so decays stay visible at this size.
      const ph = Math.max(1, Math.pow(peaks[i], 0.55) * (h - 4) / 2);
      ctx.beginPath();
      ctx.roundRect(i * bw, mid - ph, Math.max(1, bw - 1.5), ph * 2, 1);
      ctx.fill();
    }
  }

  function updateRow(row, track, state) {
    const selected = state.selectedTrackId === track.id;
    row.el.dataset.trackIndex = track.colorIndex;
    row.el.classList.toggle('track-row--selected', selected);
    row.el.classList.toggle('track-row--dim', !isTrackAudible(track, state.tracks, state));
    row.el.classList.toggle('track-row--mute', track.mute);
    row.el.classList.toggle('track-row--preview', !!state.previewing && (state.previewIds ?? []).includes(track.id));
    const layer = track.layerId ? (state.layers ?? []).find((l) => l.id === track.layerId) : null;
    row.layerDot.hidden = !layer;
    if (layer) { row.layerDot.dataset.trackIndex = layer.colorIndex; row.layerDot.title = t('layer.dotTitle', { name: layer.name }); }
    row.mute.classList.toggle('ms-btn--on', track.mute);
    row.mute.setAttribute('aria-pressed', track.mute);
    row.solo.classList.toggle('ms-btn--on', track.solo);
    row.solo.setAttribute('aria-pressed', track.solo);
    row.chip.innerHTML = icon(track.synth);
    row.name.textContent = track.name;
    drawMiniWave(row, track);
    track.steps.forEach((s, i) => {
      const el = row.steps[i];
      if (!el) return;
      el.classList.toggle('step--on', s.on);
      el.classList.toggle('step--cursor', selected && i === state.selectedStep);
      el.style.setProperty('--vel', s.velocity);
      el.setAttribute('aria-selected', s.on);
      el.setAttribute('aria-label', `${track.name}, step ${i + 1}, ${s.on ? `velocity ${pct(s.velocity)}` : 'off'}`);
    });
  }

  // ---- Ruler: seconds on top (1 s labels + ticks, 0.5 s / 0.1 s minor ticks as CSS gradients), bars /
  // beats / steps at the bottom. Time 0 is the left edge of step 0: each pad cell starts at its onset,
  // so the 2 s tick lands exactly on the bar line at 120 BPM. Pointer: click = seek, drag = scroll.
  const hit = document.createElement('div');
  hit.className = 'ruler__hit';
  let rulerDrag = null;
  hit.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    rulerDrag = { id: e.pointerId, startX: e.clientX, startScroll: scroller.scrollLeft, moved: false };
    hit.setPointerCapture(e.pointerId);
  });
  hit.addEventListener('pointermove', (e) => {
    if (!rulerDrag || e.pointerId !== rulerDrag.id) return;
    const dx = e.clientX - rulerDrag.startX;
    if (!rulerDrag.moved && Math.abs(dx) < DRAG_THRESHOLD) return;
    rulerDrag.moved = true;
    rulerTrack.classList.add('is-dragging');
    scroller.scrollLeft = rulerDrag.startScroll - dx;
  });
  const endRulerDrag = (e) => {
    if (!rulerDrag || e.pointerId !== rulerDrag.id) return;
    const d = rulerDrag;
    rulerDrag = null;
    rulerTrack.classList.remove('is-dragging');
    if (d.moved || e.type !== 'pointerup') return;
    const s = store.get();
    const x = e.clientX - rulerTrack.getBoundingClientRect().left;
    onSeek?.(Math.max(0, Math.min(s.stepsPerBar * s.bars - 1, Math.floor(x / pitch()))));
  };
  hit.addEventListener('pointerup', endRulerDrag);
  hit.addEventListener('pointercancel', endRulerDrag);

  function renderRuler(state) {
    const total = state.stepsPerBar * state.bars;
    const key = `${total}:${state.stepsPerBar}:${state.bpm}:${state.timeSignature}:${state.resolution}`;
    if (key === rulerKey) return;
    rulerKey = key;
    const p = pitch();
    const secPx = p / stepSeconds(state);
    const totalSec = total * stepSeconds(state);
    const spBeat = stepsPerBeat(state);
    rulerTrack.style.setProperty('--sec-w', `${secPx}px`);
    rulerTrack.classList.toggle('ruler__track--halves', secPx >= 40);
    rulerTrack.classList.toggle('ruler__track--tenths', secPx >= 100);
    // Thin out second labels when they would overlap.
    const every = secPx >= 56 ? 1 : secPx >= 28 ? 2 : secPx >= 12 ? 5 : 10;
    const beatsPerBar = Math.round(state.stepsPerBar / spBeat);
    const showBeats = spBeat * p >= 44 && beatsPerBar > 1;
    const frag = document.createDocumentFragment();
    for (let b = 0; b < state.bars; b++) {
      const el = document.createElement('span');
      el.className = 'ruler__bar';
      el.style.left = `${b * state.stepsPerBar * p}px`;
      el.textContent = b + 1;
      frag.appendChild(el);
      if (!showBeats) continue;
      for (let k = 1; k < beatsPerBar; k++) {
        const bl = document.createElement('span');
        bl.className = 'ruler__beat';
        bl.style.left = `${(b * state.stepsPerBar + k * spBeat) * p}px`;
        bl.textContent = `${b + 1}.${k + 1}`;
        frag.appendChild(bl);
      }
    }
    for (let s = 0; s <= Math.floor(totalSec); s += every) {
      const el = document.createElement('span');
      el.className = 'ruler__sec' + (s === 0 ? ' ruler__sec--first' : '');
      el.style.left = `${s * secPx}px`;
      el.textContent = formatTime(s);
      frag.appendChild(el);
    }
    hit.title = t('ruler.title');
    frag.appendChild(hit);
    rulerTrack.replaceChildren(frag);
  }

  function render(state) {
    const ids = state.tracks.map((t) => t.id);
    const layout = `${state.stepsPerBar}:${stepsPerBeat(state)}`;
    const same = layout === layoutKey
      && ids.length === rows.size && ids.every((id, i) => root.children[i]?.dataset.trackId === id)
      && state.tracks.every((t) => rows.get(t.id)?.steps.length === t.steps.length);

    const total = state.stepsPerBar * state.bars;
    scroller.style.setProperty('--total-steps', total);
    scroller.style.setProperty('--steps-per-bar', state.stepsPerBar);
    scroller.style.setProperty('--steps-per-beat', stepsPerBeat(state));

    if (!same) {
      layoutKey = layout;
      root.innerHTML = '';
      rows.clear();
      for (const t of state.tracks) {
        const row = buildRow(t, state);
        rows.set(t.id, row);
        root.appendChild(row.el);
      }
      root.appendChild(addRow);
      lastPlayhead = -1;
    }
    state.tracks.forEach((t) => updateRow(rows.get(t.id), t, state));
    root.classList.toggle('grid--locked', !!state.locked);
    emptyEl.hidden = state.tracks.some((tr) => tr.steps.some((s) => s.on));
    renderRuler(state);
    if (!state.playing) setPlayhead(startStep(state), { paused: true });
  }

  function stepX(step) {
    return frozenLeft() + step * pitch() + pitch() / 2;
  }

  // Page-style autoscroll (like a video editor): jump when the playhead leaves the visible steps.
  function followPlayhead(step) {
    const x = stepX(step);
    const left = scroller.scrollLeft + frozenLeft();
    const right = scroller.scrollLeft + scroller.clientWidth - frozenRight();
    if (x < left || x > right - pitch()) {
      const visible = scroller.clientWidth - frozenLeft() - frozenRight();
      scroller.scrollLeft = Math.max(0, x - frozenLeft() - visible * 0.15);
    }
  }

  // Minimal scroll so the step (keyboard cursor) is inside the visible, non-frozen area.
  function ensureStepVisible(step) {
    const p = pitch();
    const x = frozenLeft() + step * p;
    const viewLeft = scroller.scrollLeft + frozenLeft();
    const viewRight = scroller.scrollLeft + scroller.clientWidth - frozenRight();
    if (x < viewLeft) scroller.scrollLeft = Math.max(0, x - frozenLeft() - p);
    else if (x + p > viewRight) scroller.scrollLeft = x + 2 * p - (scroller.clientWidth - frozenRight());
  }

  // paused: the position marker (line only, no pad ring, no autoscroll) shown while stopped.
  function setPlayhead(step, { paused = false } = {}) {
    for (const row of rows.values()) {
      if (lastPlayhead >= 0) row.steps[lastPlayhead]?.classList.remove('step--playhead', 'step--trigger');
      if (step >= 0 && !paused) {
        const el = row.steps[step];
        if (!el) continue;
        el.classList.add('step--playhead');
        if (el.classList.contains('step--on')) {
          el.classList.add('step--trigger');
          setTimeout(() => el.classList.remove('step--trigger'), 90);
        }
      }
    }
    lastPlayhead = paused ? -1 : step;
    playheadEl.classList.toggle('playhead--paused', paused);
    if (step >= 0) {
      playheadEl.hidden = false;
      playheadEl.style.left = `${stepX(step)}px`;
      if (!paused) followPlayhead(step);
    } else {
      playheadEl.hidden = true;
    }
  }

  // ---- Keyboard helpers (used by shortcuts.js)
  function moveCursor(delta) {
    const s = store.get();
    const total = s.stepsPerBar * s.bars;
    const next = (((s.selectedStep ?? 0) + delta) % total + total) % total;
    store.set({ selectedStep: next });
    ensureStepVisible(next);
  }
  function toggleCursorStep() {
    const s = store.get();
    if (s.selectedTrackId) toggleStep(s.selectedTrackId, s.selectedStep ?? 0);
  }
  function selectTrackBy(dir) {
    const s = store.get();
    if (!s.tracks.length) return;
    const i = s.tracks.findIndex((t) => t.id === s.selectedTrackId);
    const j = Math.max(0, Math.min(s.tracks.length - 1, (i < 0 ? 0 : i) + dir));
    const id = s.tracks[j].id;
    store.set({ selectedTrackId: id });
    rows.get(id)?.el.scrollIntoView({ block: 'nearest' });
  }
  function flashTrack(id) {
    const row = rows.get(id);
    if (!row) return;
    row.el.classList.add('track-row--hit');
    setTimeout(() => row.el.classList.remove('track-row--hit'), 150);
  }

  // Locale change: rebuild the rows (button titles) and the ruler.
  function relabel() {
    labelAddRow();
    layoutKey = '';
    rulerKey = '';
    render(store.get());
  }

  return {
    render, relabel, setPlayhead, ensureStepVisible,
    randomizeTrack, setSteps, clearTrack, duplicateTrack, copyTrackById, pasteInto,
    moveCursor, toggleCursorStep, selectTrackBy, flashTrack,
  };
}
