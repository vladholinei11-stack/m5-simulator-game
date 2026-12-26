import * as THREE from 'three';
import { circle, extrude, fillet, keys, lerp, loft, mat4, orient, P3, Parts, rbox, refine, roundRect, shapeOf, smooth, surf, sweep, tube, V } from '../util/geo';
import { dashZ } from './Dashboard';
import { CabinMaterials, drawM, Labels } from './materials';
import { stitch } from './SteeringWheel';

// ------------------------------------------------------------------ centre console
const consY = keys([[-0.60, 0.735], [-0.50, 0.690], [-0.36, 0.640], [-0.20, 0.618], [0.02, 0.610], [0.5, 0.605]]);
export function buildConsole(P: Parts, M: CabinMaterials, L: Labels) {
  const zs = Array.from({ length: 30 }, (_, i) => lerp(-0.60, 0.46, i / 29)), half = 0.128;
  P.add(M.leather, loft(zs.map(z => fillet([[-half - 0.012, 0.32], [-half - 0.004, consY(z) - 0.05, 0.03], [-half + 0.004, consY(z), 0.014], [-half + 0.03, consY(z) + 0.002], [half - 0.03, consY(z) + 0.002], [half - 0.004, consY(z), 0.014], [half + 0.004, consY(z) - 0.05, 0.03], [half + 0.012, 0.32]], 5).map(p => V(p.x, p.y, z)))));
  for (const s of [-1, 1]) for (const d of [0, 0.006]) stitch(P, M.thread, zs.slice(1, 24).map(z => V(s * (half + 0.0005 + d * 0.35), consY(z) - 0.020 - d, z)));
  // carbon inlay set into an alloy frame
  const inlay = (w: number, dy: number, a: number, b: number) => loft(Array.from({ length: 20 }, (_, i) => { const z = lerp(a, b, i / 19); return fillet([[-w, consY(z) - 0.004], [-w, consY(z) + dy, 0.004], [w, consY(z) + dy, 0.004], [w, consY(z) - 0.004]], 3).map(p => V(p.x, p.y, z)); }));
  P.add(M.alu, inlay(0.101, 0.0032, -0.585, 0.035)); P.add(M.carbon, inlay(0.0985, 0.0044, -0.583, 0.033));
  const at = (x: number, z: number, dy = 0): P3 => [x, consY(z) + 0.0044 + dy, z], pitch = (z: number) => Math.atan2(consY(z + 0.01) - consY(z - 0.01), 0.02);
  // roller blind over the cup holders
  for (let i = 0; i < 16; i++) { const z = -0.560 + i * 0.0105; P.add(M.carbon, rbox(0.176, 0.004, 0.0098, 0.0018, 2), at(0, z, 0.0012), [-pitch(z), 0, 0]); } P.add(M.alu, rbox(0.176, 0.006, 0.009, 0.002), at(0, -0.392, 0.002), [-pitch(-0.39), 0, 0]);
  // gear selector plinth and lever
  P.push(mat4(at(0.004, -0.255), [-pitch(-0.255), 0, 0])); P.add(M.piano, extrude(roundRect(0.080, 0.128, 0.022), 0.008, 0.0025, 4).rotateX(-Math.PI / 2), [0, 0.002, 0]);
  const sec = (w: number, d: number, y: number, z: number, n = 0.62) => circle(1, 30).map(q => V(Math.sign(q.x) * Math.abs(q.x) ** n * w, y, z + Math.sign(q.y) * Math.abs(q.y) ** n * d));
  P.add(M.satin, loft(refine([sec(0.024, 0.030, 0.004, 0.006), sec(0.019, 0.024, 0.022, 0.004), sec(0.0175, 0.023, 0.042, 0.001)], 5), { closedV: true }));
  P.add(M.leatherWheel, loft(refine([sec(0.0185, 0.025, 0.041, 0.001), sec(0.0245, 0.034, 0.054, -0.002), sec(0.0275, 0.040, 0.074, -0.005), sec(0.0270, 0.041, 0.090, -0.008), sec(0.0215, 0.035, 0.0995, -0.010), sec(0.010, 0.020, 0.1025, -0.011)], 6), { closedV: true, capEnd: true }));
  P.add(M.alu, loft([sec(0.0280, 0.0405, 0.076, -0.005), sec(0.0286, 0.0412, 0.079, -0.0055), sec(0.0280, 0.0415, 0.082, -0.006)], { closedV: true })); stitch(P, [M.mBlue, M.mNavy, M.mRed], sec(0.0277, 0.0402, 0.071, -0.0045), true, 0.0055);
  P.add(M.piano, extrude(roundRect(0.026, 0.038, 0.008), 0.004, 0.0012, 3).rotateX(-Math.PI / 2 + 0.06), [0, 0.1025, -0.013]); P.add(L.material, L.plane(0.022, 0.010, (c, w, h) => drawM(c, w, h * 0.8)), [0, 0.1052, -0.021], [-Math.PI / 2 + 0.06, 0, 0]); P.add(L.material, L.text('R N D/S', 0.0052, { ratio: 4 }), [0, 0.1049, -0.006], [-Math.PI / 2 + 0.06, 0, 0]);
  P.add(M.satin, rbox(0.024, 0.008, 0.013, 0.003), [0, 0.0085, 0.050]); P.add(L.material, L.text('P', 0.008, { ratio: 1, weight: 700 }), [0, 0.0128, 0.050], [-Math.PI / 2, 0, 0]); P.pop();
  // red start button
  P.push(mat4(at(-0.068, -0.325), [-pitch(-0.325), 0, 0])); P.add(M.darkChrome, new THREE.CylinderGeometry(0.0178, 0.0185, 0.007, 48), [0, 0.0025, 0]); P.add(M.redBtn, new THREE.CylinderGeometry(0.0152, 0.0158, 0.010, 48), [0, 0.0035, 0]); P.add(L.material, L.plane(0.024, 0.017, (c, _w, h) => { c.font = `700 ${h * 0.27}px "Segoe UI",Arial`; c.fillText('START', 0, -h * 0.29); c.fillText('STOP', 0, 0); c.fillText('ENGINE', 0, h * 0.29); }), [0, 0.0088, 0], [-Math.PI / 2, 0, 0]); P.pop();
  // drive logic keys
  const key = (x: number, z: number, t: string, w = 0.030, d = 0.0145) => { P.push(mat4(at(x, z, 0.002), [-pitch(z), 0, 0])); P.add(M.black, rbox(w + 0.0016, 0.0024, d + 0.0016, 0.001)); P.add(M.satin, rbox(w, 0.008, d, 0.0024)); P.add(L.material, L.text(t, 0.0064, { ratio: Math.max(1.4, t.length * 0.70) }), [0, 0.0045, 0], [-Math.PI / 2, 0, 0]); P.pop(); };
  ['ENGINE', 'CHASSIS', 'STEER', 'xDRIVE', 'M MODE'].forEach((t, i) => key(-0.071, -0.284 + i * 0.0178, t, 0.040, 0.0158)); ['SETUP', 'SOUND', 'DSC', 'P◬', 'A/STOP'].forEach((t, i) => key(0.075, -0.302 + i * 0.0178, t, 0.036, 0.0158));
  // iDrive controller
  P.push(mat4(at(0.004, -0.090), [-pitch(-0.09), 0, 0])); P.add(M.piano, new THREE.CylinderGeometry(0.041, 0.043, 0.005, 64), [0, 0.001, 0]); P.add(M.alu, new THREE.TorusGeometry(0.0415, 0.0012, 8, 64).rotateX(Math.PI / 2), [0, 0.003, 0]);
  P.add(M.satin, new THREE.LatheGeometry([[0.021, 0.002], [0.0225, 0.007], [0.0245, 0.013], [0.0250, 0.021], [0.0238, 0.0235], [0.021, 0.0243]].map(q => new THREE.Vector2(...q)), 60)); P.add(M.piano, new THREE.CircleGeometry(0.0212, 48).rotateX(-Math.PI / 2), [0, 0.0243, 0]); P.add(M.chrome, new THREE.TorusGeometry(0.0243, 0.0009, 8, 60).rotateX(Math.PI / 2), [0, 0.0222, 0]);
  for (let i = 0; i < 72; i++) { const a = (i / 72) * Math.PI * 2; P.add(M.darkChrome, rbox(0.0007, 0.0085, 0.0010, 0.0002, 1), [Math.cos(a) * 0.0249, 0.0165, Math.sin(a) * 0.0249], [0, -a, 0]); }
  P.pop(); ['MENU', 'MAP', 'NAV', 'MEDIA', 'COM', 'BACK'].forEach((t, i) => { const s = i % 2 ? 1 : -1, z = -0.125 + Math.floor(i / 2) * 0.030; key(0.004 + s * 0.0655, z, t, 0.034, 0.0215); });
  // electric parking brake
  P.push(mat4(at(-0.074, -0.022, 0.003), [-pitch(-0.022), 0, 0])); P.add(M.alu, rbox(0.022, 0.009, 0.034, 0.004)); P.add(L.material, L.text('(P)', 0.0085, { col: '#ff5038', ratio: 2 }), [0, 0.005, 0], [-Math.PI / 2, 0, 0]); P.pop();
  // split armrest
  for (const s of [-1, 1]) {
    const arm = refine([[0.040, 0.8, 0], [0.047, 0.96, 0.012], [0.075, 1, 0.017], [0.25, 1, 0.022], [0.40, 0.99, 0.018], [0.425, 0.95, 0.006]].map(([z, k, y]) => fillet([[0.0015, 0.625, 0.004], [0.0015, 0.655 + y, 0.012], [0.068 * k, 0.6575 + y, 0.02], [0.128 * k, 0.647 + y, 0.022], [0.126 * k, 0.612, 0.012], [0.06, 0.605, 0.002]], 5, true).map(p => V(p.x * s, p.y, z))), 4);
    P.add(M.tan, orient(loft(arm, { closedV: true, capStart: true, capEnd: true }))); for (const d of [0, 0.006]) stitch(P, M.thread, Array.from({ length: 14 }, (_, i) => V(s * (0.022 + d), 0.6785 - Math.pow((i / 13 - 0.55) * 1.8, 4) * 0.004, lerp(0.066, 0.40, i / 13))));
  }
}

