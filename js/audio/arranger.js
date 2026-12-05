// Turns the first bar of each track into a longer arrangement: sections (A / A' / B / break), fills at
// phrase ends, crashes at section starts, build-ups with staged entries and an ending.
// Deterministic: mode + bar count + seed decide everything (rng seeded from those), so Generate
// reproduces the same arrangement and the "reroll" button (seed + 1) gives a new one.

const clamp01 = (v) => Math.min(1, Math.max(0.05, +v.toFixed(3)));
const clone = (steps) => steps.map((s) => ({ ...s }));
const off = (steps) => steps.map((s) => ({ ...s, on: false }));
const hasNotes = (t) => t.steps.some((s) => s.on);

function rng(seed) {
  let s = (seed >>> 0) || 0x9e3779b9;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}
const pick = (rand, arr) => arr[Math.floor(rand() * arr.length)];
function weighted(rand, pairs) {
  const live = pairs.filter(([, w]) => w > 0);
  let r = rand() * live.reduce((a, [, w]) => a + w, 0);
  for (const [v, w] of live) { r -= w; if (r <= 0) return v; }
  return live[live.length - 1][0];
}

const HATS = ['hihatClosed', 'hihatOpen', 'ride'];
const ENTRY_ORDERS = {
  rock: ['kick', 'hihatClosed', 'snare', 'clap', 'hihatOpen', 'stick', 'ride', 'tomLow', 'tomHigh', 'crash'],
  dj: ['hihatClosed', 'hihatOpen', 'stick', 'kick', 'clap', 'snare', 'ride', 'tomLow', 'tomHigh', 'crash'],
  perc: ['stick', 'hihatClosed', 'tomLow', 'tomHigh', 'kick', 'hihatOpen', 'snare', 'clap', 'ride', 'crash'],
};

// ---------------------------------------------------------------------------------------------
// Bar context: writes in 16th-note positions (0–15) mapped onto the actual grid (n steps per bar).
function makeCtx(tracks, n, rand, allowed) {
  const first = new Map();
  for (const t of tracks) if (!first.has(t.synth)) first.set(t.synth, t);
  const at = (x16) => Math.min(n - 1, Math.round((x16 * n) / 16));
  const ctx = {
    rand,
    force: false,
    has: (synth) => first.has(synth),
    isOn: (synth, x) => !!first.get(synth)?.steps[at(x)]?.on,
    countOn: (synth) => first.get(synth)?.steps.filter((s) => s.on).length ?? 0,
    put(synth, x, vel) {
      const t = first.get(synth);
      if (!t || (!ctx.force && allowed && !allowed.has(t.id))) return;
      t.steps[at(x)] = { on: true, velocity: clamp01(vel) };
    },
    putAny(synths, x, vel) {
      const s = synths.find((k) => first.has(k));
      if (s) ctx.put(s, x, vel);
    },
    off(synth, x) {
      const t = first.get(synth);
      if (t) t.steps[at(x)] = { ...t.steps[at(x)], on: false };
    },
    clear(synth, fromX = 0) {
      const t = first.get(synth);
      if (!t) return;
      for (let i = at(fromX); i < n; i++) t.steps[i] = { ...t.steps[i], on: false };
    },
    muteHats: (fromX = 0) => HATS.forEach((h) => ctx.clear(h, fromX)),
    // Silence every track from x on, except the listed synths.
    silenceFrom(fromX, keep = []) {
      for (const t of tracks) {
        if (keep.includes(t.synth)) continue;
        for (let i = at(fromX); i < n; i++) t.steps[i] = { ...t.steps[i], on: false };
      }
    },
    copyInto(synth, steps, scale = 1) {
      const t = first.get(synth);
      if (!t) return;
      t.steps = steps.map((s) => ({ on: s.on, velocity: clamp01(s.velocity * scale) }));
    },
    ramp(synth, fromX, len, v0, v1) {
      for (let k = 0; k < len; k++) ctx.put(synth, fromX + k, v0 + ((v1 - v0) * k) / Math.max(1, len - 1));
    },
  };
  return ctx;
}

