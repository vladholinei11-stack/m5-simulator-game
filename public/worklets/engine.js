// Cross-plane V8 synthesised from individual combustion pulses travelling through two exhaust banks.
class V8 extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'rpm', defaultValue: 700, minValue: 0, maxValue: 9000, automationRate: 'k-rate' }, { name: 'load', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }, { name: 'boost', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }, { name: 'cut', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' }];
  }
  constructor() {
    super(); this.ph = 0; this.r = 700; this.l = 0; this.b = 0;
    // firing order 1-5-4-8-6-3-7-2, bank by cylinder; small per-cylinder spread gives the uneven burble
    this.bank = [0, 1, 0, 1, 1, 0, 1, 0]; this.gain = [1, 0.93, 1.05, 0.97, 0.9, 1.06, 0.95, 1.02]; this.off = [0, 0.004, -0.003, 0.005, -0.005, 0.002, -0.002, 0.004];
    this.env = new Float32Array(8); this.age = new Float32Array(8).fill(1e6); this.next = 0; this.amp = new Float32Array(8);
    const pipe = n => ({ b: new Float32Array(n), i: 0, lp: 0 }); this.p = [pipe(Math.round(sampleRate / 86)), pipe(Math.round(sampleRate / 97))]; this.res = [[0, 0], [0, 0], [0, 0], [0, 0]]; this.n1 = 0; this.n2 = 0; this.dc = 0; this.w = 0; this.w2 = 0; this.pop = 0; this.jit = 0; this.lp = 0;
  }
  bp(k, x, f, q) { const s = this.res[k], g = Math.tan(Math.PI * Math.min(0.45, f / sampleRate)), R = 1 / q, h = (x - (R + g) * s[0] - s[1]) / (1 + g * (g + R)), b = g * h + s[0], lo = g * b + s[1]; s[0] = g * h + b; s[1] = g * b + lo; return b * R; }
  process(_, out, P) {
    const L = out[0][0], R = out[0][1] || L, T = 1 / sampleRate;
    for (let n = 0; n < L.length; n++) {
      this.r += (P.rpm[0] - this.r) * 0.0016; this.l += (P.load[0] - this.l) * 0.0012; this.b += (P.boost[0] - this.b) * 0.0004;
      const rpm = this.r, load = this.l, cyc = rpm / 120; this.jit += (Math.random() - 0.5) * 0.0004; this.jit *= 0.9995; this.ph += cyc * T * (1 + this.jit); if (this.ph >= 1) { this.ph -= 1; this.next = 0; }
      while (this.next < 8 && this.ph >= this.next / 8 + this.off[this.next] + 0.006) { const k = this.next++; this.age[k] = 0; this.amp[k] = this.gain[k] * (0.90 + Math.random() * 0.2) * (0.26 + 0.74 * load) * (1 - P.cut[0] * (Math.random() < 0.6 ? 1 : 0)); if (load < 0.05 && rpm > 2600 && Math.random() < 0.028) this.pop = 1; }
      const noise = Math.random() * 2 - 1; this.n1 += (noise - this.n1) * 0.22; let e0 = 0, e1 = 0; const width = 0.0011 + 0.9 / Math.max(500, rpm) * 0.9;
      for (let k = 0; k < 8; k++) { const a = this.age[k]; if (a > width * 7) { this.age[k] = a + T; continue; } const x = a / width, v = (x * Math.exp(1 - x) * 1.25 - 0.55 * Math.exp(-((x - 2.6) * (x - 2.6)) / 0.8)) * this.amp[k] * (1 + this.n1 * (0.22 + 0.5 * load)); if (this.bank[k]) e1 += v; else e0 += v; this.age[k] = a + T; }
      if (this.pop > 0.01) { const z = this.pop * noise * 0.9; e0 += z; e1 += z * 0.6; this.pop *= 0.9965; }
      let s = 0; const ex = [e0, e1]; for (let q = 0; q < 2; q++) { const d = this.p[q], o = d.b[d.i]; d.lp += (o - d.lp) * (0.22 + 0.3 * load); d.b[d.i] = ex[q] * 0.8 - d.lp * 0.52; d.i = (d.i + 1) % d.b.length; s += ex[q] * 0.6 + d.lp * 0.72; }
      const body = this.bp(0, s, 96 + rpm * 0.006, 1.6) * 0.85 + this.bp(1, s, 215 + rpm * 0.022, 2.0) * 0.62 + this.bp(2, s, 520 + rpm * 0.06, 1.7) * (0.16 + 0.5 * load) + s * 0.10;
      // induction roar, turbo whistle and valve train
      this.n2 += (noise - this.n2) * 0.07; const intake = this.bp(3, this.n2 * (0.4 + 0.6 * Math.abs(e0 + e1)), 380 + rpm * 0.11, 2.4) * load * (rpm / 7000) * 1.5; this.w += (0.05 + this.b * 0.17) * (0.6 + rpm / 9000); if (this.w > 6.2832) this.w -= 6.2832; const tw = Math.sin(this.w * 1) * this.b * this.b * 0.011;
      let y = Math.tanh((body * (0.62 + rpm / 9500) + intake) * 1.45); this.dc += (y - this.dc) * 0.0012; y = y - this.dc + tw; this.lp += (y - this.lp) * 0.7; L[n] = this.lp * 0.7; R[n] = (this.lp * 0.9 + (e0 - e1) * 0.02) * 0.7;
    }
    return true;
  }
}
registerProcessor('v8-engine', V8);
