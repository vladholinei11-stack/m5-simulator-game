import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { DriveInput } from '../core/Input';
import type { Environment } from '../environment/Environment';
import { noise2, WIDEN } from '../environment/Track';
import { clamp, damp, lerp, smooth, V } from '../util/geo';
import { Drivetrain } from './Drivetrain';

export interface WheelState { x: number; z: number; w: number; load: number; comp: number; slip: number; sx: number; sy: number; contact: boolean; rot: number; brakeT: number; ice: number; }
export interface VehicleState {
  speed: number; rpm: number; gearLabel: string; mode: number; cold: boolean; latG: number; longG: number; fuel: number; oil: number; handbrake: number; throttle: number; brake: number; steerAngle: number;
  tc: boolean; abs: boolean; assists: boolean; shifting: number; load: number; boost: number; wheels: WheelState[]; impact: number; offroad: number;
}

/** BMW M5 Competition (F90) data */
const C = { mass: 1970, com: [0, 0.50, -0.05], base: 2.982, trackW: 1.62, r: 0.353, kF: 58000, kR: 60000, cB: 4200, cR: 5600, arb: 19000, rest: 0.0, steer: 0.62, brakeF: 3100, brakeR: 1750, hand: 2600, Iw: 1.9, cda: 0.72 };
const STEP = 1 / 120, SUB = 8;

/**
 * Rigid body and collisions run in Rapier. On top of it sit a ray-cast suspension with anti-roll bars, a combined-slip
 * tyre model tuned for studded winter tyres on packed snow, xDrive power split, ABS, traction and stability control.
 */
export class Vehicle {
  readonly state: VehicleState; readonly drive = new Drivetrain(); private world: RAPIER.World; private body: RAPIER.RigidBody; private acc = 0; private hint: number; private steer = 0; private yawI = 0; private time = 0;
  readonly pos = V(); readonly quat = new THREE.Quaternion(); readonly vel = V(); readonly matrix = new THREE.Matrix4(); s = 0; lat = 0; dir = 1; readonly accel = V(); private p0 = V(); private p1 = V(); private q0 = new THREE.Quaternion(); private q1 = new THREE.Quaternion(); private lastV = V(); private hold = 0;

