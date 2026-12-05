// Static i18n consistency check (no browser): every key used in js/ and index.html exists in all three
// dictionaries, the dictionaries share the same key set, and no dictionary key is unused.
//   node tools/i18n-check.cjs        → exit 1 on missing keys / locale mismatch
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

function listJs(dir, out = []) {
  for (const f of fs.readdirSync(path.join(ROOT, dir))) {
    const rel = path.join(dir, f);
    if (fs.statSync(path.join(ROOT, rel)).isDirectory()) listJs(rel, out);
    else if (rel.endsWith('.js') && !rel.includes(`i18n${path.sep}`)) out.push(rel);
  }
  return out;
}

(async () => {
  const dicts = {};
  for (const id of ['en', 'ja', 'ko']) {
    const mod = await import(pathToFileURL(path.join(ROOT, 'js', 'i18n', `${id}.js`)).href);
    dicts[id] = mod[id];
  }
  const fx = await import(pathToFileURL(path.join(ROOT, 'js', 'audio', 'fx', 'defs.js')).href);
  const tpl = await import(pathToFileURL(path.join(ROOT, 'js', 'data', 'promptTemplates.js')).href);

  const used = new Map(); // key -> where
  const add = (k, where) => { if (!used.has(k)) used.set(k, where); };
  const plural = new Set();
  for (const file of listJs('js')) {
    const src = read(file);
    for (const m of src.matchAll(/\bt\(\s*'([^']+)'/g)) add(m[1], file);
    for (const m of src.matchAll(/\bt\(\s*"([^"]+)"/g)) add(m[1], file);
    for (const m of src.matchAll(/\btn\(\s*'([^']+)'/g)) { plural.add(m[1]); add(m[1], file); }
    for (const m of src.matchAll(/\bt\(\s*`([^`]+)`/g)) {
      const pat = m[1];
      if (pat.startsWith('fx.${')) for (const type of Object.keys(fx.FX_DEFS)) add(pat.replace(/\$\{[^}]+\}/, type), file);
      else if (pat.startsWith('ai.mode.${')) for (const id of tpl.AI_MODES) add(pat.replace(/\$\{[^}]+\}/, id), file);
      else if (pat.startsWith('song.hint.${')) for (const id of ['loop', 'buildup', 'variation', 'both']) add(pat.replace(/\$\{[^}]+\}/, id), file);
      else add(pat, file); // unknown dynamic pattern → reported as missing
    }
    // transport tool tooltips are passed as key strings to mkTool
    for (const m of src.matchAll(/'(transport\.\w+)'/g)) add(m[1], file);
    // shortcut table entries: ['keys', 'kbd.xxx'] pairs and 'kbd.mouseX' key labels
    for (const m of src.matchAll(/'(kbd\.[\w]+)'/g)) add(m[1], file);
    // onboarding step keys
    for (const m of src.matchAll(/'(onboard\.\d\.\w+)'/g)) add(m[1], file);
  }
  // any quoted string that equals a defined key counts as a use (ternaries, tables)
  const defined = new Set(Object.values(dicts).flatMap((d) => Object.keys(d)));
  for (const file of listJs('js')) { const src = read(file); for (const k of defined) if (src.includes(`'${k}'`)) add(k, file); }
  const html = read('index.html');
  for (const m of html.matchAll(/data-i18n(?:-title|-aria|-placeholder)?="([^"]+)"/g)) add(m[1], 'index.html');

  let bad = 0;
  const has = (d, k) => Object.prototype.hasOwnProperty.call(d, k);
  for (const [id, d] of Object.entries(dicts)) {
    const missing = [];
    for (const [k, where] of used) {
      if (plural.has(k)) { if (!has(d, `${k}.other`) && !has(d, k)) missing.push(`${k} (.other) ← ${where}`); }
      else if (!has(d, k)) missing.push(`${k} ← ${where}`);
    }
    if (missing.length) { bad++; console.log(`[${id}] missing ${missing.length}:\n  ` + missing.join('\n  ')); }
  }
  const all = new Set(Object.values(dicts).flatMap((d) => Object.keys(d)));
  for (const [id, d] of Object.entries(dicts)) {
    const gaps = [...all].filter((k) => !k.endsWith('.one') && !has(d, k)); // .one is optional (tn falls back to .other)
    if (gaps.length) { bad++; console.log(`[${id}] not in this locale (present elsewhere): ${gaps.join(', ')}`); }
  }
  const unused = [...all].filter((k) => {
    const base = k.replace(/\.(one|other)$/, '');
    return !used.has(k) && !used.has(base);
  });
  if (unused.length) console.log(`unused keys (${unused.length}): ${unused.join(', ')}`);
  // placeholders must match across locales
  for (const k of all) {
    const ph = (s) => (s ? [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',') : '');
    const ref = ph(dicts.en[k]);
    for (const id of ['ja', 'ko']) if (has(dicts[id], k) && ph(dicts[id][k]) !== ref) { bad++; console.log(`[${id}] placeholder mismatch for ${k}: {${ph(dicts[id][k])}} vs en {${ref}}`); }
  }
  console.log(`${used.size} keys used, ${all.size} keys defined, ${bad ? 'PROBLEMS: ' + bad : 'OK'}`);
  process.exit(bad ? 1 : 0);
})();
