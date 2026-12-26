import * as THREE from 'three';
import { extrude, mat4, Parts, rbox, roundRect, tube, V } from '../util/geo';
import type { CabinMaterials } from './materials';
import { MIRROR_SHAPE } from './Trim';

interface Unit { cam: THREE.PerspectiveCamera; rt: THREE.WebGLRenderTarget; local: THREE.Matrix4; }

/** Interior and door mirrors. Each shows a real rearward render; units take turns so the cost stays flat. */
export class Mirrors {
  readonly group = new THREE.Group(); private units: Unit[] = []; private turn = 0; private fresh = 3; private frame = 0; /** render one mirror every n-th frame */ every = 2;
  constructor(M: CabinMaterials) {
    const mk = (w: number, h: number, fov: number, pos: THREE.Vector3, yaw: number, pitch: number): Unit => ({ cam: new THREE.PerspectiveCamera(fov, w / h, 0.4, 420), rt: new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 2 }), local: new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch, Math.PI + yaw, 0, 'YXZ')).setPosition(pos) });
    this.units.push(mk(640, 168, 15, V(0, 1.22, 1.5), 0, -0.015), mk(400, 264, 27, V(-1.02, 1.03, -0.62), -0.13, -0.05), mk(400, 264, 27, V(1.02, 1.03, -0.62), 0.13, -0.05));
    const mat = (rt: THREE.WebGLRenderTarget, kind: number) => new THREE.ShaderMaterial({
      uniforms: { t: { value: rt.texture } }, side: THREE.DoubleSide, vertexShader: 'varying vec2 q; void main(){ q=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform sampler2D t; varying vec2 q; void main(){ vec3 c=texture2D(t,vec2(1.-q.x,q.y)).rgb*.82; ${kind === 0
        // rear window frame, parcel shelf and headrests as seen from the mirror
        ? 'vec2 p=(q-.5)*vec2(3.8,1.); float fr=smoothstep(.0,.03,.44-abs(p.y+.02))*smoothstep(.0,.05,1.52-abs(p.x)-abs(p.y)*.55); float hr=0.; for(int i=-1;i<=1;i+=2){ vec2 h=(p-vec2(float(i)*.86,-.36))/vec2(.27,.34); hr=max(hr,smoothstep(1.06,.98,pow(pow(abs(h.x),3.)+pow(abs(h.y),3.),.333))); } c*=fr*(1.-hr); c+=vec3(.0012,.0012,.0014);'
        : `float x=${kind < 0 ? 'q.x' : '1.-q.x'}; float e=.80+.05*q.y+.03*sin(q.y*3.); float b=smoothstep(e,e+.012,x); c=mix(c,c*.12+vec3(.0015,.003,.007),b*step(q.y,.66)+b*step(.66,q.y)*.9);`} gl_FragColor=vec4(c,1.); }`,
    });
    // interior mirror, frameless and angled to the driver
    const P = new Parts(); P.push(mat4([0.012, 1.318, -0.352], [-0.075, -0.33, 0])); P.add(M.satin, extrude(roundRect(0.252, 0.070, 0.024), 0.020, 0.006, 4, 14), [0, 0, -0.011]); P.add(M.chrome, new THREE.CylinderGeometry(0.0045, 0.0045, 0.004, 20).rotateX(Math.PI / 2), [0, -0.0305, 0.0]); P.pop(); P.add(M.satin, tube([[0.012, 1.325, -0.372], [0.008, 1.350, -0.395], [0.002, 1.372, -0.405]], 0.009, 16, 12)); P.add(M.satin, rbox(0.085, 0.055, 0.075, 0.016), [0, 1.368, -0.408], [0.55, 0, 0]);
    this.group.add(P.build('mirror'));
    const glass = (g: THREE.BufferGeometry, m: THREE.Material, mm: THREE.Matrix4, w: number, h: number) => { const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5); g.applyMatrix4(mm); this.group.add(new THREE.Mesh(g, m)); };
    glass(new THREE.ShapeGeometry(roundRect(0.246, 0.0645, 0.0215), 14), mat(this.units[0].rt, 0), mat4([0.012, 1.318, -0.352], [-0.075, -0.33, 0]).multiply(mat4([0, 0, 0.0012])), 0.246, 0.0645);
    for (const s of [-1, 1]) { const g = new THREE.ShapeGeometry(MIRROR_SHAPE(), 14); if (s < 0) g.scale(-1, 1, 1); glass(g, mat(this.units[s < 0 ? 1 : 2].rt, s), mat4([1.020 * s, 1.030, -0.6535]), 0.21, 0.125); }
  }
  resize(k: number) { [[640, 168], [400, 264], [400, 264]].forEach(([w, h], i) => this.units[i].rt.setSize(Math.round(w * k), Math.round(h * k))); this.fresh = 3; }
  render(r: THREE.WebGLRenderer, world: THREE.Scene, car: THREE.Matrix4) {
    if (this.fresh <= 0 && ++this.frame % this.every) return; const seq = [0, 1, 0, 2], todo = this.fresh > 0 ? [0, 1, 2] : [seq[this.turn++ % 4]]; if (this.fresh > 0) this.fresh--;
    for (const i of todo) { const u = this.units[i]; u.cam.matrixAutoUpdate = false; u.cam.matrix.multiplyMatrices(car, u.local); u.cam.updateMatrixWorld(true); r.setRenderTarget(u.rt); r.clear(); r.render(world, u.cam); }
  }
}
