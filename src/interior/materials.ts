import * as THREE from 'three';
import { brushed, canvasTex, carbon, leatherNormal, perforated, scan } from '../graphics/textures';
import { prep } from '../util/geo';
import { skin } from './skin';

const rep = (t: THREE.Texture, metres: number) => { const q = t.clone(); q.wrapS = q.wrapT = THREE.RepeatWrapping; q.repeat.set(1 / metres, 1 / metres); q.needsUpdate = true; return q; };
const vec = (n: number) => new THREE.Vector2(n, n);

/** Every cabin material. Geometry UVs are in metres, so texture tiles are given their real physical size here. */
export function cabinMaterials() {
  const grain = leatherNormal(), cb = carbon(), br = brushed(), pf = perforated(), S = THREE.DoubleSide;
  const std = (name: string, p: THREE.MeshStandardMaterialParameters) => { const m = new THREE.MeshStandardMaterial({ side: S, ...p }); m.name = name; return m; };
  const phy = (name: string, p: THREE.MeshPhysicalMaterialParameters) => { const m = new THREE.MeshPhysicalMaterial({ side: S, ...p }); m.name = name; return m; };
  const suedeN = scan('suede_n', 9), carpetN = scan('carpet_n', 5);
  const M = {
    leather: std('leather', { color: 0x242427, roughness: 0.50, normalMap: rep(grain, 0.050), normalScale: vec(0.80) }),
    leatherWheel: std('leatherWheel', { color: 0x1d1d20, roughness: 0.42, normalMap: rep(grain, 0.040), normalScale: vec(0.60) }),
    wheelPerf: std('wheelPerf', { color: 0x202023, map: rep(pf.map, 0.0135), roughness: 0.52, normalMap: rep(pf.normal, 0.0135), normalScale: vec(0.8) }),
    tan: std('tan', { color: 0x7e4a2e, roughness: 0.48, normalMap: rep(grain, 0.050), normalScale: vec(0.85) }),
    tanPerf: std('tanPerf', { color: 0x814d30, map: rep(pf.map, 0.021), roughness: 0.54, normalMap: rep(pf.normal, 0.021), normalScale: vec(0.9) }),
    plastic: std('plastic', { color: 0x1a1b1e, roughness: 0.70, normalMap: rep(grain, 0.022), normalScale: vec(0.28) }),
    satin: std('satin', { color: 0x15161a, roughness: 0.40 }),
    piano: phy('piano', { color: 0x050506, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.03 }),
    carbon: phy('carbon', { map: rep(cb.map, 0.034), normalMap: rep(cb.normal, 0.034), normalScale: vec(0.55), roughness: 0.38, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.035 }),
    alu: std('alu', { color: 0xaeb0b4, metalness: 1, roughness: 0.42, roughnessMap: rep(br.rough, 0.05), normalMap: rep(br.normal, 0.05), normalScale: vec(0.3) }),
    chrome: std('chrome', { color: 0xc9ccd0, metalness: 1, roughness: 0.12 }),
    darkChrome: std('darkChrome', { color: 0x3a3b3f, metalness: 1, roughness: 0.24 }),
    suede: phy('suede', { color: 0x212226, roughness: 0.95, normalMap: suedeN, normalScale: vec(0.8), sheen: 0.6, sheenRoughness: 0.45, sheenColor: new THREE.Color(0x3a3c42) }),
    carpet: std('carpet', { color: 0x55555b, roughness: 1, normalMap: carpetN, normalScale: vec(1.2) }),
    rubber: std('rubber', { color: 0x0b0b0c, roughness: 0.85 }),
    thread: std('thread', { color: 0xb08a68, roughness: 0.8 }), threadDark: std('threadDark', { color: 0x2c2c30, roughness: 0.8 }),
    mBlue: std('mBlue', { color: 0x3d8fd6, roughness: 0.7 }), mNavy: std('mNavy', { color: 0x1c2f7d, roughness: 0.7 }), mRed: std('mRed', { color: 0xcf1a22, roughness: 0.7 }),
    redBtn: phy('redBtn', { color: 0xa50d12, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.12, emissive: 0x500406, emissiveIntensity: 0.5 }),
    belt: std('belt', { color: 0x141518, roughness: 0.85, normalMap: rep(br.normal, 0.02) }),
    paint: phy('paint', { color: 0x081f4a, metalness: 0.75, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.03 }),
    snow: std('snow', { color: 0xd8dee8, roughness: 0.95, normalMap: scan('snow_n', 3) }),
    black: std('black', { color: 0x020202, roughness: 0.95 }),
    ambient: Object.assign(new THREE.MeshBasicMaterial({ color: 0xffffff }), { name: 'ambient' }),
  };
  const wear: [THREE.Material, number, number?][] = [[M.leather, 0.15, 0.14], [M.leatherWheel, 0.26, 0.07], [M.wheelPerf, 0.30, 0.05], [M.tan, 0.20, 0.20], [M.tanPerf, 0.28, 0.14], [M.plastic, 0.22], [M.satin, 0.26], [M.piano, 0.20], [M.carbon, 0.16], [M.alu, 0.22], [M.chrome, 0.10], [M.darkChrome, 0.16], [M.suede, 0.10, 0.12], [M.carpet, 0.05, 0.25], [M.rubber, 0.15], [M.thread, 0.10], [M.redBtn, 0.16], [M.belt, 0.10]];
  for (const [m, r, w] of wear) skin(m, r, w ?? 0);
  return M;
}
export type CabinMaterials = ReturnType<typeof cabinMaterials>;

