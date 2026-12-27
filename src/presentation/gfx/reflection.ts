import * as THREE from "three";
import { REFLECT_LAYER } from "./common";
import { worldUniforms } from "./surfaces";

/**
 * Cheap planar reflection for the wet ground. Only the emissive layer (lit windows, signs, lamps,
 * vehicle lights) and black occluders are redrawn, at a fraction of the screen resolution.
 */
export class GroundReflection {
  private target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: true });
  private camera = new THREE.PerspectiveCamera();
  private scale = 0.3;
  private lookAt = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private clear = new THREE.Color();

  constructor() {
    this.camera.layers.set(REFLECT_LAYER);
  }

  /** scale 0 disables the pass. */
  setScale(scale: number): void {
    this.scale = scale;
    worldUniforms.uReflStrength.value = scale > 0 ? 1 : 0;
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, width: number, height: number): void {
    if (this.scale <= 0) return;
    const w = Math.max(8, Math.floor(width * this.scale));
    const h = Math.max(8, Math.floor(height * this.scale));
    if (w !== this.target.width || h !== this.target.height) this.target.setSize(w, h);

    camera.getWorldDirection(this.dir);
    const mirror = this.camera;
    mirror.position.set(camera.position.x, -camera.position.y, camera.position.z);
    this.lookAt.copy(camera.position).addScaledVector(this.dir, 10);
    this.lookAt.y = -this.lookAt.y;
    mirror.up.set(0, -1, 0);
    mirror.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    mirror.up.y = -mirror.up.y;
    mirror.lookAt(this.lookAt);
    mirror.projectionMatrix.copy(camera.projectionMatrix);
    mirror.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    mirror.updateMatrixWorld();

    worldUniforms.uReflMatrix.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(mirror.projectionMatrix)
      .multiply(mirror.matrixWorldInverse);

    // Keep the fog define (same programs) but fade it out so occluders stay black.
    const fog = scene.fog as THREE.FogExp2 | null;
    const density = fog?.density ?? 0;
    if (fog) fog.density = 0.004;
    const fogColor = fog?.color.getHex() ?? 0;
    if (fog) fog.color.setRGB(0, 0, 0);
    const background = scene.background;
    scene.background = null;
    renderer.getClearColor(this.clear);
    const alpha = renderer.getClearAlpha();
    const shadows = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;

    worldUniforms.uReflTex.value = blankTexture;
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.render(scene, mirror);
    worldUniforms.uReflTex.value = this.target.texture;

    renderer.setClearColor(this.clear, alpha);
    renderer.shadowMap.autoUpdate = shadows;
    scene.background = background;
    if (fog) {
      fog.density = density;
      fog.color.setHex(fogColor);
    }
  }

  dispose(): void {
    this.target.dispose();
  }
}

const blankTexture = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
blankTexture.needsUpdate = true;