  static async create(env: Environment) { await RAPIER.init(); return new Vehicle(env); }
  private constructor(private env: Environment) {
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); this.world.timestep = STEP;
    const { road, forest, track } = env, fixed = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this.world.createCollider(RAPIER.ColliderDesc.trimesh(road.collider.v, road.collider.i).setFriction(0.12).setRestitution(0), fixed);
    for (const b of forest.colliders) { const q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), b.ry); const d = b.hx < 0.5 ? RAPIER.ColliderDesc.cylinder(b.hy, b.hx) : RAPIER.ColliderDesc.cuboid(b.hx, b.hy, b.hz); this.world.createCollider(d.setTranslation(b.x, b.y, b.z).setRotation(q).setFriction(0.4).setRestitution(0.08), fixed); }
    this.body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setAdditionalMassProperties(C.mass, { x: C.com[0], y: C.com[1], z: C.com[2] }, { x: 3350, y: 3650, z: 720 }, { x: 0, y: 0, z: 0, w: 1 }).setCcdEnabled(true).setAngularDamping(0.12).setCanSleep(false));
    const box = (hx: number, hy: number, hz: number, y: number, z: number) => this.world.createCollider(RAPIER.ColliderDesc.roundCuboid(hx - 0.1, hy - 0.1, hz - 0.1, 0.1).setTranslation(0, y, z).setDensity(0).setFriction(0.2).setRestitution(0.1), this.body);
    box(0.94, 0.28, 2.42, 0.68, 0); box(0.70, 0.26, 1.1, 1.18, 0.35);
    const w = (x: number, z: number): WheelState => ({ x, z, w: 0, load: 4800, comp: 0.08, slip: 0, sx: 0, sy: 0, contact: true, rot: 0, brakeT: 0, ice: 0 });
    this.state = { speed: 0, rpm: 700, gearLabel: 'D1', mode: 0, cold: true, latG: 0, longG: 0, fuel: 0.82, oil: 42, handbrake: 0, throttle: 0, brake: 0, steerAngle: 0, tc: false, abs: false, assists: true, shifting: 0, load: 0, boost: 0, wheels: [w(-C.trackW / 2, -C.base / 2), w(C.trackW / 2, -C.base / 2), w(-C.trackW / 2, C.base / 2), w(C.trackW / 2, C.base / 2)], impact: 0, offroad: 0 };
    this.hint = 30; this.place(30); void track;
  }

  /** Puts the car back on the road, facing along it. */
  place(s: number, dir = 1) {
    const t = this.env.track, p = t.at(s, 0.0, V(), 0.06), g = Math.atan((t.height(s + 1.5) - t.height(s - 1.5)) / 3) * dir, q = new THREE.Quaternion().setFromEuler(new THREE.Euler(g, t.heading(s) + (dir < 0 ? Math.PI : 0), 0, 'YXZ'));
    this.body.setTranslation(p, true); this.body.setRotation(q, true); this.body.setLinvel({ x: 0, y: 0, z: 0 }, true); this.body.setAngvel({ x: 0, y: 0, z: 0 }, true); this.state.wheels.forEach(w => { w.w = 0; }); this.drive.reset(); this.hint = s; this.steer = 0; this.lastV.set(0, 0, 0);
    this.p0.copy(p); this.p1.copy(p); this.q0.copy(q); this.q1.copy(q); this.publish(1, 1 / 60);
  }
  reset() { this.place(this.s, this.dir); }
  cycleMode() { this.state.mode = (this.state.mode + 1) % 3; }

  update(dt: number, inp: DriveInput) {
    this.acc = Math.min(this.acc + dt, 0.1); this.state.impact *= Math.exp(-6 * dt);
    while (this.acc >= STEP) { this.acc -= STEP; this.p0.copy(this.p1); this.q0.copy(this.q1); this.step(inp); }
    this.publish(this.acc / STEP, dt);
  }

  private publish(a: number, dt: number) {
    this.pos.lerpVectors(this.p0, this.p1, a); this.quat.slerpQuaternions(this.q0, this.q1, a); this.matrix.compose(this.pos, this.quat, ONE); const v = this.body.linvel(); this.vel.set(v.x, v.y, v.z);
    const pr = this.env.track.project(this.pos.x, this.pos.z, this.hint); this.s = pr.s; this.lat = pr.lat; const f = V(0, 0, -1).applyQuaternion(this.quat), i = Math.floor(pr.s) % this.env.track.n, along = f.x * this.env.track.tx[i] + f.z * this.env.track.tz[i]; if (Math.abs(along) > 0.3) this.dir = Math.sign(along);
    const inv = this.quat.clone().invert(), loc = this.accel.clone().applyQuaternion(inv), S = this.state; S.latG = damp(S.latG, loc.x / 9.81, 8, dt); S.longG = damp(S.longG, -loc.z / 9.81, 8, dt); S.steerAngle = this.steer * 13.2;
  }

  private step(inp: DriveInput) {
    const S = this.state, t = this.env.track, B = this.body, D = this.drive, dt = STEP; this.time += dt;
    const tr = B.translation(), ro = B.rotation(), lv = B.linvel(), av = B.angvel(); const pos = V(tr.x, tr.y, tr.z), q = new THREE.Quaternion(ro.x, ro.y, ro.z, ro.w), vel = V(lv.x, lv.y, lv.z), om = V(av.x, av.y, av.z), up = V(0, 1, 0).applyQuaternion(q), fwd = V(0, 0, -1).applyQuaternion(q), right = V(1, 0, 0).applyQuaternion(q), com = V(C.com[0], C.com[1], C.com[2]).applyQuaternion(q).add(pos);
    const vF = vel.dot(fwd), speed = vel.length(); S.speed = vF;

    // ---- pedals: S brakes, then selects reverse once stopped; W does the opposite
    let throttle = inp.throttle, brake = inp.brake;
    if (D.reverse) { [throttle, brake] = [brake, throttle]; if (inp.throttle > 0.1 && vF > -0.6) D.reverse = false; } else if (inp.brake > 0.3 && vF < 0.5 && inp.throttle < 0.05) { this.hold += dt; if (this.hold > 0.28) D.reverse = true; } else this.hold = 0;
    S.throttle = throttle; S.brake = brake; S.handbrake = inp.handbrake;

    // ---- steering through a compliant column
    this.steer += clamp(inp.steer * C.steer - this.steer, -1.9 * dt, 1.9 * dt); const ack = Math.tan(this.steer);

    // ---- suspension
    B.resetForces(true); B.resetTorques(true); const F = (f: THREE.Vector3, p: THREE.Vector3) => B.addForceAtPoint(f, p, true);
    const W = S.wheels, con: { n: THREE.Vector3; p: THREE.Vector3; mu: number; f: THREE.Vector3; r: THREE.Vector3; vx: number; vy: number; deep: number }[] = [], comp: number[] = [];
    let near = 1e9, off = 0;
    W.forEach((w, i) => {
      const hub = V(w.x, 0, w.z).applyQuaternion(q).add(pos), pr = t.project(hub.x, hub.z, this.hint); near = Math.min(near, pr.d); const h = t.ground(pr.s, pr.lat, hub.x, hub.z), e = 0.18, hx = t.ground(pr.s, pr.lat, hub.x + e, hub.z), hz = t.ground(pr.s, pr.lat, hub.x, hub.z + e); void hx; void hz;
      const pf = t.project(hub.x + e, hub.z, pr.s), pg = t.project(hub.x, hub.z + e, pr.s), n = V(h - t.ground(pf.s, pf.lat, hub.x + e, hub.z), e, h - t.ground(pg.s, pg.lat, hub.x, hub.z + e)).normalize();
      const travel = (h - hub.y) / Math.max(0.4, up.y) + (i < 2 ? 0.083 : 0.0805), cmp = clamp(travel, 0, 0.21); comp[i] = cmp; const a = i < 2 ? Math.atan(ack / (1 + (w.x > 0 ? -1 : 1) * ack * (C.trackW / 2) / C.base)) : 0;
      const f0 = fwd.clone().applyAxisAngle(up, -a), f = f0.addScaledVector(n, -f0.dot(n)).normalize(), r = f.clone().cross(n).normalize(), p = V(hub.x, h, hub.z), vp = vel.clone().add(om.clone().cross(p.clone().sub(com)));
      // grip map: polished ice, packed snow, gritty ruts, deep snow off the track
      const al = Math.abs(pr.lat), deep = smooth(3.1 + WIDEN, 4.6 + WIDEN, al), ice = smooth(0.60, 0.74, noise2(hub.x * 0.09, hub.z * 0.09)) * (1 - deep); w.ice = ice; off += deep / 4; const mu = lerp(lerp(0.76, 0.42, ice), 0.50, deep) * (1 - 0.08 * this.env.weather.snow);
      con[i] = { n, p, mu, f, r, vx: vp.dot(f), vy: vp.dot(r), deep }; const rate = -vp.dot(n);
      let load = 0; if (cmp > 0) { load = cmp * (i < 2 ? C.kF : C.kR) + rate * (rate > 0 ? C.cB : C.cR); if (cmp > 0.15) load += (cmp - 0.15) * 420000; load = clamp(load, 0, 32000); } w.load = load; w.contact = load > 0; w.comp = cmp;
    });
    for (const a of [0, 2]) { const d = clamp((comp[a] - comp[a + 1]) * C.arb, -3500, 3500); if (W[a].contact) W[a].load = Math.max(0, W[a].load + d); if (W[a + 1].contact) W[a + 1].load = Math.max(0, W[a + 1].load - d); }
    S.offroad = off;

    // ---- stability control: brakes single wheels to match the yaw rate the driver asked for
    const yaw = -om.dot(up), va = Math.max(4, Math.abs(vF)), mu0 = con.reduce((a, c) => a + c.mu, 0) / 4; let ref = (vF * Math.tan(this.steer)) / (C.base * (1 + vF * vF * 0.0022)); ref = clamp(ref, (-mu0 * 9.81 * 1.05) / va, (mu0 * 9.81 * 1.05) / va);
    const loose = S.mode === 2 ? 2.6 : S.mode === 1 ? 1.5 : 1, err = yaw - ref, esc = S.assists && vF > 5 && !inp.handbrake ? clamp((Math.abs(err) - 0.10 * loose) * 5, 0, 1) / loose : 0, escB = [0, 0, 0, 0]; let cut = 0;
    if (esc > 0) { cut = esc * 0.7; if (Math.sign(yaw || 1) === Math.sign(err)) escB[yaw > 0 ? 0 : 1] = esc * 1500; else escB[yaw >= 0 ? 3 : 2] = esc * 900; }

    // ---- traction control and engine
    const spin = Math.max(...W.map(w => w.w * C.r * (D.reverse ? -1 : 1) - Math.abs(vF))), lim = (0.55 + Math.abs(vF) * 0.075) * (S.mode === 2 ? 3.2 : S.mode === 1 ? 1.7 : 1); const slipCut = S.assists ? clamp((spin - lim) / (lim * 2.0 + 0.5), 0, 0.94) : 0; this.yawI = damp(this.yawI, Math.max(cut, slipCut), 48, dt); S.tc = this.yawI > 0.12 || esc > 0.15;
    const rear = 0.5 * (W[2].w + W[3].w), front = 0.5 * (W[0].w + W[1].w), share = S.mode === 2 ? 0.26 : 0.40; D.step(dt, throttle * (1 - this.yawI), throttle, Math.abs(vF), lerp(rear, front, share), S.mode, brake); const Taxle = D.output; let abs = false;

    // ---- wheels: spin and tyre forces share a finer step
    W.forEach((w, i) => {
      const c = con[i], ax = i < 2 ? share : 1 - share, mate = W[i ^ 1], rad = C.r; let T = Taxle * ax * 0.5 - clamp((w.w - mate.w) * 55, -700, 700) - clamp((w.w - (i < 2 ? rear : front)) * 26, -420, 420) * (S.mode === 2 ? 0.4 : 1);
      let bt = brake * (i < 2 ? C.brakeF : C.brakeR) + escB[i]; const den = Math.max(Math.abs(c.vx), 2.6);
      const sNow = (w.w * rad - c.vx) / den; if (S.assists && brake > 0.05 && Math.abs(c.vx) > 1.6 && sNow * Math.sign(c.vx) < -0.13) { bt *= 0.12 + 0.35 * (Math.sin(this.time * 95 + i * 1.7) > 0 ? 1 : 0); abs = true; } if (i > 1) bt += inp.handbrake * C.hand; w.brakeT = bt;
      let Fx = 0, Fy = 0, fx = 0, fy = 0; const sd = dt / SUB, peak = c.mu * w.load;
      for (let k = 0; k < SUB; k++) {
        const sx = (w.w * rad - c.vx) / den, sy = -c.vy / den, sl = Math.hypot(sx / 0.13, sy / 0.155), g = Math.sin(1.42 * Math.atan(1.55 * sl)) * (1 - 0.10 * smooth(1.5, 7, sl)); if (sl > 1e-6) { fx = (peak * g * (sx / 0.13)) / sl; fy = (peak * g * (sy / 0.155)) / sl; } else fx = fy = 0;
        w.w += ((T - fx * rad) / C.Iw) * sd; const db = (bt / C.Iw) * sd; w.w = Math.abs(w.w) <= db ? 0 : w.w - Math.sign(w.w) * db; Fx += fx / SUB; Fy += fy / SUB; w.sx = sx; w.sy = sy; w.slip = sl;
      }
      w.rot += w.w * dt; if (!w.contact) { Fx = Fy = 0; w.slip = 0; }
      // rolling and ploughing resistance grow with snow depth
      const roll = (0.022 + 0.13 * c.deep) * w.load * clamp(c.vx / 0.6, -1, 1) + c.deep * c.vx * Math.abs(c.vx) * 1.6;
      // forces act slightly above the contact patch, which stands in for suspension roll centres
      const p = c.p.clone().addScaledVector(up, i < 2 ? 0.10 : 0.14); F(c.n.clone().multiplyScalar(w.load), c.p); F(c.f.clone().multiplyScalar(Fx - roll).addScaledVector(c.r, Fy), p);
    });
    S.abs = abs;
    B.addForce(vel.clone().multiplyScalar(-0.5 * 1.29 * C.cda * speed), true); B.addForce(up.clone().multiplyScalar(-0.10 * speed * speed), true);
    void right;

    this.world.step();
    let v2 = B.linvel(); const parked = (brake > 0.4 || inp.handbrake > 0.5 || (throttle < 0.02 && !D.reverse)) && Math.hypot(v2.x, v2.z) < 0.35 && W.every(w => w.contact); if (parked) { const k = 1 - 9 * dt; B.setLinvel({ x: v2.x * k * 0.9, y: v2.y, z: v2.z * k * 0.9 }, true); const o = B.angvel(); B.setAngvel({ x: o.x, y: o.y * 0.9, z: o.z }, true); v2 = B.linvel(); }
    const nv = V(v2.x, v2.y, v2.z), dv = nv.clone().sub(this.lastV); const jolt = dv.length(); if (jolt > 0.55) S.impact = Math.min(1, Math.max(S.impact, (jolt - 0.4) / 6)); this.accel.lerp(dv.divideScalar(dt).clampLength(0, 60), 0.18); this.lastV.copy(nv);
    const a = B.translation(), b = B.rotation(); this.p1.set(a.x, a.y, a.z); this.q1.set(b.x, b.y, b.z, b.w); this.hint = t.project(a.x, a.z, this.hint).s;
    S.rpm = D.rpm; S.gearLabel = D.label(vF); S.shifting = D.shiftDir; S.load = D.load; S.boost = D.boost; S.fuel = Math.max(0.03, S.fuel - (0.00000035 + D.load * D.rpm * 6e-10) * dt * 6); S.oil = damp(S.oil, 96 + D.load * 12, 0.006, dt); S.cold = S.oil < 65;
  }
}
const ONE = V(1, 1, 1);
