import * as THREE from 'three';
import { G } from '../graphics/globals';
import { damp, lerp } from '../util/geo';
import type { WeatherMode } from '../core/Settings';
import { BEAM } from './Forest';

/** Weather state plus falling snow. Each flake is lit by the headlights, the nearest lamps and the sky. */
export class Weather {
  cover = 0.6; snow = 0.5; readonly flakes: THREE.Mesh; private clock = 0;
  private u = { uCam: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3() }, uAmt: { value: 0 }, uAmb: { value: new THREE.Color() }, uL0: { value: new THREE.Vector4() }, uL1: { value: new THREE.Vector4() }, uC0: { value: new THREE.Color() }, uC1: { value: new THREE.Color() }, uGust: { value: new THREE.Vector3() }, uTime: G.uTime, ...BEAM };

  constructor() {
    const n = 15000, k = new Float32Array(n * 4); for (let i = 0; i < k.length; i++) k[i] = Math.random();
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aK', new THREE.InstancedBufferAttribute(k, 4)); g.instanceCount = n;
    this.flakes = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `uniform vec3 uCam,uVel,uAmb,uC0,uC1,uGust; uniform vec4 uBeamP,uL0,uL1; uniform vec3 uBeamD; uniform float uTime,uAmt; attribute vec4 aK; varying vec3 vC; varying vec2 vQ;
        void main(){ vec3 box=vec3(34.,15.,34.); vec3 fall=vec3(0.,-1.15-aK.w*.9,0.)+uGust; float ph=aK.w*40.;
          vec3 p=aK.xyz*box+fall*uTime+vec3(sin(uTime*1.3+ph),0.,cos(uTime*1.1+ph))*.28; p=mod(p-uCam+box*.5,box)-box*.5; vec3 w=uCam+p; float d=length(p);
          vec3 rel=(fall-uVel)*.011; vec3 vd=normalize(p); vec3 st=rel-vd*dot(rel,vd); float sl=length(st); float sz=mix(.010,.026,aK.w*aK.w);
          vec3 a=sl>1e-5?st/sl:vec3(0.,1.,0.); vec3 b=normalize(cross(a,vd)); vec3 q=w+a*position.y*(sz+sl)+b*position.x*sz;
          vec3 bd=w-uBeamP.xyz; float bl=length(bd); float cone=dot(bd/bl,uBeamD); float lit=smoothstep(.72,.97,cone)*uBeamP.w*7./(1.+bl*bl*.055);
          vec3 c=uAmb+vec3(.93,.96,1.)*lit; vec3 e=w-uL0.xyz; c+=uC0*uL0.w/(3.+dot(e,e)); e=w-uL1.xyz; c+=uC1*uL1.w/(3.+dot(e,e));
          vC=c*step(fract(aK.w*7.3+aK.x),uAmt)*smoothstep(1.0,2.4,d)*(1.-smoothstep(11.,16.5,d))*(sz/(sz+sl*.55)); vQ=position.xy; gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`,
      fragmentShader: 'varying vec3 vC; varying vec2 vQ; void main(){ float r=dot(vQ,vQ); if(r>1.) discard; gl_FragColor=vec4(vC*(1.-r)*1.25,1.); }',
    })); this.flakes.frustumCulled = false; this.flakes.renderOrder = 200;
  }

  target(mode: WeatherMode) {
    if (mode === 'clear') return { cover: 0.12, snow: 0 };
    if (mode === 'light') return { cover: 0.75, snow: 0.32 };
    if (mode === 'heavy') return { cover: 1, snow: 1 };
    const p = (this.clock / 480) % 1; // eight-minute cycle
    return p < 0.4 ? { cover: 0.8, snow: 0.4 } : p < 0.7 ? { cover: 1, snow: 0.95 } : p < 0.8 ? { cover: 0.7, snow: 0.2 } : { cover: 0.25, snow: 0 };
  }
  snap(mode: WeatherMode) { const t = this.target(mode); this.cover = t.cover; this.snow = t.snow; }

  update(dt: number, mode: WeatherMode, cam: THREE.Vector3, vel: THREE.Vector3, lamps: { pos: THREE.Vector3; col: THREE.Color }[], night: number) {
    this.clock += dt; const t = this.target(mode); this.cover = damp(this.cover, t.cover, 0.25, dt); this.snow = damp(this.snow, t.snow, 0.3, dt); if (this.snow < 0.004) this.snow = 0;
    G.uRain.value = this.snow; G.uWind.value = lerp(0.5, 2.2, this.snow);
    const u = this.u; this.flakes.visible = this.snow > 0.01; u.uAmt.value = this.snow; u.uCam.value.copy(cam); u.uVel.value.copy(vel); u.uAmb.value.copy(G.uSkyAmb.value).multiplyScalar(0.55).addScalar(0.004);
    const T = G.uTime.value; u.uGust.value.set(0.7 + Math.round(this.snow * 2) * 0.25, 0, 0.35); void T;
    [[u.uL0, u.uC0], [u.uL1, u.uC1]].forEach(([p, c], i) => { const l = lamps[i]; if (l) { (p.value as THREE.Vector4).set(l.pos.x, l.pos.y, l.pos.z, night * 7); (c.value as THREE.Color).copy(l.col); } });
  }
}
