// Right-hand panel with tabs (Track FX / Master FX / Presets / AI…). Panels register a tab
// with { label, icon, render(state, pane), badge(state) → string|null, onShow() }.
//
// Two presentations, picked by viewport width:
//   - docked  (≥ 1440px): sits beside the app and is open by default on the Master FX tab.
//   - overlay (< 1440px): collapsed to the edge tab on the right; opening it slides over the app.
// Whenever the panel is closed the edge tab is the way back in. On wide screens the user's
// open/closed choice is remembered (`beatmix:panel`).
import { icon } from './icons.js';

const PREF_KEY = 'beatmix:panel';
const DOCK_QUERY = '(min-width: 1440px)';

function readPref() {
  try { return localStorage.getItem(PREF_KEY); } catch { return null; }
}
function writePref(value) {
  try { localStorage.setItem(PREF_KEY, value); } catch { /* private mode: the choice just isn't remembered */ }
}

export function createDrawer() {
  const el = document.getElementById('drawer');
  const tabsEl = el.querySelector('.drawer__tabs');
  const bodyEl = el.querySelector('.drawer__body');
  const closeBtn = el.querySelector('.drawer__close');
  const edgeTab = document.getElementById('edgeTab');
  const edgeBadge = edgeTab.querySelector('.badge');
  const dockMq = window.matchMedia(DOCK_QUERY);

  const tabs = new Map();
  let active = null;
  let open = false;
  let lastState = null;

  function registerTab(id, def) {
    const button = document.createElement('button');
    button.className = 'drawer__tab';
    button.dataset.tab = id;
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-selected', 'false');
    button.innerHTML = `${def.icon ? icon(def.icon) : ''}<span>${def.label}</span><i class="badge" hidden></i>`;
    button.addEventListener('click', () => show(id));
    tabsEl.appendChild(button);
    const pane = document.createElement('div');
    pane.className = 'drawer__pane';
    pane.hidden = true;
    pane.setAttribute('role', 'tabpanel');
    bodyEl.appendChild(pane);
    tabs.set(id, { ...def, button, pane, badgeEl: button.querySelector('.badge') });
  }

  function syncEdgeTab() {
    edgeTab.hidden = open;
    edgeTab.setAttribute('aria-expanded', String(open));
  }

  let opener = null;
  // focus: move keyboard focus into the panel when it opens; instant: skip the slide-in;
  // remember: store "open" as the wide-screen preference (off for automatic opens).
  function show(id, { focus = true, instant = false, remember = true } = {}) {
    if (!tabs.has(id)) return;
    const wasOpen = open;
    if (!wasOpen && focus && document.activeElement && !el.contains(document.activeElement)) opener = document.activeElement;
    active = id;
    open = true;
    finishClose(); // cancel a slide-out still in flight
    el.classList.toggle('drawer--instant', instant);
    el.hidden = false;
    document.body.classList.add('drawer-open');
    if (!wasOpen && remember && dockMq.matches) writePref('open');
    for (const [tid, tab] of tabs) {
      const on = tid === id;
      tab.pane.hidden = !on;
      tab.button.classList.toggle('drawer__tab--active', on);
      tab.button.setAttribute('aria-selected', String(on));
    }
    tabs.get(id).onShow?.();
    if (lastState) render(lastState);
    if (!wasOpen && focus) el.querySelector('.drawer__tab--active')?.focus({ preventScroll: true });
    syncEdgeTab(); // after the focus move: the edge tab may be the focused opener
  }

  // The panel slides out before it is hidden, in step with the app growing back (same duration/easing in CSS).
  let closeTimer = 0;
  function finishClose() {
    clearTimeout(closeTimer);
    closeTimer = 0;
    el.classList.remove('drawer--closing');
    if (!open) el.hidden = true;
  }
  function slideMs() {
    return parseFloat(getComputedStyle(el).getPropertyValue('--dur-slow')) || 0; // 0 under prefers-reduced-motion
  }

  function close({ remember = true, instant = false } = {}) {
    if (!open) return;
    open = false;
    if (remember && dockMq.matches) writePref('closed');
    syncEdgeTab(); // visible again before focus returns to it
    // Keyboard focus must not stay inside a hidden panel (global shortcuts would be swallowed).
    if (el.contains(document.activeElement)) {
      if (opener?.isConnected && !opener.closest('[hidden]')) opener.focus({ preventScroll: true });
      else document.activeElement.blur();
    }
    document.body.classList.remove('drawer-open');
    const ms = instant ? 0 : slideMs();
    if (!ms) { finishClose(); return; }
    el.classList.add('drawer--closing');
    closeTimer = setTimeout(finishClose, ms);
  }

  function toggle(id) {
    if (open && active === id) close();
    else show(id);
  }

  function render(state) {
    lastState = state;
    for (const tab of tabs.values()) {
      const b = tab.badge?.(state);
      tab.badgeEl.hidden = !b;
      tab.badgeEl.textContent = b ?? '';
    }
    const masterBadge = tabs.get('master')?.badge?.(state);
    edgeBadge.hidden = !masterBadge;
    edgeBadge.textContent = masterBadge ?? '';
    if (!open) return;
    const tab = tabs.get(active);
    tab?.render?.(state, tab.pane);
  }

  // Call once after every tab is registered: wide screens start with Master FX docked
  // (unless the user closed it before); narrow screens start collapsed to the edge tab.
  function initDock() {
    if (dockMq.matches && readPref() !== 'closed') show('master', { focus: false, instant: true, remember: false });
    syncEdgeTab();
    // The app's width transition starts only after the first frames, so the initial dock doesn't animate.
    requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.add('panel-ready')));
  }

  // Crossing the breakpoint: collapse to the edge tab when the window gets narrow,
  // dock again when it gets wide (if that is what the user had).
  dockMq.addEventListener('change', (e) => {
    if (!e.matches) close({ remember: false, instant: true });
    else if (!open && readPref() !== 'closed') show(active ?? 'master', { focus: false, instant: true, remember: false });
  });

  closeBtn.addEventListener('click', () => close());
  edgeTab.addEventListener('click', () => show('master'));

  return {
    el, registerTab, show, close, toggle, render, initDock,
    isOpen: () => open,
    isDocked: () => open && dockMq.matches,
    activeTab: () => active,
  };
}
