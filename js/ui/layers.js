// Layer bar: chips for each layer (colour dot, name, M/S, gain field, ⋮) + Flatten. Layers are groups
// of tracks with their own mute/solo/gain (audio: store.isTrackAudible / trackGainDb).
import { icon } from './icons.js';
import { showMenu } from './menu.js';
import { toast } from './toast.js';
import { promptDialog, confirmDialog } from './dialog.js';
import { t } from '../i18n/index.js';

export function newLayerId() {
  return `layer_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

export function createLayers({ store }) {
  const bar = document.getElementById('layerBar');
  const chipsEl = bar.querySelector('.layer-bar__chips');
  const flattenBtn = bar.querySelector('#layerFlatten');
  const addBtn = bar.querySelector('#layerAdd');
  let key = '';

  const updateLayer = (id, fn, opts) => store.update((s) => ({ ...s, layers: (s.layers ?? []).map((l) => (l.id === id ? fn(l) : l)) }), opts);

  async function addLayer(trackIds = []) {
    const s = store.get();
    const n = (s.layers?.length ?? 0) + 1;
    const name = await promptDialog({ title: t('layer.newTitle'), label: t('common.name'), value: `Layer ${n}`, confirmLabel: t('common.create') });
    if (!name) return null;
    const id = newLayerId();
    store.update((st) => ({
      ...st,
      layers: [...(st.layers ?? []), { id, name, colorIndex: (7 + n) % 12, mute: false, solo: false, gain: 0 }],
      tracks: st.tracks.map((x) => (trackIds.includes(x.id) ? { ...x, layerId: id } : x)),
    }));
    toast(t('layer.added', { name }));
    return id;
  }

  function assignTrack(trackId, layerId) {
    store.updateTrack(trackId, (x) => ({ ...x, layerId }));
  }

  async function removeLayer(id) {
    const s = store.get();
    const layer = s.layers.find((l) => l.id === id);
    if (!layer) return;
    const count = s.tracks.filter((x) => x.layerId === id).length;
    const ok = await confirmDialog({ title: t('layer.deleteTitle'), message: t('layer.deleteMessage', { name: layer.name, n: count }), confirmLabel: t('common.delete'), danger: true });
    if (!ok) return;
    store.update((st) => ({
      ...st,
      layers: st.layers.filter((l) => l.id !== id),
      tracks: st.tracks.map((x) => (x.layerId === id ? { ...x, layerId: null } : x)),
    }));
  }

  // Flatten: bake layer mute/gain into the tracks and drop the layer objects.
  function flatten() {
    const s = store.get();
    if (!s.layers?.length) return;
    store.update((st) => ({
      ...st,
      layers: [],
      tracks: st.tracks.map((tr) => {
        const l = st.layers.find((x) => x.id === tr.layerId);
        if (!l) return tr;
        return { ...tr, layerId: null, mute: tr.mute || l.mute, gain: Math.max(-40, Math.min(6, +(tr.gain + (l.gain ?? 0)).toFixed(1))) };
      }),
    }));
    toast(t('layer.flattened', { n: s.layers.length }), 'success');
  }

  function layerMenu(anchor, layer) {
    showMenu(anchor, [
      { label: t('common.rename'), icon: 'reset', onSelect: async () => {
        const name = await promptDialog({ title: t('layer.nameTitle'), label: t('common.name'), value: layer.name });
        if (name) updateLayer(layer.id, (l) => ({ ...l, name }));
      } },
      { label: t('layer.changeColor'), icon: 'layers', onSelect: () => updateLayer(layer.id, (l) => ({ ...l, colorIndex: (l.colorIndex + 1) % 12 })) },
      { sep: true },
      { label: t('layer.releaseTracks'), icon: 'arrowUp', onSelect: () => store.update((st) => ({ ...st, tracks: st.tracks.map((x) => (x.layerId === layer.id ? { ...x, layerId: null } : x)) })) },
      { sep: true },
      { label: t('layer.delete'), icon: 'trash', danger: true, onSelect: () => removeLayer(layer.id) },
    ]);
  }

  // Items for the track "⋮" menu: move the track between layers.
  function trackMenuItems(track) {
    const s = store.get();
    const layers = s.layers ?? [];
    return [
      { header: t('layer.header') },
      { label: t('layer.none'), icon: !track.layerId ? 'check' : undefined, onSelect: () => assignTrack(track.id, null) },
      ...layers.map((l) => ({ label: l.name, icon: track.layerId === l.id ? 'check' : undefined, onSelect: () => assignTrack(track.id, l.id) })),
      { label: t('layer.toNew'), icon: 'plus', onSelect: () => addLayer([track.id]) },
    ];
  }

  function buildChip(layer, state) {
    const el = document.createElement('div');
    el.className = 'layer-chip';
    el.dataset.trackIndex = layer.colorIndex;
    el.dataset.layerId = layer.id;
    const count = state.tracks.filter((x) => x.layerId === layer.id).length;
    el.innerHTML = `
      <span class="layer-chip__dot" aria-hidden="true"></span>
      <button class="layer-chip__name" title="${t('layer.nameTitleHint')}"></button>
      <span class="layer-chip__count">${count}</span>
      <button class="ms-btn ms-btn--mute" title="${t('layer.mute')}" aria-label="${layer.name} Mute">M</button>
      <button class="ms-btn ms-btn--solo" title="${t('layer.solo')}" aria-label="${layer.name} Solo">S</button>
      <label class="layer-chip__gain" title="${t('layer.gainTitle')}"><input class="field__input" type="number" min="-40" max="12" step="0.5" aria-label="${layer.name} ${t('layer.gainAria')}" /><span>dB</span></label>
      <button class="btn btn--icon" title="${t('layer.menu')}" aria-label="${layer.name} ${t('layer.menu')}">${icon('more')}</button>`;
    el.querySelector('.layer-chip__name').textContent = layer.name;
    el.querySelector('.layer-chip__name').addEventListener('dblclick', async () => {
      const name = await promptDialog({ title: t('layer.nameTitle'), label: t('common.name'), value: layer.name });
      if (name) updateLayer(layer.id, (l) => ({ ...l, name }));
    });
    el.querySelector('.layer-chip__name').addEventListener('click', () => {
      // Select the first track of the layer so its FX/knobs are in reach.
      const first = store.get().tracks.find((x) => x.layerId === layer.id);
      if (first) store.set({ selectedTrackId: first.id });
    });
    el.querySelector('.ms-btn--mute').addEventListener('click', () => updateLayer(layer.id, (l) => ({ ...l, mute: !l.mute })));
    el.querySelector('.ms-btn--solo').addEventListener('click', () => updateLayer(layer.id, (l) => ({ ...l, solo: !l.solo })));
    const gain = el.querySelector('input');
    gain.addEventListener('change', () => {
      const v = Math.max(-40, Math.min(12, +gain.value || 0));
      updateLayer(layer.id, (l) => ({ ...l, gain: v }), { merge: `layer:${layer.id}:gain` });
    });
    gain.addEventListener('wheel', (e) => {
      e.preventDefault();
      const v = Math.max(-40, Math.min(12, (+gain.value || 0) + (e.deltaY < 0 ? 1 : -1)));
      gain.value = v;
      updateLayer(layer.id, (l) => ({ ...l, gain: v }), { merge: `layer:${layer.id}:gain` });
    }, { passive: false });
    el.querySelector('.btn--icon').addEventListener('click', (e) => layerMenu(e.currentTarget, store.get().layers.find((l) => l.id === layer.id)));
    return el;
  }

  function render(state) {
    const layers = state.layers ?? [];
    bar.hidden = layers.length === 0;
    document.body.classList.toggle('has-layers', layers.length > 0);
    if (!layers.length) { key = ''; chipsEl.replaceChildren(); return; }
    const k = layers.map((l) => `${l.id}:${l.name}:${l.colorIndex}:${state.tracks.filter((x) => x.layerId === l.id).length}`).join('|');
    if (k !== key) {
      key = k;
      chipsEl.replaceChildren(...layers.map((l) => buildChip(l, state)));
    }
    for (const l of layers) {
      const el = chipsEl.querySelector(`[data-layer-id="${l.id}"]`);
      if (!el) continue;
      el.classList.toggle('layer-chip--off', !!l.mute);
      el.querySelector('.ms-btn--mute').classList.toggle('ms-btn--on', !!l.mute);
      el.querySelector('.ms-btn--mute').setAttribute('aria-pressed', String(!!l.mute));
      el.querySelector('.ms-btn--solo').classList.toggle('ms-btn--on', !!l.solo);
      el.querySelector('.ms-btn--solo').setAttribute('aria-pressed', String(!!l.solo));
      const input = el.querySelector('input');
      if (document.activeElement !== input) input.value = l.gain ?? 0;
    }
    flattenBtn.disabled = layers.length === 0;
  }

  flattenBtn.addEventListener('click', flatten);
  addBtn.addEventListener('click', () => addLayer());
  const relabel = () => { key = ''; render(store.get()); };

  return { render, relabel, addLayer, assignTrack, flatten, trackMenuItems };
}
