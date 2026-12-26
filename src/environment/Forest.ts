import * as THREE from 'three';
import { circle, loft, merge, P3, prep, rbox, rng, tube, V } from '../util/geo';
import { canvasTex, glowSprite, scan } from '../graphics/textures';
import { G, GLSL_HASH, patch } from '../graphics/globals';
import { noise2, Track, WIDEN } from './Track';

export interface Box { x: number; y: number; z: number; ry: number; hx: number; hy: number; hz: number; }
type Inst = { m: THREE.Matrix4; s: number; c?: THREE.Color };
interface Item { mesh: THREE.InstancedMesh; c: THREE.Vector3; r: number; min: number; max: number }

const move = (g: THREE.BufferGeometry, p: P3, r: P3 = [0, 0, 0]) => prep(g).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...r, 'YXZ')).setPosition(...p));

/** One spruce bough seen from above, tip upwards, with snow lying along the ribs. */
function boughTexture() {
  return canvasTex(512, 512, c => {
    const r = rng(5);
    const twig = (x: number, y: number, a: number, len: number, w: number, d: number) => {
      const n = Math.floor(len / 3); let px = x, py = y;
      for (let i = 0; i < n; i++) {
        const t = i / n, nx = px + Math.sin(a) * 3, ny = py - Math.cos(a) * 3; a += (r() - 0.5) * 0.05;
        c.strokeStyle = '#2a2018'; c.lineWidth = Math.max(0.7, w * (1 - t)); c.beginPath(); c.moveTo(px, py); c.lineTo(nx, ny); c.stroke();
        for (const sd of [-1, 1]) for (let q = 0; q < 2; q++) { // needles
          const na = a + sd * (0.65 + r() * 0.5), nl = (d ? 11 : 13) * (1 - t * 0.45) * (0.7 + r() * 0.5), l = 13 + r() * 17;
          c.strokeStyle = `hsl(${128 + r() * 32},${24 + r() * 16}%,${l}%)`; c.lineWidth = 1.5; c.beginPath(); c.moveTo(px, py); c.lineTo(px + Math.sin(na) * nl, py - Math.cos(na) * nl); c.stroke();
        }
        if (d === 0 && i > 4 && i % 6 === 0 && t < 0.94) for (const sd of [-1, 1]) twig(px, py, a + sd * (0.78 + r() * 0.25), len * 0.46 * (1 - t * 0.72) * (0.8 + r() * 0.35), w * 0.45, 1);
        px = nx; py = ny;
      }
      // clumps of snow
      px = x; py = y; const sa = a; for (let i = 0; i < n * (d ? 0.62 : 0.5); i++) { const t = i / (n * 0.6); if (noise2(px * 0.05 + 40, py * 0.05) > 0.36) { const rr = (d ? 5.4 : 8) * (1 - t * 0.6) * (0.6 + r() * 0.7), v = 206 + r() * 40; c.fillStyle = `rgba(${v - 8},${v - 2},${v + 6},.8)`; c.beginPath(); c.ellipse(px + (r() - 0.5) * 6, py + (r() - 0.5) * 6, rr, rr * 0.72, r() * 3, 0, 7); c.fill(); } px += Math.sin(sa) * 3 / 0.62; py -= Math.cos(sa) * 3 / 0.62; }
    };
    twig(256, 508, 0, 492, 9, 0);
  });
}

