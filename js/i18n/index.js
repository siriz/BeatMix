// UI strings in English / Japanese / Korean. `t(key, params)` looks the key up in the current locale,
// falls back to English, then to the key itself. Static HTML is translated through data-i18n* attributes
// (applyStatic); modules that build DOM once re-label themselves in onLocaleChange (see main.js).
import { en } from './en.js';
import { ja } from './ja.js';
import { ko } from './ko.js';

export const DICTS = { en, ja, ko };
export const LOCALES = [
  { id: 'en', name: 'English' },
  { id: 'ja', name: '日本語' },
  { id: 'ko', name: '한국어' },
];
const STORAGE_KEY = 'beatmix:locale';

function detect() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (DICTS[saved]) return saved;
  } catch { /* private mode */ }
  const lang = (typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'en').toLowerCase();
  if (lang.startsWith('ko')) return 'ko';
  if (lang.startsWith('ja')) return 'ja';
  return 'en';
}

let current = detect();
const listeners = new Set();

const fill = (str, params) => (params ? str.replace(/\{(\w+)\}/g, (m, k) => (params[k] !== undefined ? String(params[k]) : m)) : str);

export function getLocale() {
  return current;
}
export function localeName(id = current) {
  return LOCALES.find((l) => l.id === id)?.name ?? id;
}

/** Translate `key`; `{name}` placeholders are filled from `params`. */
export function t(key, params) {
  const str = DICTS[current][key] ?? DICTS.en[key] ?? key;
  return fill(str, params);
}

/** Plural-aware: uses `key.one` for n === 1 when it exists, otherwise `key.other` (or `key`). `{n}` is filled in. */
export function tn(key, n, params = {}) {
  const dict = DICTS[current];
  const pick = (d) => (n === 1 && d[`${key}.one`]) || d[`${key}.other`] || d[key];
  const str = pick(dict) ?? pick(DICTS.en) ?? key;
  return fill(str, { n, ...params });
}

export function setLocale(id) {
  if (!DICTS[id] || id === current) return;
  current = id;
  try { localStorage.setItem(STORAGE_KEY, id); } catch { /* ignore */ }
  document.documentElement.lang = id;
  for (const fn of listeners) fn(id);
}

export function onLocaleChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// data-i18n="key" → textContent, data-i18n-title / -aria / -placeholder → the matching attribute.
export function applyStatic(root = document) {
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
  for (const el of root.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria));
  for (const el of root.querySelectorAll('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder);
  document.documentElement.lang = current;
}
