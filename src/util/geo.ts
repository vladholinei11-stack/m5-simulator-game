import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export type P3 = [number, number, number];
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a: number, b: number, k: number, dt: number) => lerp(a, b, 1 - Math.exp(-k * dt));

/** Deterministic PRNG (mulberry32) so the city is identical on every run. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Polyline whose corners are rounded. Every point yields a fixed number of vertices so stations can be lofted. */
export function fillet(pts: [number, number, number?][], seg = 5, closed = false): THREE.Vector2[] {
  const out: THREE.Vector2[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = new THREE.Vector2(pts[i][0], pts[i][1]);
    const r = pts[i][2] ?? 0;
    if (!closed && (i === 0 || i === n - 1)) { out.push(p); continue; }
    const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    const da = new THREE.Vector2(a[0], a[1]).sub(p), db = new THREE.Vector2(b[0], b[1]).sub(p);
    const d = Math.min(r, da.length() * 0.48, db.length() * 0.48);
    da.normalize(); db.normalize();
    for (let k = 0; k <= seg; k++) {
      const t = k / seg, u = 1 - t;
      out.push(new THREE.Vector2(
        u * u * (p.x + da.x * d) + 2 * u * t * p.x + t * t * (p.x + db.x * d),
        u * u * (p.y + da.y * d) + 2 * u * t * p.y + t * t * (p.y + db.y * d)));
    }
  }
  return out;
}

export interface LoftOpts { closedV?: boolean; closedU?: boolean; flip?: boolean; capStart?: boolean; capEnd?: boolean; }

/** Smooth surface through a grid of points. UVs are in metres so materials keep a uniform physical scale. */
export function loft(rows: THREE.Vector3[][], o: LoftOpts = {}): THREE.BufferGeometry {
  const nu = rows.length, nv = rows[0].length;
  const cu = o.closedU ? nu + 1 : nu, cv = o.closedV ? nv + 1 : nv;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const ul = [0], mid = nv >> 1, midU = nu >> 1;
  for (let i = 1; i < cu; i++) ul.push(ul[i - 1] + rows[i % nu][mid].distanceTo(rows[i - 1][mid]));
  const vl = [0];
  for (let j = 1; j < cv; j++) vl.push(vl[j - 1] + rows[midU][j % nv].distanceTo(rows[midU][j - 1]));
  for (let i = 0; i < cu; i++) for (let j = 0; j < cv; j++) {
    const p = rows[i % nu][j % nv];
    pos.push(p.x, p.y, p.z); uv.push(ul[i], vl[j]);
  }
  for (let i = 0; i < cu - 1; i++) for (let j = 0; j < cv - 1; j++) {
    const a = i * cv + j, b = a + cv, c = b + 1, d = a + 1;
    if (o.flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nrm = g.attributes.normal as THREE.BufferAttribute;
  const weld = (a: number, b: number) => {
    const x = nrm.getX(a) + nrm.getX(b), y = nrm.getY(a) + nrm.getY(b), z = nrm.getZ(a) + nrm.getZ(b);
    const l = Math.hypot(x, y, z) || 1;
    nrm.setXYZ(a, x / l, y / l, z / l); nrm.setXYZ(b, x / l, y / l, z / l);
  };
  if (o.closedV) for (let i = 0; i < cu; i++) weld(i * cv, i * cv + cv - 1);
  if (o.closedU) for (let j = 0; j < cv; j++) weld(j, (cu - 1) * cv + j);
  const caps: THREE.BufferGeometry[] = [g];
  const cap = (row: THREE.Vector3[], rev: boolean) => {
    const c = V(); row.forEach(p => c.add(p)); c.divideScalar(row.length);
    const cp: number[] = [], cu2: number[] = [];
    for (let j = 0; j < row.length; j++) {
      const a = row[j], b = row[(j + 1) % row.length];
      for (const p of rev ? [c, b, a] : [c, a, b]) { cp.push(p.x, p.y, p.z); cu2.push(p.x + p.z, p.y); }
    }
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3));
    cg.setAttribute('uv', new THREE.Float32BufferAttribute(cu2, 2));
    cg.computeVertexNormals();
    caps.push(cg);
  };
  if (o.capStart) cap(rows[0], !o.flip);
  if (o.capEnd) cap(rows[nu - 1], !!o.flip);
  if (caps.length === 1) return g;
  return mergeGeometries(caps.map(prep))!;
}

