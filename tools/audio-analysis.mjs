// Dev tool: numeric description of a percussive sound (envelope, band energy, spectral peaks).
// Isomorphic — usable from Node (raw f32 files) and from the browser (AudioBuffer data).

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = i + k + len / 2;
        const vr = re[b] * cr - im[b] * ci, vi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - vr; im[b] = im[a] - vi;
        re[a] += vr; im[a] += vi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

const db = (v) => 20 * Math.log10(Math.max(v, 1e-9));

export function analyzeBuffer(x, SR, { times = [0.02, 0.1, 0.3, 0.6, 1.0, 1.5] } = {}) {
  let start = 0;
  while (start < x.length && Math.abs(x[start]) < 0.02) start++;
  const sig = x.subarray(start);

  const spectrum = (offset, n) => {
    const re = new Float64Array(n), im = new Float64Array(n);
    for (let i = 0; i < n; i++) re[i] = (sig[offset + i] || 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
    fft(re, im);
    const mag = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) mag[i] = Math.hypot(re[i], im[i]) / n;
    return mag;
  };

  // Envelope: RMS per 10 ms.
  const hop = Math.floor(SR * 0.01);
  const rms = [];
  for (let i = 0; i + hop <= sig.length; i += hop) {
    let s = 0;
    for (let j = i; j < i + hop; j++) s += sig[j] * sig[j];
    rms.push(Math.sqrt(s / hop));
  }
  const peak = Math.max(...rms);
  const peakIdx = rms.indexOf(peak);
  const tTo = (dB) => {
    const th = peak * Math.pow(10, dB / 20);
    for (let i = peakIdx; i < rms.length; i++) if (rms[i] < th) return +((i - peakIdx) * 0.01).toFixed(2);
    return null;
  };

  const N = 4096;
  const bands = [[0, 300], [300, 1000], [1000, 2500], [2500, 5000], [5000, 8000], [8000, 12000], [12000, 20000]];
  const frames = times.map((t) => spectrum(Math.floor(t * SR), N));
  const bandTable = bands.map(([lo, hi]) => ({
    band: `${lo}-${hi}`,
    dB: frames.map((mag) => {
      let e = 0, tot = 0;
      for (let k = 0; k < mag.length; k++) { const f = (k * SR) / N; tot += mag[k] ** 2; if (f >= lo && f < hi) e += mag[k] ** 2; }
      return Math.round(db(Math.sqrt(e / tot)));
    }),
  }));
  const centroid = frames.map((mag) => {
    let num = 0, den = 0;
    for (let k = 0; k < mag.length; k++) { num += ((k * SR) / N) * mag[k]; den += mag[k]; }
    return Math.round(num / den);
  });

  // Sustain peaks (0.25–0.95 s averaged).
  const N2 = 8192;
  const avg = new Float64Array(N2 / 2);
  let cnt = 0;
  for (let t = 0.25; t < 0.95; t += 0.1) { const m = spectrum(Math.floor(t * SR), N2); for (let k = 0; k < m.length; k++) avg[k] += m[k]; cnt++; }
  const peaks = [];
  for (let k = 3; k < avg.length - 3; k++) {
    const f = (k * SR) / N2;
    if (f < 200 || f > 16000) continue;
    if ([1, 2, 3].every((d) => avg[k] > avg[k - d] && avg[k] > avg[k + d])) peaks.push([f, avg[k] / cnt]);
  }
  peaks.sort((a, b) => b[1] - a[1]);
  const maxp = peaks[0]?.[1] ?? 1;
  const sustainPeaks = peaks.slice(0, 24).sort((a, b) => a[0] - b[0]).map(([f, m]) => `${Math.round(f)}(${Math.round(db(m / maxp))})`);

  return {
    durationS: +(sig.length / SR).toFixed(2),
    peakRMS: +peak.toFixed(3),
    peakAtS: +(peakIdx * 0.01).toFixed(2),
    decayS: { '-10dB': tTo(-10), '-20dB': tTo(-20), '-30dB': tTo(-30), '-40dB': tTo(-40) },
    envelopeDbPer100ms: rms.filter((_, i) => i % 10 === 0).map((v) => Math.round(db(v / peak))),
    times,
    bandTable,
    centroidHz: centroid,
    sustainPeaks,
  };
}

export function formatAnalysis(a) {
  const lines = [];
  lines.push(`duration ${a.durationS}s  peakRMS ${a.peakRMS} at ${a.peakAtS}s`);
  lines.push(`decay ${Object.entries(a.decayS).map(([k, v]) => `${k}:${v}s`).join('  ')}`);
  lines.push(`envelope/100ms: ${a.envelopeDbPer100ms.join(' ')}`);
  lines.push(`band(Hz)      ${a.times.map((t) => String(t).padStart(6)).join('')}`);
  for (const r of a.bandTable) lines.push(`${r.band.padEnd(13)} ${r.dB.map((v) => String(v).padStart(6)).join('')}`);
  lines.push(`centroid: ${a.centroidHz.join(' ')}`);
  lines.push(`sustain peaks: ${a.sustainPeaks.join(' ')}`);
  return lines.join('\n');
}
