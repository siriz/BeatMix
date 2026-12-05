// Bit depth + sample-rate reduction. Params: bits (1-16), reduction (hold each sample N times).
class BitcrusherProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'bits', defaultValue: 8, minValue: 1, maxValue: 16, automationRate: 'k-rate' },
      { name: 'reduction', defaultValue: 4, minValue: 1, maxValue: 64, automationRate: 'k-rate' },
    ];
  }
  constructor() {
    super();
    this.phase = 0;
    this.held = [0, 0];
  }
  process(inputs, outputs, params) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || !input.length) return true;
    const bits = params.bits[0];
    const red = Math.max(1, params.reduction[0]);
    const step = Math.pow(0.5, bits - 1);
    let endPhase = this.phase;
    for (let ch = 0; ch < output.length; ch++) {
      const inp = input[ch] || input[0];
      const out = output[ch];
      let phase = this.phase;
      let held = this.held[ch] || 0;
      for (let i = 0; i < out.length; i++) {
        phase += 1;
        if (phase >= red) {
          phase -= red;
          held = step * Math.round(inp[i] / step);
        }
        out[i] = held;
      }
      this.held[ch] = held;
      endPhase = phase;
    }
    this.phase = endPhase;
    return true;
  }
}
registerProcessor('beatmix-bitcrusher', BitcrusherProcessor);
