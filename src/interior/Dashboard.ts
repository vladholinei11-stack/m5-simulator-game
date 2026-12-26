import * as THREE from 'three';
import { extrude, fillet, keys, lerp, loft, mat4, Parts, rbox, roundRect, shapeOf, smooth, surf, V } from '../util/geo';
import { CabinMaterials, drawM, Labels } from './materials';
import { stitch } from './SteeringWheel';

/** z of the dash front edge. It wraps towards the occupants at the doors. */
export const dashZ = keys([[-0.78, -0.47], [-0.70, -0.535], [-0.60, -0.575], [-0.40, -0.60], [0, -0.605], [0.4, -0.60], [0.60, -0.575], [0.70, -0.535], [0.78, -0.47]]);
const crest = keys([[-0.78, 0.958], [-0.6, 0.974], [0, 0.982], [0.6, 0.974], [0.78, 0.958]]);
const xs = (a: number, b: number, n: number, extra: number[] = []) => [...Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n), ...extra.filter(e => e > a && e < b)].sort((p, q) => p - q);
/** 1 inside the instrument recess */
const cave = (x: number) => smooth(-0.594, -0.566, x) * (1 - smooth(-0.176, -0.148, x));

function vent(P: Parts, M: CabinMaterials, w: number, h: number, m: THREE.Matrix4) {
  P.push(m);
  const o = roundRect(w, h, 0.008), hole = roundRect(w - 0.007, h - 0.007, 0.006); o.holes.push(hole); P.add(M.alu, extrude(o, 0.010, 0.0014, 3));
  P.add(M.black, rbox(w - 0.004, h - 0.004, 0.004, 0.001), [0, 0, -0.045]); for (const s of [-1, 1]) { P.add(M.satin, rbox(0.003, h - 0.006, 0.045, 0.001), [s * (w / 2 - 0.0045), 0, -0.022]); P.add(M.satin, rbox(w - 0.006, 0.003, 0.045, 0.001), [0, s * (h / 2 - 0.0045), -0.022]); }
  const n = Math.max(3, Math.round(h / 0.0125)); for (let i = 0; i < n; i++) P.add(M.satin, rbox(w - 0.010, 0.0022, 0.019, 0.001), [0, (i - (n - 1) / 2) * ((h - 0.010) / n), -0.0065], [0.16, 0, 0]);
  const k = Math.round(w / 0.017); for (let i = 0; i < k; i++) P.add(M.satin, rbox(0.0016, h - 0.009, 0.016, 0.0007), [(i - (k - 1) / 2) * ((w - 0.012) / k), 0, -0.027], [0, 0.18, 0]);
  P.add(M.darkChrome, rbox(0.020, 0.0062, 0.020, 0.002), [w * 0.2, 0, -0.002]); P.pop();
}