/** Spruce: tapered trunk with whorls of drooping boughs. */
function spruce(seed: number, H: number, R: number) {
  const r = rng(seed), trunk = loft([0, 0.02, 0.08, 0.4, 0.8, 1].map(t => circle(0.17 * (H / 13) * (1 - t * 0.93) * (t < 0.03 ? 1.35 : 1), 9).map(p => V(p.x + Math.sin(t * 5 + seed) * 0.06, t * H - 0.3, p.y + Math.cos(t * 4 + seed) * 0.05))));
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [];
  const whorls = Math.round(H * 1.75);
  for (let w = 0; w < whorls; w++) {
    const t = w / whorls, y = H * (0.10 + 0.885 * Math.pow(t, 0.92)), len = R * Math.pow(1 - t, 0.82) * (0.8 + r() * 0.35) + 0.16, n = t > 0.85 ? 4 : 6 + (w & 1);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + w * 1.9 + r() * 0.5, L = len * (0.78 + r() * 0.42), up = -0.10 + t * 0.55 + (r() - 0.5) * 0.16, wd = L * 0.52, D = V(Math.cos(a), 0, Math.sin(a)), S = V(-Math.sin(a), 0, Math.cos(a)), roll = (r() - 0.5) * 0.7;
      const at = (u: number, v: number) => V(0, y + (r() - 0.5) * 0.02, 0).addScaledVector(D, u * L).addScaledVector(S, v * wd).add(V(0, L * (up * u - 0.46 * u * u * (1 - t * 0.7)) - Math.abs(v) * wd * 0.26 + v * roll * wd * 0.5, 0));
      for (const [u0, u1] of [[0, 0.5], [0.5, 1]]) for (const [v0, v1] of [[-1, 0], [0, 1]]) {
        const q = [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], T: P3[] = [[(v0 + 1) / 2, u0, 0], [(v0 + 1) / 2, u1, 0], [(v1 + 1) / 2, u1, 0], [(v1 + 1) / 2, u0, 0]];
        for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(q[k].x, q[k].y, q[k].z); const N = V(q[k].x, 0, q[k].z).normalize().multiplyScalar(0.75).add(V(0, 0.75, 0)).normalize(); nrm.push(N.x, N.y, N.z); uv.push(T[k][0], T[k][1]); }
      }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return { trunk: prep(trunk), leaf: g, H, R };
}

/** Bakes a tree into a picture so that distant forest costs six triangles per tree. */
function impostor(r: THREE.WebGLRenderer, tree: ReturnType<typeof spruce>, bough: THREE.Texture) {
  const W = tree.R * 1.25, H = tree.H * 1.03, rt = new THREE.WebGLRenderTarget(256, 512, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: THREE.SRGBColorSpace });
  const sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-W, W, H, -0.2, 0.1, 60); cam.position.z = 30;
  sc.add(new THREE.Mesh(tree.trunk, new THREE.MeshBasicMaterial({ color: 0x2a221c })), new THREE.Mesh(tree.leaf, new THREE.MeshBasicMaterial({ map: bough, alphaTest: 0.4, side: THREE.DoubleSide, color: 0xaaaaaa })));
  const old = new THREE.Color(), oa = r.getClearAlpha(); r.getClearColor(old); r.setClearColor(0x1c241f, 0); r.setRenderTarget(rt); r.clear(); r.render(sc, cam); r.setRenderTarget(null); r.setClearColor(old, oa);
  const qs: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) { const q = prep(new THREE.PlaneGeometry(W * 2, H + 0.2).translate(0, (H - 0.2) / 2, 0)); q.applyMatrix4(new THREE.Matrix4().makeRotationY((i * Math.PI) / 3)); const p = q.attributes.position, n = q.attributes.normal; for (let k = 0; k < p.count; k++) { const v = V(p.getX(k), 0, p.getZ(k)).normalize().multiplyScalar(0.8).add(V(0, 0.6, 0)).normalize(); n.setXYZ(k, v.x, v.y, v.z); } qs.push(q); }
  return { geo: merge(qs), tex: rt.texture };
}

const SOFT: [string, string] = ['#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;'];

/** Trees, undergrowth, utility line with lamps, markers, cabins. */
export class Forest {
  readonly group = new THREE.Group(); readonly lamps: { s: number; pos: THREE.Vector3; col: THREE.Color }[] = []; readonly colliders: Box[] = [];
  private items: Item[] = []; private lens: THREE.MeshStandardMaterial[] = []; private glow: THREE.Points;
  readonly treeCount: number;

