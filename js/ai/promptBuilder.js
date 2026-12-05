// Builds the prompt the user pastes into an external AI chat (Copilot / Gemini / Claude…).
// The prompt embeds the current context (tempo, grid, track ids, existing pattern) and the exact
// output schema (guide §5.3 "beatmix-ai") so the reply can be pasted back and parsed without edits.
import { FX_DEFS } from '../audio/fx/index.js';
import { MODE_TASKS } from '../data/promptTemplates.js';

const ROLE_BY_SYNTH = {
  kick: 'kick drum (low, downbeats)', snare: 'snare (backbeat, ghost notes)', hihatClosed: 'closed hi-hat (timekeeping)',
  hihatOpen: 'open hi-hat (accents, off-beats)', clap: 'hand clap (layers the backbeat)', stick: 'side-stick / rim / wood percussion',
  tomLow: 'low tom (fills, colour)', tomHigh: 'high tom (fills, colour)', crash: 'crash cymbal (section starts)', ride: 'ride cymbal (alternative timekeeping)',
};

export function stepsToNotation(steps) {
  return steps.map((s) => (!s.on ? '.' : s.velocity >= 0.9 ? 'X' : s.velocity >= 0.55 ? 'x' : 'o')).join('');
}

function fxCatalog() {
  return Object.values(FX_DEFS).map((d) => {
    const params = Object.entries(d.params).map(([k, p]) => `${k} ${p.min}..${p.max}${p.unit ? ` ${p.unit}` : ''}`).join(', ');
    return `- ${d.type}: ${params}`;
  }).join('\n');
}

/**
 * @param {object} state  store state
 * @param {object} opts   { mode, mood, targets: string[] (parts), extra: string, template?: { name } }
 */
export function buildPrompt(state, { mode = 'full', mood = '', targets = [], extra = '' } = {}) {
  const total = state.stepsPerBar * state.bars;
  const tracks = state.tracks;
  const targetIds = targets.filter((id) => tracks.some((t) => t.id === id));
  const withNotes = tracks.filter((t) => t.steps.some((s) => s.on));
  const showCurrent = mode !== 'full' || withNotes.length > 0;

  const lines = [];
  lines.push('You are an expert drum programmer working in a step sequencer. Follow the task and return ONLY the JSON described at the end.');
  lines.push('');
  lines.push('## Context');
  lines.push(`- Style / mood: ${mood.trim() || '(not specified — choose something musical)'}`);
  lines.push(`- Tempo: ${state.bpm} BPM · time signature ${state.timeSignature} · swing ${state.swing}%`);
  lines.push(`- Grid: ${state.stepsPerBar} steps per bar (1/${state.resolution} notes) × ${state.bars} bar(s) = ${total} steps per track`);
  lines.push('- Tracks (use ONLY these ids):');
  for (const t of tracks) lines.push(`  - ${t.id} — ${t.name} (${ROLE_BY_SYNTH[t.synth] ?? t.synth})`);
  if (showCurrent) {
    lines.push(`- Current pattern (${state.bars} bar${state.bars > 1 ? 's' : ''}; "." off, "x" hit, "X" accent, "o" soft):`);
    for (const t of (mode === 'full' ? withNotes : tracks)) {
      const notation = stepsToNotation(t.steps);
      lines.push(`  ${t.id}: ${state.bars > 1 ? notation.match(new RegExp(`.{1,${state.stepsPerBar}}`, 'g')).join(' | ') : notation}`);
    }
  }
  lines.push('');
  lines.push('## Task');
  lines.push(MODE_TASKS[mode].replace('{total}', total).replace('{bars}', state.bars).replace('{targets}', targetIds.join(', ') || '(none selected)'));
  if (extra.trim()) lines.push(`Additional instructions: ${extra.trim()}`);
  lines.push('');
  lines.push('## Output format');
  lines.push('Return exactly ONE ```json code block and nothing else:');
  lines.push('```json');
  if (mode === 'fx') {
    lines.push(JSON.stringify({
      format: 'beatmix-ai', version: 1, mode: 'fx',
      fx: {
        master: [{ type: 'compressor', params: { threshold: -18, ratio: 4 } }],
        tracks: { [tracks.find((t) => t.synth === 'snare')?.id ?? 'snare']: [{ type: 'reverb', params: { decay: 1.2, mix: 0.25 } }] },
      },
    }, null, 2));
  } else {
    const example = {
      format: 'beatmix-ai', version: 1, mode,
      bpm: state.bpm, swing: state.swing, stepsPerBar: state.stepsPerBar, bars: state.bars,
      ...(mode === 'layer' ? { layerName: 'Percussion' } : {}),
      tracks: mode === 'layer'
        ? [{ id: 'new:shaker', steps: 'x.x.x.x.x.x.x.x.'.repeat(state.bars).slice(0, total) }, { id: 'new:conga', steps: '..x...x.....x...'.repeat(state.bars).slice(0, total) }]
        : [
          { id: (targetIds[0] ?? tracks.find((t) => t.synth === 'kick')?.id ?? 'kick'), steps: 'X...x...X...x...'.repeat(state.bars).slice(0, total) },
          { id: (targetIds[1] ?? tracks.find((t) => t.synth === 'hihatClosed')?.id ?? 'hhclosed'), steps: Array.from({ length: total }, (_, i) => (i % 2 ? 0.45 : 0.8)) },
        ],
    };
    lines.push(JSON.stringify(example, null, 2));
  }
  lines.push('```');
  lines.push('Rules:');
  if (mode !== 'fx') {
    lines.push(`- "steps" is a string of exactly ${total} characters using . x X o (off / hit / accent / soft), or an array of ${total} numbers from 0 to 1 (0 = off, otherwise the velocity).`);
    lines.push('- Use only the listed track ids' + (mode === 'layer' ? ' or "new:<instrument name>" for added tracks.' : '.'));
    lines.push('- Keep it musical: consistent hi-hat feel, backbeat where the style expects it, velocities between 0.3 and 1.0, ghost notes 0.3–0.5, accents on downbeats.');
    if (state.bars > 1) lines.push('- The pattern spans several bars: vary the last bar of each 4-bar phrase with a fill and keep the rest consistent.');
  } else {
    lines.push('- Allowed effect types and parameters (min..max):');
    lines.push(fxCatalog());
    lines.push('- Each chain is an array of { "type", "params" } objects in signal order; omit parameters you want at default.');
  }
  lines.push('- No comments, no trailing commas, no text outside the code block.');
  return lines.join('\n');
}
