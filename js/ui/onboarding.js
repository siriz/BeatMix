// First-visit coach marks (design §7.3): three cards anchored to the pad grid, Play and FX.
import { t } from '../i18n/index.js';

const KEY = 'beatmix:onboarded';

export function shouldOnboard() {
  try { return !localStorage.getItem(KEY); } catch { return false; }
}
export function markOnboarded() {
  try { localStorage.setItem(KEY, '1'); } catch { /* ignore */ }
}

const STEPS = [
  {
    anchor: () => document.querySelector('.track-row[data-track-id="kick"] .step[data-step="4"]') ?? document.querySelector('.step'),
    title: 'onboard.1.title',
    text: 'onboard.1.text',
  },
  {
    anchor: () => document.querySelector('[data-tool=play]'),
    title: 'onboard.2.title',
    text: 'onboard.2.text',
  },
  {
    anchor: () => document.getElementById('trackFxBtn'),
    title: 'onboard.3.title',
    text: 'onboard.3.text',
  },
];

let active = null;

export function startOnboarding() {
  stopOnboarding();
  const card = document.createElement('div');
  card.className = 'coach';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', t('onboard.aria'));
  document.body.appendChild(card);
  let i = 0;

  const finish = () => { stopOnboarding(); markOnboarded(); };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); finish(); } };
  const reposition = () => {
    const a = STEPS[i]?.anchor();
    if (!a) return;
    const r = a.getBoundingClientRect();
    const w = card.offsetWidth || 260;
    const h = card.offsetHeight || 120;
    let left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    let top = r.bottom + 14;
    let above = false;
    if (top + h > window.innerHeight - 8) { top = r.top - h - 14; above = true; }
    card.style.left = `${left}px`;
    card.style.top = `${top}px`;
    card.style.setProperty('--arrow-x', `${Math.max(16, Math.min(w - 16, r.left + r.width / 2 - left))}px`);
    card.classList.toggle('coach--above', above);
  };

  function show(n) {
    i = n;
    const st = STEPS[n];
    const a = st.anchor();
    document.querySelector('.coach-target')?.classList.remove('coach-target');
    if (!a) return finish();
    a.classList.add('coach-target');
    a.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    const last = n === STEPS.length - 1;
    card.innerHTML = `
      <b class="coach__title"></b>
      <p class="coach__text"></p>
      <div class="coach__actions">
        <span class="coach__dots" aria-label="${n + 1} / ${STEPS.length}">${STEPS.map((_, k) => `<i class="${k === n ? 'is-on' : ''}"></i>`).join('')}</span>
        <button class="btn btn--link" data-act="skip" type="button">${t('onboard.skip')}</button>
        <button class="btn btn--accent btn--xs" data-act="next" type="button">${last ? t('onboard.done') : t('onboard.next')}</button>
      </div>`;
    card.querySelector('.coach__title').textContent = t(st.title);
    card.querySelector('.coach__text').textContent = t(st.text);
    card.querySelector('[data-act=skip]').addEventListener('click', finish);
    card.querySelector('[data-act=next]').addEventListener('click', () => (last ? finish() : show(n + 1)));
    reposition();
    card.querySelector('[data-act=next]').focus({ preventScroll: true });
  }

  window.addEventListener('resize', reposition);
  document.getElementById('gridScroll')?.addEventListener('scroll', reposition);
  document.addEventListener('keydown', onKey, true);
  active = { card, onKey, reposition };
  show(0);
}

export function stopOnboarding() {
  if (!active) return;
  active.card.remove();
  document.querySelector('.coach-target')?.classList.remove('coach-target');
  window.removeEventListener('resize', active.reposition);
  document.getElementById('gridScroll')?.removeEventListener('scroll', active.reposition);
  document.removeEventListener('keydown', active.onKey, true);
  active = null;
}
