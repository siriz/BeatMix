// AI assist tab: build a prompt → copy → paste the reply → validate → preview → apply.
// No network: the user carries the text to their own AI chat and back (guide §2.8).
import { icon } from './icons.js';
import { toast } from './toast.js';
import { promptDialog, confirmDialog } from './dialog.js';
import { buildPrompt } from '../ai/promptBuilder.js';
import { parseAiResponse, applyAiResult } from '../ai/responseParser.js';
import { GENRE_TEMPLATES, AI_MODES } from '../data/promptTemplates.js';
import { readJson, writeJson, newEntryId } from '../state/storage.js';
import { pickDocument } from '../state/store.js';
import { startStep } from './transport.js';
import { t, tn } from '../i18n/index.js';

const USER_TPL_KEY = 'beatmix:promptTemplates';
const loadUserTemplates = () => { const l = readJson(USER_TPL_KEY); return Array.isArray(l) ? l.filter((x) => x && x.id && x.name) : []; };
const saveUserTemplates = (l) => writeJson(USER_TPL_KEY, l);
const templateName = (tpl) => (tpl.id === 'custom' ? t('ai.tpl.custom') : tpl.name);
export const modeLabel = (id) => t(`ai.mode.${id}.label`);

export function createAiPanel({ store, engine, drawer }) {
  const ui = {
    mode: 'full', templateId: GENRE_TEMPLATES[0].id, mood: GENRE_TEMPLATES[0].mood, extra: '',
    targets: new Set(), edited: false, prompt: '', step: 1,
    result: null, error: null, how: 'replace', applyTempo: true,
  };
  let els = null;
  let preview = null; // { snapshot, wasDirty, wasLocked }
  let resultTimer = 0;
  let promptTimer = 0;

  const allTemplates = () => [...GENRE_TEMPLATES, ...loadUserTemplates().map((x) => ({ ...x, user: true }))];
  const currentTemplate = () => allTemplates().find((x) => x.id === ui.templateId);

  function build(pane) {
    pane.innerHTML = `
      <div class="ai">
        <ol class="ai-steps" aria-label="${t('ai.stepsAria')}">
          <li data-step="1" title="${t('ai.step1')}"><b>1</b><span>${t('ai.step1')}</span></li>
          <li data-step="2" title="${t('ai.step2')}"><b>2</b><span>${t('ai.step2')}</span></li>
          <li data-step="3" title="${t('ai.step3')}"><b>3</b><span>${t('ai.step3')}</span></li>
        </ol>
        <section class="ai-section" aria-label="${t('ai.step1')}">
          <div class="seg ai-modes" role="radiogroup" aria-label="${t('ai.modeAria')}"></div>
          <p class="ai-hint"></p>
          <div class="ai-row">
            <label class="ai-field ai-field--grow"><span>${t('ai.tplLabel')}</span><select class="field__select" aria-label="${t('ai.tplLabel')}"></select></label>
            <button class="btn btn--icon" data-act="tpl-save" title="${t('ai.tplSaveTitle')}" aria-label="${t('ai.tplSave')}">${icon('save')}</button>
            <button class="btn btn--icon btn--danger" data-act="tpl-del" title="${t('ai.tplDelete')}" aria-label="${t('ai.tplDelete')}" hidden>${icon('trash')}</button>
          </div>
          <label class="ai-field"><span>${t('ai.moodLabel')}</span><input class="dialog__input" data-f="mood" placeholder="${t('ai.moodPlaceholder')}" /></label>
          <label class="ai-field"><span>${t('ai.extraLabel')}</span><input class="dialog__input" data-f="extra" placeholder="${t('ai.extraPlaceholder')}" /></label>
          <div class="ai-targets" hidden><span class="ai-field__label">${t('ai.targets')}</span><div class="chips"></div></div>
          <p class="ai-meta"></p>
          <label class="ai-field"><span>${t('ai.promptLabel')} <button class="btn btn--link" data-act="regen" type="button">${t('ai.regen')}</button></span>
            <textarea class="dialog__textarea ai-prompt" rows="9" spellcheck="false" aria-label="${t('ai.promptAria')}"></textarea></label>
          <button class="btn btn--accent ai-copy" data-act="copy">${icon('clipboard')} ${t('ai.copyPrompt')}</button>
        </section>
        <section class="ai-section" aria-label="${t('ai.step3')}">
          <label class="ai-field"><span>${t('ai.resultLabel')} <kbd>Ctrl+Shift+V</kbd></span>
            <textarea class="dialog__textarea ai-result" rows="7" spellcheck="false" placeholder="${t('ai.resultPlaceholder')}"></textarea></label>
          <div class="ai-status" aria-live="polite"></div>
          <div class="ai-apply">
            <div class="seg" role="radiogroup" aria-label="${t('ai.howAria')}">
              <button class="seg__btn" data-how="replace" role="radio">${t('ai.how.replace')}</button>
              <button class="seg__btn" data-how="layer" role="radio">${t('ai.how.layer')}</button>
              <button class="seg__btn" data-how="emptyOnly" role="radio">${t('ai.how.emptyOnly')}</button>
            </div>
            <label class="ai-check"><input type="checkbox" data-f="tempo" /> ${t('ai.applyTempo')}</label>
          </div>
          <div class="ai-actions">
            <button class="btn btn--ghost" data-act="preview" disabled>${icon('play')} ${t('ai.preview')}</button>
            <button class="btn btn--accent" data-act="apply" disabled>${t('ai.apply')}</button>
            <button class="btn btn--ghost" data-act="cancel">${t('common.cancel')}</button>
          </div>
        </section>
      </div>`;
    els = {
      steps: pane.querySelectorAll('.ai-steps li'), modes: pane.querySelector('.ai-modes'), hint: pane.querySelector('.ai-hint'),
      tpl: pane.querySelector('select'), tplDel: pane.querySelector('[data-act=tpl-del]'),
      mood: pane.querySelector('[data-f=mood]'), extra: pane.querySelector('[data-f=extra]'),
      targets: pane.querySelector('.ai-targets'), targetChips: pane.querySelector('.ai-targets .chips'), meta: pane.querySelector('.ai-meta'),
      prompt: pane.querySelector('.ai-prompt'), copy: pane.querySelector('[data-act=copy]'),
      result: pane.querySelector('.ai-result'), status: pane.querySelector('.ai-status'),
      hows: pane.querySelectorAll('[data-how]'), tempo: pane.querySelector('[data-f=tempo]'),
      preview: pane.querySelector('[data-act=preview]'), apply: pane.querySelector('[data-act=apply]'), cancel: pane.querySelector('[data-act=cancel]'),
    };
    for (const id of AI_MODES) {
      const b = document.createElement('button');
      b.className = 'seg__btn';
      b.dataset.mode = id;
      b.setAttribute('role', 'radio');
      b.textContent = modeLabel(id);
      b.addEventListener('click', () => { ui.mode = id; ui.edited = false; if (id === 'fx') ui.how = 'replace'; refresh(); });
      els.modes.appendChild(b);
    }
    fillTemplates();
    els.tpl.addEventListener('change', () => selectTemplate(els.tpl.value));
    pane.querySelector('[data-act=tpl-save]').addEventListener('click', async () => {
      const name = await promptDialog({ title: t('ai.tplSaveDialog'), label: t('common.name'), value: ui.mood.slice(0, 24) || 'My style', confirmLabel: t('common.save') });
      if (!name) return;
      const list = loadUserTemplates();
      const tpl = { id: newEntryId('tpl'), name, mood: ui.mood, extra: ui.extra, bpm: null, swing: null };
      list.unshift(tpl);
      try { saveUserTemplates(list); } catch { return toast(t('storage.full'), 'danger'); }
      ui.templateId = tpl.id;
      fillTemplates();
      refresh();
      toast(t('ai.tplSaved', { name }), 'success');
    });
    els.tplDel.addEventListener('click', async () => {
      const tpl = currentTemplate();
      if (!tpl?.user) return;
      if (!(await confirmDialog({ title: t('ai.tplDeleteTitle'), message: t('common.deleteConfirm', { name: tpl.name }), confirmLabel: t('common.delete'), danger: true }))) return;
      saveUserTemplates(loadUserTemplates().filter((u) => u.id !== tpl.id));
      ui.templateId = GENRE_TEMPLATES[0].id;
      selectTemplate(ui.templateId);
      fillTemplates();
    });
    const onField = () => {
      ui.mood = els.mood.value;
      ui.extra = els.extra.value;
      if (ui.templateId !== 'custom' && currentTemplate() && !currentTemplate().user && els.mood.value !== currentTemplate().mood) { ui.templateId = 'custom'; els.tpl.value = 'custom'; }
      clearTimeout(promptTimer);
      promptTimer = setTimeout(refresh, 200);
    };
    els.mood.addEventListener('input', onField);
    els.extra.addEventListener('input', onField);
    els.prompt.addEventListener('input', () => { ui.edited = true; ui.prompt = els.prompt.value; });
    pane.querySelector('[data-act=regen]').addEventListener('click', () => { ui.edited = false; refresh(); });
    els.copy.addEventListener('click', copyPrompt);
    els.result.addEventListener('input', () => { clearTimeout(resultTimer); resultTimer = setTimeout(validate, 300); });
    els.result.addEventListener('paste', () => { clearTimeout(resultTimer); resultTimer = setTimeout(validate, 50); });
    for (const b of els.hows) b.addEventListener('click', () => { ui.how = b.dataset.how; refresh(); });
    els.tempo.addEventListener('change', () => { ui.applyTempo = els.tempo.checked; });
    els.preview.addEventListener('click', () => (preview ? stopPreview() : startPreview()));
    els.apply.addEventListener('click', apply);
    els.cancel.addEventListener('click', cancel);
    if (ui.pendingResult) { els.result.value = ui.pendingResult; ui.pendingResult = ''; validate(); }
  }

  function fillTemplates() {
    els.tpl.replaceChildren();
    const g1 = document.createElement('optgroup');
    g1.label = t('ai.tplGroup');
    for (const tpl of GENRE_TEMPLATES) g1.appendChild(new Option(templateName(tpl), tpl.id));
    els.tpl.appendChild(g1);
    const user = loadUserTemplates();
    if (user.length) {
      const g2 = document.createElement('optgroup');
      g2.label = t('ai.tplGroupMine');
      for (const tpl of user) g2.appendChild(new Option(tpl.name, tpl.id));
      els.tpl.appendChild(g2);
    }
    els.tpl.value = ui.templateId;
  }

  function selectTemplate(id) {
    ui.templateId = id;
    const tpl = currentTemplate();
    if (tpl && id !== 'custom') {
      ui.mood = tpl.mood ?? '';
      ui.extra = tpl.extra ?? ui.extra;
      els.mood.value = ui.mood;
      els.extra.value = ui.extra;
    }
    ui.edited = false;
    refresh();
  }

  async function copyPrompt() {
    const text = els.prompt.value;
    try {
      await navigator.clipboard.writeText(text);
      els.copy.innerHTML = `${icon('check')} ${t('ai.copied')}`;
      setTimeout(() => { if (els) els.copy.innerHTML = `${icon('clipboard')} ${t('ai.copyPrompt')}`; }, 1500);
      ui.step = Math.max(ui.step, 2);
      refresh();
      toast(t('ai.copiedToast'), 'success', 4000);
    } catch {
      els.prompt.focus();
      els.prompt.select();
      toast(t('ai.clipboardBlocked'), 'warning');
    }
  }

  function validate() {
    const text = els.result.value.trim();
    ui.result = null;
    ui.error = null;
    if (!text) { renderStatus(); return; }
    try {
      ui.result = parseAiResponse(text, store.get());
      ui.step = 3;
    } catch (err) {
      ui.error = err.message;
    }
    renderStatus();
  }

  function renderStatus() {
    const st = els.status;
    st.replaceChildren();
    const line = (cls, text) => { const p = document.createElement('p'); p.className = `ai-status__line ai-status__line--${cls}`; p.textContent = text; st.appendChild(p); };
    if (ui.error) {
      line('error', `✗ ${ui.error}`);
      line('hint', t('ai.errorHint'));
    } else if (ui.result) {
      const r = ui.result;
      const parts = [`✓ beatmix-ai · ${AI_MODES.includes(r.mode) ? modeLabel(r.mode) : r.mode}`];
      if (r.tracks.length) parts.push(t('ai.statusTracks', { n: r.tracks.length, newN: r.tracks.filter((x) => x.isNew).length }));
      if (r.fx) parts.push(t('ai.statusFx', { master: r.fx.master.length, tracks: Object.keys(r.fx.tracks).length }));
      if (r.bpm) parts.push(`${r.bpm} BPM`);
      line('ok', parts.join(' · '));
      for (const w of r.warnings) line('warn', `⚠ ${w}`);
    }
    const can = !!ui.result && !store.get().locked || (!!ui.result && !!preview);
    els.preview.disabled = !ui.result || ui.result.mode === 'fx';
    els.apply.disabled = !can;
    els.preview.innerHTML = preview ? `${icon('stop')} ${t('ai.previewStop')}` : `${icon('play')} ${t('ai.preview')}`;
    els.preview.classList.toggle('btn--accent', !!preview);
  }

  // ---- Preview: apply temporarily (no history), lock editing, play. Stop restores the snapshot.
  function startPreview() {
    if (!ui.result || preview) return;
    const s = store.get();
    const { doc, touched } = applyAiResult(s, ui.result, { how: ui.how, applyTempo: ui.applyTempo });
    preview = { snapshot: pickDocument(s), wasDirty: s.dirty, wasLocked: s.locked };
    store.update((st) => ({ ...st, ...doc, previewing: true, previewIds: touched, locked: true }), { history: false, dirty: s.dirty });
    engine.resume().then(() => { if (!engine.playing) { engine.start(startStep(store.get())); store.set({ playing: true }); } });
    renderStatus();
    toast(t('ai.previewing'));
  }
  function stopPreview() {
    if (!preview) return;
    const p = preview;
    preview = null;
    store.update((st) => ({ ...st, ...p.snapshot, previewing: false, previewIds: [], locked: p.wasLocked }), { history: false, dirty: p.wasDirty });
    renderStatus();
  }
  function apply() {
    if (!ui.result) return;
    stopPreview();
    const s = store.get();
    if (s.locked) return toast(t('common.locked'), 'warning');
    const { doc, touched, skipped } = applyAiResult(s, ui.result, { how: ui.how, applyTempo: ui.applyTempo });
    store.update((st) => ({ ...st, ...doc, previewIds: [] }));
    const what = ui.result.mode === 'fx' ? t('ai.appliedFx') : tn('ai.appliedTracks', touched.length);
    toast(t('ai.applied', { what, skipped: skipped.length ? t('ai.skipped', { n: skipped.length }) : '' }), 'success', 4000);
    ui.step = 1;
    refresh();
  }
  function cancel() {
    stopPreview();
    els.result.value = '';
    ui.result = null;
    ui.error = null;
    ui.step = Math.min(ui.step, 2);
    renderStatus();
    refresh();
  }

  function refresh(state = store.get()) {
    if (!els) return;
    for (const b of els.modes.querySelectorAll('[data-mode]')) b.setAttribute('aria-checked', String(b.dataset.mode === ui.mode));
    els.hint.textContent = t(`ai.mode.${ui.mode}.hint`);
    els.tplDel.hidden = !currentTemplate()?.user;
    if (document.activeElement !== els.mood) els.mood.value = ui.mood;
    if (document.activeElement !== els.extra) els.extra.value = ui.extra;
    // target chips (parts mode)
    els.targets.hidden = ui.mode !== 'parts';
    if (ui.mode === 'parts') {
      els.targetChips.replaceChildren(...state.tracks.map((tr) => {
        const b = document.createElement('button');
        const on = ui.targets.has(tr.id);
        b.className = 'chip' + (on ? ' chip--on' : '');
        b.textContent = tr.name;
        b.setAttribute('aria-pressed', String(on));
        b.addEventListener('click', () => { if (on) ui.targets.delete(tr.id); else ui.targets.add(tr.id); ui.edited = false; refresh(); });
        return b;
      }));
    }
    const tpl = currentTemplate();
    els.meta.replaceChildren(document.createTextNode(t('ai.meta', { bpm: state.bpm, sig: state.timeSignature, spb: state.stepsPerBar, bars: state.bars, tracks: state.tracks.length })));
    if (tpl?.bpm && (tpl.bpm !== state.bpm || (tpl.swing ?? 0) !== state.swing)) {
      const b = document.createElement('button');
      b.className = 'btn btn--link';
      b.textContent = t('ai.tplSuggest', { bpm: tpl.bpm, swing: tpl.swing ?? 0 });
      b.addEventListener('click', () => store.set({ bpm: tpl.bpm, swing: tpl.swing ?? 0 }));
      els.meta.appendChild(b);
    }
    if (!ui.edited) {
      ui.prompt = buildPrompt(state, { mode: ui.mode, mood: ui.mood, targets: [...ui.targets], extra: ui.extra });
      els.prompt.value = ui.prompt;
    } else if (els.prompt.value !== ui.prompt) {
      els.prompt.value = ui.prompt; // pane rebuilt (locale change): keep the hand-edited prompt
    }
    for (const li of els.steps) {
      const n = +li.dataset.step;
      li.classList.toggle('is-done', n < ui.step);
      li.classList.toggle('is-current', n === ui.step);
    }
    for (const b of els.hows) {
      b.setAttribute('aria-checked', String(b.dataset.how === ui.how));
      b.disabled = ui.mode === 'fx' && b.dataset.how !== 'replace';
    }
    els.tempo.checked = ui.applyTempo;
    renderStatus();
  }

  drawer.registerTab('ai', {
    label: 'AI', icon: 'sparkles',
    render: (state, pane) => { if (!els) build(pane); refresh(state); },
  });

  // Locale change: the pane is rebuilt on its next render; the pasted reply is carried over and re-validated.
  function relabel() {
    ui.pendingResult = els?.result.value ?? '';
    els = null;
    if (drawer.isOpen() && drawer.activeTab() === 'ai') drawer.render(store.get());
  }

  return {
    relabel,
    openPrompt() { drawer.show('ai'); setTimeout(() => els?.mood.focus()); },
    openResult() { drawer.show('ai'); setTimeout(() => { els?.result.focus(); els?.result.scrollIntoView({ block: 'center' }); }); },
    isPreviewing: () => !!preview,
    stopPreview,
  };
}
