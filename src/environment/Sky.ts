import * as THREE from 'three';
import { G, GLSL_HASH } from '../graphics/globals';
import { clamp, lerp, smooth } from '../util/geo';

interface Key { e: number; zenith: string; horizon: string; glow: string; sun: string; si: number; amb: number; exp: number; }
// keyed by sun elevation in degrees
const KEYS: Key[] = [
  { e: -14, zenith: '#02040a', horizon: '#0a0f1c', glow: '#000000', sun: '#8fa8d8', si: 0.10, amb: 0.05, exp: 1.55 },
  { e: -6, zenith: '#071226', horizon: '#232c48', glow: '#4a2020', sun: '#8fa8d8', si: 0.10, amb: 0.13, exp: 1.5 },
  { e: -1.5, zenith: '#13294f', horizon: '#8a5a55', glow: '#ff6a26', sun: '#ff7a3a', si: 0.0, amb: 0.34, exp: 1.3 },
  { e: 3, zenith: '#2a4f86', horizon: '#d99a6a', glow: '#ff9a48', sun: '#ff9450', si: 2.9, amb: 0.62, exp: 1.08 },
  { e: 12, zenith: '#2c62a8', horizon: '#c9c6bd', glow: '#ffd09a', sun: '#ffcf9c', si: 4.6, amb: 0.9, exp: 0.86 },
  { e: 40, zenith: '#2160b4', horizon: '#b4cbdf', glow: '#fff2dc', sun: '#fff1dd', si: 5.6, amb: 1.1, exp: 0.74 },
];

const FRAG = /* glsl */`
uniform vec3 uZenith,uHorizon,uGlow,uSunCol,uSun,uGround,uMoon; uniform float uYaw,uCover,uCabin,uStars,uTime,uNight,uSunVis; uniform sampler2D uNoise; varying vec3 vDir;
${GLSL_HASH}
float fbm(vec2 p){ return texture2D(uNoise,p).r*.62+texture2D(uNoise,p*3.1+.37).g*.26+texture2D(uNoise,p*9.7+.11).b*.12; }
vec3 sky(vec3 d){
  float h=max(d.y,0.), m=max(dot(d,uSun),0.);
  vec3 c=mix(uHorizon,uZenith,1.-exp(-h*4.2));
  float az=max(dot(normalize(d.xz+1e-4),normalize(uSun.xz+1e-4)),0.);
  c+=uGlow*(pow(az,3.)*exp(-h*7.)*.55+pow(m,7.)*.22+pow(m,60.)*.5)*(1.-uCover*.75);
  if(uStars>.01&&d.y>0.){ vec2 g=vec2(atan(d.x,d.z)*90.,d.y*130.); vec2 id=floor(g); vec2 o=h22(id); float s=smoothstep(.09,.0,length(fract(g)-.15-o*.7))*step(.86,h21(id+7.)); c+=vec3(.8,.88,1.)*s*uStars*(.4+h21(id)*1.2)*smoothstep(.02,.3,d.y); }
  float mo=dot(d,uMoon); c+=vec3(.75,.82,1.)*uStars*(smoothstep(.99985,.99993,mo)*3.+pow(max(mo,0.),900.)*.10);
  c+=uSunCol*uSunVis*(smoothstep(.99988,.99996,m)*60.+pow(m,2200.)*6.);
  if(d.y>.005){
    vec2 p=d.xz/(d.y+.16)*.085+uTime*.00035;
    float n=fbm(p), cv=mix(.60,.28,uCover);
    float a=smoothstep(cv,cv+mix(.20,.34,uCover),n);
    float lit=clamp((n-fbm(p+normalize(uSun.xz+1e-4)*.012))*5.+.52,0.,1.);
    vec3 dark=mix(uHorizon,uZenith,.45)*mix(.72,.5,uCover)+uHorizon*.10;
    vec3 bright=uHorizon*.85+uSunCol*uSunVis*.32*(1.-uCover*.7)+uGlow*pow(m,3.)*.7;
    vec3 cc=mix(dark,bright,lit*mix(1.,.45,uCover));
    
    c=mix(c,cc,a*smoothstep(.0,.13,d.y)*mix(.86,1.,uCover));
  }
  c+=vec3(.05,.045,.05)*uNight*exp(-h*6.)*.12;
  if(d.y<0.) c=mix(c,uGround,smoothstep(0.,-.05,d.y));
  return c;
}
void main(){
  vec3 d=normalize(vDir); float cy=cos(uYaw),sy=sin(uYaw); vec3 wd=uCabin>.5?vec3(d.x*cy+d.z*sy,d.y,-d.x*sy+d.z*cy):d; vec3 c=sky(wd);
  if(uCabin>.5){
    // what a point inside the cabin sees: glazing band broken by pillars, dark trim elsewhere
    float el=asin(clamp(d.y,-1.,1.)), az=atan(d.x,-d.z), aa=abs(az);
    float top=mix(.56,.34,smoothstep(.5,1.1,aa)), win=smoothstep(-.16,-.05,el)*(1.-smoothstep(top-.05,top+.05,el));
    float pil=smoothstep(.055,.10,abs(aa-.72))*smoothstep(.09,.15,abs(aa-1.75))*mix(1.,.45,smoothstep(2.2,2.5,aa));
    vec3 trim=mix(uHorizon,uZenith,.4)*vec3(.15,.135,.122)*(1.-.45*d.y);
    c=mix(trim,min(c,vec3(9.)),win*pil); c=mix(c,vec3(dot(c,vec3(.3,.5,.2)))*vec3(1.03,1.,.96),.42);
  }
  gl_FragColor=vec4(c,1.);
}`;

