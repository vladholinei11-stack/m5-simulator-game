import { clamp, damp, keys, lerp } from '../util/geo';

const RATIO = [5.0, 3.2, 2.143, 1.72, 1.313, 1.0, 0.823, 0.64], REV = 3.456, FINAL = 3.15, IDLE = 690, CUT = 7200, RPM = 60 / (2 * Math.PI);
/** 4.4 l twin-turbo V8: 750 Nm from 1800 to 5860 r/min, 460 kW at 6000 */
const TORQUE = keys([[500, 300], [1000, 430], [1500, 610], [1800, 750], [5860, 750], [6000, 732], [6600, 655], [7100, 585], [7400, 200]]);

/** Engine with turbo lag, torque converter with lock-up, and the eight-speed automatic. */
export class Drivetrain {
  rpm = 900; gear = 0; reverse = false; shiftDir = 0; load = 0; boost = 0; /** torque at the gearbox output after the final drive, Nm */ output = 0; events: ('up' | 'down' | 'cut')[] = [];
  private shiftT = 0; private since = 1; private demand = 0;
  reset() { this.gear = 0; this.rpm = 900; this.reverse = false; this.output = 0; this.boost = 0; this.shiftT = 0; }
  label(v: number) { return this.reverse ? 'R' : Math.abs(v) < 0.05 && this.load < 0.03 && this.rpm < 720 ? 'D' : `D${this.gear + 1}`; }

  step(dt: number, th: number, pedal: number, v: number, wheelW: number, mode: number, brake: number) {
    const dir = this.reverse ? -1 : 1, ratio = (this.reverse ? REV : RATIO[this.gear]) * FINAL, shaft = Math.max(0, wheelW * dir) * ratio * RPM; this.since += dt; this.demand = damp(this.demand, pedal, pedal > this.demand ? 9 : 1.6, dt);
    // ---- shift logic follows road speed, not wheel speed, so wheelspin on ice does not cause hunting
    const roadRpm = (g: number) => (v / 0.353) * RATIO[g] * FINAL * RPM;
    if (this.shiftT > 0) { this.shiftT -= dt; if (this.shiftT <= 0) this.shiftDir = 0; }
    else if (!this.reverse && this.since > (mode === 2 ? 0.35 : 0.6)) {
      const up = lerp([1850, 2700, 3900][mode], 6950, Math.pow(this.demand, 1.35)), down = lerp([1080, 1450, 2300][mode], [3600, 4100, 4700][mode], Math.pow(this.demand, 1.6)), r = roadRpm(this.gear);
      if (this.gear < 7 && (r > up || (this.rpm > 7050 && r > 4600)) && brake < 0.3) this.shift(1, mode); else if (this.gear > 0 && r < down && roadRpm(this.gear - 1) < 6300 && roadRpm(this.gear - 1) < up * 0.94) this.shift(-1, mode); else if (this.gear > 0 && r < 950) this.shift(-1, mode);
    }
    // ---- engine
    const target = clamp(th * clamp((this.rpm - 1000) / 900)), lag = target > this.boost ? 3.6 : 7; this.boost = damp(this.boost, target, lag, dt); let T = TORQUE(this.rpm) * th * lerp(0.52, 1, this.boost); if (this.shiftT > 0) T *= this.shiftDir > 0 ? 0.12 : 0.7; if (this.rpm > CUT) { T = 0; if (Math.random() < 0.2) this.events.push('cut'); }
    const drag = (24 + this.rpm * 0.0125) * (1 - th); T -= drag; if (this.rpm < IDLE + 60) T += clamp((IDLE + 40 - this.rpm) * 1.5, 0, 160) + drag;
    // ---- converter: slips at low speed, locks progressively
    const slip = this.rpm - shaft, lock = clamp((shaft - 950) / 700), coup = lerp(0.000092 * this.rpm * this.rpm * clamp(slip / 900, -1, 1), clamp(slip * 7, -900, 1150), lock); this.rpm = Math.max(420, this.rpm + ((T - coup) / 0.20) * dt * RPM); this.output = coup * ratio * 0.93 * dir; this.load = th;
  }
  private shift(d: number, mode: number) { this.gear += d; this.shiftDir = d; this.shiftT = [0.22, 0.15, 0.085][mode]; this.since = 0; this.events.push(d > 0 ? 'up' : 'down'); }
}
