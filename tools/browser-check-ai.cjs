// Browser checks for layers + AI assist (Phase 5). Same runner conventions as browser-check.cjs.
const { chromium } = require('playwright');
const path = require('path');
const OUT = process.env.OUT_DIR || require('os').tmpdir();

const URL = 'http://localhost:5173/';
const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXE || undefined });
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:5173' });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(URL);
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('beatmix:panel', 'closed'); localStorage.setItem('beatmix:onboarded', '1'); localStorage.setItem('beatmix:locale', 'ko'); });
  await page.reload();
  await page.waitForSelector('.track-row');
  await page.mouse.click(720, 450);
  await sleep(500);
  const state = () => page.evaluate(() => window.beatmix.store.get());

  // ---- Layers via the track menu
  await page.click('.track-row[data-track-id="kick"] .btn--more');
  await page.locator('.menu .menu__item', { hasText: '새 레이어로' }).click();
  await page.waitForSelector('dialog[open] input');
  await page.fill('dialog[open] input', 'Perc');
  await page.keyboard.press('Enter');
  await sleep(150);
  let s = await state();
  check('layer created and kick assigned', s.layers.length === 1 && s.layers[0].name === 'Perc' && s.tracks.find((t) => t.id === 'kick').layerId === s.layers[0].id);
  check('layer bar visible with chip', await page.locator('#layerBar').isVisible() && (await page.locator('.layer-chip').count()) === 1);
  check('track row shows layer dot', await page.locator('.track-row[data-track-id="kick"] .track-row__layer').isVisible());
  await page.click('.layer-chip .ms-btn--mute');
  await sleep(80);
  check('layer mute dims its tracks', await page.locator('.track-row[data-track-id="kick"]').evaluate((el) => el.classList.contains('track-row--dim')));
  check('layer mute makes track inaudible', await page.evaluate(async () => { const { isTrackAudible } = await import('/js/state/store.js'); const st = window.beatmix.store.get(); return !isTrackAudible(st.tracks.find((t) => t.id === 'kick'), st.tracks, st); }));
  await page.click('.layer-chip .ms-btn--mute');
  await page.fill('.layer-chip input', '-6');
  await page.press('.layer-chip input', 'Enter');
  await page.locator('.layer-chip input').evaluate((el) => el.blur());
  await sleep(80);
  check('layer gain stored', (await state()).layers[0].gain === -6);
  await page.click('#layerFlatten');
  await sleep(100);
  s = await state();
  check('flatten bakes gain and removes layers', s.layers.length === 0 && s.tracks.find((t) => t.id === 'kick').gain === -6 && (await page.locator('#layerBar').isHidden()));
  await page.keyboard.press('Control+z');
  check('undo restores layer', (await state()).layers.length === 1);
  for (let i = 0; i < 4; i++) await page.keyboard.press('Control+z');
  await sleep(100);
  check('undo back to no layers', (await state()).layers.length === 0);

  // ---- AI panel: prompt
  await page.keyboard.press('Control+Shift+P');
  await page.waitForSelector('.ai-prompt');
  check('Ctrl+Shift+P opens AI tab', (await page.locator('.drawer__tab--active').textContent()).includes('AI'));
  let prompt = await page.inputValue('.ai-prompt');
  check('prompt contains schema + track ids', prompt.includes('beatmix-ai') && prompt.includes('- kick') && prompt.includes('16 steps per bar'));
  await page.selectOption('.ai select', 'house');
  await sleep(300);
  prompt = await page.inputValue('.ai-prompt');
  check('template changes mood in prompt', prompt.includes('four-on-the-floor') && (await page.inputValue('[data-f=mood]')).includes('house'));
  check('template suggests tempo', (await page.locator('.ai-meta .btn--link').count()) === 1);
  await page.click('.ai-modes [data-mode=parts]');
  await sleep(100);
  check('parts mode shows target chips', await page.locator('.ai-targets').isVisible() && (await page.locator('.ai-targets .chip').count()) === 10);
  await page.locator('.ai-targets .chip', { hasText: 'Snare' }).click();
  await sleep(300);
  prompt = await page.inputValue('.ai-prompt');
  check('parts prompt names targets', prompt.includes('ONLY for these tracks: snare'));
  await page.fill('.ai-prompt', prompt + '\nEDITED');
  await page.fill('[data-f=extra]', 'busy hats');
  await sleep(350);
  check('manual edit is preserved until regenerate', (await page.inputValue('.ai-prompt')).endsWith('EDITED'));
  await page.click('[data-act=regen]');
  await sleep(100);
  check('regenerate includes extra instructions', (await page.inputValue('.ai-prompt')).includes('Additional instructions: busy hats'));
  await page.click('.ai-copy');
  await sleep(200);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  check('copy puts prompt on clipboard', clip.includes('beatmix-ai'));
  check('step indicator advanced', await page.locator('.ai-steps li[data-step="2"]').evaluate((el) => el.classList.contains('is-current')));

  // ---- AI panel: paste reply (parts mode, snare only) with a wrong-length track and an unknown id
  const reply = '```json\n' + JSON.stringify({
    format: 'beatmix-ai', version: 1, mode: 'parts', bpm: 100,
    tracks: [
      { id: 'snare', steps: '....X..o....X.o.' },
      { id: 'new:shaker', steps: [0.6, 0, 0.4, 0, 0.6, 0, 0.4, 0] },
      { id: 'bogus' },
    ],
  }) + '\n```\nHope this helps!';
  await page.fill('.ai-result', reply);
  await sleep(400);
  const status = await page.locator('.ai-status').textContent();
  check('reply validated with warnings', status.includes('✓') && status.includes('⚠') && status.includes('8개'), status.slice(0, 120));
  check('apply enabled', await page.locator('[data-act=apply]').isEnabled());

  // preview
  await page.click('[data-act=preview]');
  await sleep(500);
  s = await state();
  check('preview applies temporarily + locks + plays', s.previewing && s.locked && s.playing && s.tracks.some((t) => t.synth === 'shaker'));
  check('preview rows outlined', (await page.locator('.track-row--preview').count()) === 2);
  check('undo not available for preview', await page.locator('[data-tool=undo]').isDisabled());
  await page.click('[data-act=preview]');
  await sleep(150);
  s = await state();
  check('stop preview restores snapshot', !s.previewing && !s.locked && !s.tracks.some((t) => t.synth === 'shaker'));
  await page.keyboard.press('Space');
  await sleep(100);

  // apply as new layer
  await page.click('[data-how=layer]');
  await page.click('[data-act=apply]');
  await sleep(200);
  s = await state();
  const layer = s.layers[0];
  check('apply as layer creates layer + 2 tracks', s.layers.length === 1 && s.tracks.filter((t) => t.layerId === layer.id).length === 2 && s.tracks.length === 12, `${s.layers.length} layers, ${s.tracks.length} tracks`);
  check('tempo checkbox applied bpm', s.bpm === 100);
  check('original snare untouched in layer mode', s.tracks.find((t) => t.id === 'snare').steps.filter((x) => x.on).length === 2);
  await page.keyboard.press('Control+z');
  s = await state();
  check('undo removes AI apply', s.layers.length === 0 && s.tracks.length === 10);

  // replace mode
  await page.click('[data-how=replace]');
  await page.click('[data-act=apply]');
  await sleep(150);
  s = await state();
  check('replace mode edits snare + adds new track', s.tracks.find((t) => t.id === 'snare').steps.filter((x) => x.on).length === 4 && s.tracks.length === 11, `${s.tracks.length} tracks`);

  // FX mode reply
  const fxReply = JSON.stringify({ format: 'beatmix-ai', version: 1, mode: 'fx', fx: { master: [{ type: 'compressor', params: { threshold: -20 } }, { type: 'nope' }], tracks: { snare: [{ type: 'reverb', params: { decay: 1.5, mix: 0.3 } }], ghost: [] } } });
  await page.fill('.ai-result', fxReply);
  await sleep(400);
  const fxStatus = await page.locator('.ai-status').textContent();
  check('fx reply validated (unknown type + track warned)', fxStatus.includes('FX: 마스터 1개') && fxStatus.includes('nope') && fxStatus.includes('ghost'));
  check('preview disabled for fx mode', await page.locator('[data-act=preview]').isDisabled());
  await page.click('[data-act=apply]');
  await sleep(150);
  s = await state();
  check('fx reply applied', s.masterFxChain.length === 1 && s.tracks.find((t) => t.id === 'snare').fxChain[0]?.type === 'reverb');

  // error case
  await page.fill('.ai-result', 'no json here');
  await sleep(400);
  check('bad reply shows error + hint', (await page.locator('.ai-status__line--error').count()) === 1 && (await page.locator('[data-act=apply]').isDisabled()));
  await page.click('[data-act=cancel]');
  check('cancel clears result', (await page.inputValue('.ai-result')) === '');

  // Ctrl+Shift+V focuses result
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+Shift+V');
  await sleep(200);
  check('Ctrl+Shift+V focuses result box', await page.evaluate(() => document.activeElement?.classList.contains('ai-result')));

  await page.screenshot({ path: path.join(OUT, 'shot-ai.png') });
  check('no console errors', errors.length === 0, errors.join(' | ').slice(0, 600));
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  await browser.close();
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(2); });