// ------------------------------------------------------------------ doors
export function buildDoor(P: Parts, M: CabinMaterials, L: Labels, s: number) {
  P.push(new THREE.Matrix4().makeScale(s, 1, 1)); // authored for the right-hand side, mirrored for the left
  const zs = Array.from({ length: 42 }, (_, i) => lerp(-1.02, 0.62, i / 41));
  const arm = keys([[-1.02, 0], [-0.62, 0], [-0.46, 0.75], [-0.30, 1], [0.22, 1], [0.42, 0.55], [0.62, 0.3]]), base = keys([[-1.02, 0.742], [-0.7, 0.768], [-0.3, 0.782], [0.62, 0.776]]);
  const sill = (z: number) => 0.962 - 0.012 * smooth(-0.4, -1.0, z) + 0.012 * smooth(0, 0.6, z);
  const prof = (z: number) => { const b = base(z), a = arm(z) * 0.078; return fillet([[b + 0.055, sill(z) - 0.004], [b + 0.006, sill(z), 0.012], [b - 0.004, sill(z) - 0.030, 0.02], [b + 0.010, 0.868, 0.02], [b + 0.012, 0.800, 0.02], [b - a, 0.742, 0.022], [b - a * 0.98, 0.690, 0.03], [b + 0.004, 0.628, 0.04], [b + 0.010, 0.44, 0.04], [b + 0.02, 0.30]], 5); };
  const slice = (a: number, b: number) => zs.map(z => prof(z).slice(a, b).map(p => V(p.x, p.y, z)));
  // the profile is split so each zone gets its own material: 1 point + 6 per fillet
  P.add(M.leather, loft(slice(0, 20))); P.add(M.tan, loft(slice(19, 44))); P.add(M.leather, loft(slice(43, 50)));
  for (const d of [0, 0.006]) stitch(P, M.thread, zs.slice(4).map(z => V(base(z) - 0.0045 + d * 0.15, sill(z) - 0.028 - d, z)));
  for (const d of [0, 0.007]) stitch(P, M.thread, zs.slice(13, 34).map(z => V(base(z) - arm(z) * 0.0765 + 0.004 - d * 0.1, 0.7405 - d, z)));
  P.add(M.leather, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(zs.slice(3, 40).map(z => V(base(z) + 0.0055, 0.6285, z))), 60, 0.0026, 8));
  // carbon spear, alloy edge and light guide
  const sp = zs.filter(z => z > -0.86 && z < 0.5), spear = (y0: number, y1: number, o: number, m: THREE.Material) => P.add(m, loft(sp.map(z => { const w = smooth(-0.86, -0.7, z); return fillet([[base(z) + 0.012 - o * 0.2, lerp(0.838, y0, w)], [base(z) + 0.007 - o, lerp(0.838, (y0 * 3 + y1) / 4, w), 0.006], [base(z) + 0.007 - o, lerp(0.838, (y0 + y1 * 3) / 4, w), 0.006], [base(z) + 0.012 - o * 0.2, lerp(0.838, y1, w)]], 3).map(p => V(p.x, p.y, z)); })));
  spear(0.865, 0.812, 0.002, M.carbon); spear(0.8695, 0.8655, 0.0035, M.alu); spear(0.812, 0.8085, 0.0030, M.alu); P.add(M.ambient, loft(sp.map(z => { const x = base(z) + 0.0062, w = smooth(-0.86, -0.74, z) * 0.0016; return [V(x + 0.004, 0.8718 + w * 1.8, z), V(x - 0.0024, 0.8712 + w, z), V(x - 0.0030, 0.8712 - w * 0.6, z)]; })));
  // seat memory and lock keys
  P.push(mat4([base(-0.235) + 0.0036, 0.8395, -0.235], [0, -Math.PI / 2, 0])); P.add(M.piano, extrude(roundRect(0.108, 0.024, 0.005), 0.005, 0.0014, 3)); ['SET', '1', '2', 'LOCK'].forEach((t, i) => { const x = [-0.037, -0.012, 0.010, 0.037][i], w = [0.026, 0.019, 0.019, 0.029][i]; P.add(M.satin, rbox(w, 0.017, 0.005, 0.0018), [x, 0, 0.0022]); P.add(L.material, L.text(t, 0.0066, { ratio: t.length > 1 ? t.length * 0.75 : 1 }), [x * (s < 0 ? 1 : 1), 0, 0.0050], [0, 0, 0], [s, 1, 1]); }); P.pop();
  // handle
  P.push(mat4([base(-0.42) - 0.004, 0.842, -0.42], [0, -Math.PI / 2, 0])); P.add(M.satin, extrude(roundRect(0.150, 0.040, 0.018), 0.008, 0.002, 3)); P.add(M.alu, sweep(new THREE.CatmullRomCurve3([V(-0.062, 0, 0.002), V(-0.050, 0, 0.012), V(0, 0, 0.017), V(0.045, 0, 0.015), V(0.066, 0, 0.004)]), 26, () => circle(1, 14, 0.0105, 0.0035), V(0, 0, 1))); P.pop();
  // pull grip
  P.add(M.leather, sweep(new THREE.CatmullRomCurve3([[0.030, 0.748, -0.275], [0.056, 0.790, -0.245], [0.066, 0.806, -0.18], [0.067, 0.808, -0.08], [0.064, 0.803, 0.03], [0.050, 0.782, 0.10], [0.028, 0.746, 0.13]].map(p => V(base(-0.2) - p[0], p[1], p[2]))), 54, t => circle(1, 18, 0.0085 + 0.0035 * Math.sin(t * Math.PI), 0.0135 + 0.003 * Math.sin(t * Math.PI)), V(0, 1, 0))); stitch(P, M.thread, Array.from({ length: 16 }, (_, i) => V(base(-0.2) - 0.0665 + 0.0118, 0.8085 - Math.pow((i / 15 - 0.5) * 2, 2) * 0.006, lerp(-0.21, 0.03, i / 15)))); P.add(M.alu, tube([[base(-0.2) - 0.0735, 0.806, -0.19], [base(-0.2) - 0.0775, 0.8095, -0.09], [base(-0.2) - 0.0735, 0.806, 0.01]], 0.003, 24, 8));
  // window switches
  P.push(mat4([base(-0.36) - 0.036, 0.7515, -0.365], [-0.02, 0, 0])); P.add(M.piano, extrude(roundRect(0.054, 0.118, 0.012), 0.010, 0.0025, 3).rotateX(-Math.PI / 2)); const nsw = s < 0 ? 4 : 1; for (let i = 0; i < nsw; i++) { P.add(M.satin, rbox(0.019, 0.010, 0.026, 0.004), [i % 2 ? 0.0125 : -0.0125, 0.008, -0.022 + Math.floor(i / 2) * 0.032], [0.12, 0, 0]); P.add(M.alu, rbox(0.017, 0.0015, 0.002, 0.0006), [i % 2 ? 0.0125 : -0.0125, 0.0142, -0.033 + Math.floor(i / 2) * 0.032]); } P.add(M.darkChrome, new THREE.CylinderGeometry(0.0085, 0.009, 0.010, 30), [0, 0.008, 0.040]); P.pop();
  // speaker with drilled alloy cover
  P.push(mat4([base(-0.62) - 0.004, 0.490, -0.63], [0, -Math.PI / 2 - 0.03, 0])); P.add(M.alu, new THREE.TorusGeometry(0.083, 0.0035, 10, 64)); P.add(M.alu, new THREE.CircleGeometry(0.082, 60), [0, 0, 0.001]); for (let r = 1; r < 14; r++) { const n = Math.round(r * 6); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + r * 0.3; P.add(M.black, new THREE.CircleGeometry(0.0019, 7), [Math.cos(a) * r * 0.0058, Math.sin(a) * r * 0.0058, 0.0018]); } } P.pop();
  // tweeter in the mirror triangle
  P.push(mat4([0.758, 1.005, -0.735], [0.27, -Math.PI / 2 - 0.03, 0])); P.add(M.leather, extrude(shapeOf([[-0.205, -0.054, 0.006], [0.070, -0.054, 0.008], [0.062, 0.128, 0.012], [0.044, 0.134, 0.010]]), 0.014, 0.004, 3)); P.add(M.alu, new THREE.TorusGeometry(0.021, 0.0014, 8, 40), [0.026, -0.006, 0.0075]); for (let r = 0; r < 5; r++) for (let i = 0; i < Math.max(1, r * 6); i++) { const a = (i / Math.max(1, r * 6)) * Math.PI * 2; P.add(M.black, new THREE.CircleGeometry(0.0015, 7), [0.026 + Math.cos(a) * r * 0.0044, -0.006 + Math.sin(a) * r * 0.0044, 0.0078]); } P.pop();
  // pocket
  P.add(M.plastic, loft([-0.55, -0.4, 0, 0.35, 0.5].map((z, i) => fillet([[base(z) + 0.004, 0.50], [base(z) - (i % 4 ? 0.052 : 0.012), 0.492, 0.010], [base(z) - (i % 4 ? 0.046 : 0.010), 0.34, 0.03], [base(z) + 0.01, 0.31]], 4).map(p => V(p.x, p.y, z)))));
  // window seal
  P.add(M.rubber, loft(zs.map(z => circle(1, 8, 0.006, 0.0045).map(q => V(base(z) + 0.022 + q.x, sill(z) + 0.004 + q.y, z))), { closedV: true }));
  P.pop(); void L;
}

