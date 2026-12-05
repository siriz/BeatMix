// Modal dialogs on the native <dialog> element: generic openDialog plus prompt/confirm helpers.
import { icon } from './icons.js';
import { t } from '../i18n/index.js';

export function isDialogOpen() {
  return !!document.querySelector('dialog[open]');
}

/**
 * openDialog({ title, className, build(body, api), actions: [{ label, primary, danger, onSelect(api) }] })
 * → api { el, body, close(result) }. `build` fills the body; actions render in the footer (left to right).
 */
export function openDialog({ title, className = '', build, actions = [], onClose }) {
  const dlg = document.createElement('dialog');
  dlg.className = `dialog ${className}`.trim();
  dlg.innerHTML = `
    <header class="dialog__header">
      <h2 class="dialog__title"></h2>
      <button class="btn btn--icon dialog__close" aria-label="${t('common.close')}">${icon('x')}</button>
    </header>
    <div class="dialog__body"></div>
    <footer class="dialog__footer"></footer>`;
  dlg.querySelector('.dialog__title').textContent = title;
  const body = dlg.querySelector('.dialog__body');
  const footer = dlg.querySelector('.dialog__footer');

  const api = {
    el: dlg,
    body,
    close(result) {
      if (!dlg.open) return;
      dlg.returnValue = result == null ? '' : String(result);
      dlg.close();
    },
  };
  dlg.querySelector('.dialog__close').addEventListener('click', () => api.close());
  dlg.addEventListener('close', () => {
    dlg.remove();
    onClose?.(dlg.returnValue);
  });
  // A click on the backdrop closes the dialog.
  dlg.addEventListener('pointerdown', (e) => {
    if (e.target === dlg) api.close();
  });

  for (const a of actions) {
    const b = document.createElement('button');
    b.className = `btn ${a.primary ? 'btn--accent' : a.danger ? 'btn--ghost btn--danger' : 'btn--ghost'}`;
    b.textContent = a.label;
    b.addEventListener('click', () => a.onSelect?.(api));
    footer.appendChild(b);
  }
  if (!actions.length) footer.remove();

  build?.(body, api);
  document.body.appendChild(dlg);
  dlg.showModal();
  return api;
}

export function promptDialog({ title, label = '', value = '', placeholder = '', confirmLabel = t('common.ok') }) {
  return new Promise((resolve) => {
    let result = null;
    openDialog({
      title,
      className: 'dialog--sm',
      build(body, api) {
        body.innerHTML = '<label class="dialog__field"><span></span><input class="dialog__input" type="text" maxlength="80" /></label>';
        body.querySelector('span').textContent = label;
        const input = body.querySelector('input');
        input.value = value;
        input.placeholder = placeholder;
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); result = input.value.trim(); api.close(); }
        });
        setTimeout(() => { input.focus(); input.select(); });
      },
      actions: [
        { label: t('common.cancel'), onSelect: (api) => api.close() },
        { label: confirmLabel, primary: true, onSelect: (api) => { result = api.body.querySelector('input').value.trim(); api.close(); } },
      ],
      onClose: () => resolve(result || null),
    });
  });
}

export function confirmDialog({ title, message, confirmLabel = t('common.ok'), danger = false }) {
  return new Promise((resolve) => {
    let ok = false;
    openDialog({
      title,
      className: 'dialog--sm',
      build(body) {
        body.innerHTML = '<p class="dialog__text"></p>';
        body.querySelector('p').textContent = message;
      },
      actions: [
        { label: t('common.cancel'), onSelect: (api) => api.close() },
        { label: confirmLabel, primary: !danger, danger, onSelect: (api) => { ok = true; api.close(); } },
      ],
      onClose: () => resolve(ok),
    });
  });
}
