declare module 'n8ao' {
  import type { Pass } from 'postprocessing';
  import type { Camera, Scene } from 'three';
  export class N8AOPostPass extends Pass { constructor(scene: Scene, camera: Camera, w?: number, h?: number); configuration: Record<string, any>; }
}
