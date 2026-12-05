import { icon } from './icons.js';

let openMenu = null;

export function closeMenu() {
  if (openMenu) {
    openMenu.remove();
    openMenu = null;
    document.removeEventListener('pointerdown', onOutside, true);
    document.removeEventListener('keydown', onKey, true);
  }
}

function onOutside(e) {
  if (openMenu && !openMenu.contains(e.target)) closeMenu();
}
function onKey(e) {
  // Escape only dismisses the menu; stop here so the drawer/dialog underneath stays open.
  if (e.key === 'Escape') { e.stopPropagation(); closeMenu(); }
}

/**
 * anchor: an Element (menu hangs below its right edge) or a point { x, y } (context menu).
 * items: [{ label, icon?, meta?, danger?, disabled?, onSelect }] or { sep: true }
 */
export function showMenu(anchor, items, { dense = false } = {}) {
  closeMenu();
  const menu = document.createElement('div');
  menu.className = 'menu' + (dense ? ' menu--dense' : '');
  menu.setAttribute('role', 'menu');

  for (const it of items) {
    if (it.sep) {
      menu.insertAdjacentHTML('beforeend', '<div class="menu__sep"></div>');
      continue;
    }
    if (it.header) {
      const h = document.createElement('div');
      h.className = 'menu__header';
      h.textContent = it.header;
      menu.appendChild(h);
      continue;
    }
    const btn = document.createElement('button');
    btn.className = 'menu__item' + (it.danger ? ' menu__item--danger' : '');
    btn.setAttribute('role', 'menuitem');
    btn.disabled = !!it.disabled;
    btn.innerHTML = `${it.icon ? icon(it.icon) : ''}<span>${it.label}</span>${it.meta ? `<span class="menu__pattern">${it.meta}</span>` : ''}`;
    btn.addEventListener('click', () => {
      closeMenu();
      it.onSelect?.();
    });
    menu.appendChild(btn);
  }

  document.body.appendChild(menu);
  const mw = menu.offsetWidth, mh = menu.offsetHeight;
  let left, top;
  if (anchor instanceof Element) {
    const r = anchor.getBoundingClientRect();
    left = r.right - mw;
    top = r.bottom + 6;
    if (top + mh > window.innerHeight - 8) top = r.top - mh - 6;
  } else {
    left = anchor.x;
    top = anchor.y + 4;
    if (left + mw > window.innerWidth - 8) left = anchor.x - mw;
    if (top + mh > window.innerHeight - 8) top = anchor.y - mh - 4;
  }
  menu.style.left = `${Math.max(8, left)}px`;
  menu.style.top = `${Math.max(8, top)}px`;

  openMenu = menu;
  document.addEventListener('pointerdown', onOutside, true);
  document.addEventListener('keydown', onKey, true);
  menu.querySelector('.menu__item:not(:disabled)')?.focus();
}
