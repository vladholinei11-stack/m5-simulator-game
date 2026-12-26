import * as THREE from 'three';
import type { VehicleState } from '../vehicle/Vehicle';
import type { Track } from '../environment/Track';
import { CENTER, CLUSTER } from './Dashboard';
import { drawM } from './materials';

export interface PanelInfo { lights: number; left: boolean; right: boolean; time: number; temp: number; units: 'kmh' | 'mph'; ambient: string; s: number; snow: number; }
const FONT = '"Segoe UI",Arial,sans-serif';
export const MODES = [{ name: 'COMFORT', c: '#5fb2ff' }, { name: 'SPORT', c: '#ff5a2e' }, { name: 'SPORT PLUS', c: '#ff2338' }];

/** CPU-side canvas: it uploads without a GPU read-back, which would stall the frame. */
function soft(w: number, h: number, k: number) {
  const e = document.createElement('canvas'); e.width = w; e.height = h; const c = e.getContext('2d', { willReadFrequently: true })!; c.scale(k, k);
  const t = new THREE.CanvasTexture(e); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return { c, t };
}

/** Digital instruments and the centre screen, painted to canvases that light up the cabin materials. */
export class Displays {
  readonly group = new THREE.Group(); private a!: CanvasRenderingContext2D; private b!: CanvasRenderingContext2D; private ta: THREE.CanvasTexture; private tb: THREE.CanvasTexture; private ma: THREE.MeshPhysicalMaterial; private mb: THREE.MeshPhysicalMaterial;
  private t1 = 0; private t2 = 0; private path: [number, number][] = []; private boot = 0;
  constructor(private track: Track) {
    const A = soft(1024, 384, 0.8), B = soft(1024, 366, 0.8); this.a = A.c; this.ta = A.t; this.b = B.c; this.tb = B.t;
    const mk = (t: THREE.Texture) => new THREE.MeshPhysicalMaterial({ color: 0x030304, roughness: 0.42, specularIntensity: 0.35, clearcoat: 0.32, clearcoatRoughness: 0.05, emissive: 0xffffff, emissiveMap: t });
    this.ma = mk(this.ta); this.mb = mk(this.tb);
    for (const [d, m] of [[CLUSTER, this.ma], [CENTER, this.mb]] as const) { const q = new THREE.Mesh(new THREE.PlaneGeometry(d.w, d.h), m); q.position.set(...d.pos); q.rotation.set(d.rot[0], d.rot[1], 0, 'YXZ'); q.translateZ(0.0012); this.group.add(q); }
    for (let i = 0; i < track.n; i += 6) this.path.push([track.x[i], track.z[i]]);
  }
  update(dt: number, v: VehicleState, p: PanelInfo, night: number, force = false) {
    this.boot = Math.min(1, this.boot + dt * 0.8); const lum = 1.0 + (1 - night) * 2.2; this.ma.emissiveIntensity = lum; this.mb.emissiveIntensity = lum * 0.85;
    this.t1 -= dt; this.t2 -= dt; if (this.t1 <= 0 || force) { this.t1 = 1 / 24; this.cluster(v, p); this.ta.needsUpdate = true; } if (this.t2 <= 0 || force) { this.t2 = 0.25; this.center(v, p); this.tb.needsUpdate = true; }
  }

