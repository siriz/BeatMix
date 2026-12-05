// Global keyboard shortcuts (guide §2.9) and the "?" help dialog.
import { isDialogOpen, openDialog } from './dialog.js';
import { toast } from './toast.js';
import { startOnboarding } from './onboarding.js';
import { t } from '../i18n/index.js';

// [keys, description key] — rendered by openShortcutHelp (labels are looked up at open time).
export const SHORTCUTS = [
  ['Space', 'kbd.play'],
  ['Home', 'kbd.home'],
  ['Ctrl+Z / Ctrl+Shift+Z', 'kbd.undo'],
  ['Ctrl+S / Ctrl+Shift+S', 'kbd.save'],
  ['Ctrl+C / Ctrl+V', 'kbd.copy'],
  ['Ctrl+D', 'kbd.duplicate'],
  ['↑ / ↓', 'kbd.trackSelect'],
  ['← / →', 'kbd.cursor'],
  ['Enter', 'kbd.enter'],
  ['M / S', 'kbd.muteSolo'],
  ['Delete', 'kbd.delete'],
  ['= / -', 'kbd.bpm'],
  ['1 ~ 9, 0', 'kbd.pads'],
  ['Ctrl+Shift+P / Ctrl+Shift+V', 'kbd.ai'],
  ['Esc', 'kbd.esc'],
  ['?', 'kbd.help'],
  ['kbd.mouseClick', 'kbd.mouseClickDesc'],
  ['kbd.mouseDrag', 'kbd.mouseDragDesc'],
  ['kbd.mouseShift', 'kbd.mouseShiftDesc'],
  ['kbd.rulerKeys', 'kbd.rulerDesc'],
];

export function openShortcutHelp() {
  openDialog({
    title: t('kbd.title'),
    className: 'dialog--help',
    build(body) {
      const table = document.createElement('table');
      table.className = 'kbd-table';
      for (const [keys, desc] of SHORTCUTS) {
        const tr = table.insertRow();
        const k = tr.insertCell();
        const label = keys.startsWith('kbd.') ? t(keys) : keys;
        k.innerHTML = label.split(' / ').map((s) => `<kbd>${s}</kbd>`).join('<span class="kbd-or">/</span>');
        tr.insertCell().textContent = t(desc);
      }
      body.appendChild(table);
    },
    actions: [
      { label: t('kbd.showOnboarding'), onSelect: (api) => { api.close(); setTimeout(startOnboarding, 100); } },
      { label: t('common.close'), primary: true, onSelect: (api) => api.close() },
    ],
  });
}

export function createShortcuts({ store, engine, transport, sequencer, library, drawer, ai }) {
  const BPM_KEYS = { '=': 1, '+': 10, '-': -1, '_': -10 };

  document.addEventListener('keydown', (e) => {
    if (isDialogOpen()) return;
    const t0 = e.target;
    const tag = t0.tagName;
    // Esc closes the overlay panel from anywhere; the docked panel is part of the layout and only closes when focus is inside it.
    if (e.key === 'Escape' && drawer?.isOpen() && !document.querySelector('.menu') && (!drawer.isDocked() || t0.closest?.('.drawer'))) { drawer.close(); return; }
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t0.isContentEditable) return;
    const ctrl = e.ctrlKey || e.metaKey;
    if (t0.closest?.('.knob') && !ctrl) return; // knobs handle arrows themselves
    if (!ctrl && drawer?.isOpen() && t0.closest?.('.drawer') && !t0.classList.contains('drawer__tab')) return; // panel controls keep their own plain keys
    const s = store.get();
    const sel = s.tracks.find((x) => x.id === s.selectedTrackId);

    if (ctrl && !e.altKey) {
      if (s.previewing && ['z', 'y'].includes(e.key.toLowerCase())) { e.preventDefault(); toast(t('ai.noUndoWhilePreview'), 'warning'); return; }
      switch (e.key.toLowerCase()) {
        case 'z': e.preventDefault(); if (e.shiftKey ? !store.redo() : !store.undo()) toast(e.shiftKey ? t('history.nothingToRedo') : t('history.nothingToUndo')); break;
        case 'y': e.preventDefault(); if (!store.redo()) toast(t('history.nothingToRedo')); break;
        case 's': e.preventDefault(); if (e.shiftKey) library.saveAs(); else library.save(); break;
        case 'p': if (!e.shiftKey) return; e.preventDefault(); ai?.openPrompt(); break;
        case 'c': if (window.getSelection()?.toString() || !sel) return; e.preventDefault(); sequencer.copyTrackById(sel.id); break;
        case 'v':
          if (e.shiftKey) { e.preventDefault(); ai?.openResult(); break; }
          if (!sel) return;
          e.preventDefault();
          sequencer.pasteInto(sel.id);
          break;
        case 'd': if (!sel) return; e.preventDefault(); sequencer.duplicateTrack(sel.id); break;
        default: return;
      }
      return;
    }

    if (e.key in BPM_KEYS) {
      let d = BPM_KEYS[e.key];
      if (e.code.startsWith('Numpad')) d = (d > 0 ? 1 : -1) * (e.shiftKey ? 10 : 1);
      e.preventDefault();
      store.set({ bpm: Math.min(240, Math.max(40, s.bpm + d)) }, { merge: 'field:bpm' });
      return;
    }
    if (/^[0-9]$/.test(e.key) && !e.altKey) {
      const track = s.tracks[e.key === '0' ? 9 : +e.key - 1];
      if (!track) return;
      e.preventDefault();
      engine.resume().then(() => engine.trigger(track, 1));
      sequencer.flashTrack(track.id);
      return;
    }

    switch (e.key) {
      case ' ':
        e.preventDefault();
        transport.togglePlay();
        break;
      case 'Home':
        e.preventDefault();
        transport.toStart();
        break;
      case 'ArrowUp': e.preventDefault(); sequencer.selectTrackBy(-1); break;
      case 'ArrowDown': e.preventDefault(); sequencer.selectTrackBy(1); break;
      case 'ArrowLeft': e.preventDefault(); sequencer.moveCursor(e.shiftKey ? -s.stepsPerBar : -1); break;
      case 'ArrowRight': e.preventDefault(); sequencer.moveCursor(e.shiftKey ? s.stepsPerBar : 1); break;
      case 'Enter':
        // Let focused buttons keep their native activation; only pads (or nothing) toggle the cursor step.
        if (tag === 'BUTTON' && !t0.classList.contains('step')) return;
        e.preventDefault();
        sequencer.toggleCursorStep();
        break;
      case 'm': case 'M':
        if (sel) store.updateTrack(sel.id, (tr) => ({ ...tr, mute: !tr.mute }));
        break;
      case 's': case 'S':
        if (sel) store.updateTrack(sel.id, (tr) => ({ ...tr, solo: !tr.solo }));
        break;
      case 'Delete': case 'Backspace':
        if (!sel || s.locked) return;
        e.preventDefault();
        sequencer.clearTrack(sel.id);
        toast(t('track.clearedToast', { name: sel.name }));
        break;
      case '?':
        e.preventDefault();
        openShortcutHelp();
        break;
      default:
    }
  });
}
