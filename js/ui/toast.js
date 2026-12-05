const stack = () => document.getElementById('toasts');

export function toast(message, type = 'info', ms = 3000) {
  const el = document.createElement('div');
  el.className = `toast${type !== 'info' ? ` toast--${type}` : ''}`;
  el.textContent = message;
  stack().appendChild(el);
  setTimeout(() => el.remove(), ms);
}
