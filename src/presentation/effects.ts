import * as THREE from "three";
import type { QualityTier } from "../contracts";

/**
 * Generates a lightweight procedural night-city reflection environment map via PMREMGenerator.
 * Shared by the jeep and wet asphalt without enabling global environment lighting.
 */
export function buildNightCityEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;

  const sky = ctx.createLinearGradient(0, 0, 0, 128);
  sky.addColorStop(0.0, "#102033");
  sky.addColorStop(0.38, "#1e364c");
  sky.addColorStop(0.5, "#3c434d");
  sky.addColorStop(0.62, "#23252a");
  sky.addColorStop(1.0, "#0b1116");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 256, 128);

  const glow = (x: number, y: number, r: number, color: string) => {
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };
  glow(64, 58, 28, "rgba(255, 82, 58, 0.85)");   // Naaz red neon
  glow(128, 56, 32, "rgba(255, 200, 118, 0.8)"); // Sodium streetlamps
  glow(192, 58, 28, "rgba(175, 238, 248, 0.8)"); // Pharmacy fluorescent tubes
  glow(22, 62, 24, "rgba(255, 190, 100, 0.65)"); // Bazaar spill

  const eqTex = new THREE.CanvasTexture(canvas);
  eqTex.mapping = THREE.EquirectangularReflectionMapping;
  eqTex.colorSpace = THREE.SRGBColorSpace;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromEquirectangular(eqTex);
  eqTex.dispose();
  pmrem.dispose();
  return envRT.texture;
}

/**
 * Single-draw-call batched wet-road reflection streaks beneath marquee, lamps, and pharmacy tubes.
 */