  private dial(c: CanvasRenderingContext2D, cx: number, cy: number, r: number, k: number, max: number, step: number, mirror: boolean, acc: string, red: number, lab: (n: number) => string) {
    const A0 = Math.PI * 0.75, A1 = Math.PI * 1.72, ang = (f: number) => (mirror ? Math.PI - (A0 + (A1 - A0) * f) : A0 + (A1 - A0) * f);
    const arc = (f0: number, f1: number, rr: number, w: number, s: string | CanvasGradient) => { c.strokeStyle = s; c.lineWidth = w; c.beginPath(); c.arc(cx, cy, rr, ang(f0), ang(f1), mirror); c.stroke(); };
    c.lineCap = 'butt'; arc(0, 1, r + 9, 2, 'rgba(255,255,255,.34)'); arc(0, 1, r - 26, 40, 'rgba(255,255,255,.035)'); if (red < 1) arc(red, 1, r + 1, 11, '#d2121f');
    const g = c.createRadialGradient(cx, cy, r * 0.62, cx, cy, r); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, acc); c.globalAlpha = 0.62; arc(0, Math.max(0.001, k), r - 28, 56, g); c.globalAlpha = 1;
    const n = Math.round(max / step); for (let i = 0; i <= n * 2; i++) { const f = i / (n * 2), a = ang(f), big = i % 2 === 0, R = r + 6; c.strokeStyle = f >= red ? '#ff4a52' : '#fff'; c.lineWidth = big ? 4 : 2; c.beginPath(); c.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); c.lineTo(cx + Math.cos(a) * (R - (big ? 20 : 11)), cy + Math.sin(a) * (R - (big ? 20 : 11))); c.stroke(); if (big) { c.fillStyle = f >= red ? '#ff6a70' : '#e9edf2'; c.font = `600 21px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(lab(i / 2), cx + Math.cos(a) * (r - 38), cy + Math.sin(a) * (r - 38)); } }
    const a = ang(Math.min(1.01, k)); c.save(); c.translate(cx, cy); c.rotate(a); c.fillStyle = acc; c.globalAlpha = 0.5; c.fillRect(r * 0.6, -5, r * 0.4 + 6, 10); c.globalAlpha = 1; c.fillStyle = '#fff'; c.beginPath(); c.moveTo(r * 0.60, -2.6); c.lineTo(r + 7, -1.2); c.lineTo(r + 7, 1.2); c.lineTo(r * 0.60, 2.6); c.fill(); c.restore();
  }

  private cluster(v: VehicleState, p: PanelInfo) {
    const c = this.a, W = 1280, H = 480, m = MODES[v.mode], mph = p.units === 'mph', sp = Math.abs(v.speed) * (mph ? 2.23694 : 3.6), e = this.boot < 1 ? Math.sin(this.boot * Math.PI) : 0;
    c.globalAlpha = 1; c.fillStyle = '#020204'; c.fillRect(0, 0, W, H); const bg = c.createLinearGradient(0, H, 0, 0); bg.addColorStop(0, m.c + '30'); bg.addColorStop(0.5, 'rgba(0,0,0,0)'); c.fillStyle = bg; c.fillRect(0, 0, W, H);
    const mx = mph ? 200 : 330; this.dial(c, 262, 262, 196, Math.max(e, sp / mx), mx, mph ? 20 : 30, false, m.c, 2, n => String(n * (mph ? 20 : 30))); const cut = v.cold ? 6 / 8 : 7.0 / 8; this.dial(c, W - 262, 262, 196, Math.max(e, v.rpm / 8000), 8, 1, true, m.c, cut, n => String(n));
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.font = `300 104px ${FONT}`; c.fillText(String(Math.round(sp)), 262, 262); c.font = `600 20px ${FONT}`; c.fillStyle = '#a9b3bf'; c.fillText(mph ? 'mph' : 'km/h', 262, 328);
    c.fillStyle = '#fff'; c.font = `300 100px ${FONT}`; c.fillText(v.gearLabel, W - 262, 258); c.font = `600 20px ${FONT}`; c.fillStyle = '#a9b3bf'; c.fillText('x1000 r/min', W - 262, 328);
    // middle panel
    c.strokeStyle = 'rgba(255,255,255,.10)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(500, 66); c.lineTo(478, 410); c.moveTo(780, 66); c.lineTo(802, 410); c.stroke();
    c.save(); c.translate(618, 108); drawM(c, 100, 40, '5'); c.restore(); c.fillStyle = m.c; c.font = `700 25px ${FONT}`; c.fillText(m.name, 640, 168); c.fillStyle = '#dfe5ec'; c.font = `600 19px ${FONT}`; c.fillText(v.mode === 2 ? '4WD SPORT' : 'M xDRIVE 4WD', 640, 200);
    // g-force
    const gx = 640, gy = 290; c.strokeStyle = 'rgba(255,255,255,.22)'; for (const r of [26, 52]) { c.beginPath(); c.arc(gx, gy, r, 0, 7); c.stroke(); } c.beginPath(); c.moveTo(gx - 60, gy); c.lineTo(gx + 60, gy); c.moveTo(gx, gy - 60); c.lineTo(gx, gy + 60); c.stroke(); c.fillStyle = m.c; c.beginPath(); c.arc(gx + Math.max(-1.2, Math.min(1.2, -v.latG)) * 52, gy + Math.max(-1.2, Math.min(1.2, v.longG)) * 52, 8, 0, 7); c.fill(); c.fillStyle = '#8e98a4'; c.font = `600 16px ${FONT}`; c.fillText(Math.hypot(v.latG, v.longG).toFixed(2) + ' g', gx, 366);
    // fuel and coolant
    const bar = (x: number, f: number, l: string, r: string, col: string) => { c.fillStyle = 'rgba(255,255,255,.14)'; c.fillRect(x, 438, 150, 6); c.fillStyle = col; c.fillRect(x, 438, 150 * f, 6); c.fillStyle = '#aeb7c1'; c.font = `600 17px ${FONT}`; c.textAlign = 'left'; c.fillText(l, x, 422); c.textAlign = 'right'; c.fillText(r, x + 150, 422); c.textAlign = 'center'; };
    bar(186, v.fuel, '⛽', `${Math.round(v.fuel * 620)} km`, v.fuel < 0.12 ? '#ffb000' : '#fff'); bar(W - 336, v.oil / 150, 'OIL', `${Math.round(v.oil)}°`, '#fff');
    const hh = String(Math.floor(p.time)).padStart(2, '0'), mm = String(Math.floor((p.time % 1) * 60)).padStart(2, '0'); c.fillStyle = '#d5dbe2'; c.font = `600 21px ${FONT}`; c.fillText(`${hh}:${mm}`, 574, 440); c.fillText(`${p.temp}°C`, 706, 440);
    // telltales
    const tel = (x: number, y: number, t: string, col: string, on: boolean, s = 28) => { if (!on && e < 0.3) return; c.fillStyle = col; c.font = `700 ${s}px ${FONT}`; c.fillText(t, x, y); };
    const arrow = (x: number, d: number, on: boolean) => { if (!on && e < 0.3) return; c.fillStyle = '#27e05c'; c.beginPath(); c.moveTo(x + d * 24, 40); c.lineTo(x, 18); c.lineTo(x, 31); c.lineTo(x - d * 20, 31); c.lineTo(x - d * 20, 49); c.lineTo(x, 49); c.lineTo(x, 62); c.fill(); };
    arrow(520, -1, p.left); arrow(760, 1, p.right); tel(588, 40, '≣D', '#33d66a', p.lights === 1); tel(588, 40, '≣D', '#3d8bff', p.lights === 2); tel(640, 40, '❄', '#9fd4ff', p.temp < 3); tel(692, 40, '(P)', '#ff3a34', v.handbrake > 0.1 || v.gearLabel === 'P', 24); tel(504, 440, 'DSC', '#ffb21e', v.tc, 20); tel(776, 440, 'ABS', '#ffb21e', v.abs, 20);
  }

  private center(v: VehicleState, p: PanelInfo) {
    const c = this.b, W = 1280, H = 458, m = MODES[v.mode]; c.fillStyle = '#030407'; c.fillRect(0, 0, W, H); c.textBaseline = 'middle';
    // moving map, heading up
    c.save(); c.beginPath(); c.rect(0, 52, 780, 354); c.clip(); const g = c.createLinearGradient(0, 52, 0, 406); g.addColorStop(0, '#0a1018'); g.addColorStop(1, '#0e1620'); c.fillStyle = g; c.fillRect(0, 0, 780, 458);
    const s = this.track.wrap(p.s), i = Math.floor(s) % this.track.n; c.translate(390, 292); c.scale(1.25, 1.25); c.rotate(-Math.atan2(this.track.tx[i], -this.track.tz[i])); c.translate(-this.track.x[i], -this.track.z[i]);
    c.fillStyle = '#0f1f1a'; for (let k = 0; k < this.path.length; k += 9) { c.beginPath(); c.arc(this.path[k][0] + 60 * Math.sin(k), this.path[k][1] + 60 * Math.cos(k * 1.7), 26, 0, 7); c.fill(); }
    c.lineJoin = 'round'; const draw = () => { c.beginPath(); this.path.forEach((q, k) => (k ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]))); c.closePath(); c.stroke(); }; c.strokeStyle = '#2d3947'; c.lineWidth = 17; draw(); c.strokeStyle = m.c; c.lineWidth = 7; draw(); c.restore();
    c.save(); c.translate(390, 292); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, -19); c.lineTo(14, 15); c.lineTo(0, 7); c.lineTo(-14, 15); c.fill(); c.restore();
    c.textAlign = 'left'; c.fillStyle = 'rgba(3,4,7,.78)'; c.fillRect(18, 70, 224, 74); c.fillStyle = '#fff'; c.font = `600 25px ${FONT}`; const k = Math.max(...[30, 60, 90].map(d => Math.abs(this.track.curvature(s + d)))); c.fillText(k > 0.012 ? 'Крутой поворот' : k > 0.006 ? 'Поворот' : 'Прямо', 34, 94); c.fillStyle = '#93a0ae'; c.font = `500 19px ${FONT}`; c.fillText('Лесная дорога', 34, 124);
    // header and tiles
    c.fillStyle = '#05070b'; c.fillRect(0, 0, W, 52); c.fillStyle = '#e6eaef'; c.font = `600 22px ${FONT}`; c.fillText('Навигация', 22, 27); c.textAlign = 'right'; c.fillText(`${String(Math.floor(p.time)).padStart(2, '0')}:${String(Math.floor((p.time % 1) * 60)).padStart(2, '0')}   ${p.temp}°C   LTE`, W - 22, 27); c.textAlign = 'left';
    const tile = (y: number, h: number, t: string) => { c.fillStyle = '#0a0e15'; c.fillRect(798, y, 464, h); c.fillStyle = m.c; c.fillRect(798, y, 4, h); c.fillStyle = '#8b97a5'; c.font = `600 17px ${FONT}`; c.fillText(t, 822, y + 24); };
    tile(70, 160, 'M SETUP'); c.fillStyle = '#fff'; [['Двигатель', m.name], ['Привод', v.mode === 2 ? '4WD SPORT' : '4WD'], ['DSC', v.assists ? (v.mode === 2 ? 'MDM' : 'ON') : 'OFF']].forEach((q, n) => { c.font = `500 21px ${FONT}`; c.fillStyle = '#c3cbd5'; c.fillText(q[0], 822, 126 + n * 33); c.textAlign = 'right'; c.fillStyle = '#fff'; c.font = `700 21px ${FONT}`; c.fillText(q[1], 1240, 126 + n * 33); c.textAlign = 'left'; });
    tile(246, 160, 'ШИНЫ · СЦЕПЛЕНИЕ'); v.wheels.forEach((w, n) => { const x = 850 + (n % 2) * 205, y = 300 + Math.floor(n / 2) * 60, sl = Math.min(1, w.slip * 1.5); c.fillStyle = `hsl(${140 - sl * 140},75%,48%)`; c.fillRect(x, y - 14, 13, 38); c.fillStyle = '#fff'; c.font = `600 21px ${FONT}`; c.fillText(`${(2.3 + n * 0.03).toFixed(1)} bar`, x + 26, y + 6); });
    c.fillStyle = '#05070b'; c.fillRect(0, 406, W, 52); ['Медиа', 'Телефон', 'Карта', 'Машина', 'Приложения'].forEach((t, n) => { c.fillStyle = n === 2 ? '#fff' : '#8290a0'; c.font = `600 20px ${FONT}`; c.textAlign = 'center'; c.fillText(t, 130 + n * 255, 432); if (n === 2) { c.fillStyle = m.c; c.fillRect(80 + n * 255, 452, 100, 4); } });
  }
}
