import * as THREE from 'three';
import { GLSL_HASH, patch } from '../graphics/globals';
import { scan } from '../graphics/textures';
import { smooth } from '../util/geo';
import { BEAM } from './Forest';
import { ROAD, Track, WIDEN } from './Track';

/** Snow for the track and the forest floor. aRd = lateral offset, station, is-road flag */
function snowMaterial() {
  const m = new THREE.MeshStandardMaterial({ map: scan('snow_c'), normalMap: scan('snow_n'), roughness: 0.9, envMapIntensity: 0.9 });
  return patch(m, 'snow', {
    uniforms: { uMud: { value: scan('mud_c') }, uMudN: { value: scan('mud_n') }, ...BEAM },
    vHead: 'attribute vec3 aRd; varying vec3 vRd; varying vec3 vWP;\n',
    vert: [['#include <begin_vertex>', '#include <begin_vertex>\n vRd=aRd; vWP=(modelMatrix*vec4(position,1.)).xyz;']],
    fHead: `uniform sampler2D uMud,uMudN; uniform vec4 uBeamP; uniform vec3 uBeamD; varying vec3 vRd; varying vec3 vWP; ${GLSL_HASH}\n`,
    frag: [
      ['#include <map_fragment>', `
        vec2 wu=vWP.xz; float lat=vRd.x,s=vRd.y,al=abs(lat); vec3 nz=texture2D(uNoise,wu*.037).rgb,nf=texture2D(uNoise,wu*.31).rgb,nh=texture2D(uNoise,wu*1.9).rgb;
        float onRoad=vRd.z*(1.-smoothstep(${(3.0 + WIDEN).toFixed(2)},${(3.9 + WIDEN).toFixed(2)},al+(nf.r-.5)*.9));
        vec3 sn=texture2D(map,wu/3.4).rgb; sn=mix(vec3(dot(sn,vec3(.333))),sn,.3); sn=.52+(sn-.55)*.55; sn=sn*vec3(.99,1.,1.03)*1.42;
        sn*=.86+.24*nz.r;
        float rut=exp(-pow((al-.84+(nf.g-.5)*.16)/.27,2.))*onRoad; float centre=exp(-pow(lat/.30,2.))*onRoad;
        float bare=clamp(rut*smoothstep(.30,.62,nz.g+.22*nf.r)+centre*smoothstep(.54,.72,nz.b*.4+nf.g*.6)*.6,0.,1.)*(1.-.55*uRain);
        bare*=smoothstep(.15,.6,nh.b+bare*.55);
        vec3 mud=texture2D(uMud,wu/1.9).rgb; mud=mix(vec3(dot(mud,vec3(.4,.4,.2))),mud,.35)*vec3(.62,.52,.44);
        vec3 packed_=sn*mix(vec3(1.),vec3(.70,.71,.74),rut*.75+.20*onRoad);
        packed_*=1.-.16*onRoad*nh.g; // grit
        // tread imprints inside the ruts
        float tr=onRoad*rut*step(.5,fract(s*7.+abs(fract(lat*9.)-.5)*1.6)); packed_*=1.-.13*tr;
        float ice=onRoad*smoothstep(.60,.70,nz.r)*(1.-bare)*(.35+.65*rut);
        vec3 col=mix(packed_,mud,bare); col=mix(col,vec3(.30,.36,.42),ice*.55);
        // litter thrown on the forest floor: needles and bark
        float lit=(1.-onRoad)*smoothstep(.62,.80,nz.b*.35+nh.b*.65)*smoothstep(5.,9.,al); col=mix(col,vec3(.10,.075,.05),lit*.55);
        diffuseColor.rgb=col;`],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor=mix(mix(.92,.62,rut),.80,bare); roughnessFactor=mix(roughnessFactor,.16,ice);'],
      ['#include <normal_fragment_maps>', `
        vec3 a=texture2D(normalMap,wu/3.4).xyz*2.-1.,b=texture2D(normalMap,wu.yx/.83+.3).xyz*2.-1.,mn=texture2D(uMudN,wu/1.9).xyz*2.-1.;
        vec2 e=vec2(.004,0.); float h0=nf.b; vec2 lump=vec2(texture2D(uNoise,wu*.31+e).b-h0,texture2D(uNoise,wu*.31+e.yx).b-h0)*7.;
        vec3 n3=vec3(a.xy*.95+b.xy*.55*(1.-ice)-lump*mix(.32,.5,onRoad),1.); n3=mix(n3,vec3(mn.xy*1.4,1.),bare); n3.x-=onRoad*tr*.0; n3.xy*=1.-ice*.75; n3.xy*=smoothstep(130.,15.,length(vWP-cameraPosition))*.8+.2;
        vec3 wn=normalize(inverseTransformDirection(normal,viewMatrix)); // snow scatters light inside its volume, so at grazing angles it never turns black under the headlights
        vec3 bl=uBeamP.xyz-vWP; float bd=length(bl); bl/=bd; float bk=smoothstep(.55,.9,dot(-bl,uBeamD))*uBeamP.w*.34*(1.-bare*.5)*(1.-ice*.6);
        normal=normalize((viewMatrix*vec4(normalize(wn+vec3(n3.x,0.,n3.y)*(1.-bk*.9)+bl*bk),0.)).xyz);`],
      ['#include <lights_fragment_end>', `#include <lights_fragment_end>
        { // ice crystals glitter as the light and the eye move
          vec3 V0=normalize(cameraPosition-vWP); float dst=length(cameraPosition-vWP); vec2 g=wu*70.; vec2 id=floor(g); float r=h21(id); vec3 fn=normalize(vec3(h21(id+3.)-.5,.55,h21(id+9.)-.5));
          float sp=pow(max(dot(fn,V0),0.),90.)*step(.86,r)*smoothstep(26.,3.,dst)*(1.-bare)*smoothstep(.5,.1,length(fract(g)-.5)); reflectedLight.directSpecular+=reflectedLight.directDiffuse*sp*22.; }`],
    ],
  });
}

