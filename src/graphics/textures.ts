import * as THREE from 'three';
import { rng } from '../util/geo';

export const manager = new THREE.LoadingManager();
const loader = new THREE.TextureLoader(manager);
const cache = new Map<string, THREE.Texture>();
let maxAniso = 8;
export const setAnisotropy = (n: number) => { maxAniso = n; };

/** Photoscanned CC0 texture. Suffix: _c colour, _n normal (GL), _r occlusion/roughness/metal. */
export function scan(name: string, repeat = 1): THREE.Texture {
  const key = `${name}@${repeat}`;
  let t = cache.get(key);
  if (!t) {
    t = loader.load(`${import.meta.env.BASE_URL}textures/${name}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = maxAniso;
    if (name.endsWith('_c')) t.colorSpace = THREE.SRGBColorSpace;
    cache.set(key, t);
  }
  return t;
}

function dataTex(w: number, h: number, f: (x: number, y: number, o: Uint8Array, i: number) => void, srgb = false) {
  const d = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) f(x, y, d, (y * w + x) * 4);
  const t = new THREE.DataTexture(d, w, h);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = maxAniso; t.needsUpdate = true;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function normalFromHeight(h: Float32Array, n: number, strength: number) {
  return dataTex(n, n, (x, y, o, i) => {
    const X = (a: number) => (a + n) % n;
    const dx = (h[y * n + X(x + 1)] - h[y * n + X(x - 1)]) * strength, dy = (h[X(y + 1) * n + x] - h[X(y - 1) * n + x]) * strength;
    const l = Math.hypot(dx, dy, 1);
    o[i] = (-dx / l * 0.5 + 0.5) * 255; o[i + 1] = (-dy / l * 0.5 + 0.5) * 255; o[i + 2] = (1 / l * 0.5 + 0.5) * 255; o[i + 3] = 255;
  });
}

function tileNoise(n: number, cells: number, seed: number) {
  const r = rng(seed), g = Float32Array.from({ length: cells * cells }, () => r());
  return (x: number, y: number) => {
    const fx = (x / n) * cells, fy = (y / n) * cells, ix = Math.floor(fx), iy = Math.floor(fy);
    const sx = (fx - ix) ** 2 * (3 - 2 * (fx - ix)), sy = (fy - iy) ** 2 * (3 - 2 * (fy - iy));
    const q = (a: number, b: number) => g[(b % cells) * cells + (a % cells)];
    return (q(ix, iy) * (1 - sx) + q(ix + 1, iy) * sx) * (1 - sy) + (q(ix, iy + 1) * (1 - sx) + q(ix + 1, iy + 1) * sx) * sy;
  };
}
const fbmF = (n: number, base: number, oct: number, seed: number) => {
  const l = Array.from({ length: oct }, (_, k) => tileNoise(n, base << k, seed + k * 17));
  return (x: number, y: number) => { let a = 0.5, s = 0, w = 0; for (const f of l) { s += f(x, y) * a; w += a; a *= 0.5; } return s / w; };
};

/** R: soft fbm, G: second fbm, B: high frequency fbm, A: white noise. Tileable. */
export function noiseTexture() {
  const n = 256, a = fbmF(n, 4, 6, 1), b = fbmF(n, 4, 6, 99), c = fbmF(n, 32, 3, 7), r = rng(5);
  return dataTex(n, n, (x, y, o, i) => { o[i] = a(x, y) * 255; o[i + 1] = b(x, y) * 255; o[i + 2] = c(x, y) * 255; o[i + 3] = r() * 255; });
}

/** Pebbled Merino leather: Worley cells with creases between them. */
export function leatherNormal(cells = 46, strength = 2.6) {
  const n = 512, r = rng(11), px = new Float32Array(cells * cells), py = new Float32Array(cells * cells);
  for (let i = 0; i < px.length; i++) { px[i] = r(); py[i] = r(); }
  const h = new Float32Array(n * n), f = fbmF(n, 16, 4, 3);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x / n) * cells, v = (y / n) * cells, iu = Math.floor(u), iv = Math.floor(v);
    let a = 9, b = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const q = ((iv + j + cells) % cells) * cells + ((iu + i + cells) % cells);
      const d = Math.hypot(iu + i + px[q] - u, iv + j + py[q] - v);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    const e = Math.min(1, (b - a) * 2.6);
    h[y * n + x] = Math.sqrt(e) * 0.8 + f(x, y) * 0.5;
  }
  return normalFromHeight(h, n, strength);
}

/** 2x2 twill carbon weave. Returns colour and normal maps; each tow has its own curvature and fibre striations. */
export function carbon() {
  const n = 512, tows = 16, c = n / tows, r = rng(8), str = Float32Array.from({ length: n }, () => r());
  const h = new Float32Array(n * n), col = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = Math.floor(x / c), j = Math.floor(y / c), warp = ((i + j) & 3) < 2;
    const across = warp ? (x % c) / c : (y % c) / c;
    // position along the float (two cells long) gives the over/under dive
    const run = warp ? (((y / c - (4 - (i & 3))) % 4) + 8) % 4 : (((x / c - (2 - (j & 3))) % 4) + 8) % 4;
    const along = Math.min(1, Math.max(0, run / 2));
    const fib = str[warp ? x : (y * 7) % n];
    h[y * n + x] = Math.sqrt(Math.max(0, 1 - (across * 2 - 1) ** 2)) * 1.1 + Math.sin(along * Math.PI) * 0.6 + fib * 0.12;
    col[y * n + x] = (warp ? 0.62 : 0.3) * (0.75 + 0.25 * fib) * (0.55 + 0.45 * Math.sin(across * Math.PI));
  }
  return {
    map: dataTex(n, n, (x, y, o, i) => { const v = 14 + col[y * n + x] * 62; o[i] = v; o[i + 1] = v; o[i + 2] = v * 1.03; o[i + 3] = 255; }, true),
    normal: normalFromHeight(h, n, 1.5),
  };
}

export function brushed() {
  const n = 512, r = rng(21), line = Float32Array.from({ length: n }, () => r());
  const h = new Float32Array(n * n), f = fbmF(n, 4, 5, 31);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) h[y * n + x] = line[y] * 0.6 + line[(y * 3 + (x >> 7)) % n] * 0.25 + f(x, y) * 0.1;
  return { normal: normalFromHeight(h, n, 0.5), rough: dataTex(n, n, (x, y, o, i) => { const v = 120 + h[y * n + x] * 110; o[i] = 255; o[i + 1] = v; o[i + 2] = 255; o[i + 3] = 255; }) };
}

/** Perforated seat leather, tile = 4 x 4 holes. */
export function perforated() {
  const n = 256, c = n / 4, h = new Float32Array(n * n), f = fbmF(n, 16, 3, 41);
  const hole = (x: number, y: number) => { const row = Math.floor(y / c), ox = row & 1 ? c / 2 : 0; const u = ((x + ox) % c) - c / 2, v = (y % c) - c / 2; return Math.hypot(u, v) / c; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) h[y * n + x] = Math.min(1, Math.max(0, (hole(x, y) - 0.1) * 9)) * 2 + f(x, y) * 0.6;
  return {
    normal: normalFromHeight(h, n, 1.6),
    map: dataTex(n, n, (x, y, o, i) => { const v = 255 * (0.12 + 0.88 * Math.min(1, Math.max(0, (hole(x, y) - 0.11) * 12))); o[i] = o[i + 1] = o[i + 2] = v; o[i + 3] = 255; }, true),
  };
}

export function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgb = true) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv); t.anisotropy = maxAniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Cluster of leaves with transparent background, used on tree cards. */

/** Low-beam pattern: flat cut-off with the kerb-side kink, used as a projector cookie. */
export function headlightCookie() {
  return canvasTex(512, 512, c => {
    const im = c.createImageData(512, 512);
    for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
      const u = (x - 256) / 256, v = (y - 256) / 256;
      const cut = -0.015 - Math.min(0.055, Math.max(0, u - 0.02) * 0.27);
      const above = Math.min(1, Math.max(0, (v - cut + 0.02) * 15));
      const hot = Math.exp(-((u * u) / 0.16 + ((v - 0.05) ** 2) / 0.012));
      const wide = Math.exp(-((u * u) / 0.42 + ((v - 0.12) ** 2) / 0.09));
      const near = Math.exp(-((u * u) / 0.3 + ((v - 0.35) ** 2) / 0.1)) * 0.3;
      let l = above * (hot * 0.9 + wide * 0.30 + near * 0.5) * (1 - 0.72 * Math.min(1, Math.max(0, v * 2.1))) + 0.045 * Math.exp(-(u * u * 1.6 + v * v * 3.2));
      l *= 1 - Math.min(1, Math.max(0, (Math.hypot(u, v) - 0.75) * 4));
      const i = (y * 512 + x) * 4, k = Math.min(255, l * 255);
      im.data[i] = k; im.data[i + 1] = k; im.data[i + 2] = k; im.data[i + 3] = 255;
    }
    c.putImageData(im, 0, 0);
  }, false);
}

export function glowSprite() {
  return canvasTex(256, 256, c => {
    const g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.06, 'rgba(255,255,255,.55)'); g.addColorStop(0.22, 'rgba(255,255,255,.12)'); g.addColorStop(0.55, 'rgba(255,255,255,.025)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, 256, 256);
  });
}