// ------------------------------------------------------------------ pillars, roof, overhead console
export const GLASS = {
  low: (u: number) => { const x = lerp(-0.765, 0.765, u); return V(x, 0.945, -1.185 + 0.135 * (x / 0.765) ** 2); },
  high: (u: number) => { const x = lerp(-0.600, 0.600, u); return V(x, 1.392 - 0.022 * (x / 0.6) ** 2, -0.365 + 0.055 * (x / 0.6) ** 2); },
  at(u: number, v: number) { const a = GLASS.low(u), b = GLASS.high(u), p = a.lerp(b, v), k = Math.sin(v * Math.PI) * 0.030; p.y += k * 0.86; p.z -= k * 0.5; return p; },
};
export function buildUpper(P: Parts, M: CabinMaterials, L: Labels) {
  for (const s of [-1, 1]) {
    const c = new THREE.CatmullRomCurve3([V(s * 0.772, 0.93, -1.06), V(s * 0.742, 1.045, -0.875), V(s * 0.690, 1.195, -0.60), V(s * 0.632, 1.325, -0.36), V(s * 0.610, 1.372, -0.23), V(s * 0.606, 1.386, 0.05), V(s * 0.610, 1.380, 0.40), V(s * 0.63, 1.36, 0.95)]);
    P.add(M.suede, sweep(c, 70, t => fillet([[-0.026 - 0.012 * Math.max(0, 0.3 - t), -0.012, 0.012], [-0.020, 0.018, 0.014], [0.024, 0.016, 0.012], [0.028, -0.016, 0.014], [0, -0.026, 0.02]], 5, true), V(s * 0.8, 0.55, 0.1), {}));
    P.add(M.rubber, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(c.points.map(p => p.clone().add(V(s * 0.026, -0.018, 0.004)))), 60, 0.007, 8));
    // B pillar and belt
    P.add(M.suede, loft([[0.40, 0.80, 0.085], [0.95, 0.775, 0.075], [1.2, 0.70, 0.06], [1.39, 0.615, 0.06]].map(([y, x, w]) => fillet([[x + 0.03, 0.50 - w, 0.01], [x - 0.012, 0.50 - w * 0.7, 0.02], [x - 0.012, 0.50 + w * 0.7, 0.02], [x + 0.03, 0.50 + w, 0.01]], 4).map(p => V(s * p.x, y, p.y)))));
    P.add(M.belt, loft([[1.17, 0.685, 0.455], [0.9, 0.735, 0.44], [0.55, 0.752, 0.43]].map(([y, x, z]) => [V(s * x, y, z - 0.024), V(s * x, y, z + 0.024)]))); P.add(M.plastic, rbox(0.022, 0.10, 0.075, 0.008), [s * 0.688, 1.18, 0.462], [0, 0, s * 0.3]);
    // grab handle
    P.add(M.suede, tube([[s * 0.585, 1.352, -0.10], [s * 0.565, 1.325, -0.08], [s * 0.562, 1.320, 0.02], [s * 0.565, 1.325, 0.12], [s * 0.585, 1.352, 0.14]], 0.0095, 30, 12));
    // sun visor
    P.push(mat4([s * 0.33, 1.364, -0.235], [0.13, s * -0.05, s * -0.03])); P.add(M.suede, rbox(0.36, 0.016, 0.135, 0.008, 4)); P.add(M.suede, rbox(0.12, 0.003, 0.07, 0.0014), [0, -0.0085, 0]); P.pop();
  }
  P.add(M.suede, surf(24, 28, (u, v) => { const x = lerp(-0.605, 0.605, u), z = lerp(-0.375, 1.25, v), k = (x / 0.605) ** 2; return V(x, 1.400 - 0.030 * k * k - 0.02 * smooth(0.5, 1.25, z) + 0.006 * Math.sin(v * 3.1), z + 0.055 * k * (1 - v)); }));
  P.add(M.suede, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => GLASS.high(i / 12).add(V(0, 0.004, 0.004)))), 40, 0.017, 10)); // header rail
  // overhead console
  P.push(mat4([0, 1.383, -0.215], [0.10, 0, 0])); P.add(M.suede, rbox(0.165, 0.030, 0.200, 0.014, 4)); P.add(M.piano, extrude(roundRect(0.128, 0.150, 0.014), 0.006, 0.002, 3).rotateX(Math.PI / 2), [0, -0.0155, 0.004]); for (const s of [-1, 1]) { P.add(M.chrome, new THREE.TorusGeometry(0.013, 0.0012, 8, 30).rotateX(Math.PI / 2), [s * 0.036, -0.019, -0.040]); P.add(M.satin, new THREE.CylinderGeometry(0.012, 0.012, 0.003, 26), [s * 0.036, -0.019, -0.040]); P.add(M.satin, rbox(0.030, 0.006, 0.018, 0.002), [s * 0.036, -0.019, 0]); } P.add(M.redBtn, rbox(0.032, 0.006, 0.020, 0.003), [0, -0.019, 0.046]); P.add(L.material, L.text('SOS', 0.008, { ratio: 2.2 }), [0, -0.0224, 0.046], [Math.PI / 2, 0, 0]); P.pop();
  // rear bulkhead closes the light path behind the seats
  P.add(M.suede, surf(8, 4, (u, v) => V(lerp(-0.84, 0.84, u), lerp(0.98, 0.20, v), 1.30 - v * 0.1))); P.add(M.suede, surf(8, 3, (u, v) => V(lerp(-0.84, 0.84, u), 0.98, lerp(1.30, 1.62, v))));
}