export class Sky {
  readonly mesh: THREE.Mesh;
  readonly sunDir = new THREE.Vector3(0, 1, 0);
  readonly lightDir = new THREE.Vector3(0, 1, 0);
  readonly lightColor = new THREE.Color(); lightIntensity = 0; exposure = 1; ambient = 1; night = 0;
  readonly fogColor = new THREE.Color(); fogDensity = 0.0012;
  env: THREE.Texture | null = null; cabinEnv: THREE.Texture | null = null;
  private u: Record<string, THREE.IUniform>;
  private envScene = new THREE.Scene(); private envMesh: THREE.Mesh;
  private pm: THREE.PMREMGenerator; private rtA?: THREE.WebGLRenderTarget; private rtB?: THREE.WebGLRenderTarget;
  private lastEnv = -1e9; private lastYaw = 0; private turn = 0; private lastExp = 0;

  constructor(renderer: THREE.WebGLRenderer) {
    this.u = {
      uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uSunCol: { value: new THREE.Color() },
      uSun: { value: this.sunDir }, uGround: { value: new THREE.Color() }, uMoon: { value: new THREE.Vector3(-0.35, 0.5, -0.8).normalize() },
      uCover: { value: 0 }, uCabin: { value: 0 }, uYaw: { value: 0 }, uStars: { value: 0 }, uTime: G.uTime, uNight: G.uNight, uSunVis: { value: 1 }, uNoise: G.uNoise,
    };
    const mat = new THREE.ShaderMaterial({ uniforms: this.u, fragmentShader: FRAG, vertexShader: 'varying vec3 vDir; void main(){ vDir=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }', side: THREE.BackSide, depthWrite: false, fog: false });
    const geo = new THREE.SphereGeometry(1, 32, 20);
    this.mesh = new THREE.Mesh(geo, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 100;
    this.envMesh = new THREE.Mesh(geo, mat); this.envMesh.frustumCulled = false; this.envScene.add(this.envMesh);
    this.pm = new THREE.PMREMGenerator(renderer);
  }

  static sunElevation(t: number) {
    const rise = 5.6, set = 19.4;
    if (t >= rise && t <= set) return Math.sin(((t - rise) / (set - rise)) * Math.PI) * 56;
    const nt = t > set ? t - set : t + 24 - set;
    return -Math.sin((nt / (24 - (set - rise))) * Math.PI) * 40;
  }

  update(time: number, cover: number, rain: number) {
    const e = Sky.sunElevation(time);
    let i = 0; while (i < KEYS.length - 2 && e > KEYS[i + 1].e) i++;
    const a = KEYS[i], b = KEYS[i + 1], t = clamp((e - a.e) / (b.e - a.e));
    const mix = (k: 'zenith' | 'horizon' | 'glow' | 'sun', c: THREE.Color) => c.set(a[k]).lerp(tmp.set(b[k]), t);
    const Z = mix('zenith', this.u.uZenith.value), H = mix('horizon', this.u.uHorizon.value), S = mix('sun', this.lightColor); mix('glow', this.u.uGlow.value);
    const lum = lerp(a.amb, b.amb, t);
    // overcast drains colour out of the dome
    const gz = (Z.r + Z.g + Z.b) / 3, gh = (H.r + H.g + H.b) / 3, k = cover * 0.86;
    Z.lerp(tmp.setRGB(gz * 1.15 + gh * 0.28, gz * 1.2 + gh * 0.3, gz * 1.3 + gh * 0.33), k); H.lerp(tmp.setRGB(gh * 0.74, gh * 0.78, gh * 0.84), k);
    const boost = lerp(1, 0.9, cover); Z.multiplyScalar(boost); H.multiplyScalar(boost);
    const el = THREE.MathUtils.degToRad(e), az = THREE.MathUtils.degToRad(9 + (19.4 - time) * 13);
    this.sunDir.set(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)).normalize();
    this.night = 1 - smooth(-5, 3.5, e);
    const moon = e < -4;
    if (moon) this.lightDir.copy(this.u.uMoon.value); else this.lightDir.copy(this.sunDir);
    if (this.lightDir.y < 0.03) { this.lightDir.y = 0.03; this.lightDir.normalize(); }
    this.lightIntensity = (moon ? 0.12 * smooth(-4, -9, e) : lerp(a.si, b.si, t) * smooth(-1.2, 2, e)) * lerp(1, 0.07, smooth(0.35, 0.95, cover));
    this.u.uSunVis.value = moon ? 0 : lerp(1, 0, smooth(0.5, 0.9, cover)); this.u.uSunCol.value.copy(S);
    this.u.uCover.value = cover; this.u.uStars.value = smooth(-3, -9, e) * (1 - cover);
    this.u.uGround.value.copy(H).multiplyScalar(0.62).addScalar(0.002);
    this.ambient = lum;
    this.exposure = lerp(a.exp, b.exp, t) * lerp(1, 1.12, cover);
    this.fogColor.copy(H).lerp(Z, 0.15);
    this.fogDensity = lerp(0.0042, 0.0070, cover) + rain * 0.0085;
    G.uNight.value = this.night; G.uSkyAmb.value.copy(H).lerp(Z, 0.5);
  }

  /** Re-filters the sky into image-based lighting. World and cabin maps are refreshed on alternating calls. */
  refreshEnv(now: number, yaw: number) {
    const jump = Math.abs(this.exposure - this.lastExp) > 0.04, force = !this.env || jump, turned = Math.abs(yaw - this.lastYaw) > 0.12; if (!force && now - this.lastEnv < (turned ? 0.4 : 1.6)) return false;
    this.u.uYaw.value = this.lastYaw = yaw;
    this.lastEnv = now; this.lastExp = this.exposure;
    const run = (cabin: number) => {
      this.u.uCabin.value = cabin;
      const rt = this.pm.fromScene(this.envScene, 0, 0.1, 10);
      this.u.uCabin.value = 0;
      if (cabin) { this.rtB?.dispose(); this.rtB = rt; this.cabinEnv = rt.texture; } else { this.rtA?.dispose(); this.rtA = rt; this.env = rt.texture; }
    };
    if (force) { run(0); run(1); } else run(this.turn ^= 1);
    return true;
  }
}
const tmp = new THREE.Color();
