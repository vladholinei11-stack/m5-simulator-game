import * as THREE from 'three';
import type { Input } from '../core/Input';
import type { Settings } from '../core/Settings';
import type { Vehicle } from '../vehicle/Vehicle';
import { clamp, damp, V } from '../util/geo';

/** Driver's eye point. This is the only camera in the game: the head turns and leans, it never leaves the seat. */
export const EYE = V(-0.37, 1.172, 0.125);

export class DriverCamera {
  private head = V(); private hv = V(); private yaw = 0; private pitch = 0; private roll = 0; private shake = 0;
  update(dt: number, car: Vehicle, input: Input, set: Settings, cabin: THREE.PerspectiveCamera, world: THREE.PerspectiveCamera, time: number) {
    const k = set.data.headMotion, a = car.accel.clone().applyQuaternion(car.quat.clone().invert()), v = Math.abs(car.state.speed);
    // neck as a damped spring driven by the car's acceleration
    const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n; for (let i = 0; i < n; i++) { const f = V(-clamp(a.x, -14, 14) * 1.15, -clamp(a.y, -20, 20) * 0.55, -clamp(a.z, -14, 14) * 1.0).multiplyScalar(k); this.hv.addScaledVector(f.addScaledVector(this.head, -150).addScaledVector(this.hv, -17), h); this.head.addScaledVector(this.hv, h); }
    this.head.clampLength(0, 0.07); this.shake = damp(this.shake, car.state.impact, 14, dt);
    const lead = clamp(car.state.steerAngle * 0.022, -0.13, 0.13) * clamp(v / 9), lx = input.look.x, ly = input.look.y; // eyes lead into the corner
    this.yaw = damp(this.yaw, lx - lead, 13, dt); this.pitch = damp(this.pitch, ly, 13, dt); this.roll = damp(this.roll, clamp(-a.x * 0.0022, -0.03, 0.03) * k, 6, dt);
    const buzz = k * (Math.min(1, v / 45) * 0.0005 + this.shake * 0.012), turn = Math.abs(this.yaw);
    cabin.position.copy(EYE).add(this.head).add(V(Math.sin(time * 61) * buzz - Math.sin(this.yaw) * 0.05, Math.sin(time * 47 + 1) * buzz + Math.max(0, -this.pitch) * -0.01, -turn * 0.03));
    cabin.rotation.set(-0.088 + this.pitch, this.yaw, this.roll, 'YXZ'); cabin.updateMatrix(); cabin.updateMatrixWorld();
    world.matrixAutoUpdate = false; world.matrix.multiplyMatrices(car.matrix, cabin.matrix); world.matrix.decompose(world.position, world.quaternion, world.scale); world.updateMatrixWorld(true);
  }
}
