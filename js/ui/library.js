// Save / load: named patterns in localStorage, built-in presets, JSON import. Owns the Save and
// Library buttons and the ◀ ▶ pattern navigation (built-ins followed by saved patterns).
import { icon } from './icons.js';
import { toast } from './toast.js';
import { openDialog, promptDialog, confirmDialog } from './dialog.js';
import { PATTERNS } from '../data/presets.js';
import { loadPattern, newPattern } from './transport.js';
import { serialize, deserialize, extractJson, loadLibrary, upsertEntry, deleteEntry, newEntryId } from '../state/storage.js';
import { formatTime, timelineSeconds } from '../audio/timing.js';
import { t, tn } from '../i18n/index.js';

export function createLibrary({ store }) {
  const saveBtn = document.getElementById('saveBtn');
  const libraryBtn = document.getElementById('libraryBtn');
  const prevBtn = document.getElementById('prevPattern');
  const nextBtn = document.getElementById('nextPattern');

  function applyDoc(doc, { savedId = null, name } = {}) {
    store.update((s) => ({ ...s, ...doc, patternName: name ?? doc.patternName, savedId, selectedStep: 0 }), { dirty: false });
  }

  function persist(entry) {
    try {
      upsertEntry(entry);
      return true;
    } catch (err) {
      console.error(err);
      toast(t('storage.full'), 'danger');
      return false;
    }
  }

  function showWarnings(warnings) {
    warnings.slice(0, 3).forEach((w) => toast(w, 'warning', 5000));
    if (warnings.length > 3) toast(t('import.moreWarnings', { n: warnings.length - 3 }), 'warning', 5000);
    if (warnings.length) console.warn('import warnings:', warnings);
  }

  // ---- Save
  async function save() {
    const s = store.get();
    const existing = s.savedId && loadLibrary().find((e) => e.id === s.savedId);
    if (!existing) return saveAs();
    const entry = { ...existing, name: s.patternName, savedAt: new Date().toISOString(), data: serialize(s) };
    if (persist(entry)) {
      store.set({ dirty: false });
      toast(t('library.saved', { name: entry.name }), 'success');
    }
  }
  async function saveAs() {
    const s = store.get();
    const name = await promptDialog({ title: t('library.saveTitle'), label: t('common.name'), value: s.patternName, placeholder: 'My Beat', confirmLabel: t('common.save') });
    if (!name) return;
    const entry = { id: newEntryId(), name, savedAt: new Date().toISOString(), data: serialize({ ...s, patternName: name }) };
    if (persist(entry)) {
      store.set({ patternName: name, savedId: entry.id }, { dirty: false });
      toast(t('library.savedCount', { name, n: loadLibrary().length }), 'success');
    }
  }

  // ---- Load
  function loadEntry(entry) {
    try {
      const { doc, warnings } = deserialize(entry.data);
      applyDoc(doc, { savedId: entry.id, name: entry.name });
      showWarnings(warnings);
      return true;
    } catch (err) {
      toast(t('library.loadFailed', { error: err.message }), 'danger');
      return false;
    }
  }
  function loadBuiltin(i) {
    loadPattern(store, PATTERNS[i]);
  }
  function doNew() {
    newPattern(store);
    toast(t('library.newPatternToast'));
  }

  // ---- Prev / next: built-ins, then saved patterns.
  function entries() {
    return [
      ...PATTERNS.map((p, i) => ({ key: `builtin:${i}`, name: p.name, load: () => loadBuiltin(i) })),
      ...loadLibrary().map((e) => ({ key: e.id, name: e.name, load: () => loadEntry(e) })),
    ];
  }
  function currentIndex(list) {
    const s = store.get();
    if (s.savedId) return list.findIndex((e) => e.key === s.savedId);
    return PATTERNS.findIndex((p) => p.name === s.patternName);
  }
  function go(dir) {
    const list = entries();
    if (!list.length) return;
    const cur = currentIndex(list);
    const next = cur < 0 ? (dir > 0 ? 0 : list.length - 1) : (cur + dir + list.length) % list.length;
    list[next].load();
    toast(t('library.patternToast', { name: list[next].name }));
  }

  // ---- Library dialog
  const fmtDate = (iso) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };
  const metaOf = (data) => {
    const bars = data.bars ?? 1;
    const secs = data.bpm ? timelineSeconds({ bpm: data.bpm, timeSignature: data.timeSignature ?? '4/4', bars }) : 0;
    return `${data.bpm} BPM · ${data.timeSignature ?? '4/4'} · ${tn('song.bars', bars)} · ${formatTime(secs)}`;
  };

  function renderList(body, api) {
    const list = loadLibrary();
    const s = store.get();
    body.innerHTML = '';
    const section = (title) => body.insertAdjacentHTML('beforeend', `<h3 class="dialog__section">${title}</h3>`);
    const item = ({ name, meta, current, onLoad, onDelete }) => {
      const el = document.createElement('div');
      el.className = 'lib-item' + (current ? ' lib-item--current' : '');
      el.innerHTML = `<button class="lib-item__main"><span class="lib-item__name"></span><span class="lib-item__meta"></span></button>`;
      el.querySelector('.lib-item__name').textContent = name;
      el.querySelector('.lib-item__meta').textContent = meta;
      el.querySelector('.lib-item__main').addEventListener('click', () => { api.close(); onLoad(); });
      if (onDelete) {
        const del = document.createElement('button');
        del.className = 'btn btn--icon btn--danger';
        del.title = t('common.delete');
        del.setAttribute('aria-label', t('common.deleteNamed', { name }));
        del.innerHTML = icon('trash');
        del.addEventListener('click', onDelete);
        el.appendChild(del);
      }
      body.appendChild(el);
    };

    section(t('library.savedSection', { n: list.length }));
    if (!list.length) { const p = document.createElement('p'); p.className = 'dialog__empty'; p.textContent = t('library.empty'); body.appendChild(p); }
    for (const e of list) {
      item({
        name: e.name,
        meta: `${metaOf(e.data)} · ${fmtDate(e.savedAt)}`,
        current: e.id === s.savedId,
        onLoad: () => loadEntry(e) && toast(t('library.loaded', { name: e.name })),
        onDelete: async () => {
          const ok = await confirmDialog({ title: t('library.deleteTitle'), message: t('library.deleteMessage', { name: e.name }), confirmLabel: t('common.delete'), danger: true });
          if (!ok) return;
          deleteEntry(e.id);
          if (store.get().savedId === e.id) store.set({ savedId: null, dirty: true });
          toast(t('library.deleted', { name: e.name }));
          renderList(body, api);
        },
      });
    }
    section(t('library.builtinSection'));
    PATTERNS.forEach((p, i) => item({
      name: p.name,
      meta: `${p.bpm} BPM · 4/4 · ${tn('song.bars', 1)}${p.swing ? ` · swing ${p.swing}%` : ''}`,
      current: !s.savedId && s.patternName === p.name,
      onLoad: () => { loadBuiltin(i); toast(t('library.patternToast', { name: p.name })); },
    }));
  }

  function openLibrary() {
    openDialog({
      title: t('library.title'),
      className: 'dialog--lib',
      build: renderList,
      actions: [
        { label: t('library.new'), onSelect: (api) => { api.close(); doNew(); } },
        { label: t('library.importJson'), onSelect: (api) => { api.close(); openImport(); } },
        { label: t('library.saveAs'), primary: true, onSelect: (api) => { api.close(); saveAs(); } },
      ],
    });
  }

  // ---- Import (paste or file)
  function openImport() {
    openDialog({
      title: t('import.title'),
      className: 'dialog--import',
      build(body) {
        body.innerHTML = `
          <p class="dialog__text">${t('import.text')}</p>
          <textarea class="dialog__textarea" rows="10" spellcheck="false" placeholder='{ "format": "beatmix", "version": 1, "tracks": [ … ] }'></textarea>
          <div class="dialog__row">
            <button class="btn btn--ghost" type="button">${icon('file')} ${t('import.chooseFile')}</button>
            <span class="dialog__status" aria-live="polite"></span>
          </div>
          <input type="file" accept=".json,application/json,text/plain" hidden />`;
        const textarea = body.querySelector('textarea');
        const fileInput = body.querySelector('input[type=file]');
        const status = body.querySelector('.dialog__status');
        body.querySelector('button').addEventListener('click', () => fileInput.click());
        fileInput.addEventListener('change', async () => {
          const f = fileInput.files?.[0];
          if (!f) return;
          textarea.value = await f.text();
          status.textContent = t('import.fileRead', { name: f.name });
          status.classList.remove('is-error');
        });
        setTimeout(() => textarea.focus());
      },
      actions: [
        { label: t('common.cancel'), onSelect: (api) => api.close() },
        {
          label: t('import.action'), primary: true,
          onSelect(api) {
            const textarea = api.body.querySelector('textarea');
            const status = api.body.querySelector('.dialog__status');
            try {
              const { doc, warnings } = deserialize(extractJson(textarea.value));
              applyDoc(doc);
              api.close();
              toast(t('import.done', { name: doc.patternName, tracks: doc.tracks.length, bars: doc.bars }), 'success');
              showWarnings(warnings);
            } catch (err) {
              status.textContent = err.message;
              status.classList.add('is-error');
            }
          },
        },
      ],
    });
  }

  saveBtn.addEventListener('click', () => save());
  libraryBtn.addEventListener('click', () => openLibrary());
  prevBtn.addEventListener('click', () => go(-1));
  nextBtn.addEventListener('click', () => go(1));

  function render(state) {
    saveBtn.classList.toggle('btn--dirty', !!state.dirty);
    saveBtn.title = state.savedId ? t('library.saveBtnTitle') : t('library.saveAsBtnTitle');
  }

  return { render, save, saveAs, openLibrary, openImport, newPattern: doNew, loadEntry, go };
}
