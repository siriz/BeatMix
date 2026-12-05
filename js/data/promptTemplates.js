// Genre templates for the AI prompt builder (mood text + suggested tempo/swing) and the
// per-mode task instructions. User templates are stored in localStorage (see aiPanel.js).

export const GENRE_TEMPLATES = [
  { id: 'lofi', name: 'Lo-fi Hip-hop', mood: 'laid-back, dusty lo-fi hip-hop; relaxed boom-bap feel, soft ghost notes, slightly behind the beat', bpm: 85, swing: 22 },
  { id: 'boombap', name: 'Boom Bap', mood: 'classic 90s boom bap; punchy kick, cracking snare on 2 and 4, swung hats', bpm: 92, swing: 30 },
  { id: 'trap', name: 'Trap', mood: 'modern trap; sparse 808-style kick, snare on 3, rolling hi-hats with 1/32 rolls and open-hat accents', bpm: 140, swing: 0 },
  { id: 'house', name: 'House', mood: 'classic house; four-on-the-floor kick, clap on 2 and 4, open hat on the off-beats, subtle shaker', bpm: 124, swing: 8 },
  { id: 'techno', name: 'Techno', mood: 'driving techno; relentless four-on-the-floor, tight closed hats, minimal snare, occasional ride', bpm: 132, swing: 0 },
  { id: 'dnb', name: 'Drum & Bass', mood: 'drum & bass; fast breakbeat with kick on 1 and the "and" of 3, snare on 2 and 4, busy hats', bpm: 172, swing: 0 },
  { id: 'breakbeat', name: 'Breakbeat', mood: 'funky breakbeat; syncopated kicks, snare on 2 and 4 with ghost notes, 16th hats with accents', bpm: 110, swing: 15 },
  { id: 'rock', name: 'Rock', mood: 'straight rock beat; kick on 1 and 3 (with pickups), snare on 2 and 4, 8th-note hats, crash on phrase starts', bpm: 120, swing: 0 },
  { id: 'funk', name: 'Funk', mood: 'tight funk; syncopated 16th kick pattern, snare on 2 and 4 with many ghost notes, 16th hats with open-hat stabs', bpm: 104, swing: 12 },
  { id: 'bossa', name: 'Bossa Nova', mood: 'bossa nova; cross-stick (stick) clave pattern, soft kick on 1 and the "and" of 2, light closed hats', bpm: 130, swing: 0 },
  { id: 'reggaeton', name: 'Reggaeton', mood: 'reggaeton dembow; kick on every beat, snare/stick on the dembow rhythm (3-3-2), light hats', bpm: 96, swing: 0 },
  { id: 'afrobeat', name: 'Afrobeat', mood: 'afrobeat; interlocking kick and stick patterns, busy hats, toms as melodic percussion', bpm: 112, swing: 10 },
  { id: 'custom', name: 'Custom', mood: '', bpm: null, swing: null }, // label: i18n ai.tpl.custom
];

// Prompt modes in display order (labels/hints: i18n keys ai.mode.<id>.label / .hint).
export const AI_MODES = ['full', 'parts', 'layer', 'variation', 'fx'];

export const MODE_TASKS = {
  full: 'Create a complete drum pattern for ALL listed tracks (leave a track out or give it all-off steps if the style does not use it). Every returned track must have exactly {total} steps.',
  parts: 'Generate NEW patterns ONLY for these tracks: {targets}. The other tracks are already written (see "Current pattern") and must stay as they are — do not return them. Make the new parts lock in with the existing groove.',
  layer: 'Keep the current pattern exactly as it is. ADD 2–4 new complementary percussion / texture tracks that sit on top of it (shaker, rim, conga, tambourine, extra hats, cowbell…). Return only the new tracks. Use ids like "new:shaker" (the app maps the name to the closest instrument) or an existing empty track id. Also return a short "layerName".',
  variation: 'Return a VARIATION of the current pattern for all its tracks over {bars} bar(s) ({total} steps per track): keep the identity of the groove but add fills at phrase ends, small ghost-note changes, an occasional break or open-hat lift, and a crash on section starts. Return every track that has notes.',
  fx: 'Do NOT return steps. Recommend effect chains that fit the style: a "master" chain (2–4 effects) and per-track chains for the tracks that benefit (e.g. reverb on snare, high-pass on hats). Use only the allowed effect types and parameter names below; keep parameter values inside the given ranges.',
};
