// FX chain editors (Track FX / Master FX tabs) and the preset browser (Presets tab) in the drawer.
import { icon } from './icons.js';
import { showMenu } from './menu.js';
import { toast } from './toast.js';
import { createKnob } from './knob.js';
import { promptDialog, confirmDialog } from './dialog.js';
import { FX_DEFS, FX_CATEGORIES, newFxId, normalizeChain } from '../audio/fx/index.js';
import { FX_PRESETS, FX_PRESET_CATEGORIES } from '../data/fxPresets.js';
import { readJson, writeJson, newEntryId } from '../state/storage.js';
import { t, tn } from '../i18n/index.js';

const USER_PRESETS_KEY = 'beatmix:fxPresets';
const clone = (list) => JSON.parse(JSON.stringify(list ?? []));

export function formatParam(p, v) {
  const sign = v > 0 ? '+' : '';
  switch (p.unit) {
    case '%': return `${Math.round(v * 100)}%`;
    case 'dB': return `${sign}${v.toFixed(1)} dB`;
    case 'Hz': return v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 1 : 2)} kHz` : `${Math.round(v)} Hz`;
    case 'ms': return `${Math.round(v)} ms`;
    case 's': return `${v.toFixed(2)} s`;
    case 'st': return `${sign}${v} st`;
    case 'ct': return `${sign}${v} ct`;
    case ':1': return `${v.toFixed(1)}:1`;
    case 'x': return `÷${v}`;
    case 'bit': return `${v} bit`;
    case 'Q': return `Q ${v.toFixed(1)}`;
    case 'pan': return Math.abs(v) < 0.01 ? 'C' : `${Math.round(Math.abs(v) * 100)}${v < 0 ? 'L' : 'R'}`;
    default: return String(v);
  }
}

export function loadUserPresets() {
  const list = readJson(USER_PRESETS_KEY);
  return Array.isArray(list) ? list.filter((p) => p && p.id && Array.isArray(p.chain)) : [];
}
function saveUserPresets(list) {
  writeJson(USER_PRESETS_KEY, list);
}

export function createFxPanel({ store, drawer }) {
  let fxClip = null;
  const ab = new Map(); // target key -> { active: 'A'|'B', slots: { A, B } }
  const panes = { track: { key: '', cards: new Map(), els: null }, master: { key: '', cards: new Map(), els: null } };
  const presetsUi = { target: 'track', query: '', category: 'all' };

  // ---- chain access
  const trackOf = (state) => state.tracks.find((x) => x.id === state.selectedTrackId);
  const getChain = (state, target) => (target === 'master' ? state.masterFxChain ?? [] : trackOf(state)?.fxChain ?? []);
  function setChain(target, fn, opts) {
    if (target === 'master') store.update((s) => ({ ...s, masterFxChain: fn(s.masterFxChain ?? []) }), opts);
    else {
      const id = store.get().selectedTrackId;
      if (id) store.updateTrack(id, (x) => ({ ...x, fxChain: fn(x.fxChain ?? []) }), opts);
    }
  }
  const targetLabel = (target, state) => (target === 'master' ? 'Master' : trackOf(state)?.name ?? t('fx.track'));
  const locked = () => toast(t('common.locked'), 'warning');

  // ---- chain edits
  const addFx = (target, type) => {
    if (store.get().locked) return locked();
    setChain(target, (chain) => {
      if (chain.length >= 12) { toast(t('fx.max12'), 'warning'); return chain; }
      return [...chain, normalizeChain([{ type }])[0]];
    });
  };
  const removeFx = (target, id) => setChain(target, (chain) => chain.filter((it) => it.id !== id));
  const setEnabled = (target, id, enabled) => setChain(target, (chain) => chain.map((it) => (it.id === id ? { ...it, enabled } : it)));
  const setParam = (target, id, name, value) => setChain(target, (chain) => chain.map((it) => (it.id === id ? { ...it, params: { ...it.params, [name]: value } } : it)), { merge: `fx:${id}:${name}` });
  const resetFx = (target, id) => setChain(target, (chain) => chain.map((it) => (it.id === id ? normalizeChain([{ id: it.id, type: it.type, enabled: it.enabled }])[0] : it)));
  const moveFx = (target, from, to) => setChain(target, (chain) => {
    if (from === to || from < 0 || to < 0 || from >= chain.length || to >= chain.length) return chain;
    const next = [...chain];
    const [it] = next.splice(from, 1);
    next.splice(to, 0, it);
    return next;
  });
  const replaceChain = (target, list) => setChain(target, () => normalizeChain(clone(list)));

  function openAddMenu(anchor, target) {
    const items = [];
    for (const cat of FX_CATEGORIES) {
      items.push({ header: cat.name });
      for (const type of cat.types) items.push({ label: FX_DEFS[type].name, onSelect: () => addFx(target, type) });
    }
    showMenu(anchor, items, { dense: true });
  }

  function switchAB(target, to) {
    const state = store.get();
    const key = target === 'master' ? 'master' : `track:${state.selectedTrackId}`;
    const s = ab.get(key) ?? { active: 'A', slots: { A: null, B: null } };
    ab.set(key, s);
    if (s.active === to) return;
    const current = clone(getChain(state, target));
    s.slots[s.active] = current;
    s.active = to;
    const next = s.slots[to] ?? current;
    setChain(target, () => clone(next));
    toast(t('fx.abSlot', { target: targetLabel(target, state), slot: to, note: s.slots[to] ? '' : t('fx.abCopied') }));
  }
  const abActive = (target, state) => ab.get(target === 'master' ? 'master' : `track:${state.selectedTrackId}`)?.active ?? 'A';

  // ---- chain pane
  function buildPane(target, pane) {
    pane.innerHTML = `
      <div class="fx-head">
        <div class="fx-head__title"><span class="fx-head__name"></span><span class="fx-head__count"></span></div>
        <p class="fx-head__hint"></p>
      </div>
      <div class="fx-toolbar">
        <button class="btn btn--accent btn--xs" data-act="add">${icon('plus')} Add FX</button>
        <button class="btn btn--ghost btn--xs" data-act="presets" title="${t('fx.presetsTitle')}">Presets</button>
        <button class="btn btn--icon" data-act="copy" title="${t('fx.copyChain')}" aria-label="${t('fx.copyChain')}">${icon('copy')}</button>
        <button class="btn btn--icon" data-act="paste" title="${t('fx.pasteChain')}" aria-label="${t('fx.pasteChain')}">${icon('paste')}</button>
        <div class="seg seg--ab" role="radiogroup" aria-label="${t('fx.abCompare')}">
          <button class="seg__btn" data-ab="A" role="radio">A</button>
          <button class="seg__btn" data-ab="B" role="radio">B</button>
        </div>
        <button class="btn btn--icon btn--danger" data-act="clear" title="${t('fx.clearChain')}" aria-label="${t('fx.clearChain')}">${icon('trash')}</button>
      </div>
      <div class="fx-flow" aria-label="${t('fx.signalFlow')}"></div>
      <div class="fx-list"></div>
      <p class="fx-empty" hidden>${t('fx.empty')}</p>`;
    const els = {
      name: pane.querySelector('.fx-head__name'), count: pane.querySelector('.fx-head__count'), hint: pane.querySelector('.fx-head__hint'),
      flow: pane.querySelector('.fx-flow'), list: pane.querySelector('.fx-list'), empty: pane.querySelector('.fx-empty'),
      ab: pane.querySelectorAll('[data-ab]'),
    };
    pane.querySelector('[data-act=add]').addEventListener('click', (e) => openAddMenu(e.currentTarget, target));
    pane.querySelector('[data-act=presets]').addEventListener('click', () => { presetsUi.target = target; drawer.show('presets'); });
    pane.querySelector('[data-act=copy]').addEventListener('click', () => {
      fxClip = clone(getChain(store.get(), target));
      toast(t('fx.chainCopied', { n: fxClip.length }));
    });
    pane.querySelector('[data-act=paste]').addEventListener('click', () => {
      if (!fxClip) return toast(t('fx.nothingToPaste'), 'warning');
      replaceChain(target, fxClip);
      toast(t('fx.chainPasted', { n: fxClip.length }));
    });
    pane.querySelector('[data-act=clear]').addEventListener('click', () => {
      if (!getChain(store.get(), target).length) return;
      setChain(target, () => []);
      toast(t('fx.chainCleared'));
    });
    for (const b of els.ab) b.addEventListener('click', () => switchAB(target, b.dataset.ab));

    // Drag-and-drop reorder (handle is the draggable element; the card is the drag image).
    let dragFrom = -1;
    const line = document.createElement('div');
    line.className = 'fx-drop-line';
    line.hidden = true;
    els.list.appendChild(line);
    const indexFromY = (y) => {
      const cards = [...els.list.querySelectorAll('.fx-card')];
      let idx = cards.length;
      for (let i = 0; i < cards.length; i++) {
        const r = cards[i].getBoundingClientRect();
        if (y < r.top + r.height / 2) { idx = i; break; }
      }
      return idx;
    };
    els.list.addEventListener('dragover', (e) => {
      if (dragFrom < 0) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const idx = indexFromY(e.clientY);
      const cards = [...els.list.querySelectorAll('.fx-card')];
      line.hidden = false;
      if (idx >= cards.length) els.list.appendChild(line); else els.list.insertBefore(line, cards[idx]);
    });
    els.list.addEventListener('drop', (e) => {
      if (dragFrom < 0) return;
      e.preventDefault();
      let to = indexFromY(e.clientY);
      if (to > dragFrom) to -= 1;
      moveFx(target, dragFrom, to);
      dragFrom = -1;
      line.hidden = true;
    });
    els.list.addEventListener('dragleave', (e) => { if (!els.list.contains(e.relatedTarget)) line.hidden = true; });
    els.dragStart = (index) => { dragFrom = index; };
    els.dragEnd = () => { dragFrom = -1; line.hidden = true; };
    els.line = line;
    return els;
  }

  function buildCard(target, item, index, els) {
    const def = FX_DEFS[item.type];
    const card = document.createElement('div');
    card.className = 'fx-card';
    card.dataset.id = item.id;
    card.innerHTML = `
      <div class="fx-card__head">
        <button class="fx-card__handle" draggable="true" title="${t('fx.reorderTitle')}" aria-label="${def.name} ${t('fx.reorder')}">${icon('grip')}</button>
        <span class="fx-card__index"></span>
        <span class="fx-card__name">${def.name}</span>
        <label class="switch fx-card__switch" title="On / Off"><input type="checkbox" aria-label="${def.name} On / Off" /><span class="switch__track"></span></label>
        <button class="btn btn--icon" data-act="reset" title="${t('fx.reset')}" aria-label="${def.name} ${t('fx.reset')}">${icon('reset')}</button>
        <button class="btn btn--icon" data-act="help" title="${t('fx.help')}" aria-label="${def.name} ${t('fx.help')}" aria-expanded="false">${icon('help')}</button>
        <button class="btn btn--icon btn--danger" data-act="remove" title="${t('fx.remove')}" aria-label="${def.name} ${t('fx.remove')}">${icon('x')}</button>
      </div>
      <p class="fx-card__help" hidden></p>
      <div class="fx-card__body"></div>`;
    const help = card.querySelector('.fx-card__help');
    help.innerHTML = `${t(`fx.${item.type}.desc`)}<br><span class="fx-card__example">${t('fx.example')}: ${t(`fx.${item.type}.ex`)}</span>${def.worklet ? `<br><span class="fx-card__example">${t('fx.workletNote')}</span>` : ''}`;
    const body = card.querySelector('.fx-card__body');
    const knobs = {};
    for (const [name, p] of Object.entries(def.params)) {
      const k = createKnob({
        label: p.label, min: p.min, max: p.max, step: p.step ?? 0.01, value: item.params[name], defaultValue: p.default,
        bipolar: p.min < 0 && p.max > 0, log: p.scale === 'log', format: (v) => formatParam(p, v),
        onChange: (v) => setParam(target, item.id, name, v),
      });
      knobs[name] = k;
      body.appendChild(k.el);
    }
    const sw = card.querySelector('input[type=checkbox]');
    sw.addEventListener('change', () => setEnabled(target, item.id, sw.checked));
    card.querySelector('[data-act=reset]').addEventListener('click', () => resetFx(target, item.id));
    card.querySelector('[data-act=remove]').addEventListener('click', () => removeFx(target, item.id));
    const helpBtn = card.querySelector('[data-act=help]');
    helpBtn.addEventListener('click', () => {
      help.hidden = !help.hidden;
      helpBtn.setAttribute('aria-expanded', String(!help.hidden));
    });
    const handle = card.querySelector('.fx-card__handle');
    handle.addEventListener('dragstart', (e) => {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', item.id);
      e.dataTransfer.setDragImage(card, 24, 24);
      card.classList.add('fx-card--dragging');
      els.dragStart(indexOf(card));
    });
    handle.addEventListener('dragend', () => { card.classList.remove('fx-card--dragging'); els.dragEnd(); });
    handle.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      const i = indexOf(card);
      moveFx(target, i, i + (e.key === 'ArrowUp' ? -1 : 1));
      setTimeout(() => panes[target].cards.get(item.id)?.card.querySelector('.fx-card__handle')?.focus());
    });
    const indexOf = (el) => [...els.list.querySelectorAll('.fx-card')].indexOf(el);
    return { card, knobs, sw, help, helpBtn, index: card.querySelector('.fx-card__index') };
  }

  function renderChainPane(state, pane, target) {
    const p = panes[target];
    if (!p.els) p.els = buildPane(target, pane);
    const els = p.els;
    const track = trackOf(state);
    if (target === 'track') {
      if (!track) { els.name.textContent = t('fx.noTrack'); els.list.replaceChildren(els.line); p.key = ''; return; }
      pane.dataset.trackIndex = track.colorIndex;
    }
    const chain = getChain(state, target);
    els.name.textContent = target === 'master' ? 'Master FX' : `${track.name} FX`;
    els.count.textContent = chain.length ? tn('common.count', chain.length) : '';
    els.hint.textContent = target === 'master' ? t('fx.masterHint') : t('fx.trackHint');
    for (const b of els.ab) b.setAttribute('aria-checked', String(b.dataset.ab === abActive(target, state)));
    els.empty.hidden = chain.length > 0;

    const key = `${target === 'track' ? track.id : 'master'}|${chain.map((it) => `${it.id}:${it.type}`).join(',')}`;
    if (key !== p.key) {
      p.key = key;
      const open = new Set([...p.cards.values()].filter((c) => !c.help.hidden).map((c) => c.card.dataset.id));
      p.cards.clear();
      els.list.replaceChildren();
      chain.forEach((item, i) => {
        const c = buildCard(target, item, i, els);
        if (open.has(item.id)) { c.help.hidden = false; c.helpBtn.setAttribute('aria-expanded', 'true'); }
        p.cards.set(item.id, c);
        els.list.appendChild(c.card);
      });
      els.list.appendChild(els.line);
    }
    chain.forEach((item, i) => {
      const c = p.cards.get(item.id);
      if (!c) return;
      c.index.textContent = i + 1;
      c.sw.checked = item.enabled !== false;
      c.card.classList.toggle('fx-card--off', item.enabled === false);
      for (const [name, k] of Object.entries(c.knobs)) k.setValue(item.params[name]);
    });
    // Signal-flow strip
    els.flow.replaceChildren();
    const chip = (label, cls = '') => { const s = document.createElement('span'); s.className = `fx-flow__chip ${cls}`; s.textContent = label; return s; };
    const arrow = () => { const s = document.createElement('span'); s.className = 'fx-flow__arrow'; s.textContent = '→'; return s; };
    els.flow.appendChild(chip('In', 'fx-flow__chip--end'));
    for (const item of chain) {
      els.flow.appendChild(arrow());
      const c = chip(FX_DEFS[item.type].name, item.enabled === false ? 'fx-flow__chip--off' : '');
      c.title = item.enabled === false ? t('fx.bypassed') : t('fx.on');
      c.addEventListener('click', () => p.cards.get(item.id)?.card.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
      els.flow.appendChild(c);
    }
    els.flow.appendChild(arrow());
    els.flow.appendChild(chip(target === 'master' ? 'Limiter' : 'Master', 'fx-flow__chip--end'));
  }

  // ---- presets pane
  let presetsEls = null;
  function buildPresetsPane(pane) {
    pane.innerHTML = `
      <div class="fx-head"><div class="fx-head__title"><span class="fx-head__name">FX Presets</span></div>
        <p class="fx-head__hint">${t('preset.hint')}</p></div>
      <div class="fx-presets__row">
        <div class="seg" role="radiogroup" aria-label="${t('preset.target')}">
          <button class="seg__btn" data-target="track" role="radio">${t('preset.selectedTrack')}</button>
          <button class="seg__btn" data-target="master" role="radio">Master</button>
        </div>
        <button class="btn btn--ghost btn--xs" data-act="save">${icon('save')} ${t('preset.saveCurrent')}</button>
      </div>
      <input class="dialog__input fx-presets__search" type="search" placeholder="${t('preset.searchPlaceholder')}" aria-label="${t('preset.search')}" />
      <div class="chips" role="group" aria-label="${t('preset.category')}"></div>
      <div class="fx-presets__list"></div>`;
    const els = {
      targets: pane.querySelectorAll('[data-target]'), search: pane.querySelector('.fx-presets__search'),
      chips: pane.querySelector('.chips'), list: pane.querySelector('.fx-presets__list'),
    };
    for (const b of els.targets) b.addEventListener('click', () => { presetsUi.target = b.dataset.target; renderPresets(store.get()); });
    els.search.addEventListener('input', () => { presetsUi.query = els.search.value.trim().toLowerCase(); renderPresets(store.get()); });
    pane.querySelector('[data-act=save]').addEventListener('click', async () => {
      const state = store.get();
      const chain = getChain(state, presetsUi.target);
      if (!chain.length) return toast(t('preset.nothingToSave'), 'warning');
      const name = await promptDialog({ title: t('preset.saveTitle'), label: t('common.name'), value: `${targetLabel(presetsUi.target, state)} chain`, confirmLabel: t('common.save') });
      if (!name) return;
      const list = loadUserPresets();
      list.unshift({ id: newEntryId('fxp'), name, category: 'User', target: 'any', tags: chain.map((c) => c.type), chain: clone(chain).map(({ type, params, enabled }) => ({ type, params, enabled })), user: true });
      try { saveUserPresets(list); toast(t('preset.saved', { name }), 'success'); } catch { toast(t('storage.full'), 'danger'); }
      renderPresets(store.get());
    });
    return els;
  }

  function renderPresets(state) {
    const els = presetsEls;
    for (const b of els.targets) b.setAttribute('aria-checked', String(b.dataset.target === presetsUi.target));
    const cats = ['all', ...FX_PRESET_CATEGORIES, 'User'];
    els.chips.replaceChildren(...cats.map((c) => {
      const b = document.createElement('button');
      b.className = 'chip' + (presetsUi.category === c ? ' chip--on' : '');
      b.textContent = c === 'all' ? t('common.all') : c;
      b.setAttribute('aria-pressed', String(presetsUi.category === c));
      b.addEventListener('click', () => { presetsUi.category = c; renderPresets(store.get()); });
      return b;
    }));
    const all = [...FX_PRESETS, ...loadUserPresets()];
    const q = presetsUi.query;
    const list = all.filter((p) => (presetsUi.category === 'all' || p.category === presetsUi.category)
      && (!q || p.name.toLowerCase().includes(q) || p.tags?.some((x) => x.includes(q)) || p.chain.some((c) => c.type.includes(q))));
    els.list.replaceChildren();
    if (!list.length) { const p = document.createElement('p'); p.className = 'dialog__empty'; p.textContent = t('preset.noMatch'); els.list.appendChild(p); return; }
    for (const p of list) {
      const el = document.createElement('div');
      el.className = 'lib-item';
      const meta = p.chain.length ? p.chain.map((c) => FX_DEFS[c.type]?.name ?? c.type).join(' → ') : t('preset.emptyChain');
      el.innerHTML = `<button class="lib-item__main"><span class="lib-item__name"></span><span class="lib-item__meta"></span></button>`;
      el.querySelector('.lib-item__name').textContent = `${p.name}${p.target !== 'any' ? ` · ${p.target === 'master' ? 'Master' : 'Track'}` : ''}`;
      el.querySelector('.lib-item__meta').textContent = `${meta}${p.tags?.length ? ` · ${p.tags.slice(0, 4).join(', ')}` : ''}`;
      el.querySelector('.lib-item__main').addEventListener('click', () => {
        const st = store.get();
        if (st.locked) return locked();
        if (presetsUi.target === 'track' && !trackOf(st)) return toast(t('preset.selectTrackFirst'), 'warning');
        replaceChain(presetsUi.target, p.chain);
        toast(`"${p.name}" → ${targetLabel(presetsUi.target, st)}`, 'success');
      });
      if (p.user) {
        const more = document.createElement('button');
        more.className = 'btn btn--icon';
        more.title = t('preset.options');
        more.setAttribute('aria-label', `${p.name} ${t('preset.options')}`);
        more.innerHTML = icon('more');
        more.addEventListener('click', () => showMenu(more, [
          { label: t('common.rename'), icon: 'reset', onSelect: async () => {
            const name = await promptDialog({ title: t('preset.nameTitle'), label: t('common.name'), value: p.name });
            if (!name) return;
            saveUserPresets(loadUserPresets().map((u) => (u.id === p.id ? { ...u, name } : u)));
            renderPresets(store.get());
          } },
          { label: t('common.delete'), icon: 'trash', danger: true, onSelect: async () => {
            if (!(await confirmDialog({ title: t('preset.deleteTitle'), message: t('common.deleteConfirm', { name: p.name }), confirmLabel: t('common.delete'), danger: true }))) return;
            saveUserPresets(loadUserPresets().filter((u) => u.id !== p.id));
            renderPresets(store.get());
          } },
        ]));
        el.appendChild(more);
      }
      els.list.appendChild(el);
    }
  }

  // ---- register tabs
  drawer.registerTab('track', {
    label: 'Track FX', icon: 'sliders',
    badge: (s) => { const n = trackOf(s)?.fxChain?.length ?? 0; return n ? String(n) : null; },
    render: (s, pane) => renderChainPane(s, pane, 'track'),
  });
  drawer.registerTab('master', {
    label: 'Master FX', icon: 'sliders',
    badge: (s) => (s.masterFxChain?.length ? String(s.masterFxChain.length) : null),
    render: (s, pane) => renderChainPane(s, pane, 'master'),
  });
  drawer.registerTab('presets', {
    label: 'Presets', icon: 'bars',
    onShow: () => { if (!presetsEls) return; presetsEls.search.value = presetsUi.query; },
    render: (s, pane) => { if (!presetsEls) presetsEls = buildPresetsPane(pane); renderPresets(s); },
  });

  // Locale change: panes are rebuilt the next time they render (open pane right away via drawer.render).
  function relabel() {
    for (const p of Object.values(panes)) { p.els = null; p.key = ''; p.cards.clear(); }
    presetsEls = null;
  }

  return {
    relabel,
    openTrack: () => drawer.show('track'),
    openMaster: () => drawer.show('master'),
    openPresets: (target) => { if (target) presetsUi.target = target; drawer.show('presets'); },
  };
}