// ------------------------------------------------------------------ seats
export function buildSeat(P: Parts, M: CabinMaterials, L: Labels, cx: number) {
  P.push(new THREE.Matrix4().makeTranslation(cx, 0, 0));
  const back = (y: number) => 0.335 + (y - 0.52) * 0.42, W = keys([[0.50, 0.235], [0.70, 0.262], [0.90, 0.268], [1.02, 0.225], [1.10, 0.150], [1.20, 0.142], [1.27, 0.115]]), bol = keys([[0.50, 0.055], [0.72, 0.092], [0.92, 0.074], [1.04, 0.022], [1.27, 0.012]]);
  const face = (q: number, y: number) => { const a = Math.abs(q), b = bol(y), e = smooth(0.54, 0.80, a) * (1 - smooth(0.86, 1.02, a) * 0.75), pl = y < 0.98 ? 0.0078 * Math.pow(Math.abs(Math.sin((y - 0.5) * Math.PI / 0.060)), 0.42) * (1 - smooth(0.44, 0.53, a)) : 0; return back(y) - b * e - pl - 0.012 * (1 - a * a); };
  const ys = Array.from({ length: 156 }, (_, i) => lerp(0.50, 1.275, i / 155)), zone = (a: number, b: number, m: THREE.Material, y0 = 0, y1 = 9) => P.add(m, loft(ys.filter(y => y >= y0 && y <= y1).map(y => Array.from({ length: 13 }, (_, j) => { const q = lerp(a, b, j / 12); return V(q * W(y), y, face(q, y)); }))));
  zone(-0.54, 0.54, M.tanPerf, 0, 0.985); zone(-0.54, 0.54, M.tan, 0.975); zone(-1.02, -0.535, M.tan); zone(0.535, 1.02, M.tan);
  P.add(M.leather, loft(ys.map(y => Array.from({ length: 17 }, (_, j) => { const a = (j / 16) * Math.PI; return V(Math.cos(a) * W(y) * 1.02, y, face(1.02, y) + Math.sin(a) * (0.085 - 0.03 * smooth(1.0, 1.27, y))); })), { capStart: true, capEnd: true }));
  for (const s of [-1, 1]) { P.add(M.leather, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ys.filter((_, i) => i % 8 === 0 && ys[i] < 0.99).map(y => V(s * 0.535 * W(y), y, face(0.535, y) - 0.0006))), 60, 0.0027, 8)); for (const d of [0.030, 0.048, 0.33]) stitch(P, M.thread, ys.filter((_, i) => i % 8 === 0 && ys[i] < 0.99).map(y => V(s * (0.535 + d) * W(y), y, face(0.535 + d, y) - 0.0010))); }
  P.add(M.leather, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 11 }, (_, i) => { const q = lerp(-0.535, 0.535, i / 10); return V(q * W(0.983), 0.983, face(q, 0.983) - 0.0006); })), 30, 0.0027, 8)); stitch(P, M.thread, Array.from({ length: 11 }, (_, i) => { const q = lerp(-0.52, 0.52, i / 10); return V(q * W(0.996), 0.996, face(q, 0.996) - 0.001); }));
  P.add(L.material, L.plane(0.074, 0.026, (c, w, h) => { c.translate(-w * 0.12, 0); drawM(c, w, h * 0.8, '5'); }), [0, 1.125, back(1.125) - 0.0165], [-0.40, Math.PI, 0]);
  // cushion
  const top = (q: number, z: number) => { const a = Math.abs(q); return 0.535 + 0.030 * smooth(0.2, -0.26, z) + 0.055 * smooth(0.55, 0.82, a) * (1 - smooth(0.88, 1.02, a) * 0.8) + 0.0078 * Math.pow(Math.abs(Math.sin(z * Math.PI / 0.060)), 0.42) * (1 - smooth(0.44, 0.53, a)) - 0.04 * smooth(-0.21, -0.29, z); }, zz = Array.from({ length: 140 }, (_, i) => lerp(-0.29, 0.40, i / 139)), cu = (a: number, b: number, m: THREE.Material) => P.add(m, loft(zz.map(z => Array.from({ length: 13 }, (_, j) => { const q = lerp(a, b, j / 12); return V(q * 0.262, top(q, z), z); }))));
  cu(-0.54, 0.54, M.tanPerf); cu(-1.02, -0.535, M.tan); cu(0.535, 1.02, M.tan); for (const s of [-1, 1]) { P.add(M.leather, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(zz.filter((_, i) => i % 8 === 0).map(z => V(s * 0.535 * 0.262, top(0.535, z) + 0.0006, z))), 60, 0.0027, 8)); for (const d of [0.030, 0.048, 0.33]) stitch(P, M.thread, zz.filter((_, i) => i % 8 === 0).map(z => V(s * (0.535 + d) * 0.262, top(0.535 + d, z) + 0.0008, z))); P.add(M.tan, loft(zz.map(z => fillet([[0.267, top(1.02, z)], [0.278, 0.47, 0.03], [0.262, 0.36, 0.02], [0.23, 0.34]], 4).map(p => V(s * p.x, p.y, z))))); P.add(M.plastic, rbox(0.024, 0.09, 0.44, 0.010), [s * 0.284, 0.385, 0.06]); }
  P.add(M.tan, loft(Array.from({ length: 15 }, (_, j) => { const q = lerp(-1.02, 1.02, j / 14); return fillet([[top(q, -0.29), -0.29], [0.47, -0.305, 0.03], [0.37, -0.27, 0.02]], 4).map(p => V(q * 0.262, p.x, p.y)); }))); P.add(M.alu, rbox(0.014, 0.055, 0.02, 0.004), [cx > 0 ? -0.262 : 0.262, 0.56, 0.32]); P.add(M.redBtn, rbox(0.011, 0.008, 0.014, 0.002), [cx > 0 ? -0.262 : 0.262, 0.589, 0.32]);
  P.pop();
}

