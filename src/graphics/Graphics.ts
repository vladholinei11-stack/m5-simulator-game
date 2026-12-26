import * as THREE from 'three';
import { BlendFunction, BloomEffect, Effect, EffectAttribute, EffectComposer, EffectPass, Pass, SMAAEffect, SMAAPreset } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import type { Settings } from '../core/Settings';
import { setAnisotropy } from './textures';

/** Copies the finished world image (with camera motion blur) and draws the cabin on top with its own depth range. */
class ScenePass extends Pass {
  private quad: THREE.Mesh; private fs = new THREE.Scene(); private oc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  readonly u = { tWorld: { value: null as THREE.Texture | null }, tDepth: { value: null as THREE.Texture | null }, uInv: { value: new THREE.Matrix4() }, uPrev: { value: new THREE.Matrix4() }, uBlur: { value: 0 } };
  constructor(private cabin: THREE.Scene, private cam: THREE.Camera) {
    super('ScenePass'); this.needsSwap = false; (this as unknown as { needsDepthBlit: boolean }).needsDepthBlit = true;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: this.u, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: `uniform sampler2D tWorld,tDepth; uniform mat4 uInv,uPrev; uniform float uBlur; varying vec2 vUv;
        void main(){ vec3 c=texture2D(tWorld,vUv).rgb;
          float z=texture2D(tDepth,vUv).r; if(uBlur>.01&&z>1e-4){ vec4 w=uInv*vec4(vec3(vUv,z)*2.-1.,1.); w/=w.w; vec4 p=uPrev*w; vec2 v=(vUv-(p.xy/p.w*.5+.5))*uBlur; float l=length(v); v*=min(1.,.045/max(l,1e-5));
            if(l>.0008){ float j=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))-.5; float k=1.; for(int i=1;i<8;i++){ vec2 q=vUv+v*((float(i)+j)/8.-.5); float o=step(1e-4,texture2D(tDepth,q).r); c+=texture2D(tWorld,q).rgb*o; k+=o; } c/=k; } }
          gl_FragColor=vec4(c,1.); }`,
    })); this.quad.frustumCulled = false; this.fs.add(this.quad);
  }
  render(r: THREE.WebGLRenderer, input: THREE.WebGLRenderTarget) {
    r.setRenderTarget(input); r.clear(true, true, false); r.render(this.fs, this.oc); r.render(this.cabin, this.cam);
  }
}

/** Defocus of trim closer than the instruments. The driver focuses on the road and the dials stay crisp. */
class NearDof extends Effect {
  constructor() {
    super('NearDof', `uniform float uNear,uFar,uPx;
      float ld(float d){ float z=d*2.-1.; return 2.*uNear*uFar/(uFar+uNear-z*(uFar-uNear)); }
      void mainImage(const in vec4 inputColor,const in vec2 uv,const in float depth,out vec4 o){ float d=depth>.9999?50.:ld(depth); float c=smoothstep(.44,.16,d)*uPx; o=inputColor; if(c<.4) return; vec3 s=inputColor.rgb; float w=1.;
        for(int i=0;i<14;i++){ float a=float(i)*2.39996,r=sqrt((float(i)+.5)/14.)*c; vec2 q=uv+vec2(cos(a),sin(a))*r*texelSize; float dd=ld(readDepth(q)); float k=dd<.55?1.:0.; s+=min(texture2D(inputBuffer,q).rgb,vec3(6.))*k; w+=k; } o=vec4(s/w,1.); }`,
      { attributes: EffectAttribute.DEPTH | EffectAttribute.CONVOLUTION, uniforms: new Map<string, THREE.Uniform>([['uNear', new THREE.Uniform(0.03)], ['uFar', new THREE.Uniform(14)], ['uPx', new THREE.Uniform(4)]]) });
  }
}

/** Exposure, filmic curve, white balance, vignette and grain in one step. */
class Grade extends Effect {
  constructor() {
    super('Grade', `uniform float uExp,uNightK,uT,uFade;
      vec3 aces(vec3 v){ v=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*v; vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.4329510)+.238081; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b),0.,1.); }
      void mainImage(const in vec4 inputColor,const in vec2 uv,out vec4 o){ vec3 c=max(inputColor.rgb,0.)*uExp; vec2 q=uv-.5; c*=1.-dot(q,q)*.62; c=aces(c*1.35); float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,1.06); c=mix(c,c*vec3(.97,1.,1.05),(1.-l)*.30);
        float g=fract(sin(dot(uv*vec2(1.7,1.3)+uT,vec2(12.9898,78.233)))*43758.5453)-.5; c+=g*mix(.006,.012,uNightK)*(1.-l*.7)*smoothstep(.0,.05,l+.012); o=vec4(c*uFade,1.); }`,
      { blendFunction: BlendFunction.NORMAL, uniforms: new Map<string, THREE.Uniform>([['uExp', new THREE.Uniform(1)], ['uNightK', new THREE.Uniform(0)], ['uT', new THREE.Uniform(0)], ['uFade', new THREE.Uniform(1)]]) });
  }
  set(exp: number, night: number, t: number, fade: number) { const u = this.uniforms; u.get('uExp')!.value = exp; u.get('uNightK')!.value = night; u.get('uT')!.value = t % 10; u.get('uFade')!.value = fade; }
}

