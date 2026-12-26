import type { Settings } from '../core/Settings';
import type { Vehicle } from '../vehicle/Vehicle';
import { clamp, lerp, smooth } from '../util/geo';

/** All sound is synthesised. Everything passes a cabin filter that imitates laminated glass and insulation. */
export class AudioEngine {
  private ctx: AudioContext | null = null; private master!: GainNode; private engine!: AudioWorkletNode; private eg!: GainNode; private el!: BiquadFilterNode; private rg!: GainNode; private ag!: GainNode;
  private loops: Record<string, { g: GainNode; f: BiquadFilterNode; src: AudioBufferSourceNode }> = {}; private horn: { g: GainNode } | null = null; private crunchBuf!: AudioBuffer; private noise!: AudioBuffer; private crunchT = 0; private lastBlink = false; private lastWipe = 0; private lastImpact = 0; private paused = true; ready = false;
  constructor(private set: Settings) {}
  /** Must be called from a user gesture. */
  async start() {
    if (this.ctx) { await this.ctx.resume(); return; }
    const c = this.ctx = new AudioContext({ latencyHint: 'interactive' }); const G = (v: number, to: AudioNode) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3.5; comp.connect(c.destination); this.master = G(0, comp); this.eg = G(1, this.master); this.rg = G(1, this.master); this.ag = G(1, this.master);
    this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // snow crunch: dense random micro-fractures
    this.crunchBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const k = this.crunchBuf.getChannelData(0); let e = 0; for (let i = 0; i < k.length; i++) { if (Math.random() < 0.012) e = Math.max(e, Math.random() ** 3); e *= 0.985; k[i] = (Math.random() * 2 - 1) * e; }
    const loop = (n: string, b: AudioBuffer, type: BiquadFilterType, f: number, q: number, to: AudioNode) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = G(0, to); s.connect(fl).connect(g); s.start(0, Math.random()); this.loops[n] = { g, f: fl, src: s }; };
    loop('roll', this.noise, 'lowpass', 160, 0.7, this.rg); loop('snow', this.crunchBuf, 'bandpass', 950, 0.6, this.rg); loop('slide', this.noise, 'bandpass', 620, 0.8, this.rg); loop('wind', this.noise, 'bandpass', 420, 0.5, this.ag); loop('gust', this.noise, 'bandpass', 240, 1.4, this.ag); loop('flakes', this.crunchBuf, 'highpass', 3600, 0.5, this.ag); loop('fan', this.noise, 'lowpass', 520, 0.3, this.ag); loop('wipe', this.noise, 'bandpass', 760, 1.1, this.ag);
    try {
      await c.audioWorklet.addModule(`${import.meta.env.BASE_URL}worklets/engine.js`); this.engine = new AudioWorkletNode(c, 'v8-engine', { numberOfInputs: 0, outputChannelCount: [2] });
      this.el = c.createBiquadFilter(); this.el.type = 'lowpass'; this.el.frequency.value = 900; this.el.Q.value = 0.5; const low = c.createBiquadFilter(); low.type = 'lowshelf'; low.frequency.value = 130; low.gain.value = 5; const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 32; this.engine.connect(this.el).connect(low).connect(hp).connect(this.eg);
    } catch (e) { console.warn('Engine sound is unavailable', e); }
    const hg = G(0, this.ag), hf = c.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 1500; hf.connect(hg); for (const f of [415, 523]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(hf); o.start(); } this.horn = { g: hg }; this.ready = true; this.setPaused(this.paused);
  }
  setPaused(p: boolean) { this.paused = p; if (this.ctx) this.master.gain.setTargetAtTime(p ? 0 : this.set.data.master, this.ctx.currentTime, p ? 0.12 : 0.35); }
  setHorn(on: boolean) { if (this.ctx && this.horn) this.horn.g.gain.setTargetAtTime(on ? 0.16 : 0, this.ctx.currentTime, 0.015); }
  private hit(freq: number, len: number, vol: number, type: BiquadFilterType = 'bandpass', q = 1, to: AudioNode = this.ag) { const c = this.ctx!; const s = c.createBufferSource(); s.buffer = this.noise; const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = c.createGain(), t = c.currentTime; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(f).connect(g).connect(to); s.start(t, Math.random() * 2, len + 0.02); }

  update(dt: number, v: Vehicle, o: { blink: boolean; blinking: boolean; wipe: number; snow: number }) {
    const c = this.ctx; if (!c || !this.ready) return; const S = v.state, t = c.currentTime, D = this.set.data, sp = Math.abs(S.speed), to = (p: AudioParam, x: number, k = 0.05) => p.setTargetAtTime(x, t, k);
    if (!this.paused) to(this.master.gain, D.master, 0.2); to(this.eg.gain, D.engine * 1.05); to(this.rg.gain, D.road); to(this.ag.gain, D.ambience);
    if (this.engine) { const P = this.engine.parameters as unknown as Map<string, AudioParam>; to(P.get('rpm')!, S.rpm, 0.018); to(P.get('load')!, S.load, 0.03); to(P.get('boost')!, S.boost, 0.08); to(P.get('cut')!, v.drive.shiftDir > 0 || S.rpm > 7180 ? 1 : 0, 0.004); to(this.el.frequency, 480 + S.load * 950 + S.rpm * 0.16 + S.mode * 260, 0.05); }
    const L = this.loops, slip = Math.max(...S.wheels.map(w => (w.contact ? w.slip * Math.min(1, Math.max(sp, Math.abs(w.w * 0.353)) / 6) : 0))), sl = smooth(0.7, 2.6, slip);
    to(L.roll.g.gain, 0.52 * Math.min(1, sp / 38) ** 0.8); to(L.roll.f.frequency, 95 + sp * 5); to(L.snow.g.gain, (1 - Math.exp(-sp / 5)) * (1.1 + S.offroad * 2.2)); to(L.snow.f.frequency, 620 + sp * 22); L.snow.src.playbackRate.setTargetAtTime(0.7 + Math.min(1.1, sp / 34), t, 0.1);
    to(L.slide.g.gain, sl * 0.20 + S.offroad * Math.min(1, sp / 10) * 0.18); to(L.slide.f.frequency, 430 + slip * 70); to(L.wind.g.gain, 0.20 * (sp / 55) ** 2 + 0.002); to(L.wind.f.frequency, 340 + sp * 7); to(L.gust.g.gain, (0.012 + 0.035 * o.snow) * (0.6 + 0.4 * Math.sin(t * 0.5) * Math.sin(t * 0.83)), 0.4); to(L.flakes.g.gain, o.snow * (0.018 + 0.09 * Math.min(1, sp / 28))); to(L.fan.g.gain, 0.011); to(L.wipe.g.gain, o.wipe * 0.05, 0.03); to(L.wipe.f.frequency, 560 + o.wipe * 420, 0.03);
    // suspension thumps over bumps
    this.crunchT -= dt; const bump = Math.abs(S.wheels[0].load + S.wheels[1].load - 9600) / 9600; if (bump > 0.42 && sp > 4 && this.crunchT <= 0) { this.crunchT = 0.09; this.hit(70 + Math.random() * 40, 0.10, clamp(bump * 0.4, 0, 0.6), 'lowpass', 1.2, this.rg); }
    if (S.impact > this.lastImpact + 0.05) { this.hit(120, 0.5, 0.5 + S.impact * 2, 'lowpass', 0.8); this.hit(1400, 0.35, S.impact * 0.9); } this.lastImpact = S.impact;
    for (const e of v.drive.events.splice(0)) if (e !== 'cut') this.hit(e === 'up' ? 90 : 120, 0.08, lerp(0.10, 0.42, S.load), 'lowpass', 1.5, this.eg);
    if (o.blinking && o.blink !== this.lastBlink) this.hit(o.blink ? 2600 : 1900, 0.018, 0.30, 'bandpass', 5); this.lastBlink = o.blink;
    if (o.wipe > 0.05 && this.lastWipe <= 0.05) this.hit(180, 0.07, 0.12, 'lowpass'); this.lastWipe = o.wipe;
  }
  /** Peak-free loudness probe used by the self-test. */
  async probe() { if (!this.ctx) return 0; const a = this.ctx.createAnalyser(); this.master.connect(a); await new Promise(r => setTimeout(r, 300)); const b = new Float32Array(a.fftSize); a.getFloatTimeDomainData(b); this.master.disconnect(a); return Math.sqrt(b.reduce((s, x) => s + x * x, 0) / b.length); }
}
