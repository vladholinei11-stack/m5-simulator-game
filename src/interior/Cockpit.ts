import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Settings } from '../core/Settings';
import type { Environment } from '../environment/Environment';
import type { Graphics } from '../graphics/Graphics';
import type { VehicleState } from '../vehicle/Vehicle';
import { damp, Parts, smooth, V } from '../util/geo';
import { buildDashboard } from './Dashboard';
import { Displays, PanelInfo } from './Displays';
import { cabinMaterials, Labels } from './materials';
import { Mirrors } from './Mirrors';
import { GLOW } from './skin';
import { SteeringWheel } from './SteeringWheel';
import { buildConsole, buildDoor, buildExterior, buildFloor, buildPedals, buildSeat, buildUpper } from './Trim';
import { Windshield } from './Windshield';

export const AMBIENT = [{ name: 'M Blue', c: 0x2f6bff }, { name: 'Violet', c: 0x7a3cff }, { name: 'Orange', c: 0xff6a1e }, { name: 'White', c: 0xcfdcff }, { name: 'Red', c: 0xff1a2a }];

/** The whole interior, in car space. It is drawn as its own scene with its own lights, depth range and shadow maps. */
export class Cockpit {
  readonly M = cabinMaterials(); readonly labels = new Labels(); readonly wheel: SteeringWheel; readonly displays: Displays; readonly glass: Windshield; readonly mirrors: Mirrors; private pedals: ReturnType<typeof buildPedals>;
  private key = new THREE.DirectionalLight(0xffffff, 0); private spots: THREE.SpotLight[] = []; private screen = new THREE.PointLight(0x9fc4ff, 0, 1.4, 1.6); private bounce = new THREE.DirectionalLight(0xdfe9ff, 0);
  private keyCol = new THREE.Color(); private maskOf: [THREE.Mesh, THREE.Mesh][] = []; private interior: THREE.Object3D;

  constructor(private gfx: Graphics, private env: Environment, private settings: Settings) {
    const S = gfx.cabin, M = this.M, L = this.labels, P = new Parts();
    buildDashboard(P, M, L); buildConsole(P, M, L); buildDoor(P, M, L, -1); buildDoor(P, M, L, 1); buildUpper(P, M, L); buildSeat(P, M, L, -0.37); buildSeat(P, M, L, 0.37); buildFloor(P, M, L);
    S.add(P.build('interior')); const E = new Parts(); buildExterior(E, M); S.add(E.build('exterior'));
    this.wheel = new SteeringWheel(M, L); this.displays = new Displays(env.track); this.glass = new Windshield(M); this.mirrors = new Mirrors(M); this.pedals = buildPedals(M);
    S.add(this.wheel.group, this.displays.group, this.glass.group, this.mirrors.group, this.pedals.gas, this.pedals.brake);
    for (const root of [this.interior = S.getObjectByName('interior')!, S.getObjectByName('exterior')!, this.wheel.group, this.mirrors.group]) root.traverse(o => { // see Graphics.mask
      if (!(o instanceof THREE.Mesh) || /thread|labels|ambient|^m(Blue|Navy|Red)|chrome|black|redBtn/.test((o.material as THREE.Material).name)) return;
      const q = new THREE.Mesh(o.geometry); q.matrixAutoUpdate = false; q.frustumCulled = false; gfx.mask.add(q); this.maskOf.push([o, q]);
    });
    // sun and moon
    const k = this.key; k.castShadow = true; const c = k.shadow.camera; c.left = c.bottom = -1.75; c.right = c.top = 1.75; c.near = 0.5; c.far = 9; k.shadow.bias = -0.0006; k.shadow.normalBias = 0.006; k.shadow.radius = 2.2; k.target.position.set(0, 0.85, -0.45); S.add(k, k.target);
    // two passing street lamps, one ahead and one behind
    for (let i = 0; i < 2; i++) { const s = new THREE.SpotLight(0xffffff, 0, 60, 0.32, 0.5, 1.7); s.castShadow = true; s.shadow.mapSize.set(1024, 1024); s.shadow.camera.near = 2; s.shadow.bias = -0.0009; s.shadow.normalBias = 0.006; s.shadow.radius = 3; s.target.position.set(0, 0.9, -0.35); this.spots.push(s); S.add(s, s.target); }
    this.screen.position.set(-0.22, 0.97, -0.50); this.bounce.position.set(0, 0.9, -3); S.add(this.screen, this.bounce); this.bounce.target.position.set(0, 0.9, 0); S.add(this.bounce.target);
    this.applyQuality(); this.loadModel();
  }

