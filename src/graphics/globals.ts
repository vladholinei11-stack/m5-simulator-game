import * as THREE from 'three';

/** Uniforms shared by every patched material. One object, updated once per frame. */
export const G = {
  uTime: { value: 0 }, uNight: { value: 0 }, uRain: { value: 0 }, uWind: { value: 0.4 },
  uNoise: { value: null as THREE.Texture | null },
  uSkyAmb: { value: new THREE.Color() },
};

type Patch = { vert?: [string, string][]; frag?: [string, string][]; vHead?: string; fHead?: string; uniforms?: Record<string, THREE.IUniform> };

/** Inject GLSL into a built-in material while keeping its lighting, shadows and fog. */
export function patch<T extends THREE.Material>(m: T, key: string, p: Patch): T {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, G, p.uniforms ?? {});
    const head = 'uniform float uTime,uNight,uRain,uWind; uniform sampler2D uNoise; uniform vec3 uSkyAmb;\n';
    s.vertexShader = head + (p.vHead ?? '') + s.vertexShader;
    s.fragmentShader = head + (p.fHead ?? '') + s.fragmentShader;
    for (const [a, b] of p.vert ?? []) { if (!s.vertexShader.includes(a)) console.error(`shader patch ${key}: missing ${a}`); s.vertexShader = s.vertexShader.replace(a, b); }
    for (const [a, b] of p.frag ?? []) { if (!s.fragmentShader.includes(a)) console.error(`shader patch ${key}: missing ${a}`); s.fragmentShader = s.fragmentShader.replace(a, b); }
  };
  m.customProgramCacheKey = () => key;
  return m;
}

export const GLSL_HASH = `
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
`;