/** Track ribbon with fine relief plus coarse terrain chunks around it. */
export class Road {
  readonly group = new THREE.Group(); private chunks: { m: THREE.Mesh; c: THREE.Vector3; r: number }[] = [];
  readonly collider: { v: Float32Array; i: Uint32Array };

  constructor(private track: Track) {
    const mat = snowMaterial(), t = track, p = new THREE.Vector3();
    const add = (g: THREE.BufferGeometry) => { g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = false; this.group.add(m); this.chunks.push({ m, c: g.boundingSphere!.center, r: g.boundingSphere!.radius }); };
    const half = [0, 0.3, 0.55, 0.7, 0.84, 0.98, 1.13, 1.4, 1.9, 2.4, 2.9, ...[2.5, 3.0, 3.35, 3.7, 4.1, 4.6, 5.3, 6.2, 7.4, 9, 10.6, 12].map(v => v + WIDEN)], cols = [...half.slice(1).reverse().map(v => -v), ...half];
    const nrm = (s: number, l: number) => { const e = 0.12, a = t.at(s, l + e, new THREE.Vector3()).sub(t.at(s, l - e, new THREE.Vector3())), b = t.at(s + e, l, new THREE.Vector3()).sub(t.at(s - e, l, new THREE.Vector3())); return a.cross(b).normalize(); };
    const cv: number[] = [], ci: number[] = [];
    for (let s0 = 0; s0 < t.n; s0 += 60) {
      const s1 = Math.min(t.n, s0 + 60), pos: number[] = [], nn: number[] = [], rd: number[] = [], uv: number[] = [], idx: number[] = [];
      let row = 0;
      for (let s = s0; s <= s1; s++, row++) cols.forEach((l, c) => {
        t.at(s, l, p); const e = Math.abs(l) >= 12 ? -0.7 : 0; pos.push(p.x, p.y + e, p.z); const q = nrm(s, l); if (q.y < 0) q.negate(); nn.push(q.x, q.y, q.z); rd.push(l, s, 1); uv.push(p.x, p.z);
        if (row && c) { const w = cols.length, a = (row - 1) * w + c - 1; idx.push(a, a + 1, a + w + 1, a, a + w + 1, a + w); }
      });
      const o = cv.length / 3; for (const q of pos) cv.push(q); for (const i of idx) ci.push(i + o);
      add(mesh(pos, nn, rd, uv, idx));
    }
    this.collider = { v: new Float32Array(cv), i: new Uint32Array(ci) };

    // terrain: 3 m grid wherever the forest is within reach of the track
    let ax = 1e9, bx = -1e9, az = 1e9, bz = -1e9; for (let i = 0; i < t.n; i++) { ax = Math.min(ax, t.x[i]); bx = Math.max(bx, t.x[i]); az = Math.min(az, t.z[i]); bz = Math.max(bz, t.z[i]); }
    const cell = 3, N = 16, size = cell * N; ax = Math.floor((ax - 110) / size) * size; az = Math.floor((az - 110) / size) * size;
    const memo = new Map<number, { h: number; lat: number; s: number; d: number }>();
    const smp = (i: number, j: number) => { const key = i * 10007 + j; let v = memo.get(key); if (!v) { const x = ax + i * cell, z = az + j * cell, q = t.project(x, z), lat = Math.sign(q.lat || 1) * q.d; v = { h: t.ground(q.s, lat, x, z), lat, s: q.s, d: q.d }; memo.set(key, v); } return v; };
    for (let X = 0; ax + X * size < bx + 110; X++) for (let Z = 0; az + Z * size < bz + 110; Z++) {
      if (t.project(ax + (X + 0.5) * size, az + (Z + 0.5) * size).d > ROAD.reach + size * 0.7) continue;
      const pos: number[] = [], nn: number[] = [], rd: number[] = [], uv: number[] = [], idx: number[] = [];
      for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
        const I = X * N + i, J = Z * N + j, v = smp(I, J), x = ax + I * cell, z = az + J * cell; pos.push(x, v.h - 1.1 * (1 - smooth(7, 9, v.d - WIDEN)), z);
        const n = new THREE.Vector3(smp(I - 1, J).h - smp(I + 1, J).h, 2 * cell, smp(I, J - 1).h - smp(I, J + 1).h).normalize(); nn.push(n.x, n.y, n.z); rd.push(v.lat, v.s, 0); uv.push(x, z);
        if (i && j) { const w = N + 1, a = (i - 1) * w + j - 1; idx.push(a, a + 1, a + w + 1, a, a + w + 1, a + w); }
      }
      add(mesh(pos, nn, rd, uv, idx));
    }
  }
  cull(p: THREE.Vector3, dist: number) { for (const c of this.chunks) c.m.visible = c.c.distanceTo(p) - c.r < dist; }
}

function mesh(pos: number[], nn: number[], rd: number[], uv: number[], idx: number[]) {
  const g = new THREE.BufferGeometry();
  // make every triangle face up regardless of grid handedness
  for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3]; const y = (pos[b + 2] - pos[a + 2]) * (pos[c] - pos[a]) - (pos[b] - pos[a]) * (pos[c + 2] - pos[a + 2]); if (y < 0) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g.setAttribute('aRd', new THREE.Float32BufferAttribute(rd, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}