/** All printed and backlit symbols live in one atlas and one draw call. */
export class Labels {
  readonly material: THREE.MeshStandardMaterial; private c: CanvasRenderingContext2D; private x = 4; private y = 4; private row = 0; private tex: THREE.CanvasTexture; private N = 2048;
  constructor() {
    let ctx!: CanvasRenderingContext2D; this.tex = canvasTex(this.N, this.N, c => { ctx = c; }); this.c = ctx;
    this.material = new THREE.MeshStandardMaterial({ map: this.tex, transparent: true, depthWrite: false, roughness: 0.6, emissive: 0xffffff, emissiveMap: this.tex, emissiveIntensity: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide }); this.material.name = 'labels';
  }
  /** Plane of w x h metres whose face is painted by draw() in a pw x ph pixel box centred on 0,0. */
  plane(w: number, h: number, draw: (c: CanvasRenderingContext2D, pw: number, ph: number) => void, res = 5200) {
    const pw = Math.min(700, Math.ceil(w * res)), ph = Math.min(700, Math.ceil(h * res)), N = this.N;
    if (this.x + pw + 4 > N) { this.x = 4; this.y += this.row + 4; this.row = 0; } this.row = Math.max(this.row, ph);
    if (this.y + ph > N) console.warn('label atlas full');
    const c = this.c; c.save(); c.translate(this.x + pw / 2, this.y + ph / 2); c.beginPath(); c.rect(-pw / 2, -ph / 2, pw, ph); c.clip(); c.fillStyle = c.strokeStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineCap = c.lineJoin = 'round'; draw(c, pw, ph); c.restore();
    const g = prep(new THREE.PlaneGeometry(w, h)), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, (this.x + u.getX(i) * pw) / N, 1 - (this.y + (1 - u.getY(i)) * ph) / N);
    this.x += pw + 4; this.tex.needsUpdate = true; return g;
  }
  text(t: string, h: number, o: { col?: string; weight?: number; ratio?: number; italic?: boolean } = {}) {
    const w = h * (o.ratio ?? Math.max(1, t.length * 0.68));
    return this.plane(w, h, (c, _pw, ph) => { c.fillStyle = o.col ?? '#fff'; c.font = `${o.italic ? 'italic ' : ''}${o.weight ?? 600} ${ph * 0.82}px "Segoe UI",Arial,sans-serif`; c.fillText(t, 0, ph * 0.05); });
  }
}

/** M stripes and letter. */
export function drawM(c: CanvasRenderingContext2D, w: number, h: number, num = '') {
  const s = h / 100; c.save(); c.scale(s, s); c.translate(num ? -62 : -22, 0);
  ['#53a5e0', '#1d2f86', '#d5232b'].forEach((q, i) => { c.fillStyle = q; const x = -42 + i * 17; c.beginPath(); c.moveTo(x + 9, -38); c.lineTo(x + 25, -38); c.lineTo(x + 7, 38); c.lineTo(x - 9, 38); c.fill(); });
  c.fillStyle = '#eef0f3'; c.beginPath(); c.moveTo(24, -38); c.lineTo(46, -38); c.lineTo(53, 6); c.lineTo(78, -38); c.lineTo(102, -38); c.lineTo(84, 38); c.lineTo(64, 38); c.lineTo(75, -8); c.lineTo(50, 38); c.lineTo(42, 38); c.lineTo(33, -8); c.lineTo(24, 38); c.lineTo(5, 38); c.fill();
  if (num) { c.font = 'italic 800 100px "Segoe UI",Arial'; c.textAlign = 'left'; c.fillText(num, 106, 4); }
  c.restore(); void w;
}

/** Roundel drawn for the steering wheel boss. */
export function roundelTexture() {
  return canvasTex(512, 512, c => {
    c.translate(256, 256); const disc = (r: number, f: string | CanvasGradient) => { c.fillStyle = f; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); };
    const ring = c.createLinearGradient(-200, -200, 200, 200); ring.addColorStop(0, '#f4f5f7'); ring.addColorStop(0.5, '#8d9095'); ring.addColorStop(1, '#e6e8ea');
    disc(256, ring); disc(240, '#0b0b0d'); disc(150, ring); disc(140, '#f3f4f5'); c.fillStyle = '#1c78c0'; for (const a of [-Math.PI / 2 - Math.PI / 2, 0]) { c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 140, a, a + Math.PI / 2); c.fill(); }
    c.fillStyle = '#f5f6f7'; c.font = '700 78px "Segoe UI",Arial'; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const [t, a] of [['B', -0.72], ['M', 0], ['W', 0.72]] as [string, number][]) { c.save(); c.rotate(a); c.translate(0, -194); c.fillText(t, 0, 2); c.restore(); }
  });
}
