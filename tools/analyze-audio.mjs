// Dev CLI: node tools/analyze-audio.mjs <file.mp3|wav>
// Decodes with ffmpeg (must be on PATH) and prints the same analysis used to tune the synths.
import { execFileSync } from 'node:child_process';
import { analyzeBuffer, formatAnalysis } from './audio-analysis.mjs';

const file = process.argv[2];
if (!file) {
  console.error('usage: node tools/analyze-audio.mjs <audio file>');
  process.exit(1);
}
const SR = 44100;
const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
const samples = new Float32Array(raw.buffer, raw.byteOffset, raw.length / 4);
console.log(formatAnalysis(analyzeBuffer(samples, SR)));
