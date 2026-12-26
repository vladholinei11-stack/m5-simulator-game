import * as THREE from 'three';
import type { Settings } from '../core/Settings';
import { damp, smooth, V } from '../util/geo';
import { G } from '../graphics/globals';
import { headlightCookie } from '../graphics/textures';
import type { Graphics } from '../graphics/Graphics';
import { BEAM, Forest } from './Forest';
import { Road } from './Road';
import { Sky } from './Sky';
import { Track } from './Track';
import { Weather } from './Weather';

export interface CarView { pos: THREE.Vector3; quat: THREE.Quaternion; vel: THREE.Vector3; s: number; lat: number; dir: number; /** 0 off, 1 low beam, 2 high beam (fractions while fading) */ lights: number; yaw: number; }

/** Owns everything outside the car and the lights that fall on it. */
export class Environment {
  readonly track = new Track(); readonly road: Road; readonly forest: Forest; readonly sky: Sky; readonly weather = new Weather();
  readonly sun = new THREE.DirectionalLight(0xffffff, 1); private hemi = new THREE.HemisphereLight(0xffffff, 0x404040, 0.2); private lamps: THREE.PointLight[] = [];
  readonly beam = new THREE.SpotLight(0xeaf1ff, 0, 170, 0.60, 0.35, 1.25); private aim = new THREE.Object3D();
  /** 0..1 how much of the sun or moon gets through the canopy to the car. */
  sunVisible = 1; time: number; private frame = 0;

  constructor(private gfx: Graphics, private settings: Settings) {
    const w = gfx.world; this.time = settings.data.time;
    this.sky = new Sky(gfx.renderer); this.road = new Road(this.track); this.forest = new Forest(this.track, gfx.renderer);
    w.add(this.sky.mesh, this.road.group, this.forest.group, this.weather.flakes, this.sun, this.sun.target, this.hemi, this.beam, this.aim);
    this.beam.target = this.aim; this.beam.map = headlightCookie(); this.beam.castShadow = true; this.beam.shadow.bias = -0.0015; this.beam.shadow.normalBias = 0.03; this.beam.shadow.camera.near = 0.8; this.beam.shadow.radius = 2;
    this.applyQuality(); this.weather.snap(settings.data.weather);
  }

  applyQuality() {
    const q = this.settings.gfx, s = this.sun.shadow; s.mapSize.set(q.shadow, q.shadow); s.map?.dispose(); s.map = null;
    const c = s.camera; c.left = c.bottom = -45; c.right = c.top = 45; c.near = 1; c.far = 300; c.updateProjectionMatrix(); s.bias = -0.0004; s.normalBias = 0.05; s.radius = 2.5;
    const b = this.beam.shadow; b.mapSize.set(q.shadow, q.shadow); b.map?.dispose(); b.map = null;
    this.lamps.forEach(l => { this.gfx.world.remove(l); l.dispose(); }); this.lamps = Array.from({ length: q.lamps }, () => { const l = new THREE.PointLight(0xffffff, 0, 60, 1.7); this.gfx.world.add(l); return l; });
    this.frame = 0;
  }

  update(dt: number, car: CarView, cam: THREE.Vector3) {
    const d = this.settings.data, sky = this.sky, w = this.gfx.world; this.frame++;
    if (d.dayLength > 0) this.time = (this.time + (dt * 24) / (d.dayLength * 60)) % 24;
    const near = this.forest.nearest(car.s, Math.max(2, this.lamps.length), car.dir), on = smooth(0.35, 0.8, sky.night);
    this.weather.update(dt, d.weather, cam, car.vel, near, on);
    sky.update(this.time, this.weather.cover, this.weather.snow);
    if (sky.refreshEnv(G.uTime.value, car.yaw) || !w.environment) w.environment = sky.env;
    const f = w.fog as THREE.FogExp2; f.color.copy(sky.fogColor); f.density = sky.fogDensity;
    // sun or moon shadow frustum follows the car, snapped to texels to stop crawling
    const c = V(0, 0, -24).applyQuaternion(car.quat).add(car.pos), q = this.settings.gfx.shadow / 90;
    const L = new THREE.Matrix4().lookAt(sky.lightDir, V(), V(0, 1, 0)), Li = L.clone().invert(); c.applyMatrix4(Li); c.x = Math.round(c.x * q) / q; c.y = Math.round(c.y * q) / q; c.applyMatrix4(L);
    this.sun.target.position.copy(c); this.sun.position.copy(c).addScaledVector(sky.lightDir, 150); this.sun.target.updateMatrixWorld();
    this.sun.color.copy(sky.lightColor); this.sun.intensity = sky.lightIntensity; this.sun.castShadow = sky.lightIntensity > 0.015; this.sun.shadow.autoUpdate = false; if (this.frame % (sky.night > 0.9 ? 4 : 2) === 1) this.sun.shadow.needsUpdate = true;
    this.hemi.color.copy(sky.fogColor); this.hemi.groundColor.copy(sky.fogColor).multiplyScalar(0.5); this.hemi.intensity = 0.25;
    // dappled light under spruces: a cheap canopy function instead of ray casts
    const gap = 0.5 + 0.5 * Math.sin(car.s * 0.31) * Math.sin(car.s * 0.17 + 1.3) + sky.lightDir.y * 0.5; this.sunVisible = damp(this.sunVisible, smooth(0.35, 0.75, gap), 9, dt);
    this.lamps.forEach((l, i) => { const n = near[i], dist = Math.abs(this.track.delta(n.s, car.s)); l.position.copy(n.pos); l.position.y -= 0.2; l.color.copy(n.col); l.intensity = on * 85 * (1 - smooth(150, 260, dist)); });
    // headlights
    const hi = Math.max(0, car.lights - 1), pw = Math.min(1, car.lights), b = V(0, 0.68, -2.3).applyQuaternion(car.quat).add(car.pos), t = V(0, 0.45 + hi * 1.5, -42).applyQuaternion(car.quat).add(car.pos);
    this.beam.position.copy(b); this.aim.position.copy(t); this.aim.updateMatrixWorld(); this.beam.intensity = pw * (330 + hi * 520); this.beam.castShadow = pw > 0.02 && sky.night > 0.1;
    BEAM.uBeamP.value.set(b.x, b.y, b.z, pw * (1 + hi * 0.5) * Math.max(0.15, sky.night)); BEAM.uBeamD.value.copy(t).sub(b).normalize();
    this.forest.update(sky.night);
    if (this.frame % 5 === 1) { const D = this.settings.gfx.dist; this.road.cull(car.pos, D); this.forest.cull(car.pos, D, this.settings.gfx.lod); }
  }
}