  /**
   * Integration point for a licensed car scan: put public/models/m5-interior.glb in place and it replaces the static trim.
   * Expected frame: metres, +X right, +Y up, nose to -Z, origin on the ground at mid-wheelbase, driver's eye near (-0.37, 1.17, 0.12).
   */
  private async loadModel() {
    try {
      const url = `${import.meta.env.BASE_URL}models/m5-interior.glb`, head = await fetch(url, { method: 'HEAD' }); if (!head.ok || !/gltf|octet/.test(head.headers.get('content-type') ?? '')) return;
      const g = await new GLTFLoader().loadAsync(url); g.scene.traverse(o => { if (o instanceof THREE.Mesh) { o.castShadow = o.receiveShadow = true; } }); this.interior.visible = false; this.gfx.cabin.add(g.scene);
    } catch (e) { console.info('Using the built-in interior model.', e); }
  }
  applyQuality() { const q = this.settings.gfx; this.key.shadow.mapSize.set(q.cabinShadow, q.cabinShadow); this.key.shadow.map?.dispose(); this.key.shadow.map = null; this.mirrors.resize(q.mirrors); this.mirrors.every = { ultra: 2, high: 2, medium: 3, low: 4 }[this.settings.data.quality]; }

  update(dt: number, v: VehicleState, info: PanelInfo, car: { pos: THREE.Vector3; quat: THREE.Quaternion; s: number; dir: number }) {
    this.tick++; const { sky } = this.env, S = this.gfx.cabin, inv = car.quat.clone().invert(), night = sky.night;
    if (sky.cabinEnv) S.environment = sky.cabinEnv; S.environmentIntensity = 5.4 + 1.6 * night;
    this.key.position.copy(sky.lightDir).applyQuaternion(inv).multiplyScalar(4.5).add(this.key.target.position); this.key.color.copy(sky.lightColor); this.key.intensity = sky.lightIntensity * this.env.sunVisible; this.key.castShadow = this.key.intensity > 0.01;
    // passing lamps: light enters through the glass and sweeps across the trim
    const near = this.env.forest.nearest(car.s, 2, car.dir), on = smooth(0.35, 0.8, night); this.keyCol.copy(sky.lightColor).multiplyScalar(this.key.intensity);
    this.spots.forEach((s, i) => { const l = near[i], p = l.pos.clone().sub(car.pos).applyQuaternion(inv), d = p.length(); s.position.copy(p); s.color.copy(l.col); const w = on * 85 * (1 - smooth(34, 56, d)); s.intensity = w; s.castShadow = w > 0.5; s.shadow.autoUpdate = false; if (this.tick % 2 === i) s.shadow.needsUpdate = true; s.angle = Math.min(0.5, 1.9 / Math.max(4, d)); this.keyCol.add(tmp.copy(l.col).multiplyScalar(w / (4 + d * d) * smooth(6, -2, p.z))); });
    const beam = Math.min(1, info.lights); this.bounce.intensity = beam * night * 0.16;
    const ac = tmp.set(AMBIENT[this.settings.data.ambient % AMBIENT.length].c), al = 0.10 + night * 0.9; this.M.ambient.color.copy(ac).lerp(WHITE, 0.16).multiplyScalar(0.25 + 4.6 * al); GLOW.uFill.value.setRGB(1, 0.94 - 0.08 * night, 0.88 - 0.16 * night).multiplyScalar(0.075 + 1.2 * (1 - night)); GLOW.uGlow.value.copy(ac).multiplyScalar(0.05 + 0.72 * al);
    this.screen.intensity = night * 0.085; this.labels.material.emissiveIntensity = 0.03 + night * 0.62;
    this.wheel.update(v.steerAngle, info.left && !info.right ? -1 : info.right && !info.left ? 1 : 0, this.glass.mode !== 0 && this.glass.mode !== 4, dt, v.shifting); this.gas = damp(this.gas, v.throttle, 22, dt); this.brk = damp(this.brk, v.brake, 22, dt); this.pedals.gas.rotation.x = -0.72 - this.gas * 0.30; this.pedals.brake.rotation.x = -0.30 - this.brk * 0.20;
    for (const [o, q] of this.maskOf) { o.updateWorldMatrix(true, false); q.matrix.copy(o.matrixWorld); q.visible = o.parent!.visible; }
    this.displays.update(dt, v, info, night); void V;
  }
  private tick = 0; private gas = 0; private brk = 0;
  /** Runs between the world render and the cabin render. */
  offscreen(r: THREE.WebGLRenderer, dt: number, speed: number, car: THREE.Matrix4) {
    this.mirrors.render(r, this.gfx.world, car); this.glass.update(r, dt, this.env.weather.snow, speed, this.gfx.worldRT.texture, { w: this.gfx.w, h: this.gfx.h }, this.keyCol, amb.copy(this.env.sky.fogColor).multiplyScalar(0.8));
  }
}
const WHITE = new THREE.Color(0xffffff), tmp = new THREE.Color(), amb = new THREE.Color();
