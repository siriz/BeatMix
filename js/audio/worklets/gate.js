// Gate / expander: below the threshold the signal is attenuated by (threshold - level) * (ratio - 1),
// capped at `range` dB. Attack/release smooth both the detector and the gain.
class GateProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'threshold', defaultValue: -35, minValue: -80, maxValue: 0, automationRate: 'k-rate' },
      { name: 'ratio', defaultValue: 8, minValue: 1, maxValue: 20, automationRate: 'k-rate' },
      { name: 'attack', defaultValue: 2, minValue: 0.1, maxValue: 100, automationRate: 'k-rate' },   // ms
      { name: 'release', defaultValue: 120, minValue: 5, maxValue: 1000, automationRate: 'k-rate' }, // ms
      { name: 'range', defaultValue: -40, minValue: -80, maxValue: 0, automationRate: 'k-rate' },
    ];
  }
  constructor() {
    super();
    this.env = 0;
    this.gain = 1;
  }
  process(inputs, outputs, p) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || !input.length) return true;
    const thr = p.threshold[0], ratio = p.ratio[0], range = p.range[0];
    const aCoef = Math.exp(-1 / (sampleRate * Math.max(0.0001, p.attack[0] / 1000)));
    const rCoef = Math.exp(-1 / (sampleRate * Math.max(0.001, p.release[0] / 1000)));
    const n = output[0].length;
    const chs = input.length;
    for (let i = 0; i < n; i++) {
      let peak = 0;
      for (let ch = 0; ch < chs; ch++) {
        const a = Math.abs(input[ch][i]);
        if (a > peak) peak = a;
      }
      // Detector: fast attack, slow release.
      this.env = peak > this.env ? aCoef * this.env + (1 - aCoef) * peak : rCoef * this.env + (1 - rCoef) * peak;
      const level = 20 * Math.log10(this.env + 1e-9);
      let reductionDb = 0;
      if (level < thr) reductionDb = Math.max(range, -(thr - level) * (ratio - 1));
      const target = Math.pow(10, reductionDb / 20);
      // Gain follows with the same time constants (opening fast, closing slowly).
      this.gain = target > this.gain ? aCoef * this.gain + (1 - aCoef) * target : rCoef * this.gain + (1 - rCoef) * target;
      for (let ch = 0; ch < output.length; ch++) output[ch][i] = (input[ch] || input[0])[i] * this.gain;
    }
    return true;
  }
}
registerProcessor('beatmix-gate', GateProcessor);
