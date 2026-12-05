// UX / accessibility audit (Playwright): accessible names, focus visibility, contrast, layout overflow
// at several widths (with and without the drawer), touch-target sizes, reduced motion, keyboard flow,
// and a large-timeline render timing. Prints findings; exit code 1 when a hard rule fails.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const OUT = process.env.OUT_DIR || require('os').tmpdir();
const URL = 'http://localhost:5173/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const findings = [];
const note = (level, area, text) => { findings.push({ level, area, text }); console.log(`${level.padEnd(5)} [${area}] ${text}`); };

// ---- contrast helpers (WCAG 2.x)
const hex = (h) => { const m = h.replace('#', ''); const n = parseInt(m.length === 3 ? m.split('').map((c) => c + c).join('') : m, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const contrast = (a, b) => { const la = lum(hex(a)), lb = lum(hex(b)); return +((Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)).toFixed(2); };

(async () => {
  const tokens = fs.readFileSync(path.join(__dirname, '..', 'css', 'tokens.css'), 'utf8');
  const tok = (name) => (tokens.match(new RegExp(`${name}:\\s*(#[0-9a-f]{3,6})`, 'i')) ?? [])[1];
  const pairs = [
    ['--text-primary', '--surface-1', 4.5], ['--text-secondary', '--surface-1', 4.5], ['--text-muted', '--surface-1', 4.5],
    ['--text-secondary', '--surface-0', 4.5], ['--text-muted', '--surface-0', 4.5], ['--text-muted', '--surface-popup', 4.5],
    ['--accent', '--surface-1', 3], ['--text-inverse', '--accent', 4.5], ['--warning', '--surface-1', 3], ['--danger', '--surface-1', 3], ['--success', '--surface-1', 3],
  ];
  for (const [fg, bg, min] of pairs) {
    const c = contrast(tok(fg), tok(bg));
    note(c >= min ? 'ok' : 'WARN', 'contrast', `${fg} on ${bg}: ${c}:1 (min ${min})`);
  }

  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXE || undefined });
  // LOCALE env picks the UI language under audit (default en-US; the headless shell would otherwise follow the OS locale).
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: process.env.LOCALE || 'en-US' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(URL);
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('beatmix:panel', 'closed'); localStorage.setItem('beatmix:onboarded', '1'); });
  await page.reload();
  await page.waitForSelector('.track-row');
  await page.mouse.click(720, 450);
  await sleep(400);

  // ---- accessible names for every interactive control (static + drawer panes)
  await page.click('#edgeTab');
  await sleep(300);
  await page.click('.drawer__pane:not([hidden]) [data-act=add]');
  await page.locator('.menu .menu__item', { hasText: 'Delay' }).click();
  await page.click('.drawer__tab[data-tab=presets]');
  await sleep(100);
  await page.click('.drawer__tab[data-tab=ai]');
  await sleep(100);
  const unnamed = await page.evaluate(() => {
    const out = [];
    const els = document.querySelectorAll('button, [role=button], input:not([type=hidden]), select, textarea, [role=slider], [role=tab]');
    for (const el of els) {
      if (el.closest('[hidden]') || el.hidden) continue;
      const name = el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent.trim() || el.getAttribute('placeholder')
        || (el.labels && [...el.labels].map((l) => l.textContent.trim()).join(' ')) || (el.id && document.querySelector(`label[for="${el.id}"]`)?.textContent.trim());
      if (!name) out.push(`${el.tagName.toLowerCase()}${el.className ? '.' + String(el.className).split(' ')[0] : ''}${el.id ? '#' + el.id : ''}`);
    }
    return out;
  });
  note(unnamed.length ? 'FAIL' : 'ok', 'a11y', unnamed.length ? `controls without accessible name: ${[...new Set(unnamed)].join(', ')}` : 'every interactive control has an accessible name');

  // ---- touch target sizes (WCAG 2.5.8: 24x24 minimum)
  const small = await page.evaluate(() => {
    const out = new Map();
    for (const el of document.querySelectorAll('button, [role=button], input[type=checkbox]')) {
      if (el.closest('[hidden]') || el.hidden) continue;
      if (el.type === 'checkbox' && el.closest('label')) continue; // the label is the target
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.width < 24 || r.height < 24) {
        const key = `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${Math.round(r.width)}×${Math.round(r.height)}`;
        out.set(key, (out.get(key) ?? 0) + 1);
      }
    }
    return [...out.entries()].map(([k, n]) => `${k} (×${n})`);
  });
  note(small.length ? 'WARN' : 'ok', 'touch', small.length ? `targets under 24px: ${small.join('; ')}` : 'all targets ≥ 24px');
  await page.keyboard.press('Escape');

  // ---- focus visibility: tab through controls (from the logo) and check a visible outline
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.querySelector('.logo').focus());
  const missingFocus = [];
  let reachedPlay = -1;
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const cs = getComputedStyle(el);
      const visible = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0;
      return { desc: `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`, visible, isPlay: el.dataset.tool === 'play' };
    });
    if (!info) continue;
    if (info.isPlay && reachedPlay < 0) reachedPlay = i + 1;
    if (!info.visible) missingFocus.push(info.desc);
  }
  note(missingFocus.length ? 'FAIL' : 'ok', 'focus', missingFocus.length ? `no visible focus ring: ${[...new Set(missingFocus)].join(', ')}` : 'focus ring visible on the first 40 tab stops');
  note(reachedPlay > 0 && reachedPlay <= 12 ? 'ok' : 'WARN', 'keyboard', `Play reached after ${reachedPlay} Tab presses from the logo`);

  // ---- Escape closes menu / dialog / drawer in that order
  await page.click('[data-tool=export]');
  await page.keyboard.press('Escape');
  const menuGone = (await page.locator('.menu').count()) === 0;
  await page.keyboard.press('?');
  await sleep(100);
  await page.keyboard.press('Escape');
  await sleep(100);
  const dialogGone = (await page.locator('dialog[open]').count()) === 0;
  note(menuGone && dialogGone ? 'ok' : 'FAIL', 'keyboard', `Escape closes menu (${menuGone}) and dialog (${dialogGone})`);

  // ---- reduced motion
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const dur = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--dur-base').trim());
  note(dur === '0ms' ? 'ok' : 'FAIL', 'motion', `prefers-reduced-motion → --dur-base = ${dur}`);
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  // ---- layout at several widths, drawer closed and open
  for (const w of [800, 1024, 1280, 1440, 1600, 1920]) {
    await page.setViewportSize({ width: w, height: 900 });
    await sleep(150);
    for (const open of [false, true]) {
      if (open) { await page.click('#edgeTab'); await sleep(350); } else if (await page.locator('#drawer').isVisible()) { await page.keyboard.press('Escape'); await sleep(350); }
      const r = await page.evaluate(() => {
        const overflow = (sel) => { const el = document.querySelector(sel); return el ? el.scrollWidth - el.clientWidth : 0; };
        const clipped = [];
        for (const sel of ['.pattern-title', '.song__pos', '.song__hint', '.fx-head__name', '.drawer__tabs', '.knob-strip', '.toolbar', '.topbar']) {
          const el = document.querySelector(sel);
          if (!el || el.closest('[hidden]')) continue;
          if (el.scrollWidth > el.clientWidth + 1 && !['.song__hint', '.pattern-title'].includes(sel)) clipped.push(`${sel} +${el.scrollWidth - el.clientWidth}px`);
        }
        const unsupported = getComputedStyle(document.querySelector('.app'), '::before').content !== 'none' && innerWidth < 768;
        return { pageX: document.documentElement.scrollWidth - innerWidth, toolbar: overflow('.toolbar'), knobs: overflow('.knob-strip'), clipped, unsupported };
      });
      const bad = r.pageX > 0 || r.clipped.length;
      note(bad ? 'WARN' : 'ok', 'layout', `${w}px drawer ${open ? 'open' : 'closed'}: page overflow ${r.pageX}px${r.clipped.length ? ', clipped: ' + r.clipped.join(', ') : ''}`);
      if (open || w === 800 || w === 1024) await page.screenshot({ path: path.join(OUT, `ux-${w}${open ? '-drawer' : ''}.png`) });
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  if (await page.locator('#drawer').isVisible()) await page.keyboard.press('Escape');

  // ---- large timeline render timing (2:00 at 120 BPM = 60 bars = 9,600 pads)
  await page.fill('#songDuration', '2:00');
  await page.press('#songDuration', 'Enter');
  await page.locator('#songDuration').evaluate((el) => el.blur());
  await sleep(300);
  const timing = await page.evaluate(async () => {
    const { store } = window.beatmix;
    const t0 = performance.now();
    store.updateTrack('kick', (t) => ({ ...t, steps: t.steps.map((s, i) => (i === 900 ? { ...s, on: !s.on } : s)) }));
    const t1 = performance.now();
    store.set({ selectedTrackId: 'snare' });
    const t2 = performance.now();
    return { pads: document.querySelectorAll('.step').length, toggleMs: +(t1 - t0).toFixed(1), selectMs: +(t2 - t1).toFixed(1), bars: store.get().bars };
  });
  note(timing.toggleMs < 120 ? 'ok' : 'WARN', 'perf', `${timing.bars} bars / ${timing.pads} pads: step toggle re-render ${timing.toggleMs} ms, track select ${timing.selectMs} ms`);
  const fps = await page.evaluate(async () => {
    await window.beatmix.engine.resume();
    window.beatmix.engine.start(0);
    let frames = 0;
    const start = performance.now();
    await new Promise((r) => { const loop = () => { frames++; if (performance.now() - start < 1000) requestAnimationFrame(loop); else r(); }; requestAnimationFrame(loop); });
    window.beatmix.engine.stop();
    return frames;
  });
  note(fps >= 45 ? 'ok' : 'WARN', 'perf', `playback UI ~${fps} fps at 60 bars`);

  // ---- hover affordances: pads and buttons change on hover (cursor / background)
  const cursors = await page.evaluate(() => {
    const c = (sel) => getComputedStyle(document.querySelector(sel)).cursor;
    return { step: c('.step'), knob: c('.knob'), ruler: c('.ruler__hit'), wave: c('.track-row__wave'), title: c('.pattern-title') };
  });
  note(cursors.step === 'pointer' && cursors.knob === 'ns-resize' && cursors.ruler === 'pointer' ? 'ok' : 'WARN', 'affordance', `cursors: ${JSON.stringify(cursors)}`);

  note(errors.length ? 'FAIL' : 'ok', 'errors', errors.length ? errors.join(' | ') : 'no page errors during the audit');
  const fails = findings.filter((f) => f.level === 'FAIL').length;
  const warns = findings.filter((f) => f.level === 'WARN').length;
  console.log(`\n${fails} FAIL, ${warns} WARN, ${findings.length - fails - warns} ok`);
  await browser.close();
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(2); });
