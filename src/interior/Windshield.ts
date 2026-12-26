import * as THREE from 'three';
import { G, GLSL_HASH } from '../graphics/globals';
import { clamp, P3, rbox, sweep, circle, V, Parts } from '../util/geo';
import type { CabinMaterials } from './materials';
import { GLASS } from './Trim';

const W = 1.45, H = 0.83, N = 220, SLIDE = 60;
interface Slide { x: number; y: number; r: number; v: number; px: number; py: number; wob: number; }
const BLADES = [{ px: -0.50, py: -0.045, len: 0.66, a0: 0.05, a1: 1.62 }, { px: 0.10, py: -0.045, len: 0.60, a0: 0.05, a1: 1.86 }];

/**
 * Windscreen. Snow lands as crystals, melts into lenses that refract the already rendered street, runs with the
 * airflow and is cleared by the wipers. The water lives in a float texture: xy = lens normal, z = landing time, w = thickness.
 */
export class Windshield {
  readonly group = new THREE.Group(); private rt = new THREE.WebGLRenderTarget(1024, 586, { type: THREE.HalfFloatType, depthBuffer: false }); private sc = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-W / 2, W / 2, H, 0, -1, 1);
  private drops: THREE.InstancedMesh; private attr: THREE.InstancedBufferAttribute; private wipe: THREE.Mesh; private slides: Slide[] = []; private mat: THREE.ShaderMaterial; private arms: { arm: THREE.Object3D; blade: THREE.Object3D }[] = [];
  private phase = 0; private wait = 0; private last = [0, 0]; private cleared = false; private acc = 0; running = false; /** 0 off, 1 interval, 2 normal, 3 fast, 4 auto */ mode = 4; swish = 0;

  constructor(M: CabinMaterials) {
    const q = new THREE.PlaneGeometry(2, 2); this.attr = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); this.attr.setUsage(THREE.DynamicDrawUsage); q.setAttribute('aD', this.attr);
    this.drops = new THREE.InstancedMesh(q, new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { uTime: G.uTime }, vertexShader: 'attribute vec4 aD; varying vec2 q; varying vec4 d; void main(){ q=position.xy; d=aD; gl_Position=projectionMatrix*viewMatrix*vec4(aD.xy+position.xy*aD.z,0.,1.); }',
      fragmentShader: `uniform float uTime; varying vec2 q; varying vec4 d; ${GLSL_HASH} void main(){ float s=d.w; if(s<0.){ if(length(q)>1.) discard; gl_FragColor=vec4(0.); return; } float a=atan(q.y,q.x); float r=length(q)*(1.+.13*sin(a*2.+s*40.)+.09*sin(a*3.+s*90.)); if(r>1.) discard; gl_FragColor=vec4(q*pow(r,.6),mod(uTime,240.)+1.-(s>2.?30.:0.),1.-r*r*r); }` }), N);
    this.drops.frustumCulled = false; this.sc.add(this.drops);
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(2 * 7 * 6 * 3), 3)); this.wipe = new THREE.Mesh(wg, new THREE.MeshBasicMaterial({ color: 0x000000, blending: THREE.NoBlending, depthTest: false, side: THREE.DoubleSide, opacity: 0, transparent: true })); this.wipe.frustumCulled = false; this.wipe.renderOrder = -1; this.sc.add(this.wipe);

    // glass
    const nu = 48, nv = 26, pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const p = GLASS.at(i / nu, j / nv); pos.push(p.x, p.y, p.z); uv.push(i / nu, j / nv); if (i && j) { const a = (i - 1) * (nv + 1) + j - 1, b = a + nv + 1; idx.push(a, b, b + 1, a, b + 1, a + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tW: { value: null }, tD: { value: this.rt.texture }, uRes: { value: new THREE.Vector2() }, uKey: { value: new THREE.Color() }, uTime: G.uTime, uNoise: G.uNoise, uFrost: { value: 0 }, uAmbC: { value: new THREE.Color() } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'varying vec2 vUv; varying vec3 vN,vP; void main(){ vUv=uv; vec4 p=modelViewMatrix*vec4(position,1.); vP=p.xyz; vN=normalMatrix*normal; gl_Position=projectionMatrix*p; }',
      fragmentShader: `uniform sampler2D tW,tD,uNoise; uniform vec2 uRes; uniform vec3 uKey,uAmbC; uniform float uTime,uFrost; varying vec2 vUv; varying vec3 vN,vP;
        void main(){ vec2 sp=gl_FragCoord.xy/uRes; vec4 d=texture2D(tD,vUv); float f=pow(1.-abs(dot(normalize(vN),normalize(vP))),3.);
          vec3 col=vec3(0.); float a=.035; vec4 nz=texture2D(uNoise,vUv*vec2(1.7,1.)*1.6), nq=texture2D(uNoise,vUv*vec2(1.7,1.)*9.);
          // dust and wiper haze catch direct light, dash pad mirrored in the lower part
          float arcs=.5+.5*sin(length(vUv*vec2(1.75,1.)-vec2(.27,-.05))*260.+nz.r*9.); col+=uKey*(.0035+.012*nz.r*nz.r+.0012*arcs*nq.b)*(1.+f*2.); col+=uKey*.022*smoothstep(.55,.0,vUv.y)*(.6+.4*nz.g);
          float th=d.w; if(th>.02){ float m=smoothstep(.02,.22,th); vec2 n=d.xy; float age=mod(mod(uTime,240.)+1.-d.z+480.,240.); float ice=exp(-age*1.5)*.85;
            vec3 rf=texture2D(tW,clamp(sp-n*vec2(.055,.10),.002,.998)).rgb; vec3 rf2=texture2D(tW,clamp(sp-n*vec2(.11,.17),.002,.998)).rgb; vec3 c=min(mix(rf,rf2,.4),vec3(7.))*(1.-.55*smoothstep(.55,1.,length(n)));
            c+=uKey*.05*pow(max(0.,dot(normalize(vec3(n,.6)),normalize(vec3(-.4,.7,.6)))),18.); vec3 av=min(texture2D(tW,vec2(sp.x,.42)).rgb,vec3(2.))*.35+uAmbC; c=mix(c,av*(.5+.7*nq.b),ice*m); col=mix(col,c,m); a=mix(a,1.,m); }
          // frost keeps to the edges the blades never reach
          vec2 e=min(vUv,1.-vUv); float ed=min(e.x*1.7,e.y+.02); float fr=smoothstep(.085*uFrost+.02,-.02,ed-(nz.r-.45)*.11-(nq.g-.5)*.035)*uFrost; vec3 fc=(uAmbC*1.6+min(texture2D(tW,vec2(sp.x,.45)).rgb,vec3(1.5))*.10+uKey*.05)*(.55+.8*nq.b); col=mix(col,fc,fr*.75); a=mix(a,1.,fr*.7);
          // ceramic frit band with fading dots and tinted top strip
          float bd=min(min(e.x*1.45,(vUv.y)*.83-.012),(1.-vUv.y)*.83-.006); vec2 dq=fract(vUv*vec2(W_,H_)/.0042)-.5; float dots=(1.-smoothstep(-fwidth(vUv.x)*W_/.0042*.6,fwidth(vUv.x)*W_/.0042*.6,length(dq)-.60*smoothstep(.028,.017,bd)))*step(bd,.028); dots=mix(dots,smoothstep(.028,.017,bd)*.85,smoothstep(.10,.24,fwidth(vUv.x)*W_/.0042)); float band=max(smoothstep(.018,.0165,bd),dots); float mt=smoothstep(.062,.060,abs(vUv.x-.5)*1.45)*smoothstep(.885,.888,vUv.y); band=max(band,mt); col=mix(col,vec3(.0025),band); a=mix(a,1.,band); a=mix(a,min(1.,a+.45),smoothstep(.90,1.,vUv.y)*(1.-band));
          gl_FragColor=vec4(col,a); }`.replace(/W_/g, W.toFixed(2)).replace(/H_/g, H.toFixed(2)),
    });
    const glass = new THREE.Mesh(g, this.mat); glass.renderOrder = 10; this.group.add(glass);

    // wipers
    for (const b of BLADES) {
      const A = new Parts(); A.add(M.satin, sweep(new THREE.CatmullRomCurve3([V(0, 0.012, 0), V(0.12, 0.020, 0), V(0.75, 0.017, 0), V(1, 0.010, 0)]), 20, t => circle(1, 10, 0.0095 - t * 0.004, 0.005), V(0, 1, 0), { capEnd: true })); A.add(M.satin, new THREE.CylinderGeometry(0.018, 0.021, 0.02, 24), [0, 0.008, 0]);
      const B = new Parts(); B.add(M.satin, rbox(1, 0.010, 0.013, 0.004), [0, 0.010, 0]); B.add(M.rubber, rbox(1, 0.009, 0.003, 0.001), [0, 0.003, 0]); B.add(M.satin, rbox(0.10, 0.015, 0.019, 0.005), [0, 0.012, 0]);
      const o = { arm: A.build('wiperArm'), blade: B.build('wiperBlade') }; this.arms.push(o); this.group.add(o.arm, o.blade); void b;
    }
    this.pose();
  }
  /** point on the glass from metric coordinates, lifted by d */
  private on(x: number, y: number, d: number) { const u = x / W + 0.5, v = y / H, p = GLASS.at(u, v), a = GLASS.at(u + 0.01, v).sub(p), b = GLASS.at(u, v + 0.01).sub(p), n = a.cross(b).normalize(); if (n.z > 0) n.negate(); return { p: p.addScaledVector(n, d), n }; }
  private angle(i: number) { const b = BLADES[i], s = 0.5 - 0.5 * Math.cos(this.phase * Math.PI * 2); return b.a0 + (b.a1 - b.a0) * s; }
  private pose() {
    BLADES.forEach((b, i) => {
      const a = this.angle(i), c = Math.cos(a), s = Math.sin(a), put = (o: THREE.Object3D, r0: number, r1: number, mid: boolean, dx = 0) => { const A = this.on(b.px + c * r0 - s * dx, b.py + s * r0 + c * dx, 0.004), B = this.on(b.px + c * r1 - s * dx, b.py + s * r1 + c * dx, 0.004), X = B.p.clone().sub(A.p), L = X.length(); X.divideScalar(L); const Z = X.clone().cross(A.n).normalize(), Y = Z.clone().cross(X); o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z)); o.position.copy(mid ? A.p.lerp(B.p, 0.5) : A.p); o.scale.set(L, 1, 1); };
      put(this.arms[i].arm, 0, b.len * 0.56, false); put(this.arms[i].blade, 0.07, b.len, true);
    });
  }

  update(r: THREE.WebGLRenderer, dt: number, snow: number, speed: number, world: THREE.Texture, res: { w: number; h: number }, key: THREE.Color, amb: THREE.Color) {
    const u = this.mat.uniforms; u.tW.value = world; u.uRes.value.set(res.w, res.h); u.uKey.value.copy(key); u.uAmbC.value.copy(amb); u.uFrost.value += ((snow > 0.02 ? 0.55 + snow * 0.45 : 0.4) - u.uFrost.value) * Math.min(1, dt * 0.05);
    // wiper drive
    const m = this.mode === 4 ? (snow > 0.75 ? 2 : snow > 0.03 ? 1 : 0) : this.mode, rate = m === 3 ? 1.15 : 0.72; const prev = [this.angle(0), this.angle(1)];
    if (this.phase > 0 || (m > 0 && this.wait <= 0)) { this.phase += dt * rate; this.running = true; if (this.phase >= 1) { this.phase = 0; this.wait = m === 1 ? 3.2 - snow : 0; this.running = false; } } else { this.wait -= dt; this.running = false; }
    this.swish = this.running ? Math.abs(Math.sin(this.phase * Math.PI * 2)) : 0; this.pose();
    const wp = this.wipe.geometry.attributes.position as THREE.BufferAttribute; let k = 0;
    BLADES.forEach((b, i) => { const a0 = prev[i], a1 = this.angle(i), S = 7; for (let q = 0; q < S; q++) { const A = a0 + ((a1 - a0) * q) / S, B = a0 + ((a1 - a0) * (q + 1)) / S + (a1 > a0 ? 0.004 : -0.004), pt = (a: number, rr: number) => [b.px + Math.cos(a) * rr, b.py + Math.sin(a) * rr]; const p = [pt(A, 0.07), pt(A, b.len), pt(B, b.len), pt(B, 0.07)]; for (const j of [0, 1, 2, 0, 2, 3]) wp.setXYZ(k++, p[j][0], p[j][1], 0); } }); wp.needsUpdate = true; this.wipe.visible = this.running;
    // landings and running drops
    let n = 0; const put = (x: number, y: number, s: number, w: number) => { if (n < N) this.attr.setXYZW(n++, x, y, s, w); };
    this.acc += dt * snow * (30 + speed * 7); while (this.acc > 1) { this.acc--; const s = 0.0011 + Math.random() ** 3 * 0.0042, x = (Math.random() - 0.5) * W, y = Math.random() * H; put(x, y, s, Math.random()); if (Math.random() < 0.028 && this.slides.length < SLIDE) this.slides.push({ x, y, r: 0.0026 + Math.random() * 0.0022, v: 0, px: x, py: y, wob: Math.random() * 9 }); }
    const air = clamp((speed - 11) / 22, -0.5, 1.5);
    this.slides = this.slides.filter(d => {
      d.wob += dt * 3; const jerk = 0.4 + 0.6 * Math.max(0, Math.sin(d.wob) + Math.sin(d.wob * 2.7)); d.v += (air * 0.34 * jerk - d.v) * Math.min(1, dt * 4); if (Math.abs(d.v) < 0.004) return true;
      const st = Math.min(6, Math.ceil((Math.abs(d.v) * dt) / (d.r * 0.7))); put(d.px, d.py, d.r * 1.15, -1); for (let i = 1; i <= st; i++) { const f = i / st, x = d.x + Math.sin(d.wob * 1.7) * 0.0006 + d.x * 0.05 * dt * f * air, y = d.y + (d.v * dt * f); if (i === st) { d.x = x; d.y = y; } else put(x, y, d.r * 0.95, -1); }
      if (Math.random() < dt * 9) { put(d.px, d.py, d.r * 0.32, 2.5); d.r *= 0.985; } put(d.x, d.y, d.r, 2 + (d.wob % 1) * 0.001 + 0.2); d.px = d.x; d.py = d.y;
      if (this.running) for (let i = 0; i < 2; i++) { const b = BLADES[i], a = Math.atan2(d.y - b.py, d.x - b.px), l = Math.hypot(d.x - b.px, d.y - b.py), lo = Math.min(prev[i], this.angle(i)), hi = Math.max(prev[i], this.angle(i)); if (l < b.len && l > 0.07 && a > lo - 0.01 && a < hi + 0.01) return false; }
      return d.y > -0.02 && d.y < H && d.r > 0.0015;
    });
    this.drops.count = n; this.attr.needsUpdate = true; const old = r.getRenderTarget(); r.setRenderTarget(this.rt); if (!this.cleared) { r.setClearColor(0, 0); r.clear(); this.cleared = true; } if (n || this.running) r.render(this.sc, this.cam); r.setRenderTarget(old); void this.last;
  }
}
export type { P3 };