  constructor(private track: Track, renderer: THREE.WebGLRenderer) {
    const t = track, r = rng(99), bough = boughTexture();
    const frame = (s: number, lat: number, ry = 0, dy = 0) => new THREE.Matrix4().makeRotationY(t.heading(s) + ry).setPosition(t.at(s, lat, V(), dy));

    // ---- trees
    const kinds = [spruce(1, 13.5, 2.7), spruce(2, 17, 3.0), spruce(3, 9, 2.2), spruce(4, 4.2, 1.35)], lists: Inst[][] = kinds.map(() => []);
    const put = (x: number, z: number, y: number, s: number, k: number, sc: number, d: number) => {
      const v = 0.72 + r() * 0.35; lists[k].push({ m: new THREE.Matrix4().compose(V(x, y - 0.1, z), new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 0.05, r() * 6.28, (r() - 0.5) * 0.05)), V(sc, sc * (0.88 + r() * 0.28), sc)), s, c: new THREE.Color(v, v * (0.96 + r() * 0.07), v) });
      if (d < 16) this.colliders.push({ x, y: y + 1.5, z, ry: 0, hx: 0.17 * sc, hy: 2, hz: 0.17 * sc });
    };
    let count = 0;
    for (let s = 0; s < t.n; s += 3.1) for (const side of [-1, 1]) for (let q = 0; q < 9; q++) {
      const u = r(), lat = side * (6.6 + WIDEN + u * u * 66), sj = s + r() * 3.1, tx = t.at(sj, lat, V()), pr = t.project(tx.x, tx.z);
      if (pr.d < 6.3 + WIDEN || Math.abs(t.delta(pr.s, sj)) > 30) continue; // folds back across another part of the loop
      if (noise2(tx.x * 0.03 + 20, tx.z * 0.03) < 0.27 && r() < 0.8) continue; // clearings
      const small = r(); put(tx.x, tx.z, t.ground(pr.s, Math.sign(pr.lat) * pr.d, tx.x, tx.z), sj, pr.d < 9 + WIDEN && small < 0.55 ? 3 : small < 0.16 ? 3 : small < 0.36 ? 2 : small < 0.72 ? 0 : 1, 0.75 + r() * 0.5, pr.d); count++;
    }
    this.treeCount = count;
    const bark = new THREE.MeshStandardMaterial({ map: scan('pine_c', 1), normalMap: scan('pine_n', 1), roughness: 0.95 });
    const sway: [string, string] = ['#include <begin_vertex>', '#include <begin_vertex>\n { vec3 o=(instanceMatrix*vec4(0.,0.,0.,1.)).xyz; float k=position.y*position.y*.00045*uWind; transformed.x+=sin(uTime*.9+o.x*.3)*k; transformed.z+=cos(uTime*.75+o.z*.3)*k; transformed.y+=sin(uTime*2.1+position.x*2.+o.x)*.018*uWind*length(position.xz); }'];
    const leafMat = patch(new THREE.MeshStandardMaterial({ map: bough, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.85 }), 'bough', { vert: [sway], frag: [SOFT] });
    kinds.forEach((k, i) => {
      const im = impostor(renderer, k, bough), far = patch(new THREE.MeshStandardMaterial({ map: im.tex, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.95 }), 'impostor', { frag: [SOFT] });
      this.add(k.trunk, bark, lists[i].map(q => ({ m: q.m, s: q.s })), { max: 46, seg: 26 }); this.add(k.leaf, leafMat, lists[i], { max: 46, seg: 26 }); this.add(im.geo, far, lists[i], { min: 46, max: 330, seg: 26, cast: false });
    });

    // ---- fallen logs, stumps, stones and dry bushes
    const snowCap = new THREE.MeshStandardMaterial({ color: 0xd9dee6, roughness: 0.95, normalMap: scan('snow_n', 2) }), rock = new THREE.MeshStandardMaterial({ color: 0x4a4a4c, roughness: 0.9 });
    const lumpy = (sx: number, sy: number, sz: number, sd: number, lift = 0) => { const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = V().fromBufferAttribute(p, i), k = 0.78 + noise2(v.x * 1.6 + sd, v.z * 1.6 + v.y * 1.3 + sd) * 0.5; p.setXYZ(i, v.x * k * sx, v.y * k * sy + lift, v.z * k * sz); } g.computeVertexNormals(); return prep(g); };
    const rocks: Inst[] = [], logs: Inst[] = [], stumps: Inst[] = [], bushes: Inst[] = [];
    for (let s = 0; s < t.n; s += 2.2) { const side = r() < 0.5 ? -1 : 1, w = r(), lat = side * (5.6 + WIDEN + r() * 17), m = frame(s, lat, r() * 6.28).multiply(new THREE.Matrix4().makeScale(0.6 + r() * 0.8, 0.6 + r() * 0.8, 0.6 + r() * 0.8)); (w < 0.16 ? rocks : w < 0.24 ? logs : w < 0.33 ? stumps : bushes).push({ m, s }); }
    this.add(lumpy(0.7, 0.45, 0.55, 3), rock, rocks, { max: 90 }); this.add(lumpy(0.66, 0.34, 0.52, 3, 0.17), snowCap, rocks, { max: 120 });
    this.add(move(new THREE.CylinderGeometry(0.17, 0.22, 5, 12, 1), [0, 0.2, 0], [0, 0, Math.PI / 2]), bark, logs, { max: 90 }); this.add(move(loft([-2.45, -1.5, 0, 1.4, 2.4].map((x, i) => circle(1, 10).map(p => V(x, 0.33 + p.y * 0.07, p.x * (0.15 - (i % 2) * 0.03)))), { closedV: true }), [0, 0, 0]), snowCap, logs, { max: 120 });
    this.add(new THREE.CylinderGeometry(0.2, 0.28, 0.75, 12).translate(0, 0.25, 0), bark, stumps, { max: 90 }); this.add(lumpy(0.27, 0.13, 0.27, 8, 0.66), snowCap, stumps, { max: 120 });
    const tw: THREE.BufferGeometry[] = []; for (let i = 0; i < 15; i++) { const a = r() * 6.28, l = 0.6 + r() * 0.9, o = 0.25 + r() * 0.4; tw.push(tube([[0, -0.1, 0], [Math.cos(a) * o * 0.4, l * 0.5, Math.sin(a) * o * 0.4], [Math.cos(a) * o, l, Math.sin(a) * o]], 0.007, 4, 3)); }
    this.add(merge(tw), new THREE.MeshStandardMaterial({ color: 0x3a2c22, roughness: 0.9 }), bushes, { max: 60 });

    // ---- utility line on wooden poles, every few poles carry a lamp
    const wood = new THREE.MeshStandardMaterial({ map: scan('pine_c', 1.3), color: 0x8a7a6c, roughness: 0.95 }), steel = new THREE.MeshStandardMaterial({ color: 0x55585b, metalness: 0.7, roughness: 0.5 });
    const poles: Inst[] = [], lampI: Inst[] = [], N = Math.round(t.n / 38), step = t.n / N, wires: number[] = [], side = 1, L0 = 6.1 + WIDEN;
    const tops: THREE.Matrix4[] = [];
    for (let i = 0; i < N; i++) {
      const s = i * step + 6, m = frame(s, side * L0); poles.push({ m, s }); tops.push(m); const p = t.at(s, side * L0); this.colliders.push({ x: p.x, y: p.y + 2, z: p.z, ry: 0, hx: 0.14, hy: 3, hz: 0.14 });
      if (i % 3 === 1) { lampI.push({ m, s }); this.lamps.push({ s, pos: V(-2.05, 6.35, 0).applyMatrix4(m), col: new THREE.Color(i % 9 === 4 ? 0xc6dcff : 0xff9a3e) }); }
    }
    this.add(merge([move(new THREE.CylinderGeometry(0.1, 0.15, 9.2, 12), [0, 4, 0]), move(rbox(1.9, 0.11, 0.11, 0.01), [0, 7.9, 0])]), wood, poles, { max: 220 });
    this.add(merge([-0.8, 0, 0.8].map(x => move(new THREE.CylinderGeometry(0.035, 0.05, 0.16, 10), [x, 8.04, 0]))), steel, poles, { max: 120 }); this.add(move(rbox(1.9, 0.05, 0.13, 0.02), [0, 7.98, 0]), snowCap, poles, { max: 160 });
    this.add(merge([tube([[0, 5.9, 0], [-0.5, 6.35, 0], [-1.3, 6.55, 0], [-1.9, 6.5, 0]], 0.028, 14, 7), move(new THREE.LatheGeometry([[0.03, 0.12], [0.1, 0.1], [0.24, 0], [0.25, -0.02]].map(q => new THREE.Vector2(q[0], q[1])), 22), [-2.05, 6.45, 0])]), steel, lampI, { max: 260 });
    const warmL = new THREE.MeshStandardMaterial({ color: 0x777777, emissive: 0xff9a3e }), coldL = new THREE.MeshStandardMaterial({ color: 0x777777, emissive: 0xc6dcff }); this.lens = [warmL, coldL];
    const bulb = move(new THREE.SphereGeometry(0.09, 14, 10), [-2.05, 6.4, 0]); this.add(bulb, warmL, lampI.filter((_, i) => i % 3 !== 1), { max: 420, cast: false }); this.add(bulb, coldL, lampI.filter((_, i) => i % 3 === 1), { max: 420, cast: false });
    for (let i = 0; i < N; i++) for (const x of [-0.8, 0, 0.8]) { const a = V(x, 8.1, 0).applyMatrix4(tops[i]), b = V(x, 8.1, 0).applyMatrix4(tops[(i + 1) % N]); if (a.distanceTo(b) > 60) continue; let pr = a; for (let k = 1; k <= 10; k++) { const f = k / 10, q = a.clone().lerp(b, f); q.y -= 4 * f * (1 - f) * 0.75; wires.push(pr.x, pr.y, pr.z, q.x, q.y, q.z); pr = q; } }
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3)); this.group.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x0b0c0e })));
    const gg = new THREE.BufferGeometry().setFromPoints(this.lamps.map(l => l.pos)); gg.setAttribute('color', new THREE.Float32BufferAttribute(this.lamps.flatMap(l => l.col.toArray()), 3));
    this.glow = new THREE.Points(gg, patch(new THREE.PointsMaterial({ map: glowSprite(), size: 9, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), 'lampglow', { frag: [['#include <opaque_fragment>', 'outgoingLight*=uNight*(.75+uRain*.9);\n#include <opaque_fragment>']] })); this.glow.frustumCulled = false; this.group.add(this.glow);

    // ---- snow stakes with retro-reflectors that light up in the headlights
    const stakes: Inst[] = []; for (let s = 0; s < t.n; s += 24) for (const sd of [-1, 1]) { const m = frame(s, sd * (3.95 + WIDEN), 0, -0.1); m.multiply(new THREE.Matrix4().makeRotationZ((r() - 0.5) * 0.16)); stakes.push({ m, s }); }
    this.add(new THREE.CylinderGeometry(0.02, 0.025, 1.5, 8).translate(0, 0.7, 0), new THREE.MeshStandardMaterial({ color: 0xc23a12, roughness: 0.6 }), stakes, { max: 130 });
    const refl = patch(new THREE.MeshStandardMaterial({ color: 0xff7a1c, roughness: 0.3 }), 'retro', { vHead: 'varying vec3 vWP;\n', vert: [['#include <begin_vertex>', '#include <begin_vertex>\n vWP=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;']], fHead: `uniform vec4 uBeamP; uniform vec3 uBeamD; varying vec3 vWP; ${GLSL_HASH}\n`, uniforms: BEAM, frag: [['#include <emissivemap_fragment>', '{ vec3 d=vWP-uBeamP.xyz; float l=length(d); totalEmissiveRadiance=diffuseColor.rgb*uBeamP.w*5.*smoothstep(.80,.96,dot(d/l,uBeamD))/(1.+l*l*.0012); }']] });
    this.add(new THREE.CylinderGeometry(0.03, 0.03, 0.13, 8).translate(0, 1.28, 0), refl, stakes, { max: 260, cast: false });

    // ---- cabins with lit windows, set back among the trees
    const cab: Inst[] = []; for (const [s, l] of [[210, -19], [820, 20], [1460, -21], [2060, 18]]) if (s < t.n) { cab.push({ m: frame(s, l, l > 0 ? Math.PI / 2 : -Math.PI / 2), s }); const p = t.at(s, l); this.colliders.push({ x: p.x, y: p.y + 1.5, z: p.z, ry: t.heading(s), hx: 2.6, hy: 2.5, hz: 3.4 }); }
    const lw: THREE.BufferGeometry[] = []; for (let i = 0; i < 11; i++) { const y = 0.1 + i * 0.24; for (const z of [-2.4, 2.4]) lw.push(move(new THREE.CylinderGeometry(0.13, 0.13, 6.8, 9), [0, y, z], [0, 0, Math.PI / 2])); for (const x of [-3.2, 3.2]) lw.push(move(new THREE.CylinderGeometry(0.13, 0.13, 5.4, 9), [x, y + 0.12, 0], [Math.PI / 2, 0, 0])); }
    const gable = new THREE.Shape([new THREE.Vector2(-2.6, 0), new THREE.Vector2(2.6, 0), new THREE.Vector2(0, 1.9)]); for (const x of [-3.15, 3.1]) lw.push(move(new THREE.ExtrudeGeometry(gable, { depth: 0.08, bevelEnabled: false }), [x, 2.6, 0], [0, Math.PI / 2, 0]));
    lw.push(move(rbox(1.0, 2.05, 0.1, 0.01), [1.6, 1.15, 2.5])); this.add(merge(lw), wood, cab, { max: 330 });
    this.add(merge([-1, 1].map(d => move(rbox(7.4, 0.32, 3.5, 0.12), [0, 3.62, d * 1.48], [d * 0.63, 0, 0]))), snowCap, cab, { max: 330 });
    this.add(merge([-1.4, 0.1].map(x => move(rbox(1.0, 0.95, 0.06, 0.01), [x, 1.5, 2.55]))), new THREE.MeshStandardMaterial({ color: 0x221a10, emissive: 0xffa04a, emissiveIntensity: 2.6 }), cab, { max: 420, cast: false });
    this.add(merge([-1.4, 0.1].flatMap(x => [move(rbox(0.05, 1, 0.09, 0.005), [x, 1.5, 2.56]), move(rbox(1.05, 0.05, 0.09, 0.005), [x, 1.5, 2.56]), move(rbox(1.2, 0.08, 0.12, 0.01), [x, 0.99, 2.56]), move(rbox(1.2, 0.08, 0.12, 0.01), [x, 2.0, 2.56])])), wood, cab, { max: 330 });
    for (const c of cab) this.lamps.push({ s: c.s, pos: V(-0.6, 1.7, 4.6).applyMatrix4(c.m), col: new THREE.Color(0xff9440).multiplyScalar(0.55) });
    void G;
  }

  private add(geo: THREE.BufferGeometry, mat: THREE.Material, inst: Inst[], o: { min?: number; max: number; cast?: boolean; seg?: number }) {
    const bins = new Map<string, Inst[]>(), seg = o.seg ?? 90;
    for (const i of inst) { const e = i.m.elements, k = o.seg ? `${Math.floor(e[12] / seg)},${Math.floor(e[14] / seg)}` : `${Math.floor(i.s / seg)}`; if (!bins.has(k)) bins.set(k, []); bins.get(k)!.push(i); }
    for (const list of bins.values()) {
      const mesh = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((i, k) => { mesh.setMatrixAt(k, i.m); if (i.c) mesh.setColorAt(k, i.c); });
      mesh.castShadow = o.cast ?? true; mesh.receiveShadow = true; mesh.computeBoundingSphere(); mesh.visible = false; const b = mesh.boundingSphere!;
      this.items.push({ mesh, c: b.center.clone(), r: b.radius, min: o.min ?? 0, max: o.max }); this.group.add(mesh);
    }
  }
  /** Swaps detailed trees for impostors by block and hides what fog already swallows. */
  cull(p: THREE.Vector3, dist: number, lod: number) {
    for (const i of this.items) { const d = i.c.distanceTo(p); const lo = i.min * lod, hi = i.max === 46 ? 46 * lod : Math.min(i.max, dist); i.mesh.visible = i.min || i.max === 46 ? d >= lo && d < hi : d - i.r < hi; }
  }
  update(night: number) { for (const m of this.lens) m.emissiveIntensity = 0.2 + night * 26; }
  nearest(s: number, n: number, dir = 1) {
    return this.lamps.map(l => { const d = this.track.delta(l.s, s) * dir; return { l, d: d < 0 ? -d * 1.5 : d }; }).sort((a, b) => a.d - b.d).slice(0, n).map(o => o.l);
  }
}

/** Headlight pose shared with snowflakes and reflectors. */
export const BEAM = { uBeamP: { value: new THREE.Vector4() }, uBeamD: { value: new THREE.Vector3(0, 0, -1) } };