// ---------------------------------------------------------------------------------------------
// Fill vocabulary. small = last beat, medium = last two beats, big = whole bar, stop = break-ending cut.
const FILLS = [
  { name: 'snare4', size: 'small', apply: (c) => c.ramp('snare', 12, 4, 0.55, 1) },
  { name: 'snare3', size: 'small', apply: (c) => { c.put('snare', 13, 0.6); c.put('snare', 14, 0.8); c.put('snare', 15, 1); } },
  { name: 'flam', size: 'small', apply: (c) => { c.put('snare', 12, 1); c.put('snare', 14, 0.55); c.put('snare', 15, 1); } },
  { name: 'kicksnare', size: 'small', apply: (c) => { c.put('kick', 12, 0.9); c.put('snare', 13, 0.7); c.put('kick', 14, 0.9); c.put('snare', 15, 1); } },
  { name: 'snare2tom2', size: 'small', needs: ['tomLow'], apply: (c) => { c.put('snare', 12, 0.7); c.put('snare', 13, 0.8); c.putAny(['tomHigh', 'tomLow'], 14, 0.85); c.put('tomLow', 15, 1); } },
  { name: 'tomwalk', size: 'small', needs: ['tomHigh', 'tomLow'], apply: (c) => { c.put('tomHigh', 12, 0.8); c.put('tomHigh', 13, 0.7); c.put('tomLow', 14, 0.9); c.put('tomLow', 15, 1); } },
  { name: 'openhat', size: 'small', needs: ['hihatOpen'], apply: (c) => { c.put('snare', 14, 0.75); c.off('hihatClosed', 15); c.put('hihatOpen', 15, 0.8); } },
  { name: 'hatroll', size: 'small', needs: ['hihatClosed'], apply: (c) => { c.muteHats(12); c.ramp('hihatClosed', 12, 4, 0.5, 0.9); c.put('snare', 15, 0.9); } },

  { name: 'ramp8', size: 'medium', apply: (c) => { c.muteHats(8); for (const [x, v] of [[8, 0.5], [10, 0.6], [12, 0.7], [13, 0.8], [14, 0.9], [15, 1]]) c.put('snare', x, v); } },
  { name: 'buildroll', size: 'medium', apply: (c) => { c.muteHats(8); c.ramp('snare', 8, 8, 0.4, 1); } },
  { name: 'breakbeat', size: 'medium', apply: (c) => { c.put('snare', 8, 0.9); c.put('kick', 10, 0.9); c.put('snare', 11, 0.7); c.put('kick', 12, 0.9); c.put('snare', 13, 0.8); c.put('snare', 14, 0.9); c.putAny(['tomLow', 'snare'], 15, 1); } },
  { name: 'gallop', size: 'medium', apply: (c) => { c.muteHats(8); c.put('kick', 8, 0.9); c.put('snare', 10, 0.6); c.put('snare', 11, 0.8); c.put('kick', 12, 0.9); c.put('snare', 14, 0.7); c.put('snare', 15, 1); } },
  { name: 'tomcascade', size: 'medium', needs: ['tomLow'], apply: (c) => { c.muteHats(8); c.put('snare', 8, 0.8); c.put('snare', 9, 0.6); c.putAny(['tomHigh', 'snare'], 10, 0.8); c.putAny(['tomHigh', 'snare'], 11, 0.7); c.put('tomLow', 12, 0.9); c.put('tomLow', 13, 0.8); c.put('snare', 14, 0.9); c.put('tomLow', 15, 1); } },

  { name: 'roll16', size: 'big', apply: (c) => { c.silenceFrom(0, ['kick', 'crash']); c.ramp('snare', 0, 16, 0.35, 1); } },
  { name: 'halfroll', size: 'big', apply: (c) => { c.muteHats(8); c.ramp('snare', 8, 8, 0.4, 1); c.put('kick', 8, 0.9); c.put('kick', 12, 0.9); } },
  { name: 'kickroll', size: 'big', apply: (c) => { c.muteHats(0); for (let x = 0; x < 16; x += 2) c.put('kick', x, 0.85); c.ramp('snare', 12, 4, 0.6, 1); } },
  { name: 'tomtour', size: 'big', needs: ['tomLow'], apply: (c) => { c.silenceFrom(0, ['kick']); c.put('snare', 0, 1); c.put('snare', 2, 0.7); c.putAny(['tomHigh', 'snare'], 4, 0.9); c.putAny(['tomHigh', 'snare'], 6, 0.7); c.put('tomLow', 8, 0.9); c.put('tomLow', 10, 0.75); c.ramp('snare', 12, 4, 0.6, 1); } },

  { name: 'stop', size: 'stop', apply: (c) => { c.silenceFrom(8); c.put('kick', 8, 1); c.put('snare', 15, 0.9); } },
  { name: 'stops', size: 'stop', apply: (c) => { c.silenceFrom(0); c.put('kick', 0, 1); c.put('crash', 0, 0.9); c.put('snare', 14, 0.6); c.put('snare', 15, 0.9); } },
];