export function buildWetReflectionStreaks(): THREE.InstancedMesh {
  const specs: [number, number, number, number, string][] = [
    [0, 10.2, 5.2, 9.5, "#ff4d36"],    // Naaz red marquee puddle streak
    [-2.4, 11.4, 2.2, 7.0, "#ffaa66"],
    [2.6, 11.4, 2.2, 7.0, "#ffaa66"],
    [12, 29.8, 3.6, 6.2, "#bfeff5"],   // Pharmacy cool tube wet streaks
    [18, 29.8, 3.6, 6.2, "#bfeff5"],
    [32, 29.8, 3.6, 6.2, "#bfeff5"],
    [38, 29.8, 3.6, 6.2, "#bfeff5"],
    [4, 21.8, 2.6, 8.2, "#ffca78"],    // Warm streetlamps
    [48, 23.0, 2.6, 7.8, "#c2e8f2"],
    [82, 23.0, 2.8, 8.2, "#ffca78"],
    [120, 23.0, 2.6, 7.8, "#c2e8f2"],
    [92, -55.0, 4.0, 7.5, "#ffc270"],  // Sadar Bazaar
    [61, -67.5, 3.2, 6.2, "#b4e8f5"]   // River Ghat
  ];

  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  const grad = ctx.createRadialGradient(32, 64, 2, 32, 64, 58);
  grad.addColorStop(0, "rgba(255,255,255,0.65)");
  grad.addColorStop(0.55, "rgba(255,255,255,0.22)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 128);
  // Break the glow into ripples and taper both sides before the edge of the quad.
  const pixels = ctx.getImageData(0, 0, c.width, c.height);
  for (let y = 0; y < c.height; y++) {
    const ripple = 0.55 + 0.28 * Math.sin(y * 2.52) + 0.17 * Math.sin(y * 1.32);
    for (let x = 0; x < c.width; x++) {
      pixels.data[(y * c.width + x) * 4 + 3] *= ripple * Math.sin(Math.PI * x / (c.width - 1)) ** 2;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  const streakTex = new THREE.CanvasTexture(c);

  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: streakTex,
    transparent: true,
    opacity: 0.6,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const inst = new THREE.InstancedMesh(geo, mat, specs.length);
  const dummy = new THREE.Object3D();
  specs.forEach(([x, z, w, d, col], i) => {
    dummy.position.set(x, 0.056, z);
    dummy.scale.set(w, 1, d);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
    inst.setColorAt(i, new THREE.Color(col));
  });
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  return inst;
}

function createSoftMistTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0.0, "rgba(235, 244, 248, 0.85)");
  g.addColorStop(0.35, "rgba(205, 224, 232, 0.42)");
  g.addColorStop(0.7, "rgba(180, 204, 214, 0.12)");
  g.addColorStop(1.0, "rgba(180, 204, 214, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSoftRippleTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 14, 32, 32, 30);
  g.addColorStop(0.0, "rgba(255,255,255,0)");
  g.addColorStop(0.55, "rgba(218,238,246,0.58)");
  g.addColorStop(0.78, "rgba(218,238,246,0.22)");
  g.addColorStop(1.0, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface SprayParticle {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
}

interface SplashRing {
  life: number;
  maxLife: number;
  x: number;
  z: number;
}

/**
 * Lightweight batched soft-radial tyre spray & feathered ground rain splash ripples (2 draw calls total!).
 */
export class WeatherEffectsSystem {
  readonly group = new THREE.Group();
  private sprayMesh: THREE.InstancedMesh;
  private splashMesh: THREE.InstancedMesh;
  private spray: SprayParticle[] = [];
  private splashes: SplashRing[] = [];
  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();
  private spawnAccum = 0;
  private qualityScale = 1.0;

  constructor() {
    const sprayCount = 64;
    const sprayGeo = new THREE.PlaneGeometry(0.42, 0.42);
    const sprayMat = new THREE.MeshBasicMaterial({
      map: createSoftMistTexture(),
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.sprayMesh = new THREE.InstancedMesh(sprayGeo, sprayMat, sprayCount);
    this.sprayMesh.frustumCulled = false;
    for (let i = 0; i < sprayCount; i++) {
      this.spray.push({ active: false, life: 0, maxLife: 0.38, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, scale: 0 });
      this.dummy.position.set(0, -10, 0);
      this.dummy.scale.setScalar(0.001);
      this.dummy.updateMatrix();
      this.sprayMesh.setMatrixAt(i, this.dummy.matrix);
      this.sprayMesh.setColorAt(i, new THREE.Color(1, 1, 1));
    }
    this.group.add(this.sprayMesh);

    const splashCount = 36;
    const splashGeo = new THREE.PlaneGeometry(0.5, 0.5);
    splashGeo.rotateX(-Math.PI / 2);
    const splashMat = new THREE.MeshBasicMaterial({
      map: createSoftRippleTexture(),
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    this.splashMesh = new THREE.InstancedMesh(splashGeo, splashMat, splashCount);
    this.splashMesh.frustumCulled = false;
    for (let i = 0; i < splashCount; i++) {
      this.splashes.push({
        life: Math.random() * 0.55,
        maxLife: 0.42 + Math.random() * 0.28,
        x: (Math.random() - 0.5) * 26,
        z: (Math.random() - 0.5) * 26
      });
      this.splashMesh.setColorAt(i, new THREE.Color(1, 1, 1));
    }
    this.group.add(this.splashMesh);
  }

  setQuality(tier: QualityTier): void {
    this.qualityScale = tier === "high" ? 1.0 : tier === "medium" ? 0.65 : 0.3;
  }

  update(
    dt: number,
    rainIntensity: number,
    jeepPos: { x: number; y: number; z: number },
    jeepYaw: number,
    jeepSpeed: number,
    camTarget: { x: number; z: number },
    camPos: THREE.Vector3
  ): void {
    const showRainFx = rainIntensity > 0.05 && this.qualityScale > 0.05;
    this.splashMesh.visible = showRainFx;

    // 1. Soft radial misty tyre spray behind rear wheels
    const absSpd = Math.abs(jeepSpeed);
    const fwdX = Math.sin(jeepYaw);
    const fwdZ = Math.cos(jeepYaw);
    const rightX = -Math.cos(jeepYaw);
    const rightZ = Math.sin(jeepYaw);

    if (showRainFx && absSpd > 2.2) {
      this.spawnAccum += dt * Math.min(44, absSpd * 4.2 * rainIntensity * this.qualityScale);
      while (this.spawnAccum >= 1) {
        this.spawnAccum -= 1;
        const slot = this.spray.find((p) => !p.active);
        if (!slot) break;
        const side = Math.random() < 0.5 ? -0.84 : 0.84;
        const rearOffset = jeepSpeed >= 0 ? -1.48 : 1.48;
        slot.active = true;
        slot.life = 0;
        slot.maxLife = 0.26 + Math.random() * 0.2;
        slot.x = jeepPos.x + fwdX * rearOffset + rightX * side + (Math.random() - 0.5) * 0.14;
        slot.y = 0.14 + Math.random() * 0.08;
        slot.z = jeepPos.z + fwdZ * rearOffset + rightZ * side + (Math.random() - 0.5) * 0.14;
        slot.vx = -fwdX * jeepSpeed * 0.16 + (Math.random() - 0.5) * 0.65;
        slot.vy = 0.72 + Math.min(1.25, absSpd * 0.08);
        slot.vz = -fwdZ * jeepSpeed * 0.16 + (Math.random() - 0.5) * 0.65;
        slot.scale = 0.42 + Math.random() * 0.42;
      }
    }

    let anySpray = false;
    for (let i = 0; i < this.spray.length; i++) {
      const p = this.spray[i];
      if (!p.active) {
        this.dummy.position.set(0, -10, 0);
        this.dummy.scale.setScalar(0.001);
        this.dummy.updateMatrix();
        this.sprayMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      anySpray = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 2.2 * dt;
      const t = p.life / p.maxLife;
      const s = p.scale * (0.65 + t * 1.15);
      const fade = Math.max(0.0, 1 - t * t);
      this.dummy.position.set(p.x, Math.max(0.08, p.y), p.z);
      this.dummy.lookAt(camPos);
      this.dummy.scale.setScalar(s);
      this.dummy.updateMatrix();
      this.sprayMesh.setMatrixAt(i, this.dummy.matrix);
      this.tmpColor.setRGB(0.84 * fade, 0.91 * fade, 0.95 * fade);
      this.sprayMesh.setColorAt(i, this.tmpColor);
    }
    this.sprayMesh.visible = anySpray;
    if (anySpray) {
      this.sprayMesh.instanceMatrix.needsUpdate = true;
      if (this.sprayMesh.instanceColor) this.sprayMesh.instanceColor.needsUpdate = true;
    }

    // 2. Feathered fading ground rain splash ripples
    if (showRainFx) {
      const activeCount = Math.floor(this.splashes.length * Math.min(1, rainIntensity * this.qualityScale));
      this.splashMesh.count = activeCount;
      for (let i = 0; i < activeCount; i++) {
        const sp = this.splashes[i];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          sp.life = 0;
          sp.maxLife = 0.42 + Math.random() * 0.28;
          sp.x = camTarget.x + (Math.random() - 0.5) * 26;
          sp.z = camTarget.z + (Math.random() - 0.5) * 26;
        }
        const t = sp.life / sp.maxLife;
        const fade = Math.max(0.0, (1 - t) * (1 - t));
        this.dummy.position.set(sp.x, 0.059, sp.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(0.35 + t * 1.15);
        this.dummy.updateMatrix();
        this.splashMesh.setMatrixAt(i, this.dummy.matrix);
        this.tmpColor.setRGB(fade, fade, fade);
        this.splashMesh.setColorAt(i, this.tmpColor);
      }
      this.splashMesh.instanceMatrix.needsUpdate = true;
      if (this.splashMesh.instanceColor) this.splashMesh.instanceColor.needsUpdate = true;
    }
  }
}

// A single instanced draw also grounds walkers on devices without shadow maps.
export function buildContactShadows() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "rgba(3,5,9,0.82)");
  gradient.addColorStop(0.42, "rgba(3,5,9,0.43)");
  gradient.addColorStop(1, "rgba(3,5,9,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const geometry = new THREE.PlaneGeometry(1.25, 1.05).rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false
  });
  const shadows = new THREE.InstancedMesh(geometry, material, 48);
  shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  shadows.frustumCulled = false;
  return shadows;
}

interface ImpactDroplet {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
}

/**
 * Pooled wet-asphalt impact mark & crimson mist burst (2 draw calls total).
 * Triggered strictly on unprotected adult or deer vehicle collisions; NEVER on protected children.
 */
export class ImpactEffectsSystem {
  readonly group = new THREE.Group();
  private decalMesh: THREE.InstancedMesh;
  private burstMesh: THREE.InstancedMesh;
  private decalCount = 0;
  private readonly maxDecals = 24;
  private droplets: ImpactDroplet[] = [];
  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();

  constructor() {
    const dCanvas = document.createElement("canvas");
    dCanvas.width = dCanvas.height = 128;
    const dctx = dCanvas.getContext("2d")!;
    // Organic irregular dark crimson wet-asphalt puddle / scuff mark (stays deep crimson even under headlights!)
    const baseGrad = dctx.createRadialGradient(64, 64, 6, 64, 64, 52);
    baseGrad.addColorStop(0, "rgba(68, 4, 8, 0.94)");
    baseGrad.addColorStop(0.55, "rgba(48, 3, 6, 0.72)");
    baseGrad.addColorStop(1, "rgba(28, 2, 4, 0)");
    dctx.fillStyle = baseGrad;
    dctx.beginPath();
    dctx.ellipse(64, 64, 48, 36, 0.25, 0, Math.PI * 2);
    dctx.fill();
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + (i % 2) * 0.35;
      const dist = 28 + (i % 3) * 11;
      const r = 6 + (i % 4) * 2.8;
      dctx.fillStyle = "rgba(56, 3, 7, 0.8)";
      dctx.beginPath();
      dctx.arc(64 + Math.cos(a) * dist, 64 + Math.sin(a) * dist * 0.8, r, 0, Math.PI * 2);
      dctx.fill();
    }
    const decalGeo = new THREE.PlaneGeometry(1.55, 1.35).rotateX(-Math.PI / 2);
    const decalMat = new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(dCanvas),
      transparent: true,
      opacity: 0.92,
      toneMapped: false,
      depthWrite: false
    });
    this.decalMesh = new THREE.InstancedMesh(decalGeo, decalMat, this.maxDecals);
    this.decalMesh.count = 0;
    this.decalMesh.frustumCulled = false;
    this.group.add(this.decalMesh);

    const dropCount = 48;
    const dropGeo = new THREE.PlaneGeometry(0.24, 0.24);
    const dropMat = new THREE.MeshBasicMaterial({
      map: createSoftMistTexture(),
      color: "#a81320",
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.burstMesh = new THREE.InstancedMesh(dropGeo, dropMat, dropCount);
    this.burstMesh.frustumCulled = false;
    for (let i = 0; i < dropCount; i++) {
      this.droplets.push({ active: false, life: 0, maxLife: 0.5, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, scale: 0.001 });
      this.dummy.position.set(0, -10, 0);
      this.dummy.scale.setScalar(0.001);
      this.dummy.updateMatrix();
      this.burstMesh.setMatrixAt(i, this.dummy.matrix);
      this.burstMesh.setColorAt(i, new THREE.Color(1, 1, 1));
    }
    this.burstMesh.visible = false;
    this.group.add(this.burstMesh);
  }

  spawnImpact(pos: { x: number; y: number; z: number }, vel?: { x: number; y: number; z: number }): void {
    // 1. Place persistent asphalt mark under impact zone (cycles ring buffer cleanly)
    const idx = this.decalCount % this.maxDecals;
    this.dummy.position.set(pos.x, 0.064, pos.z);
    this.dummy.rotation.set(0, (this.decalCount * 1.9) % (Math.PI * 2), 0);
    const scale = 0.85 + (this.decalCount % 3) * 0.16;
    this.dummy.scale.set(scale, 1, scale * 0.9);
    this.dummy.updateMatrix();
    this.decalMesh.setMatrixAt(idx, this.dummy.matrix);
    this.decalCount++;
    this.decalMesh.count = Math.min(this.maxDecals, this.decalCount);
    this.decalMesh.instanceMatrix.needsUpdate = true;

    // 2. Emit short crimson impact droplet burst following collision momentum
    const baseVx = (vel?.x ?? 0) * 0.35;
    const baseVz = (vel?.z ?? 0) * 0.35;
    let spawned = 0;
    for (let i = 0; i < this.droplets.length && spawned < 16; i++) {
      const p = this.droplets[i];
      if (p.active) continue;
      const a = Math.random() * Math.PI * 2;
      const spread = 0.8 + Math.random() * 2.8;
      p.active = true;
      p.life = 0;
      p.maxLife = 0.36 + Math.random() * 0.32;
      p.x = pos.x + (Math.random() - 0.5) * 0.3;
      p.y = Math.max(0.55, pos.y + 0.5);
      p.z = pos.z + (Math.random() - 0.5) * 0.3;
      p.vx = baseVx + Math.cos(a) * spread;
      p.vy = 1.4 + Math.random() * 2.8;
      p.vz = baseVz + Math.sin(a) * spread;
      p.scale = 0.75 + Math.random() * 1.1;
      spawned++;
    }
  }

  update(dt: number, camPos: THREE.Vector3): void {
    let anyActive = false;
    for (let i = 0; i < this.droplets.length; i++) {
      const p = this.droplets[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this.dummy.position.set(0, -10, 0);
        this.dummy.scale.setScalar(0.001);
        this.dummy.updateMatrix();
        this.burstMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      anyActive = true;
      p.vy -= 9.8 * dt;
      p.x += p.vx * dt;
      p.y = Math.max(0.08, p.y + p.vy * dt);
      p.z += p.vz * dt;
      const t = p.life / p.maxLife;
      const fade = Math.max(0, 1 - t * t);
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.lookAt(camPos);
      this.dummy.scale.setScalar(p.scale * (0.6 + t * 0.9));
      this.dummy.updateMatrix();
      this.burstMesh.setMatrixAt(i, this.dummy.matrix);
      this.tmpColor.setRGB(fade, fade * 0.9, fade * 0.9);
      this.burstMesh.setColorAt(i, this.tmpColor);
    }
    this.burstMesh.visible = anyActive;
    if (anyActive) {
      this.burstMesh.instanceMatrix.needsUpdate = true;
      if (this.burstMesh.instanceColor) this.burstMesh.instanceColor.needsUpdate = true;
    }
  }

  dispose(): void {
    this.decalMesh.geometry.dispose();
    (this.decalMesh.material as THREE.MeshBasicMaterial).map?.dispose();
    (this.decalMesh.material as THREE.Material).dispose();
    this.burstMesh.geometry.dispose();
    (this.burstMesh.material as THREE.Material).dispose();
  }
}
