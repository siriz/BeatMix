// De-esser: splits the signal with a one-pole crossover at `freq`; when the high band exceeds the
// threshold it is attenuated (up to `range` dB) with a fast attack and a short release.
class DeesserProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'freq', defaultValue: 6000, minValue: 1000, maxValue: 16000, automationRate: 'k-rate' },
      { name: 'threshold', defaultValue: -24, minValue: -60, maxValue: 0, automationRate: 'k-rate' },
      { name: 'range', defaultValue: -12, minValue: -40, maxValue: 0, automationRate: 'k-rate' },
    ];
  }
  constructor() {
    super();
    this.lp = [0, 0];
    this.env = 0;
    this.gain = 1;
  }
  process(inputs, outputs, p) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || !input.length) return true;
    const a = 1 - Math.exp((-2 * Math.PI * p.freq[0]) / sampleRate);
    const thr = p.threshold[0], range = p.range[0];
    const att = Math.exp(-1 / (sampleRate * 0.001));
    const rel = Math.exp(-1 / (sampleRate * 0.05));
    const n = output[0].length;
    const his = [0, 0];
    for (let i = 0; i < n; i++) {
      let hiPeak = 0;
      for (let ch = 0; ch < input.length; ch++) {
        const x = input[ch][i];
        this.lp[ch] = (this.lp[ch] || 0) + a * (x - (this.lp[ch] || 0));
        const hi = x - this.lp[ch];
        his[ch] = hi;
        const ah = Math.abs(hi);
        if (ah > hiPeak) hiPeak = ah;
      }
      this.env = hiPeak > this.env ? att * this.env + (1 - att) * hiPeak : rel * this.env + (1 - rel) * hiPeak;
      const level = 20 * Math.log10(this.env + 1e-9);
      const target = level > thr ? Math.pow(10, Math.max(range, -(level - thr)) / 20) : 1;
      this.gain = target < this.gain ? att * this.gain + (1 - att) * target : rel * this.gain + (1 - rel) * target;
      for (let ch = 0; ch < output.length; ch++) {
        const src = ch < input.length ? ch : 0;
        output[ch][i] = this.lp[src] + his[src] * this.gain;
      }
    }
    return true;
  }
}
registerProcessor('beatmix-deesser', DeesserProcessor);