// ---------------------------------------------------------------------------------------------
// Per-bar directive (what arrangeBar applies).
const directive = () => ({
  section: 'groove', active: null, velScale: 1, thin: false,
  hatFeel: 'base', kickVar: 'base', snareVar: 'base', drop: null,
  ghosts: 0, openHatPickup: false, fill: null, crash: false, ending: null,
});

function sectionVariants(type, rand, has) {
  const hat = (opts) => { const v = pick(rand, opts); return v === 'ride' && !has('ride') ? '16ths' : v; };
  switch (type) {
    case 'A2':
      return {
        hatFeel: hat(['base', 'base', 'open', 'offbeat', '8ths']),
        kickVar: pick(rand, ['base', 'pickup', 'and3', 'less']),
        snareVar: weighted(rand, [['base', 3], ['ghosts', 3], ['clap', has('clap') ? 2 : 0], ['stick', has('stick') ? 1.5 : 0]]),
        ghosts: 0.3, velScale: 0.93,
      };
    case 'B':
      return {
        hatFeel: hat(['16ths', 'ride', 'open', '8ths']),
        kickVar: pick(rand, ['pickup', 'a2', 'four', 'and3']),
        snareVar: weighted(rand, [['base', 2], ['ghosts', 2], ['clap', has('clap') ? 2 : 0]]),
        ghosts: 0.2, velScale: 1,
      };
    case 'break': {
      const drop = pick(rand, ['kick', 'hats', 'kicksnare', 'halftime']);
      return { hatFeel: drop === 'halftime' ? '8ths' : 'base', kickVar: 'base', snareVar: 'base', ghosts: 0.1, velScale: 0.9, drop };
    }
    default:
      return { hatFeel: 'base', kickVar: 'base', snareVar: 'base', ghosts: 0.12, velScale: 1 };
  }
}

/**
 * Builds the per-bar plan for the whole timeline.
 * @param {Array<{id, synth, steps}>} base one bar per track
 * @param {'loop'|'buildup'|'variation'|'both'} mode
 */
