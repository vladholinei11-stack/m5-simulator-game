import * as THREE from 'three';
import { circle, extrude, keys, loft, mat4, orient, P3, Parts, rbox, roundRect, shapeOf, surf, sweep, V } from '../util/geo';
import { CabinMaterials, drawM, Labels, roundelTexture } from './materials';

export const HUB: P3 = [-0.37, 0.902, -0.375];
const TILT = -0.42;

/** Stitches: short threads laid along a path. */
export function stitch(P: Parts, mat: THREE.Material | THREE.Material[], pts: THREE.Vector3[], closed = false, pitch = 0.0062, len = 0.0036, r = 0.00062) {
  const c = new THREE.CatmullRomCurve3(pts, closed, 'centripetal'), n = Math.floor(c.getLength() / pitch), g = new THREE.CylinderGeometry(r, r, len + r, 4, 1, true), up = V(0, 1, 0), q = new THREE.Quaternion(), ms = Array.isArray(mat) ? mat : [mat];
  c.arcLengthDivisions = 800; c.updateArcLengths();
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, p = c.getPointAt(t); q.setFromUnitVectors(up, c.getTangentAt(t)); P.push(new THREE.Matrix4().compose(p, q, V(1, 1, 1))).add(ms[i % ms.length], g).pop(); }
}

