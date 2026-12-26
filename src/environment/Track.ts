import * as THREE from 'three';
import { lerp, rng, smooth } from '../util/geo';

/** Extra carriageway per side, metres. Banks, stakes, poles and trees all move out with it. */
export const WIDEN = 0.95;
/** Forest track cross-section, metres from the centre line. */
export const ROAD = { half: 3.3 + WIDEN, rut: 0.84, reach: 105 };

const CTRL: [number, number][] = [
  [0, 0], [4, -150], [-30, -290], [40, -410], [30, -540], [130, -640], [260, -610], [350, -700], [490, -680], [560, -560], [510, -430], [590, -310],
  [560, -170], [640, -60], [590, 70], [450, 90], [370, 10], [260, 40], [200, 150], [70, 130],
];

const R = rng(41), LAT = Float32Array.from({ length: 4096 }, () => R());
/** Smooth 2D value noise, 0..1 */
export function noise2(x: number, z: number) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const g = (a: number, b: number) => LAT[(Math.imul(a, 73) + Math.imul(b, 179)) & 4095];
  return lerp(lerp(g(ix, iz), g(ix + 1, iz), u), lerp(g(ix, iz + 1), g(ix + 1, iz + 1), u), v);
}

/** Closed forest road, resampled at 1 m, plus the terrain height function around it. */
export class Track {
  readonly n: number;
  readonly x: Float64Array; readonly y: Float64Array; readonly z: Float64Array;
  readonly tx: Float64Array; readonly tz: Float64Array; readonly k: Float64Array;

  constructor() {
    const c = new THREE.CatmullRomCurve3(CTRL.map(p => new THREE.Vector3(p[0], 0, p[1])), true, 'centripetal');
    c.arcLengthDivisions = 6000;
    const n = this.n = Math.round(c.getLength()), A = () => new Float64Array(n);
    this.x = A(); this.y = A(); this.z = A(); this.tx = A(); this.tz = A(); this.k = A();
    for (let i = 0; i < n; i++) {
      const p = c.getPointAt(i / n), a = (i / n) * Math.PI * 2; this.x[i] = p.x; this.z[i] = p.z;
      this.y[i] = 5.5 * Math.sin(a * 2 + 0.6) + 3.2 * Math.sin(a * 5 + 2) + 1.3 * Math.sin(a * 13) + 0.45 * Math.sin(a * 31 + 1);
    }
    for (let i = 0; i < n; i++) {
      const a = (i + 1) % n, b = (i - 1 + n) % n, dx = this.x[a] - this.x[b], dz = this.z[a] - this.z[b], l = Math.hypot(dx, dz);
      this.tx[i] = dx / l; this.tz[i] = dz / l;
    }
    for (let i = 0; i < n; i++) { const a = (i + 4) % n, b = (i - 4 + n) % n; this.k[i] = (this.tx[b] * this.tz[a] - this.tz[b] * this.tx[a]) / 8; }
  }
  wrap(s: number) { return ((s % this.n) + this.n) % this.n; }
  /** Shortest signed distance from b to a along the loop. */
  delta(a: number, b: number) { const d = this.wrap(a - b); return d > this.n / 2 ? d - this.n : d; }
  private at1(a: Float64Array, s: number) { s = this.wrap(s); const i = Math.floor(s) % this.n, f = s - Math.floor(s); return a[i] * (1 - f) + a[(i + 1) % this.n] * f; }
  heading(s: number) { return Math.atan2(-this.at1(this.tx, s), -this.at1(this.tz, s)); }
  curvature(s: number) { return this.at1(this.k, s); }
  height(s: number) { return this.at1(this.y, s); }

  /** Surface height at a station and lateral offset; x and z feed the terrain noise. */
  ground(s: number, lat: number, x: number, z: number) {
    const al = Math.abs(lat), ao = Math.max(0, al - WIDEN), base = this.height(s);
    let h = base - this.curvature(s) * lat * 2.2 * (1 - smooth(4, 9, ao)); // slight camber into the bend
    if (ao < 6) {
      const e = al - ROAD.rut; h -= 0.055 * Math.exp(-(e * e) / 0.045); // ruts
      h += 0.05 * (noise2(x * 0.55, z * 0.55) - 0.5) + 0.028 * (noise2(x * 1.7 + 9, z * 1.7) - 0.5);
    }
    // ploughed bank, then ditch, then forest floor
    const bank = 0.30 + 0.42 * noise2(s * 0.13 + (lat > 0 ? 50 : 0), 3.3);
    h += bank * smooth(3.0, 4.3, ao) * (1 - 0.75 * smooth(4.8, 8.5, ao));
    if (ao > 4) {
      const hills = (noise2(x * 0.011, z * 0.011) - 0.42) * 26 + (noise2(x * 0.045 + 7, z * 0.045) - 0.5) * 4.5;
      h = lerp(h, base * 0.6 + hills, smooth(8, 62, ao)) + (noise2(x * 0.32, z * 0.32) - 0.5) * 0.55 * smooth(4, 9, ao);
    }
    return h;
  }
  /** World position for a station and signed lateral offset (right positive). */
  at(s: number, lat: number, out = new THREE.Vector3(), dy = 0) {
    const tx = this.at1(this.tx, s), tz = this.at1(this.tz, s), x = this.at1(this.x, s) - tz * lat, z = this.at1(this.z, s) + tx * lat;
    return out.set(x, this.ground(s, lat, x, z) + dy, z);
  }
  project(px: number, pz: number, hint = -1) {
    const n = this.n; let best = 1e18, bi = 0;
    const test = (i: number) => { i = ((i % n) + n) % n; const dx = px - this.x[i], dz = pz - this.z[i], d = dx * dx + dz * dz; if (d < best) { best = d; bi = i; } };
    if (hint < 0) { for (let i = 0; i < n; i += 6) test(i); const c = bi; for (let i = -6; i <= 6; i++) test(c + i); }
    else { const h = Math.round(hint); for (let i = -14; i <= 14; i++) test(h + i); }
    const dx = px - this.x[bi], dz = pz - this.z[bi];
    return { s: this.wrap(bi + dx * this.tx[bi] + dz * this.tz[bi]), lat: -dx * this.tz[bi] + dz * this.tx[bi], d: Math.sqrt(best) };
  }
}