export function planArrangement(base, mode, total, seed = 0) {
  const rand = rng(Math.imul(seed + 1, 0x9e3779b1) ^ Math.imul(total, 0x85ebca6b) ^ 0x1234567);
  const phrase = total >= 8 ? 4 : total >= 4 ? 2 : 1;
  const bars = Array.from({ length: total }, directive);
  const synths = new Set(base.map((t) => t.synth));
  const has = (s) => synths.has(s);
  const active = base.filter(hasNotes);
  let prevFill = null;
  const chooseFill = (size) => {
    let opts = FILLS.filter((f) => f.size === size && (f.needs ?? []).every(has));
    if (opts.length > 1) opts = opts.filter((f) => f.name !== prevFill);
    const f = pick(rand, opts);
    prevFill = f.name;
    return { name: f.name };
  };

  const buildup = mode === 'buildup' || mode === 'both';
  const variation = mode === 'variation' || mode === 'both';
  let grooveFrom = 0;
  const endingBar = buildup && total >= 4 ? total - 1 : -1;

  if (buildup) {
    const usable = endingBar >= 0 ? total - 1 : total;
    let buildLen = Math.round(usable * pick(rand, [0.4, 0.5, 0.5, 0.6]));
    buildLen = Math.max(phrase, Math.round(buildLen / phrase) * phrase);
    buildLen = Math.min(buildLen, Math.max(phrase, usable - phrase));
    grooveFrom = buildLen;

    const order = ENTRY_ORDERS[pick(rand, Object.keys(ENTRY_ORDERS))];
    const sorted = [...active].sort((a, b) => (order.indexOf(a.synth) + 1 || 99) - (order.indexOf(b.synth) + 1 || 99));
    const phases = Math.max(1, Math.ceil(buildLen / phrase));
    const withhold = sorted.length >= 3 && rand() < 0.5; // keep the last track(s) for the drop
    const denom = withhold ? phases + 1 : phases;
    const hatPhase = Array.from({ length: phases }, (_, p) => (p === 0 && phases > 1 ? pick(rand, ['quarter', '8ths']) : p === 1 && phases > 2 ? '8ths' : 'base'));
    for (let b = 0; b < buildLen; b++) {
      const d = bars[b];
      const p = Math.floor(b / phrase);
      const prog = buildLen > 1 ? b / (buildLen - 1) : 1;
      d.section = 'build';
      d.active = new Set(sorted.slice(0, Math.max(1, Math.ceil((sorted.length * (p + 1)) / denom))).map((t) => t.id));
      d.velScale = 0.6 + 0.35 * prog;
      d.thin = prog < 0.4;
      d.hatFeel = hatPhase[p];
      const phraseEnd = (b + 1) % phrase === 0;
      if (b === buildLen - 1) d.fill = chooseFill(buildLen >= 4 && rand() < 0.6 ? 'big' : 'medium'); // pre-drop
      else if (phraseEnd && rand() < 0.5) d.fill = chooseFill('small');
      d.crash = b > 0 && b % phrase === 0 && rand() < 0.3;
    }
    if (grooveFrom < total) bars[grooveFrom].crash = true;
  }

  const grooveTo = endingBar >= 0 ? endingBar : total;
  if (variation) {
    planSections(bars, grooveFrom, grooveTo, phrase, rand, has, chooseFill, endingBar < 0);
  } else {
    for (let b = grooveFrom; b < grooveTo; b++) {
      const d = bars[b];
      const rel = b - grooveFrom;
      d.section = 'groove';
      d.ghosts = 0.12;
      if (rel > 0 && rel % phrase === 0) d.crash = rand() < 0.5;
      const phraseEnd = (rel + 1) % phrase === 0 && (b < grooveTo - 1 || endingBar < 0);
      if (phraseEnd) {
        const strong = (rel + 1) % (phrase * 2) === 0;
        d.fill = rand() < (strong ? 0.8 : 0.55) ? chooseFill(strong ? 'medium' : 'small') : null;
        d.openHatPickup = !d.fill && has('hihatOpen') && rand() < 0.4;
      }
    }
  }

  if (endingBar >= 0) {
    if (endingBar - 1 >= grooveFrom) bars[endingBar - 1].fill = chooseFill('big');
    bars[endingBar].section = 'ending';
    bars[endingBar].ending = rand() < 0.3 ? 'double' : 'single';
  }
  return { total, phrase, bars, seed };
}