/** M sport steering wheel, column shroud, stalks and shift paddles. */
export class SteeringWheel {
  readonly group = new THREE.Group(); private spin = new THREE.Group(); private stalkL = new THREE.Group(); private stalkR = new THREE.Group(); private paddles: THREE.Group[] = [];
  constructor(M: CabinMaterials, L: Labels) {
    this.group.position.set(...HUB); this.group.rotation.x = TILT;
    const P = new Parts(), R = 0.1815;
    // ---- rim: thick section with thumb rests at ten and two, slightly flattened at the bottom
    const bump = (a: number) => { let k = 0; for (const c of [0.62, Math.PI - 0.62]) k += Math.exp(-(((a - c) / 0.17) ** 2)); for (const c of [-0.32, Math.PI + 0.32]) k += 0.35 * Math.exp(-(((a - c) / 0.2) ** 2)); return k; };
    const N = 220, rad = (a: number) => R - 0.004 * Math.exp(-(((a - Math.PI * 1.5) / 0.55) ** 2));
    const rimAt = (a: number, inner = 0, z = 0) => V(Math.cos(a) * (rad(a) - inner), Math.sin(a) * (rad(a) - inner), z);
    const rows = Array.from({ length: N }, (_, i) => {
      const a0 = (i / N) * Math.PI * 2, a = a0 > Math.PI * 1.5 ? a0 - Math.PI * 2 : a0, k = bump(a);
      return circle(1, 26).map(q => { const inward = Math.max(0, -q.x), rx = 0.0158 + 0.0052 * k * inward, rz = 0.0186 + 0.0022 * k; return V(Math.cos(a0) * (rad(a0) + q.x * rx), Math.sin(a0) * (rad(a0) + q.x * rx), q.y * rz); });
    });
    // perforated grips between the seams, smooth leather above and below
    const part = (a: number, b: number, m: THREE.Material) => { const i0 = Math.round((a / (Math.PI * 2)) * N), i1 = Math.round((b / (Math.PI * 2)) * N); P.add(m, loft(Array.from({ length: i1 - i0 + 1 }, (_, i) => rows[(i0 + i + N) % N]), { closedV: true })); };
    part(-0.66, 0.98, M.wheelPerf); part(0.98, Math.PI - 0.98, M.leatherWheel); part(Math.PI - 0.98, Math.PI + 0.66, M.wheelPerf); part(Math.PI + 0.66, Math.PI * 2 - 0.66, M.leatherWheel);
    // seam lines between leather panels and the tri-colour hand stitching on the inner edge
    const inner = Array.from({ length: 120 }, (_, i) => { const a0 = (i / 120) * Math.PI * 2, a = a0 > Math.PI * 1.5 ? a0 - Math.PI * 2 : a0; return rimAt(a0, 0.0150 + 0.0050 * bump(a), 0.0064); });
    stitch(P, [M.mBlue, M.mNavy, M.mRed], inner, true, 0.0052, 0.0042, 0.0007);
    for (const a of [0.98, Math.PI - 0.98, -0.66, Math.PI + 0.66]) P.push(new THREE.Matrix4().makeRotationZ(a).setPosition(Math.cos(a) * R, Math.sin(a) * R, 0)).add(M.black, new THREE.TorusGeometry(0.0172, 0.0010, 6, 40).scale(0.935, 1.095, 1).rotateX(Math.PI / 2)).pop();
    // twelve o'clock marker
    P.push(new THREE.Matrix4().makeTranslation(0, R, 0)).add(M.mRed, new THREE.TorusGeometry(0.0167, 0.0012, 8, 40).scale(1.155, 0.978, 4.2).rotateY(Math.PI / 2)).pop();

    // ---- airbag boss
    const boss = (a: number) => { const c = Math.cos(a), s = Math.sin(a), w = 0.079, h = s > 0 ? 0.053 : 0.066, n = 3.1; const r = 1 / Math.pow(Math.pow(Math.abs(c) / w, n) + Math.pow(Math.abs(s) / h, n), 1 / n); return r * (1 - 0.10 * Math.max(0, -s) * Math.abs(c) * 2); };
    const dome = (u: number) => 0.024 * (1 - Math.pow(u, 3.4)) + 0.012;
    P.add(M.leatherWheel, surf(20, 72, (u, v) => { const a = v * Math.PI * 2, r = boss(a) * Math.pow(u, 0.8); return V(Math.cos(a) * r, Math.sin(a) * r, dome(u) - (u > 0.985 ? 0.008 : 0)); }));
    P.add(M.satin, loft([0, 0.4, 1].map(t => Array.from({ length: 72 }, (_, i) => { const a = (i / 72) * Math.PI * 2, r = boss(a) * (1.02 - t * 0.12); return V(Math.cos(a) * r, Math.sin(a) * r, 0.010 - t * 0.05); })), { closedV: true, capEnd: true }));
    stitch(P, M.threadDark, Array.from({ length: 60 }, (_, i) => { const a = (i / 60) * Math.PI * 2, r = boss(a) * 0.86; return V(Math.cos(a) * r, Math.sin(a) * r, dome(0.83) + 0.0005); }), true, 0.0056);
    // roundel
    const rt = new THREE.MeshPhysicalMaterial({ map: roundelTexture(), roughness: 0.3, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.03 }); rt.name = 'roundel';
    P.add(rt, new THREE.CircleGeometry(0.0232, 48), [0, 0.003, 0.0392]); P.add(M.chrome, new THREE.TorusGeometry(0.0236, 0.0011, 10, 56), [0, 0.003, 0.0384]); P.add(M.satin, new THREE.CylinderGeometry(0.0236, 0.026, 0.006, 48).rotateX(Math.PI / 2), [0, 0.003, 0.0355]);

    // ---- horizontal spokes with switch pods
    for (const sx of [-1, 1]) {
      const X = keys([[0, 0.060], [0.5, 0.115], [1, 0.173]]);
      const spoke = (hTop: [number, number][], hBot: [number, number][], zf: [number, number][], th: number) => { const t0 = keys(hTop), b0 = keys(hBot), z0 = keys(zf); return loft(Array.from({ length: 15 }, (_, i) => { const t = i / 14, x = X(t) * sx, a = t0(t), b = b0(t), z = z0(t); return [[a - 0.004, z], [a, z - 0.004], [a, z - th], [b, z - th], [b, z - 0.004], [b + 0.004, z]].map(q => V(x, q[0], q[1])); }), { closedV: true, capStart: true, capEnd: true }); };
      P.add(M.satin, orient(spoke([[0, 0.034], [0.6, 0.026], [1, 0.030]], [[0, -0.036], [0.6, -0.030], [1, -0.034]], [[0, 0.013], [0.5, 0.009], [1, 0.004]], 0.02)));
      P.add(M.alu, orient(spoke([[0, 0.0385], [0.6, 0.0300], [1, 0.0345]], [[0, 0.0335], [0.6, 0.0255], [1, 0.0295]], [[0, 0.0155], [0.5, 0.0115], [1, 0.006]], 0.014)));
      P.add(M.alu, orient(spoke([[0, -0.0355], [0.6, -0.0295], [1, -0.0335]], [[0, -0.041], [0.6, -0.034], [1, -0.039]], [[0, 0.0155], [0.5, 0.0115], [1, 0.006]], 0.014)));
      // gloss switch pod
      P.push(mat4([sx * 0.111, -0.001, 0.0135], [0, sx * 0.075, 0]));
      P.add(M.piano, extrude(shapeOf([[-0.032, 0.0235, 0.008], [0.032, 0.020, 0.010], [0.030, -0.024, 0.010], [-0.032, -0.028, 0.008]]), 0.008, 0.002, 3), [0, 0, 0], [0, 0, 0], [sx, 1, 1]);
      const btn = (x: number, y: number, w: number, h: number) => P.add(M.satin, rbox(w, h, 0.0045, 0.0016), [x, y, 0.0046]);
      btn(-0.0195, 0.0125, 0.0165, 0.0098); btn(0, 0.0125, 0.0185, 0.0098); btn(0.0195, 0.0118, 0.0165, 0.0098); btn(-0.0195, -0.015, 0.0165, 0.0105); btn(0.0195, -0.0145, 0.0165, 0.0105);
      // knurled thumb wheel
      P.add(M.darkChrome, new THREE.CylinderGeometry(0.0082, 0.0082, 0.0145, 26).rotateZ(Math.PI / 2), [0, -0.0075, 0.0018]); for (let k = 0; k < 13; k++) { const a = (k / 12) * Math.PI; P.add(M.chrome, rbox(0.0145, 0.0006, 0.0006, 0.0002, 1), [0, -0.0075 + Math.cos(a) * 0.0083, 0.0018 + Math.sin(a) * 0.0083]); }
      const lab = sx < 0 ? ['SET', '−', '+', 'RES', '⟲'] : ['◄', 'VOL', '►', '☎', '≡'], at: [number, number][] = [[-0.0195, 0.0125], [0, 0.0125], [0.0195, 0.0118], [-0.0195, -0.015], [0.0195, -0.0145]];
      lab.forEach((t, i) => P.add(L.material, L.text(t, 0.0052), [at[i][0], at[i][1], 0.0072])); P.pop();
      // red M1 / M2 keys
      P.push(mat4([sx * 0.0905, 0.0485, 0.0095], [0.15, sx * 0.12, sx * -0.38])); P.add(M.satin, rbox(0.036, 0.0175, 0.016, 0.005), [0, 0, -0.005]); P.add(M.redBtn, rbox(0.030, 0.0125, 0.0085, 0.0032), [0, 0, 0.0025]); P.add(L.material, L.text(sx < 0 ? 'M1' : 'M2', 0.0078, { weight: 800, italic: true, ratio: 1.7 }), [0, 0, 0.0072]); P.pop();
    }
    // ---- lower spoke: one forged piece with an opening, alloy lip and M plate
    P.push(mat4([0, 0, 0.0125], [0.068, 0, 0])); const leg = (g: number): [number, number, number][] => [[-0.047 - g, -0.050, 0.004], [0.047 + g, -0.050, 0.004], [0.031 + g, -0.098, 0.030], [0.045 + g, -0.172, 0.006], [-0.045 - g, -0.172, 0.006], [-0.031 - g, -0.098, 0.030]], gap = (g: number) => shapeOf([[-0.0165 - g, -0.077 + g, 0.007], [0.0165 + g, -0.077 + g, 0.007], [0.0215 + g, -0.143 - g, 0.007], [-0.0215 - g, -0.143 - g, 0.007]]);
    const body = shapeOf(leg(0)); body.holes.push(gap(0)); P.add(M.satin, extrude(body, 0.017, 0.0045, 4), [0, 0, -0.0065]); const lip = gap(0.0024); lip.holes.push(gap(0)); P.add(M.alu, extrude(lip, 0.004, 0.0008, 2), [0, 0, 0.0012]);
    P.add(M.piano, extrude(roundRect(0.040, 0.0145, 0.004), 0.004, 0.0012, 3), [0, -0.1545, 0.0024]); P.add(L.material, L.plane(0.028, 0.0118, (c, w, h) => drawM(c, w, h * 0.86)), [0, -0.1545, 0.0047]); P.pop();
    this.spin.add(P.build('wheel'));
    // paddles turn with the wheel
    for (const sx of [-1, 1]) {
      const q = new Parts(); q.add(M.carbon, extrude(shapeOf([[0.0, 0.022, 0.006], [0.030, 0.060, 0.012], [0.056, 0.050, 0.014], [0.050, -0.030, 0.014], [0.018, -0.040, 0.010], [0.0, -0.018, 0.006]]), 0.0045, 0.0014, 3), [0, 0, 0], [0, 0, 0], [sx, 1, 1]); q.add(L.material, L.text(sx < 0 ? '−' : '+', 0.016, { ratio: 1, weight: 700 }), [sx * 0.036, 0.043, 0.003]);
      const g = new THREE.Group(); g.add(q.build('paddle')); g.position.set(sx * 0.098, 0.012, -0.030); this.paddles.push(g); this.spin.add(g);
    }
    this.group.add(this.spin);

    // ---- column shroud and stalks do not turn
    const C = new Parts(); const sec = (w: number, h: number, y: number, z: number) => circle(1, 28).map(p => V(Math.sign(p.x) * Math.pow(Math.abs(p.x), 0.72) * w, y + Math.sign(p.y) * Math.pow(Math.abs(p.y), 0.72) * h, z));
    C.add(M.plastic, loft([sec(0.052, 0.046, -0.004, -0.044), sec(0.062, 0.055, -0.006, -0.06), sec(0.066, 0.060, -0.010, -0.13), sec(0.074, 0.066, -0.03, -0.24), sec(0.085, 0.07, -0.05, -0.33)], { closedV: true, capStart: true })); C.add(M.satin, new THREE.TorusGeometry(0.050, 0.003, 8, 48).scale(1.05, 0.95, 1), [0, -0.004, -0.0435]);
    this.group.add(C.build('column'));
    const stalk = (sx: number, labels: string) => {
      const q = new Parts(); q.add(M.satin, sweep(new THREE.CatmullRomCurve3([V(0, 0, 0), V(sx * 0.05, 0.006, 0.004), V(sx * 0.105, 0.017, 0.007), V(sx * 0.142, 0.026, 0.007)]), 26, t => circle(1, 16, 0.0062 + 0.0036 * Math.min(1, t * 1.6), 0.0078 + 0.006 * Math.min(1, t * 1.5)), V(0, 0, 1), { capEnd: true }));
      q.add(M.alu, new THREE.TorusGeometry(0.0118, 0.0009, 8, 26).scale(1, 1.2, 1).rotateY(Math.PI / 2), [sx * 0.112, 0.0185, 0.007], [0, 0, sx * 0.2]); q.add(L.material, L.text(labels, 0.0062, { ratio: labels.length * 0.75 }), [sx * 0.082, 0.0125, 0.0172], [0, 0, sx * 0.2]); return q.build('stalk');
    };
    this.stalkL.add(stalk(-1, '⇦⇨ ≣D')); this.stalkR.add(stalk(1, 'AUTO ⌒')); this.stalkL.position.set(-0.058, -0.004, -0.075); this.stalkR.position.set(0.058, -0.004, -0.075); this.group.add(this.stalkL, this.stalkR);
  }
  private sl = 0; private sr = 0;
  /** angle in radians, positive to the right */
  update(angle: number, indicator: number, wiping: boolean, dt: number, shift = 0) {
    this.spin.rotation.z = -angle; const k = 1 - Math.exp(-16 * dt);
    this.sl += (indicator * 0.11 - this.sl) * k; this.sr += ((wiping ? 0.09 : 0) - this.sr) * k; this.stalkL.rotation.z = this.sl; this.stalkR.rotation.z = -this.sr;
    this.paddles[0].rotation.x = shift < 0 ? 0.09 : 0; this.paddles[1].rotation.x = shift > 0 ? 0.09 : 0;
  }
}
