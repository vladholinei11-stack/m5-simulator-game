import * as THREE from 'three';
import { patch } from '../graphics/globals';
import { P3 } from '../util/geo';

/** Light guides as line segments in car space. Every cabin surface is lit by them directly, so the glow is a continuous line and not a row of lamps. */
const GUIDES: [P3, P3, number][] = [
  [[0.19, 0.907, -0.596], [0.60, 0.907, -0.566], 1], [[0.60, 0.907, -0.566], [0.77, 0.907, -0.470], 1], [[-0.60, 0.907, -0.566], [-0.77, 0.907, -0.470], 1],
  [[0.772, 0.873, -0.78], [0.772, 0.873, 0.48], 1], [[-0.772, 0.873, -0.78], [-0.772, 0.873, 0.48], 1],
  [[0.145, 0.585, -0.52], [0.145, 0.555, 0.05], 0.55], [[-0.145, 0.585, -0.52], [-0.145, 0.555, 0.05], 0.55],
  [[0.22, 0.515, -0.74], [0.66, 0.515, -0.70], 0.8], [[-0.62, 0.515, -0.70], [-0.20, 0.515, -0.74], 0.8],
];
export const GLOW = { uGlow: { value: new THREE.Color() }, uFill: { value: new THREE.Color() } };
const f = (n: number) => n.toFixed(4), v3 = (p: P3) => `vec3(${p.map(f).join(',')})`;

/**
 * Cabin surface: glow of the light guides, light lost towards the footwells, and the wear that keeps real trim from looking uniform.
 * rough = roughness variation, wave = soft unevenness of the padding under the skin.
 */
export function skin<T extends THREE.Material>(m: T, rough: number, wave = 0): T {
  return patch(m, `skin-${rough}-${wave}`, {
    uniforms: GLOW, vHead: 'varying vec3 vCP;\n', vert: [['#include <begin_vertex>', '#include <begin_vertex>\n vCP=(modelMatrix*vec4(transformed,1.)).xyz;']],
    fHead: `uniform vec3 uGlow,uFill; varying vec3 vCP;
      float guide(vec3 p,vec3 n,vec3 a,vec3 b){ vec3 e=b-a; vec3 l=a+e*clamp(dot(p-a,e)/dot(e,e),0.,1.)-p; float d=length(l); return max(dot(n,l/max(d,1e-4))*.65+.35,0.)/(1.+d*d*130.+d*6.); }\n`,
    frag: [
      ['#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        vec3 cw=texture2D(uNoise,vCP.xz*2.7+vCP.y*vec2(1.9,2.3)).rgb, cw2=texture2D(uNoise,vCP.xy*9.+vCP.z*vec2(7.,5.)).rgb; roughnessFactor=clamp(roughnessFactor+(cw.r-.5+(cw2.g-.5)*.6)*${f(rough)},.05,1.);`],
      ['#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        ${wave ? `normal=normalize(normal+(viewMatrix*vec4(cw.r-.5,cw.g-.5,cw2.r-.5,0.)).xyz*${f(wave)});` : ''}`],
      ['#include <aomap_fragment>', `#include <aomap_fragment>
        { vec3 wn=inverseTransformDirection(normal,viewMatrix); float ax=abs(vCP.x);
          float occ=mix(.48,1.,smoothstep(.28,.92,vCP.y)); occ*=1.-.62*smoothstep(-.50,-.80,vCP.z)*smoothstep(.84,.62,vCP.y); // under the dash
          occ*=1.-.40*smoothstep(.16,.10,ax)*smoothstep(.62,.45,vCP.y); occ*=mix(1.,.72+.28*wn.y,step(vCP.y,1.1)*.6);
          reflectedLight.indirectDiffuse*=occ; reflectedLight.indirectSpecular*=mix(occ,1.,.25);
          float g=${GUIDES.map(([a, b, k]) => `guide(vCP,wn,${v3(a)},${v3(b)})*${f(k)}`).join('+')};
          reflectedLight.indirectDiffuse+=uGlow*g*(diffuseColor.rgb*.8+.035);
          // light reaching the floor and seats from above: windows and headliner by day, the courtesy lamp at night
          vec3 up=vec3(clamp(vCP.x,-.35,.35),1.37,-.12)-vCP; float ud=length(up); reflectedLight.indirectDiffuse+=uFill*max(dot(wn,up/ud),0.)/(1.+ud*ud*1.6)*diffuseColor.rgb*(1.-metalnessFactor*.6); }`],
    ],
  });
}