// Sections of 1–2 phrases: A (base groove), A' (lighter variant), B (lifted variant) and one break
// after the midpoint. Fills grow with the boundary they mark.
function planSections(bars, from, to, phrase, rand, has, chooseFill, loopsBack) {
  const len = to - from;
  if (len <= 0) return;
  const sectionLen = phrase * (len >= 16 ? 2 : 1);
  const sections = [];
  for (let s = from; s < to; s += sectionLen) sections.push({ from: s, to: Math.min(to, s + sectionLen) });
  const breakIdx = len >= 12 && sections.length >= 3 ? Math.min(sections.length - 1, Math.floor(sections.length * (0.5 + rand() * 0.3))) : -1;
  const A = sectionVariants('A', rand, has);
  let prevType = null;
  sections.forEach((sec, k) => {
    let type = 'A';
    if (k === breakIdx) type = 'break';
    else if (k > 0) type = weighted(rand, [['A', prevType === 'A' ? 1 : 3], ['A2', prevType === 'A2' ? 1 : 3], ['B', prevType === 'B' ? 1 : 2.5]]);
    prevType = type;
    const v = sectionVariants(type, rand, has);
    for (let b = sec.from; b < sec.to; b++) {
      const d = bars[b];
      const rel = b - sec.from;
      const isBreak = type === 'break' && rel < phrase;
      const vv = type === 'break' && !isBreak ? A : v;
      Object.assign(d, {
        section: isBreak ? 'break' : type,
        hatFeel: vv.hatFeel, kickVar: vv.kickVar, snareVar: vv.snareVar, ghosts: vv.ghosts, velScale: vv.velScale,
        drop: isBreak ? v.drop : null,
      });
      const relAll = b - from;
      if (b === sec.from || (type === 'break' && rel === phrase)) d.crash = true;
      else if (relAll % phrase === 0) d.crash = rand() < 0.5;

      const phraseEnd = (relAll + 1) % phrase === 0;
      const last = b === to - 1;
      if (!phraseEnd || (last && !loopsBack)) continue;
      const sectionEnd = b === sec.to - 1;
      const breakEnd = isBreak && rel === phrase - 1;
      const size = breakEnd ? pick(rand, ['medium', 'big', 'stop', 'stop'])
        : sectionEnd ? (rand() < 0.4 ? 'big' : 'medium')
          : (rand() < 0.75 ? 'small' : 'medium');
      d.fill = breakEnd || rand() < (sectionEnd ? 0.9 : 0.65) ? chooseFill(size) : null;
      d.openHatPickup = !d.fill && has('hihatOpen') && vv.hatFeel !== 'ride' && rand() < 0.4;
    }
  });
}

// ---------------------------------------------------------------------------------------------
const HAT_FEELS = {
  quarter: [[0, 0.7], [4, 0.6], [8, 0.7], [12, 0.6]],
  '8ths': Array.from({ length: 8 }, (_, k) => [k * 2, k % 2 === 0 ? 0.8 : 0.5]),
  '16ths': Array.from({ length: 16 }, (_, k) => [k, [0.85, 0.4, 0.6, 0.4][k % 4]]),
  offbeat: [[2, 0.7], [6, 0.7], [10, 0.7], [14, 0.7]],
  sparse: [[0, 0.65], [8, 0.6]],
};

function applyHatFeel(feel, ctx, base) {
  const baseHat = base.find((t) => t.synth === 'hihatClosed');
  const baseRide = base.find((t) => t.synth === 'ride');
  const src = baseHat && hasNotes(baseHat) ? baseHat.steps : baseRide && hasNotes(baseRide) ? baseRide.steps : null;
  if (!src) return; // the pattern has no hats: leave it alone
  if (feel === 'ride') {
    if (!ctx.has('ride')) feel = '16ths';
    else {
      ctx.clear('hihatClosed');
      ctx.clear('hihatOpen');
      ctx.copyInto('ride', src, 0.9);
      return;
    }
  }
  if (feel === 'open') {
    if (!ctx.has('hihatOpen') || !ctx.has('hihatClosed')) return;
    for (const x of pick(ctx.rand, [[6, 14], [2, 10], [14], [6]])) {
      ctx.off('hihatClosed', x);
      ctx.put('hihatOpen', x, 0.7);
    }
    return;
  }
  const pat = HAT_FEELS[feel];
  if (!pat || !ctx.has('hihatClosed')) return;
  ctx.clear('hihatClosed');
  for (const [x, v] of pat) ctx.put('hihatClosed', x, v);
}

