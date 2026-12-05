// Granular pitch shifter on a delay line: two read heads whose delay ramps at (1 - ratio) per sample,
// half a grain apart, cross-faded with Hann windows. Latency is about one grain (46 ms at 44.1 kHz).
const GRAIN = 2048;
const SIZE = 16384;

class PitchShiftProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'ratio', defaultValue: 1, minValue: 0.25, maxValue: 4, automationRate: 'k-rate' }];
  }
  constructor() {
    super();
    this.buf = [new Float32Array(SIZE), new Float32Array(SIZE)];
    this.write = 0;
    this.ramp = 0;
  }
  read(ch, delay) {
    const pos = this.write - delay;
    const i0 = Math.floor(pos);
    const frac = pos - i0;
    const b = this.buf[ch];
    const a = b[((i0 % SIZE) + SIZE) % SIZE];
    const c = b[(((i0 + 1) % SIZE) + SIZE) % SIZE];
    return a + (c - a) * frac;
  }
  process(inputs, outputs, p) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || !input.length) return true;
    const ratio = p.ratio[0];
    const n = output[0].length;
    const chs = Math.min(2, input.length);
    for (let i = 0; i < n; i++) {
      for (let ch = 0; ch < chs; ch++) this.buf[ch][this.write] = input[ch][i];
      // Delay of head 1 sweeps 0..GRAIN; head 2 is offset by half a grain.
      this.ramp = (((this.ramp + (1 - ratio)) % GRAIN) + GRAIN) % GRAIN;
      const d1 = this.ramp;
      const d2 = (d1 + GRAIN / 2) % GRAIN;
      const w1 = 0.5 - 0.5 * Math.cos((2 * Math.PI * d1) / GRAIN);
      const w2 = 0.5 - 0.5 * Math.cos((2 * Math.PI * d2) / GRAIN);
      for (let ch = 0; ch < output.length; ch++) {
        const src = ch < chs ? ch : 0;
        output[ch][i] = this.read(src, d1 + 1) * w1 + this.read(src, d2 + 1) * w2;
      }
      this.write = (this.write + 1) % SIZE;
    }
    return true;
  }
}
registerProcessor('beatmix-pitchshift', PitchShiftProcessor);