// ------------------------------------------------------------------ footwell and pedals
export function buildFloor(P: Parts, M: CabinMaterials, L: Labels) {
  // sills, rear doors and quarter pillars close the shell
  for (const s of [-1, 1]) {
    P.add(M.plastic, surf(12, 4, (u, v) => V(s * lerp(0.836, 0.822, v), lerp(0.20, 0.64, v), lerp(-1.22, 1.36, u)))); P.add(M.leather, surf(10, 10, (u, v) => { const z = lerp(0.56, 1.36, u), y = lerp(0.958, 0.60, v); return V(s * (0.782 + 0.02 * Math.cos(v * 3.1) + 0.03 * smooth(0.7, 1, v)), y, z); })); P.add(M.plastic, surf(4, 8, (u, v) => V(s * 0.826, lerp(0.60, 0.955, v), lerp(-1.22, -0.98, u))));
    stitch(P, M.thread, Array.from({ length: 10 }, (_, i) => V(s * 0.7995, 0.930, lerp(0.60, 1.25, i / 9)))); P.add(M.rubber, tube([[s * 0.812, 0.962, 0.55], [s * 0.812, 0.964, 1.36]], 0.007, 8, 8));
    P.add(M.suede, surf(8, 10, (u, v) => { const y = lerp(0.94, 1.392, v); return V(s * lerp(0.815, 0.612, v), y, lerp(lerp(0.98, 0.72, v), 1.42, u)); }));
  }
  P.add(M.carpet, surf(14, 20, (u, v) => { const z = lerp(-1.18, 1.34, v); return V(lerp(-0.84, 0.84, u), 0.235 + 0.28 * smooth(-0.86, -1.18, z), z); })); P.add(M.black, surf(4, 3, (u, v) => V(lerp(-0.84, 0.84, u), lerp(0.40, 0.95, v), -1.12)));
  for (const s of [-1, 1]) { P.push(mat4([s * 0.40, 0.245, -0.56])); P.add(M.carpet, extrude(roundRect(0.44, 0.62, 0.05), 0.014, 0.004).rotateX(-Math.PI / 2)); const e = roundRect(0.445, 0.625, 0.052); e.holes.push(roundRect(0.425, 0.605, 0.044)); P.add(M.leather, extrude(e, 0.017, 0.003).rotateX(-Math.PI / 2)); P.add(L.material, L.plane(0.090, 0.034, (c, w, h) => { c.translate(-w * 0.1, 0); drawM(c, w, h * 0.8, '5'); }, 3000), [s * -0.11, 0.0090, 0.20], [-Math.PI / 2, 0, 0]); P.pop(); }
  P.push(mat4([-0.60, 0.36, -0.92], [-0.95, 0, 0])); P.add(M.alu, extrude(roundRect(0.075, 0.23, 0.014), 0.006, 0.002)); for (let i = 0; i < 7; i++) P.add(M.rubber, rbox(0.056, 0.008, 0.006, 0.002), [0, -0.085 + i * 0.028, 0.004]); P.pop(); void dashZ;
}
export function buildPedals(M: CabinMaterials) {
  const mk = (w: number, h: number, bars: number) => { const P = new Parts(); P.add(M.alu, extrude(roundRect(w, h, 0.012), 0.006, 0.002, 3)); for (let i = 0; i < bars; i++) P.add(M.rubber, rbox(w * 0.74, 0.0075, 0.006, 0.002), [0, (i - (bars - 1) / 2) * (h / (bars + 0.6)), 0.0045]); return P; };
  const gasP = mk(0.052, 0.175, 6), gas = new THREE.Group(), g1 = gasP.build('gas'); g1.position.y = 0.0875; gas.add(g1); gas.position.set(-0.225, 0.262, -0.835); gas.rotation.x = -0.72;
  const brP = mk(0.092, 0.062, 3); brP.add(M.satin, tube([[0, 0, -0.006], [0.004, 0.10, -0.045], [0.004, 0.24, -0.05]], 0.009, 20, 8)); const brake = new THREE.Group(), b1 = brP.build('brake'); b1.position.y = -0.235; brake.add(b1); brake.position.set(-0.335, 0.622, -0.90); brake.rotation.x = -0.30;
  return { gas, brake };
}

