import { createKnob } from './knob.js';
import { toast } from './toast.js';
import { formatTime, parseTime, barsForDuration, timelineSeconds, stepSeconds } from '../audio/timing.js';
import { resizeSteps, generateTimeline } from '../audio/arranger.js';
import { startStep } from './transport.js';
import { t, tn } from '../i18n/index.js';

export function createControls({ store, engine }) {
  const knobStrip = document.getElementById('knobStrip');
  const knobsEl = document.getElementById('knobs');
  const songDuration = document.getElementById('songDuration');
  const songBars = document.getElementById('songBars');
  const songLoop = document.getElementById('songLoop');
  const songMode = document.getElementById('songMode');
  const songGenerate = document.getElementById('songGenerate');
  const songReroll = document.getElementById('songReroll');
  const songHint = document.getElementById('songHint');
  const songFill = document.getElementById('songFill');
  const songPos = document.getElementById('songPos');

  const selected = () => store.get().tracks.find((x) => x.id === store.get().selectedTrackId);
  const setParam = (key) => (v) => {
    const tr = selected();
    if (tr) store.updateTrack(tr.id, (x) => ({ ...x, [key]: v }), { merge: `knob:${key}:${tr.id}` });
  };

  const knobs = {
    gain: createKnob({ label: 'Volume', min: -40, max: 6, step: 0.1, value: 0, defaultValue: 0, format: (v) => `${v.toFixed(1)} dB`, onChange: setParam('gain') }),
    pan: createKnob({ label: 'Pan', min: -1, max: 1, step: 0.02, value: 0, bipolar: true, format: (v) => (Math.abs(v) < 0.01 ? 'C' : `${Math.round(Math.abs(v) * 100)}${v < 0 ? 'L' : 'R'}`), onChange: setParam('pan') }),
    pitch: createKnob({ label: 'Pitch', min: -12, max: 12, step: 1, value: 0, bipolar: true, format: (v) => `${v > 0 ? '+' : ''}${v} st`, onChange: setParam('pitch') }),
  };
  for (const k of Object.values(knobs)) knobsEl.appendChild(k.el);

  // ---- Timeline length / loop / arrangement
  const setSong = (patch) => store.update((s) => ({ ...s, song: { ...s.song, ...patch } }));

  songDuration.addEventListener('change', () => {
    const s = store.get();
    const sec = parseTime(songDuration.value);
    if (sec == null || sec < 1) { songDuration.value = formatTime(timelineSeconds(s)); return; }
    const bars = Math.min(400, barsForDuration(s, Math.min(20 * 60, sec)));
    if (bars === s.bars) { songDuration.value = formatTime(timelineSeconds(s)); return; }
    store.update((st) => ({ ...st, bars, tracks: resizeSteps(st.tracks, st.stepsPerBar, bars) }));
    toast(t('song.lengthToast', { bars, time: formatTime(timelineSeconds(store.get())) }));
  });
  songLoop.addEventListener('change', () => setSong({ loop: songLoop.checked }));
  songMode.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg__btn');
    if (btn) setSong({ mode: btn.dataset.mode });
  });
  // Generate reproduces the arrangement for the current seed; reroll bumps the seed for a new one.
  function generate(reroll) {
    const s = store.get();
    if (s.locked) return toast(t('common.locked'), 'warning');
    if (s.bars < 2) return toast(t('song.needTwoBars'), 'warning');
    const seed = (s.song.seed ?? 0) + (reroll ? 1 : 0);
    store.update((st) => ({ ...st, song: { ...st.song, seed }, tracks: generateTimeline(st, st.song.mode, seed) }));
    const label = songMode.querySelector('[aria-checked="true"]')?.textContent;
    toast(t('song.generated', { bars: s.bars, mode: label, variant: seed ? t('song.variant', { n: seed }) : '' }), 'success');
  }
  songGenerate.addEventListener('click', () => generate(false));
  songReroll.addEventListener('click', () => generate(true));

  // step < 0 → nothing; paused → the position marker (fill up to the step), playing → fill through the step.
  function setProgress(step, state, { paused = false } = {}) {
    const total = state.stepsPerBar * state.bars;
    const dur = timelineSeconds(state);
    if (step < 0) {
      songFill.style.width = '0%';
      songPos.textContent = `0:00 / ${formatTime(dur)}`;
      return;
    }
    const sec = step * stepSeconds(state);
    songFill.style.width = `${((paused ? step : step + 1) / total) * 100}%`;
    songPos.textContent = `${formatTime(sec)} / ${formatTime(dur)} · ${t('song.barN', { n: Math.floor(step / state.stepsPerBar) + 1 })}`;
  }

  function render(state) {
    if (document.activeElement !== songDuration) songDuration.value = formatTime(timelineSeconds(state));
    songBars.textContent = tn('song.bars', state.bars);
    songLoop.checked = !!state.song.loop;
    for (const b of songMode.querySelectorAll('.seg__btn')) b.setAttribute('aria-checked', b.dataset.mode === state.song.mode);
    songHint.textContent = t(`song.hint.${state.song.mode}`);
    songGenerate.disabled = state.bars < 2;
    songReroll.disabled = state.bars < 2 || state.song.mode === 'loop';
    if (!state.playing) setProgress(startStep(state), state, { paused: true });

    const tr = state.tracks.find((x) => x.id === state.selectedTrackId);
    if (!tr) { knobStrip.removeAttribute('data-track-index'); return; }
    knobStrip.dataset.trackIndex = tr.colorIndex;
    knobs.gain.setValue(tr.gain);
    knobs.pan.setValue(tr.pan);
    knobs.pitch.setValue(tr.pitch);
  }

  return { render, setProgress, relabel: () => render(store.get()) };
}