/** Dash pad, instrument hood, trim strips, centre stack and vents. Screens are separate because they animate. */
export function buildDashboard(P: Parts, M: CabinMaterials, L: Labels) {
  // ---- upper pad in black leather
  const row = (x: number) => {
    const c = cave(x), z = lerp(dashZ(x), -0.716, c), y = crest(x), ws = -1.15 + 0.11 * (x / 0.76) ** 2;
    return fillet([[ws, 0.948], [Math.min(z - 0.24, -0.86), y + 0.006, 0.12], [z - 0.052, y - 0.002, 0.045], [z, y - 0.040, 0.022], [z - 0.002, lerp(0.905, 0.90, c), 0.004], [z - 0.02, 0.899]], 7).map(p => V(x, p.y, p.x));
  };
  P.add(M.leather, loft(xs(-0.775, 0.775, 56, [-0.59, -0.584, -0.577, -0.57, -0.172, -0.165, -0.158, -0.152]).map(row)));
  // twin decorative seams across the pad
  for (const [a, b] of [[-0.77, -0.605], [-0.135, 0.77]]) for (const dz of [0.040, 0.047]) stitch(P, M.thread, Array.from({ length: 24 }, (_, i) => { const x = lerp(a, b, i / 23); return V(x, crest(x) - 0.0022 + (0.047 - dz) * 0.1, dashZ(x) - 0.030 - dz); }));

  // ---- instrument hood
  const hw = 0.226, hoodH = (x: number) => 0.066 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs((x + 0.37) / hw), 3.2)), 0.55);
  P.add(M.leather, loft(Array.from({ length: 49 }, (_, i) => { const q = -Math.cos((i / 48) * Math.PI), x = -0.37 + q * hw * 0.999, h = hoodH(x), y = crest(x) - 0.004; return fillet([[-0.90, y], [-0.77, y + h * 0.80, 0.09], [-0.618, y + h, 0.016], [-0.607, y + h - 0.013 * Math.min(1, h * 30), 0.006], [-0.625, y + h - 0.019 * Math.min(1, h * 30), 0.004], [-0.712, y + h - 0.030 * Math.min(1, h * 30)]], 6).map(p => V(x, p.y, p.x)); })));
  stitch(P, M.thread, Array.from({ length: 30 }, (_, i) => { const x = -0.37 + ((i / 29) * 2 - 1) * hw * 0.93; return V(x, crest(x) - 0.004 + hoodH(x) * 0.978 + 0.001, -0.640); }));
  // recess walls and bezel round the display
  P.add(M.satin, loft(Array.from({ length: 25 }, (_, i) => { const x = lerp(-0.590, -0.150, i / 24); return [V(x, Math.max(0.965, crest(x) + hoodH(x) - 0.026), -0.719), V(x, 0.845, -0.690)]; })));
  P.push(mat4(CLUSTER.pos, CLUSTER.rot)); { const o = roundRect(CLUSTER.w + 0.016, CLUSTER.h + 0.014, 0.010); o.holes.push(roundRect(CLUSTER.w + 0.001, CLUSTER.h + 0.001, 0.006)); P.add(M.piano, extrude(o, 0.007, 0.0018, 3), [0, 0, 0.0005]); const q = roundRect(CLUSTER.w + 0.0185, CLUSTER.h + 0.0165, 0.0112); q.holes.push(roundRect(CLUSTER.w + 0.016, CLUSTER.h + 0.014, 0.010)); P.add(M.darkChrome, extrude(q, 0.0085, 0.0005), [0, 0, 0.0005]); } P.pop();
  for (const s of [-1, 1]) P.add(M.satin, loft([[0.845, -0.60], [0.93, -0.603], [0.985, -0.612]].map(([y, z]) => [V(-0.37 + s * 0.2195, y, z), V(-0.37 + s * 0.207, y, -0.70)])));
  P.add(M.satin, loft([-0.592, -0.5, -0.37, -0.24, -0.148].map(x => fillet([[-0.703, 0.868], [-0.655, 0.859, 0.008], [dashZ(x) + 0.001, 0.846, 0.008], [dashZ(x) - 0.002, 0.80]], 5).map(p => V(x, p.y, p.x)))));

  // ---- trim: carbon blade, alloy edge, light guide
  const strip = (a: number, b: number) => {
    const X = xs(a, b, Math.ceil((b - a) / 0.03));
    P.add(M.carbon, loft(X.map(x => fillet([[-0.010, 0.900], [0.0045, 0.892, 0.006], [0.002, 0.842, 0.008], [-0.010, 0.834]], 4).map(p => V(x, p.y, p.x + dashZ(x))))));
    P.add(M.alu, loft(X.map(x => fillet([[-0.008, 0.9045], [0.0055, 0.9035, 0.0015], [0.0055, 0.8985, 0.0015], [-0.008, 0.8975]], 2).map(p => V(x, p.y, p.x + dashZ(x))))));
    P.add(M.ambient, loft(X.map(x => [V(x, 0.9094, dashZ(x) + 0.0030), V(x, 0.9074, dashZ(x) + 0.0048), V(x, 0.9052, dashZ(x) + 0.0048)])));
  };
  strip(0.185, 0.772); strip(-0.772, -0.596);
  P.add(L.material, L.plane(0.052, 0.016, (c, w, h) => { c.translate(-w * 0.1, 0); drawM(c, w, h * 0.8, '5'); }), [0.60, 0.867, dashZ(0.6) + 0.0062], [0, -0.28, 0]);

  // ---- lower dash in contrast leather
  const low = (a: number, b: number, mat: THREE.Material) => P.add(mat, loft(xs(a, b, Math.ceil((b - a) / 0.035)).map(x => fillet([[-0.016, 0.831], [0.004, 0.826, 0.008], [0.026, 0.765, 0.05], [0.004, 0.655, 0.06], [-0.075, 0.560, 0.05], [-0.20, 0.50]], 6).map(p => V(x, p.y, p.x + dashZ(x))))));
  low(0.168, 0.775, M.tan); low(-0.775, -0.135, M.leather);
  for (const d of [0, 0.007]) stitch(P, M.thread, Array.from({ length: 20 }, (_, i) => { const x = lerp(0.20, 0.765, i / 19); return V(x, 0.806 - d, dashZ(x) + 0.0128 + d * 0.33); }));
  P.add(L.material, L.text('AIRBAG', 0.0085, { ratio: 4.4, col: '#6d6f75' }), [0.655, 0.928, dashZ(0.655) + 0.0012], [0, -0.42, 0]);
  // glove box shut line and latch
  for (const [x0, y0, x1, y1] of [[0.225, 0.770, 0.70, 0.770], [0.225, 0.770, 0.235, 0.585], [0.70, 0.770, 0.69, 0.585]]) P.add(M.black, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => { const x = lerp(x0, x1, i / 8), y = lerp(y0, y1, i / 8); return V(x, y, dashZ(x) + 0.0215 - Math.pow(Math.max(0, (0.765 - y)) / 0.2, 2) * 0.045); })), 16, 0.0011, 5));
  P.add(M.alu, rbox(0.070, 0.012, 0.010, 0.004), [0.462, 0.752, dashZ(0.46) + 0.022]);

  // ---- outer vents
  vent(P, M, 0.112, 0.050, mat4([-0.676, 0.868, dashZ(-0.676) + 0.006], [0, 0.44, 0])); vent(P, M, 0.112, 0.050, mat4([0.700, 0.868, dashZ(0.700) + 0.006], [0, -0.50, 0]));
  // light switch cluster left of the column
  P.push(mat4([-0.655, 0.792, dashZ(-0.655) + 0.018], [-0.10, 0.36, 0])); P.add(M.piano, extrude(roundRect(0.092, 0.040, 0.008), 0.008, 0.002, 3)); for (let i = 0; i < 4; i++) { P.add(M.satin, rbox(0.0185, 0.030, 0.004, 0.0015), [-0.0315 + i * 0.021, 0, 0.0045]); P.add(L.material, L.text(['AUTO', '≣D', '◐', '☼'][i], 0.006, { ratio: i ? 1.6 : 2.6 }), [-0.0315 + i * 0.021, 0.002, 0.0069]); } P.pop();

  // ---- centre stack
  P.push(mat4([0.022, 0.822, -0.584], [-0.14, 0, 0]));
  P.add(M.piano, extrude(shapeOf([[-0.158, 0.084, 0.010], [0.158, 0.084, 0.010], [0.148, -0.088, 0.016], [-0.148, -0.088, 0.016]]), 0.020, 0.003, 3), [0, 0, -0.008]);
  P.add(M.alu, extrude((() => { const o = shapeOf([[-0.1605, 0.0865, 0.011], [0.1605, 0.0865, 0.011], [0.1505, -0.0905, 0.017], [-0.1505, -0.0905, 0.017]]); o.holes.push(shapeOf([[-0.158, 0.084, 0.010], [0.158, 0.084, 0.010], [0.148, -0.088, 0.016], [-0.148, -0.088, 0.016]])); return o; })(), 0.019, 0.0008, 2), [0, 0, -0.007]);
  for (const s of [-1, 1]) vent(P, M, 0.146, 0.052, mat4([s * 0.0765, 0.052, 0.0055]));
  // climate readout behind smoked glass
  P.add(M.piano, extrude(roundRect(0.232, 0.0225, 0.005), 0.005, 0.0014, 3), [0, 0.0095, 0.0032]);
  P.add(L.material, L.plane(0.226, 0.020, (c, w, h) => { c.textBaseline = 'middle'; c.font = `300 ${h * 0.80}px "Segoe UI",Arial`; c.fillText('21.5°', -w * 0.395, h * 0.03); c.fillText('21.5°', w * 0.395, h * 0.03); c.font = `600 ${h * 0.40}px "Segoe UI",Arial`; c.fillStyle = '#9fd0ff'; c.fillText('AUTO', -w * 0.215, h * 0.03); c.fillText('A/C', w * 0.225, h * 0.03); for (let i = 0; i < 7; i++) { c.fillStyle = i < 4 ? '#fff' : '#454a52'; c.fillRect(-w * 0.075 + i * w * 0.0235, h * (0.26 - i * 0.075), w * 0.014, h * (0.10 + i * 0.075)); } }, 3000), [0, 0.0095, 0.0061]);
  // keys: a dark gap around every cap, a bevelled cap and a printed legend
  const key = (x: number, y: number, w: number, h: number, t: string, sz = 0.0068, o = {}) => { P.add(M.black, rbox(w + 0.0014, h + 0.0014, 0.0016, 0.0007), [x, y, 0.0024]); P.add(M.satin, rbox(w, h, 0.0062, 0.0020), [x, y, 0.0042]); if (t) P.add(L.material, L.text(t, sz, o), [x, y, 0.0076]); };
  for (const s of [-1, 1]) { P.add(M.black, rbox(0.0245, 0.0525, 0.002, 0.001), [s * 0.1345, -0.0065, 0.0024]); P.add(M.darkChrome, rbox(0.0225, 0.0505, 0.0095, 0.0036), [s * 0.1345, -0.0065, 0.0045]); for (let i = 0; i < 6; i++) P.add(M.satin, rbox(0.0215, 0.0008, 0.0012, 0.0003, 1), [s * 0.1345, -0.0125 + i * 0.0024, 0.0092]); P.add(L.material, L.text('▲', 0.0062, { ratio: 1.2, col: '#ff6a5a' }), [s * 0.1345, 0.0105, 0.0100]); P.add(L.material, L.text('▼', 0.0062, { ratio: 1.2, col: '#6ab4ff' }), [s * 0.1345, -0.0235, 0.0100]); }
  ['MODE', 'A/C', '⟳', 'MAX', 'REST'].forEach((t, i) => key(-0.0530 + i * 0.0265, -0.0115, 0.0250, 0.0125, t, 0.0066, { ratio: t.length > 1 ? 2.8 : 1.3 }));
  for (const s of [-1, 1]) { key(s * 0.0935, -0.0115, 0.0510, 0.0125, '', 0.0068); P.add(L.material, L.text('♨', 0.0092, { col: '#ffa050', ratio: 1.3 }), [s * 0.0935 - 0.011, -0.0112, 0.0076]); for (let i = 0; i < 3; i++) P.add(L.material, L.text('■', 0.0048, { col: '#ff7a2a', ratio: 1 }), [s * 0.0935 + 0.001 + i * 0.0062, -0.0116, 0.0076]); }
  key(-0.0390, -0.0275, 0.0420, 0.0125, 'FRONT', 0.0066, { ratio: 3.4 }); key(0.0390, -0.0275, 0.0420, 0.0125, 'REAR', 0.0066, { ratio: 2.8 }); key(-0.0935, -0.0275, 0.0510, 0.0125, 'OFF', 0.0066, { ratio: 2.2 }); key(0.0935, -0.0275, 0.0510, 0.0125, 'SYNC', 0.0066, { ratio: 2.8 });
  key(0, -0.0275, 0.0300, 0.0135, ''); P.add(M.redBtn, extrude((() => { const o = shapeOf([[-0.0078, -0.0052, 0.001], [0.0078, -0.0052, 0.001], [0, 0.0066, 0.001]]); o.holes.push(shapeOf([[-0.0047, -0.0034, 0.0004], [0.0047, -0.0034, 0.0004], [0, 0.0036, 0.0004]])); return o; })(), 0.0016, 0.0005), [0, -0.0275, 0.0078]);
  // audio row with knurled volume knob
  P.add(M.alu, rbox(0.290, 0.0014, 0.003, 0.0006), [0, -0.0402, 0.0032]); P.add(M.black, new THREE.CircleGeometry(0.0182, 48), [0, -0.0635, 0.0026]); P.add(M.satin, new THREE.CylinderGeometry(0.0150, 0.0160, 0.019, 48).rotateX(Math.PI / 2), [0, -0.0635, 0.0115]); P.add(M.chrome, new THREE.TorusGeometry(0.0149, 0.0010, 8, 56), [0, -0.0635, 0.0208]); P.add(M.darkChrome, new THREE.CircleGeometry(0.0140, 40), [0, -0.0635, 0.0212]);
  for (let i = 0; i < 64; i++) { const a = (i / 64) * Math.PI * 2; P.add(M.alu, rbox(0.0008, 0.0008, 0.0150, 0.0002, 1), [Math.cos(a) * 0.0158, -0.0635 + Math.sin(a) * 0.0158, 0.0115]); }
  for (let i = 0; i < 8; i++) key((i < 4 ? -0.1235 : 0.0355) + (i % 4) * 0.0295, -0.0705, 0.0280, 0.0150, String(i + 1), 0.0088, { ratio: 1 }); ['FM/AM', '◄◄', '►►', 'TUNE'].forEach((t, i) => key([-0.1090, -0.0500, 0.0500, 0.1090][i], -0.0528, 0.0565, 0.0125, t, 0.0066, { ratio: 3.4 }));
  P.pop();
  // carrier for the freestanding display
  P.push(mat4([0.016, 0.990, -0.580], [-0.10, -0.13, 0])); P.add(M.piano, extrude(roundRect(0.312, 0.122, 0.010), 0.011, 0.003, 4), [0, 0, -0.0085]); const fr = roundRect(0.3150, 0.1250, 0.0115); fr.holes.push(roundRect(0.3115, 0.1215, 0.010)); P.add(M.alu, extrude(fr, 0.0105, 0.0008), [0, 0, -0.0085]); P.add(M.satin, rbox(0.16, 0.08, 0.05, 0.014), [0, -0.02, -0.036]); P.pop();
  // speaker grille and sensor pod at the base of the windscreen
  P.add(M.satin, surf(20, 4, (u, v) => V(lerp(-0.13, 0.13, u), 0.9905 - v * 0.002, lerp(-0.90, -0.82, v)))); for (let i = 0; i < 26; i++) P.add(M.black, rbox(0.003, 0.0012, 0.066, 0.0005, 1), [-0.120 + i * 0.0096, 0.9905, -0.86]);
  // defroster slot
  P.add(M.black, loft(xs(-0.66, 0.66, 20).map(x => [V(x, 0.9572, -1.085 + 0.11 * (x / 0.76) ** 2), V(x, 0.9592, -1.060 + 0.11 * (x / 0.76) ** 2)])));
}

export const CLUSTER = { pos: [-0.37, 0.936, -0.684] as [number, number, number], rot: [-0.13, 0, 0] as [number, number, number], w: 0.318, h: 0.119 };
export const CENTER = { pos: [0.016, 0.990, -0.580] as [number, number, number], rot: [-0.10, -0.13, 0] as [number, number, number], w: 0.296, h: 0.106 };