// ------------------------------------------------------------------ outside parts visible from the seat
export function buildExterior(P: Parts, M: CabinMaterials) {
  const drop = keys([[-1.16, 0.922], [-1.40, 0.915], [-1.75, 0.882], [-2.05, 0.832], [-2.28, 0.765], [-2.42, 0.690]]), hw = keys([[-1.16, 0.79], [-1.8, 0.80], [-2.2, 0.72], [-2.42, 0.58]]);
  P.add(M.paint, surf(64, 40, (u, v) => { const z = lerp(-1.165, -2.42, v), q = u * 2 - 1, x = q * hw(z), a = Math.abs(x), r = lerp(0.40, 0.23, v), r2 = lerp(0.15, 0.10, v); let y = drop(z) - 0.062 * Math.pow(Math.abs(q), 2.6); y += 0.017 * (smooth(r + 0.035, r - 0.030, a) - 0.45 * smooth(r2 + 0.03, r2 - 0.04, a)); return V(x, y, z + 0.10 * q * q * v); }));
  for (const s of [-1, 1]) P.add(M.paint, surf(20, 10, (u, v) => { const z = lerp(-1.0, -2.25, u); return V(s * (lerp(0.80, 0.90, Math.sin(v * 1.57)) - 0.05 * u * u), lerp(0.895, 0.62, v * v) - 0.13 * u * u, z); }));
  P.add(M.plastic, surf(30, 4, (u, v) => { const g = GLASS.low(u); return V(g.x * 1.01, 0.930 - v * 0.012, g.z + 0.01 - v * 0.06); })); // cowl
  // roof skin and flanks cast shadows into the cabin
  P.add(M.paint, surf(12, 12, (u, v) => { const x = lerp(-0.64, 0.64, u); return V(x, 1.445 - 0.03 * (x / 0.64) ** 2, lerp(-0.36, 1.3, v)); }));
  for (const s of [-1, 1]) {
    P.add(M.paint, surf(20, 6, (u, v) => V(s * lerp(0.86, 0.93, Math.sin(v * 1.6)), lerp(0.945, 0.32, v), lerp(-1.05, 1.3, u)))); P.add(M.rubber, rbox(0.02, 0.018, 1.7, 0.006), [s * 0.852, 0.948, -0.2]);
    // mirror housing: foot, shell and carbon cap
    P.add(M.satin, loft(refine([[0.845, 0.955, -0.690, 0.030, 0.012], [0.900, 0.962, -0.685, 0.022, 0.010], [0.960, 0.985, -0.670, 0.030, 0.016]].map(([x, y, z, d, h]) => circle(1, 14).map(q => V(s * x, y + q.y * h, z + q.x * d))), 4), { closedV: true }));
    const shell = refine([[0.905, 0.42, 0.7], [0.915, 0.80, 0.95], [0.960, 1, 1.05], [1.040, 1, 1], [1.105, 0.86, 0.82], [1.135, 0.45, 0.5]].map(([x, h, d]) => Array.from({ length: 20 }, (_, j) => { const a = Math.PI / 2 + (j / 19) * Math.PI; return V(s * x, 1.030 + Math.sin(a) * 0.082 * h, -0.660 + Math.min(0, Math.cos(a)) * 0.095 * d); })), 5);
    P.add(M.carbon, loft(shell)); const m = shapeOf([[-0.112, 0.055, 0.03], [0.086, 0.074, 0.03], [0.116, 0.02, 0.05], [0.090, -0.066, 0.03], [-0.108, -0.056, 0.03]]); m.holes.push(shapeOf([[-0.100, 0.046, 0.026], [0.080, 0.063, 0.026], [0.105, 0.016, 0.045], [0.082, -0.056, 0.026], [-0.098, -0.047, 0.026]])); P.push(mat4([1.020 * s, 1.030, -0.658], [0, 0, 0], [s, 1, 1])); P.add(M.satin, extrude(m, 0.016, 0.003)); P.pop();
  }
}
export const MIRROR_SHAPE = () => shapeOf([[-0.101, 0.047, 0.026], [0.081, 0.064, 0.026], [0.106, 0.016, 0.045], [0.083, -0.057, 0.026], [-0.099, -0.048, 0.026]], 10);