export class Graphics {
  readonly renderer: THREE.WebGLRenderer; readonly world = new THREE.Scene(); readonly cabin = new THREE.Scene();
  readonly worldCam = new THREE.PerspectiveCamera(60, 16 / 9, 0.3, 1500); readonly cabinCam = new THREE.PerspectiveCamera(60, 16 / 9, 0.03, 14);
  worldRT!: THREE.WebGLRenderTarget;
  /** Opaque cabin parts stamped into the world depth buffer, so nothing is shaded behind the dash, roof and seats. */
  readonly mask = new THREE.Scene();
  private composer!: EffectComposer; private scenePass!: ScenePass; private grade = new Grade(); private ao: N8AOPostPass | null = null;
  private vp = new THREE.Matrix4(); private prevVP = new THREE.Matrix4(); scale = 1; fade = 1; w = 1; h = 1;

  constructor(canvas: HTMLCanvasElement, private settings: Settings) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false });
    const r = this.renderer; r.toneMapping = THREE.NoToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.shadowMap.autoUpdate = true; r.autoClear = false; r.info.autoReset = false;
    setAnisotropy(Math.min(16, r.capabilities.getMaxAnisotropy()));
    this.mask.overrideMaterial = new THREE.ShaderMaterial({ side: THREE.DoubleSide, colorWrite: false, vertexShader: 'void main(){ vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position=vec4(p.xy,-p.w*.99999,p.w); }', fragmentShader: 'void main(){ gl_FragColor=vec4(0.); }' });
    this.world.fog = new THREE.FogExp2(0x888888, 0.001);
    this.rebuild();
  }

  /** (Re)creates every size- or quality-dependent resource. */
  rebuild() {
    const q = this.settings.gfx, d = this.settings.data;
    this.composer?.dispose(); this.worldRT?.dispose(); 
    this.composer = new EffectComposer(this.renderer, { frameBufferType: THREE.HalfFloatType, multisampling: q.msaa });
    this.scenePass = new ScenePass(this.cabin, this.cabinCam); this.composer.addPass(this.scenePass);
    this.ao = null;
    if (q.ao) {
      const ao = this.ao = new N8AOPostPass(this.cabin, this.cabinCam, 2, 2), c = ao.configuration;
      c.aoRadius = 0.11; c.distanceFalloff = 0.6; c.intensity = 2.6; c.halfRes = q.aoHalf; c.gammaCorrection = false; c.aoSamples = q.aoHalf ? 12 : 16; c.denoiseSamples = 6; c.denoiseRadius = 8; c.transparencyAware = false; c.screenSpaceRadius = false;
      this.composer.addPass(ao);
    }
    if (d.dof) this.composer.addPass(new EffectPass(this.cabinCam, new NearDof()));
    const fx: Effect[] = [];
    if (d.bloom) fx.push(new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1.05, luminanceSmoothing: 0.5, intensity: 0.55, radius: 0.72, levels: 7 }));
    fx.push(this.grade); this.composer.addPass(new EffectPass(this.cabinCam, ...fx));
    if (q.msaa === 0) this.composer.addPass(new EffectPass(this.cabinCam, new SMAAEffect({ preset: SMAAPreset.MEDIUM })));
    this.worldRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: Math.min(q.msaa, this.settings.data.quality === 'ultra' ? 4 : 2), depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    this.scenePass.u.tWorld.value = this.worldRT.texture; this.scenePass.u.tDepth.value = this.worldRT.depthTexture;
    this.resize();
  }

  resize() {
    const w = Math.max(2, innerWidth), h = Math.max(2, innerHeight), q = this.settings.gfx;
    const pr = Math.min(devicePixelRatio, 2) * q.scale * this.scale, cap = Math.min(1, Math.sqrt(3.9e6 / (w * h * pr * pr)));
    this.renderer.setPixelRatio(pr * cap); this.renderer.setSize(w, h, false); this.composer.setSize(w, h, false);
    this.w = Math.floor(w * pr * cap); this.h = Math.floor(h * pr * cap); this.worldRT.setSize(this.w, this.h);
    for (const c of [this.worldCam, this.cabinCam]) { c.aspect = w / h; c.fov = this.fov(); c.updateProjectionMatrix(); }
  }
  private fov() { const v = this.settings.data.fov, a = innerWidth / Math.max(1, innerHeight); return a > 1.35 ? v : Math.min(82, v * (1.35 / a) ** 0.6); }

  render(o: { dt: number; time: number; exposure: number; night: number; extra?: (r: THREE.WebGLRenderer) => void }) {
    const r = this.renderer; r.info.reset(); this.worldCam.updateMatrixWorld(); this.cabinCam.updateMatrixWorld();
    r.shadowMap.autoUpdate = true;
    // shadows are refreshed by the first world render of the frame and reused by the mirrors
    r.setRenderTarget(this.worldRT); r.clear(); r.render(this.mask, this.cabinCam); r.render(this.world, this.worldCam);
    r.shadowMap.autoUpdate = false; o.extra?.(r); r.shadowMap.autoUpdate = true;
    this.vp.multiplyMatrices(this.worldCam.projectionMatrix, this.worldCam.matrixWorldInverse);
    const u = this.scenePass.u; u.uInv.value.copy(this.vp).invert(); u.uPrev.value.copy(this.prevVP); u.uBlur.value = this.settings.data.motionBlur ? Math.min(1, 0.0085 / Math.max(o.dt, 0.004)) : 0; this.prevVP.copy(this.vp);
    this.grade.set(o.exposure, o.night, o.time, this.fade);
    this.composer.render(o.dt);
  }
}