/** Parametric surface sampled on a regular grid. */
export function surf(nu: number, nv: number, f: (u: number, v: number) => THREE.Vector3, o: LoftOpts = {}) {
  const rows: THREE.Vector3[][] = [];
  for (let i = 0; i <= nu; i++) {
    const r: THREE.Vector3[] = [];
    for (let j = 0; j <= nv; j++) r.push(f(i / nu, j / nv));
    rows.push(r);
  }
  return loft(rows, o);
}

const cr = (a: number, b: number, c: number, d: number, t: number) =>
  0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

/** Catmull-Rom interpolation between loft stations. */
export function refine(rows: THREE.Vector3[][], sub: number): THREE.Vector3[][] {
  const n = rows.length, out: THREE.Vector3[][] = [];
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sub; k++) {
    const t = k / sub, A = rows[Math.max(0, i - 1)], B = rows[i], C = rows[i + 1], D = rows[Math.min(n - 1, i + 2)];
    out.push(B.map((_, j) => V(cr(A[j].x, B[j].x, C[j].x, D[j].x, t), cr(A[j].y, B[j].y, C[j].y, D[j].y, t), cr(A[j].z, B[j].z, C[j].z, D[j].z, t))));
  }
  out.push(rows[n - 1]);
  return out;
}

/** 1D spline through (x, value) keys. */
export function keys(k: [number, number][]) {
  return (x: number) => {
    const n = k.length;
    if (x <= k[0][0]) return k[0][1];
    if (x >= k[n - 1][0]) return k[n - 1][1];
    let i = 0; while (x > k[i + 1][0]) i++;
    const h = k[i + 1][0] - k[i][0], t = (x - k[i][0]) / h;
    const slope = (a: number, b: number) => (k[b][1] - k[a][1]) / (k[b][0] - k[a][0]);
    const s = slope(i, i + 1);
    const lim = (m: number, a: number, b: number) => (a * b <= 0 ? 0 : Math.sign(m) * Math.min(Math.abs(m), 3 * Math.abs(a), 3 * Math.abs(b)));
    const m0 = i > 0 ? lim((slope(i - 1, i) + s) / 2, slope(i - 1, i), s) : s;
    const m1 = i < n - 2 ? lim((slope(i + 1, i + 2) + s) / 2, s, slope(i + 1, i + 2)) : s;
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * k[i][1] + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * k[i + 1][1] + (t3 - t2) * h * m1;
  };
}

/** Sweep a closed 2D section along a curve with an explicit up reference. */
export function sweep(curve: THREE.Curve<THREE.Vector3>, n: number, section: (t: number) => THREE.Vector2[], up: THREE.Vector3 | ((t: number) => THREE.Vector3), o: LoftOpts = {}) {
  const rows: THREE.Vector3[][] = [];
  const count = o.closedU ? n : n + 1;
  for (let i = 0; i < count; i++) {
    const t = i / n, p = curve.getPointAt(t), tan = curve.getTangentAt(t);
    const u0 = typeof up === 'function' ? up(t) : up;
    const side = V().crossVectors(tan, u0).normalize();
    const u = V().crossVectors(side, tan).normalize();
    rows.push(section(t).map(q => p.clone().addScaledVector(side, q.x).addScaledVector(u, q.y)));
  }
  return loft(rows, o);
}

export const circle = (r: number, n: number, sx = 1, sy = 1) =>
  Array.from({ length: n }, (_, i) => new THREE.Vector2(Math.cos((i / n) * Math.PI * 2) * r * sx, Math.sin((i / n) * Math.PI * 2) * r * sy));

export function tube(pts: P3[], r: number, n = 32, sides = 10, closed = false) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V(...p)), closed), n, r, sides, closed);
}

/** Rounded box with metric (triplanar-projected) UVs. */
export function rbox(w: number, h: number, d: number, r = 0.003, seg = 3) {
  const m = Math.min(w, h, d) / 2;
  return metricUV(new RoundedBoxGeometry(w, h, d, seg, Math.min(r, m * 0.98)));
}

