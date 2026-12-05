// Track clipboard: in-memory first, mirrored to the system clipboard as JSON so it also works across tabs.
import { encodeSteps, decodeSteps, fitSteps } from './storage.js';

const TRACK_FORMAT = 'beatmix-track';
let memory = null;

export function hasTrackClip() {
  return !!memory;
}

export function copyTrack(track) {
  memory = { format: TRACK_FORMAT, version: 1, name: track.name, steps: encodeSteps(track.steps) };
  navigator.clipboard?.writeText(JSON.stringify(memory)).catch(() => {});
  return memory;
}

// Resolves with the clip to paste (memory, else a beatmix-track JSON from the system clipboard) or null.
export async function readTrackClip() {
  if (memory) return memory;
  try {
    const text = await navigator.clipboard?.readText();
    const obj = JSON.parse(text);
    if (obj?.format === TRACK_FORMAT && obj.steps) return obj;
  } catch { /* no permission, or not our data */ }
  return null;
}

export function clipSteps(clip, length) {
  return fitSteps(decodeSteps(clip.steps), length);
}