function applyKick(v, ctx) {
  if (v === 'base' || ctx.countOn('kick') === 0) return;
  switch (v) {
    case 'pickup': ctx.put('kick', 15, 0.6); break;
    case 'and3': if (!ctx.isOn('kick', 10)) ctx.put('kick', 10, 0.75); break;
    case 'a2': ctx.put('kick', 7, 0.65); break;
    case 'four': for (const x of [0, 4, 8, 12]) if (!ctx.isOn('kick', x)) ctx.put('kick', x, 0.85); break;
    case 'less': if (ctx.isOn('kick', 8) && ctx.countOn('kick') > 2) ctx.off('kick', 8); break;
    default:
  }
}

function applySnare(v, ctx) {
  if (v === 'base' || ctx.countOn('snare') === 0) return;
  if (v === 'clap' && ctx.has('clap')) {
    for (let x = 0; x < 16; x++) if (ctx.isOn('snare', x) && !ctx.isOn('clap', x)) ctx.put('clap', x, 0.55);
  } else if (v === 'stick' && ctx.has('stick')) {
    // Cross-stick verse: the backbeat moves to the stick, ghosts stay on the snare.
    for (let x = 0; x < 16; x++) {
      if (!ctx.isOn('snare', x)) continue;
      ctx.put('stick', x, 0.85);
      ctx.off('snare', x);
    }
  }
}

function addGhosts(ctx, density, rand) {
  if (density <= 0 || ctx.countOn('snare') === 0) return;
  let added = 0;
  for (const [x, w] of [[3, 1], [7, 1], [11, 1], [15, 1], [1, 0.5], [5, 0.5], [9, 0.5], [13, 0.5]]) {
    if (added >= 3 || ctx.isOn('snare', x)) continue;
    if (rand() < density * w) { ctx.put('snare', x, 0.28 + rand() * 0.14); added++; }
  }
}

function applyDrop(drop, ctx, tracks, rand) {
  const keepOnly = (synths) => { for (const t of tracks) if (!synths.includes(t.synth)) t.steps = off(t.steps); };
  switch (drop) {
    case 'kick': ctx.clear('kick'); break;
    case 'hats': keepOnly([...HATS, 'stick']); break;
    case 'kicksnare': keepOnly(['kick', 'snare', 'clap']); break;
    case 'halftime': {
      const hadClap = ctx.countOn('clap') > 0;
      ctx.clear('snare'); ctx.put('snare', 8, 0.95);
      ctx.clear('clap'); if (hadClap) ctx.put('clap', 8, 0.6);
      if (ctx.countOn('kick')) {
        ctx.clear('kick', 4);
        ctx.put('kick', 0, 1);
        if (rand() < 0.6) ctx.put('kick', 10, 0.7);
      }
      break;
    }
    default:
  }
}

/**
 * Applies the plan to one bar.
 * @returns {Array<{id: string, synth: string, steps: Array<{on:boolean, velocity:number}>}>}
 */
