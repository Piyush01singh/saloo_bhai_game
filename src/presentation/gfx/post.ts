import * as THREE from "three";
import type { QualityTier } from "../../contracts";

export interface PostParams {
  timeSec: number;
  /** 0..1 radial speed blur. */
  blur: number;
  /** 0..1 darkening of the left side for menu text. */
  leftShade: number;
  exposure: number;
}

const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;

function pass(fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: Partial<THREE.ShaderMaterialParameters> = {}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: FULLSCREEN_VERT,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
    ...extra
  });
}

/**
 * Small hand-merged post chain: MSAA HDR scene target, mip-style bloom, then one composite pass
 * that does speed blur, filmic tone map, colour grade, vignette and grain.
 */
export class PostPipeline {
  private sceneTarget: THREE.WebGLRenderTarget;
  private mips: THREE.WebGLRenderTarget[] = [];
  private quad: THREE.Mesh;
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private width = 1;
  private height = 1;
  private levels = 4;
  private samples = 0;

  private downMat = pass(
    /* glsl */ `
    uniform sampler2D tSrc;
    uniform vec2 uTexel;
    uniform float uThreshold;
    varying vec2 vUv;
    vec3 tap(vec2 o) { return texture2D(tSrc, vUv + o * uTexel).rgb; }
    void main() {
      vec3 c = tap(vec2(0.0)) * 0.5 + (tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0))) * 0.125;
      if (uThreshold > 0.0) {
        float l = max(c.r, max(c.g, c.b));
        float soft = clamp(l - uThreshold + 0.45, 0.0, 0.9);
        float keep = max(l - uThreshold, soft * soft / 1.8) / max(l, 1e-4);
        c = min(c * keep, vec3(12.0));
      }
      gl_FragColor = vec4(c, 1.0);
    }`,
    { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 0 } }
  );

  private upMat = pass(
    /* glsl */ `
    uniform sampler2D tSrc;
    uniform vec2 uTexel;
    varying vec2 vUv;
    vec3 tap(vec2 o) { return texture2D(tSrc, vUv + o * uTexel).rgb; }
    void main() {
      vec3 c = tap(vec2(-1.0, 0.0)) + tap(vec2(1.0, 0.0)) + tap(vec2(0.0, -1.0)) + tap(vec2(0.0, 1.0));
      c = c * 0.125 + (tap(vec2(-0.7)) + tap(vec2(0.7)) + tap(vec2(-0.7, 0.7)) + tap(vec2(0.7, -0.7))) * 0.125;
      gl_FragColor = vec4(c, 1.0);
    }`,
    { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } },
    { blending: THREE.AdditiveBlending, transparent: true }
  );

  private compositeMat = pass(
    /* glsl */ `
    uniform sampler2D tScene;
    uniform sampler2D tBloom;
    uniform vec2 uTexel;
    uniform float uBloom;
    uniform float uExposure;
    uniform float uTime;
    uniform float uBlur;
    uniform float uLeftShade;
    uniform float uEdgeAA;
    varying vec2 vUv;

    float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

    // Narkowicz-style ACES fit: soft shoulder, deep but open shadows.
    vec3 aces(vec3 x) {
      return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
    }

    void main() {
      vec3 col = texture2D(tScene, vUv).rgb;
      if (uEdgeAA > 0.5) {
        vec3 n = texture2D(tScene, vUv + vec2(0.0, uTexel.y)).rgb;
        vec3 s = texture2D(tScene, vUv - vec2(0.0, uTexel.y)).rgb;
        vec3 e = texture2D(tScene, vUv + vec2(uTexel.x, 0.0)).rgb;
        vec3 w = texture2D(tScene, vUv - vec2(uTexel.x, 0.0)).rgb;
        float l = luma(col) / (1.0 + luma(col));
        float lo = l, hi = l;
        vec4 around = vec4(luma(n), luma(s), luma(e), luma(w));
        around /= 1.0 + around;
        lo = min(lo, min(min(around.x, around.y), min(around.z, around.w)));
        hi = max(hi, max(max(around.x, around.y), max(around.z, around.w)));
        float edge = smoothstep(0.06, 0.25, hi - lo);
        col = mix(col, (n + s + e + w + col) * 0.2, edge * 0.75);
      }
      vec2 fromCentre = vUv - vec2(0.5, 0.52);
      if (uBlur > 0.002) {
        float amount = uBlur * smoothstep(0.12, 0.62, length(fromCentre)) * 0.085;
        vec3 sum = col;
        for (int i = 1; i <= 5; i++) sum += texture2D(tScene, vUv - fromCentre * amount * (float(i) / 5.0)).rgb;
        col = sum / 6.0;
      }
      col += texture2D(tBloom, vUv).rgb * uBloom;
      col *= uExposure;
      col = aces(col);

      // Grade: cool lifted shadows, warm highlights, a touch of contrast.
      float y = luma(col);
      col = mix(vec3(y), col, 1.07);
      col += vec3(-0.004, 0.004, 0.016) * (1.0 - smoothstep(0.0, 0.35, y));
      col *= mix(vec3(1.0), vec3(1.045, 1.0, 0.94), smoothstep(0.35, 0.9, y));

      float vig = 1.0 - 0.34 * smoothstep(0.28, 0.86, length(fromCentre * vec2(1.05, 0.92)));
      col *= vig;
      col *= 1.0 - uLeftShade * (1.0 - smoothstep(0.18, 0.62, vUv.x));

      col = mix(col * 12.92, 1.055 * pow(max(col, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, col));
      float g = fract(sin(dot(vUv * vec2(1931.0, 1087.0) + fract(uTime * 7.13) * 91.7, vec2(12.9898, 78.233))) * 43758.5453);
      col += (g - 0.5) * (0.035 * (1.0 - y) + 0.006);
      gl_FragColor = vec4(col, 1.0);
    }`,
    {
      tScene: { value: null },
      tBloom: { value: null },
      uTexel: { value: new THREE.Vector2() },
      uBloom: { value: 0.16 },
      uExposure: { value: 1.15 },
      uTime: { value: 0 },
      uBlur: { value: 0 },
      uLeftShade: { value: 0 },
      uEdgeAA: { value: 0 }
    }
  );

  constructor(private renderer: THREE.WebGLRenderer) {
    this.sceneTarget = this.makeTarget(1, 1, this.samples, true);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new THREE.Mesh(geo, this.compositeMat);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
  }

  private makeTarget(w: number, h: number, samples: number, depth: boolean): THREE.WebGLRenderTarget {
    return new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      depthBuffer: depth,
      samples
    });
  }

  get target(): THREE.WebGLRenderTarget {
    return this.sceneTarget;
  }

  setQuality(tier: QualityTier): void {
    // MSAA (2) on the HDR target costs ~3 ms on Iris Xe, over budget; edge AA in the composite instead.
    const samples = 0;
    const levels = tier === "low" ? 3 : 4;
    this.compositeMat.uniforms.uEdgeAA.value = samples === 0 ? 1 : 0;
    if (samples === this.samples && levels === this.levels) return;
    this.samples = samples;
    this.levels = levels;
    this.sceneTarget.dispose();
    this.sceneTarget = this.makeTarget(this.width, this.height, samples, true);
    this.buildMips();
  }

  setSize(width: number, height: number): void {
    if (width === this.width && height === this.height) return;
    this.width = Math.max(2, Math.floor(width));
    this.height = Math.max(2, Math.floor(height));
    this.sceneTarget.setSize(this.width, this.height);
    this.buildMips();
  }

  private buildMips(): void {
    this.mips.forEach((m) => m.dispose());
    this.mips = [];
    // Low tier starts at quarter resolution.
    let w = this.levels === 3 ? this.width >> 2 : this.width >> 1;
    let h = this.levels === 3 ? this.height >> 2 : this.height >> 1;
    for (let i = 0; i < this.levels; i++) {
      this.mips.push(this.makeTarget(Math.max(2, w), Math.max(2, h), 0, false));
      w >>= 1;
      h >>= 1;
    }
  }

  private draw(material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  render(scene: THREE.Scene, camera: THREE.Camera, params: PostParams): void {
    const r = this.renderer;
    r.setRenderTarget(this.sceneTarget);
    r.render(scene, camera);

    let source: THREE.WebGLRenderTarget = this.sceneTarget;
    for (let i = 0; i < this.mips.length; i++) {
      this.downMat.uniforms.tSrc.value = source.texture;
      this.downMat.uniforms.uTexel.value.set(1 / source.width, 1 / source.height);
      this.downMat.uniforms.uThreshold.value = i === 0 ? 1.05 : 0;
      this.draw(this.downMat, this.mips[i]);
      source = this.mips[i];
    }
    const autoClear = r.autoClear;
    r.autoClear = false;
    for (let i = this.mips.length - 1; i > 0; i--) {
      this.upMat.uniforms.tSrc.value = this.mips[i].texture;
      this.upMat.uniforms.uTexel.value.set(1 / this.mips[i].width, 1 / this.mips[i].height);
      this.draw(this.upMat, this.mips[i - 1]);
    }
    r.autoClear = autoClear;

    const u = this.compositeMat.uniforms;
    u.tScene.value = this.sceneTarget.texture;
    u.tBloom.value = this.mips[0].texture;
    u.uBloom.value = 0.6 / this.mips.length;
    u.uTexel.value.set(1 / this.width, 1 / this.height);
    u.uExposure.value = params.exposure;
    u.uTime.value = params.timeSec;
    u.uBlur.value = params.blur;
    u.uLeftShade.value = params.leftShade;
    this.draw(this.compositeMat, null);
  }

  /** Compile the full-screen programs ahead of the first frame. */
  async prewarm(): Promise<void> {
    for (const m of [this.downMat, this.upMat, this.compositeMat]) {
      this.quad.material = m;
      await this.renderer.compileAsync(this.quadScene, this.quadCam).catch(() => undefined);
    }
  }

  dispose(): void {
    this.sceneTarget.dispose();
    this.mips.forEach((m) => m.dispose());
    this.quad.geometry.dispose();
    this.downMat.dispose();
    this.upMat.dispose();
    this.compositeMat.dispose();
  }
}