export function roundRect(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  r = Math.min(r, w / 2, h / 2);
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** Closed shape through points with rounded corners. */
export function shapeOf(pts: [number, number, number?][], seg = 6) { return new THREE.Shape(fillet(pts, seg, true)); }

/** Extrusion centred on z with a real bevel. */
export function extrude(shape: THREE.Shape, depth: number, bevel = 0.001, seg = 2, curveSegments = 10) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(1e-5, depth - bevel * 2), bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: seg, curveSegments, bevelOffset: -bevel });
  g.translate(0, 0, -depth / 2 + bevel);
  return g;
}

export function metricUV(g0: THREE.BufferGeometry) {
  const g = g0.index ? g0.toNonIndexed() : g0;
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  const a = V(), b = V(), c = V(), e = V(), f = V();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    e.subVectors(b, a).cross(f.subVectors(c, a));
    const x = Math.abs(e.x), y = Math.abs(e.y), z = Math.abs(e.z);
    [a, b, c].forEach((q, k) => {
      const st = x > y && x > z ? [q.z, q.y] : y > z ? [q.x, q.z] : [q.x, q.y];
      uv[(i + k) * 2] = st[0]; uv[(i + k) * 2 + 1] = st[1];
    });
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

export function prep(g: THREE.BufferGeometry) {
  const q = g.index ? g.toNonIndexed() : g.clone();
  if (!q.attributes.normal) q.computeVertexNormals();
  if (!q.attributes.uv) q.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(q.attributes.position.count * 2), 2));
  for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k);
  q.clearGroups();
  return q;
}
export const merge = (gs: THREE.BufferGeometry[]) => mergeGeometries(gs.map(prep))!;

export function mat4(p: P3 = [0, 0, 0], r: P3 = [0, 0, 0], s: P3 | number = 1) {
  const sc = typeof s === 'number' ? V(s, s, s) : V(...s);
  return new THREE.Matrix4().compose(V(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2], 'YXZ')), sc);
}

function flipWinding(g: THREE.BufferGeometry) {
  for (const a of Object.values(g.attributes) as THREE.BufferAttribute[]) {
    const n = a.itemSize, arr = a.array;
    for (let i = 0; i < a.count; i += 3) for (let k = 0; k < n; k++) {
      const x = (i + 1) * n + k, y = (i + 2) * n + k, t = arr[x]; arr[x] = arr[y]; arr[y] = t;
    }
  }
}

/** Makes a closed shape face outwards whatever order its stations were given in. */
export function orient(g: THREE.BufferGeometry) {
  const q = prep(g), p = q.attributes.position, n = q.attributes.normal, c = V(), a = V(), b = V();
  for (let i = 0; i < p.count; i++) c.add(a.fromBufferAttribute(p, i));
  c.divideScalar(p.count); let s = 0;
  for (let i = 0; i < p.count; i++) s += a.fromBufferAttribute(p, i).sub(c).dot(b.fromBufferAttribute(n, i));
  if (s < 0) { flipWinding(q); for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); }
  return q;
}

/** Collects geometry by material and bakes it down to one mesh per material. */
export class Parts {
  private bins = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];
  push(m: THREE.Matrix4) { this.stack.push(this.top.clone().multiply(m)); return this; }
  pop() { this.stack.pop(); return this; }
  get top() { return this.stack[this.stack.length - 1]; }
  add(mat: THREE.Material, g: THREE.BufferGeometry, p: P3 = [0, 0, 0], r: P3 = [0, 0, 0], s: P3 | number = 1) {
    const q = prep(g), m = this.top.clone().multiply(mat4(p, r, s));
    q.applyMatrix4(m);
    if (m.determinant() < 0) flipWinding(q);
    if (!this.bins.has(mat)) this.bins.set(mat, []);
    this.bins.get(mat)!.push(q);
    return this;
  }
  geometry(): THREE.BufferGeometry { return mergeGeometries([...this.bins.values()].flat())!; }
  build(name: string, shadows = true): THREE.Group {
    const grp = new THREE.Group(); grp.name = name;
    for (const [m, gs] of this.bins) {
      const mesh = new THREE.Mesh(mergeGeometries(gs)!, m);
      mesh.name = `${name}:${m.name}`;
      mesh.castShadow = shadows && !m.transparent && !/thread|^m(Blue|Navy|Red)|ambient|chrome/.test(m.name); mesh.receiveShadow = !m.transparent;
      grp.add(mesh);
    }
    return grp;
  }
}