export function arrangeBar(base, plan, bar) {
  const d = plan.bars[bar];
  const n = base[0]?.steps.length ?? 16;
  const rand = rng(Math.imul(plan.seed + 1, 0xc2b2ae35) ^ Math.imul(bar + 1, 0x27d4eb2f) ^ 0x765432);
  const out = base.map((t) => ({ id: t.id, synth: t.synth, steps: clone(t.steps) }));
  const ctx = makeCtx(out, n, rand, d.active);

  if (d.section === 'ending') {
    for (const t of out) t.steps = off(t.steps);
    ctx.put('kick', 0, 1);
    ctx.put('snare', 0, 0.9);
    ctx.put('crash', 0, 1);
    if (d.ending === 'double') { ctx.put('kick', 8, 0.9); ctx.put('crash', 8, 0.7); }
    return out;
  }

  if (d.active) for (const t of out) if (!d.active.has(t.id)) t.steps = off(t.steps);
  if (d.drop) applyDrop(d.drop, ctx, out, rand);
  if (d.thin) {
    // Early build-up: busy tracks lose their off-beat 16ths.
    const unit = Math.max(1, Math.round(n / 16));
    for (const t of out) {
      if (t.steps.filter((s) => s.on).length < n / 2) continue;
      t.steps = t.steps.map((s, i) => (Math.floor(i / unit) % 2 === 1 ? { ...s, on: false } : s));
    }
  }
  if (d.hatFeel !== 'base') applyHatFeel(d.hatFeel, ctx, base);
  applyKick(d.kickVar, ctx);
  applySnare(d.snareVar, ctx);
  addGhosts(ctx, d.ghosts + (d.snareVar === 'ghosts' ? 0.2 : 0), rand);
  if (d.velScale !== 1) {
    for (const t of out) t.steps = t.steps.map((s) => (s.on ? { ...s, velocity: clamp01(s.velocity * d.velScale) } : s));
  }
  if (d.openHatPickup) { ctx.off('hihatClosed', 14); ctx.put('hihatOpen', 14, 0.75); }

  ctx.force = true; // fills may use tracks that haven't "entered" yet (a roll announces the drop)
  if (d.fill) FILLS.find((f) => f.name === d.fill.name)?.apply(ctx, rand);
  if (d.crash) ctx.put('crash', 0, 0.9);
  return out;
}

// Resize every track's step array to `bars` bars, repeating the existing pattern to fill.
export function resizeSteps(tracks, stepsPerBar, bars) {
  const n = stepsPerBar * bars;
  return tracks.map((t) => {
    const src = t.steps.length ? t.steps : [{ on: false, velocity: 0.8 }];
    return { ...t, steps: Array.from({ length: n }, (_, i) => ({ ...src[i % src.length] })) };
  });
}

// Re-grid every track when the time signature or step resolution changes. Notes keep their musical
// position (a note on the 3rd 16th stays on the 3rd 16th); positions that no longer exist are dropped.
export function resampleSteps(tracks, { fromSpb, fromRes, toSpb, toRes, bars }) {
  return tracks.map((t) => {
    const out = [];
    for (let b = 0; b < bars; b++) {
      for (let j = 0; j < toSpb; j++) {
        const pos = (j * fromRes) / toRes;
        const src = Number.isInteger(pos) && pos < fromSpb ? t.steps[b * fromSpb + pos] : null;
        out.push(src ? { ...src } : { on: false, velocity: 0.8 });
      }
    }
    return { ...t, steps: out };
  });
}

// Fill the whole timeline from bar 1 using the chosen arrangement mode and seed.
export function generateTimeline(state, mode, seed = 0) {
  const n = state.stepsPerBar;
  const base = state.tracks.map((t) => ({ id: t.id, synth: t.synth, steps: t.steps.slice(0, n) }));
  if (mode === 'loop') return resizeSteps(state.tracks.map((t) => ({ ...t, steps: t.steps.slice(0, n) })), n, state.bars);
  const plan = planArrangement(base, mode, state.bars, seed);
  const out = new Map(state.tracks.map((t) => [t.id, []]));
  for (let bar = 0; bar < state.bars; bar++) {
    for (const a of arrangeBar(base, plan, bar)) out.get(a.id).push(...a.steps);
  }
  return state.tracks.map((t) => ({ ...t, steps: out.get(t.id) }));
}
