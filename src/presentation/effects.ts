import * as THREE from "three";
import type { QualityTier } from "../contracts";

/**
 * Generates a lightweight procedural night-city reflection environment map via PMREMGenerator.
 * Gives the red jeep, chrome bumpers, mirrors, windshield, river, and wet asphalt genuine
 * night specular reflections (indigo sky, sodium gold, Naaz red neon, pharmacy cyan) with zero extra render passes.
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
  const streakTex = new THREE.CanvasTexture(c);

  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: streakTex,
    transparent: true,
    opacity: 0.42,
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
 * Lightweight batched tyre spray & ground rain splash ring system (2 draw calls total!).
 */
export class WeatherEffectsSystem {
  readonly group = new THREE.Group();
  private sprayMesh: THREE.InstancedMesh;
  private splashMesh: THREE.InstancedMesh;
  private spray: SprayParticle[] = [];
  private splashes: SplashRing[] = [];
  private dummy = new THREE.Object3D();
  private spawnAccum = 0;
  private qualityScale = 1.0;

  constructor() {
    const sprayCount = 64;
    const sprayGeo = new THREE.PlaneGeometry(0.32, 0.32);
    const sprayMat = new THREE.MeshBasicMaterial({
      color: "#d4e6ee",
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.sprayMesh = new THREE.InstancedMesh(sprayGeo, sprayMat, sprayCount);
    this.sprayMesh.frustumCulled = false;
    for (let i = 0; i < sprayCount; i++) {
      this.spray.push({ active: false, life: 0, maxLife: 0.4, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, scale: 0 });
      this.dummy.position.set(0, -10, 0);
      this.dummy.scale.setScalar(0.001);
      this.dummy.updateMatrix();
      this.sprayMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.group.add(this.sprayMesh);

    const splashCount = 40;
    const splashGeo = new THREE.RingGeometry(0.14, 0.2, 12);
    splashGeo.rotateX(-Math.PI / 2);
    const splashMat = new THREE.MeshBasicMaterial({
      color: "#cde4ed",
      transparent: true,
      opacity: 0.38,
      depthWrite: false
    });
    this.splashMesh = new THREE.InstancedMesh(splashGeo, splashMat, splashCount);
    this.splashMesh.frustumCulled = false;
    for (let i = 0; i < splashCount; i++) {
      this.splashes.push({
        life: Math.random() * 0.6,
        maxLife: 0.45 + Math.random() * 0.25,
        x: (Math.random() - 0.5) * 26,
        z: (Math.random() - 0.5) * 26
      });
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

    // 1. Batched tyre spray behind rear wheels when driving on wet road
    const absSpd = Math.abs(jeepSpeed);
    const fwdX = Math.sin(jeepYaw);
    const fwdZ = Math.cos(jeepYaw);
    const rightX = -Math.cos(jeepYaw);
    const rightZ = Math.sin(jeepYaw);

    if (showRainFx && absSpd > 2.0) {
      this.spawnAccum += dt * Math.min(48, absSpd * 4.5 * rainIntensity * this.qualityScale);
      while (this.spawnAccum >= 1) {
        this.spawnAccum -= 1;
        const slot = this.spray.find((p) => !p.active);
        if (!slot) break;
        const side = Math.random() < 0.5 ? -0.82 : 0.82;
        const rearOffset = jeepSpeed >= 0 ? -1.45 : 1.45;
        slot.active = true;
        slot.life = 0;
        slot.maxLife = 0.28 + Math.random() * 0.22;
        slot.x = jeepPos.x + fwdX * rearOffset + rightX * side;
        slot.y = 0.14 + Math.random() * 0.08;
        slot.z = jeepPos.z + fwdZ * rearOffset + rightZ * side;
        slot.vx = -fwdX * jeepSpeed * 0.15 + (Math.random() - 0.5) * 0.7;
        slot.vy = 0.9 + Math.min(1.6, absSpd * 0.09);
        slot.vz = -fwdZ * jeepSpeed * 0.15 + (Math.random() - 0.5) * 0.7;
        slot.scale = 0.55 + Math.random() * 0.5;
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
      p.vy -= 2.6 * dt;
      const t = p.life / p.maxLife;
      const s = p.scale * (0.6 + t * 1.4) * (1 - t * 0.5);
      this.dummy.position.set(p.x, Math.max(0.08, p.y), p.z);
      this.dummy.lookAt(camPos);
      this.dummy.scale.setScalar(s);
      this.dummy.updateMatrix();
      this.sprayMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.sprayMesh.visible = anySpray;
    if (anySpray) this.sprayMesh.instanceMatrix.needsUpdate = true;

    // 2. Batched ground rain splash rings around camera
    if (showRainFx) {
      const activeCount = Math.floor(this.splashes.length * Math.min(1, rainIntensity * this.qualityScale));
      this.splashMesh.count = activeCount;
      for (let i = 0; i < activeCount; i++) {
        const sp = this.splashes[i];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          sp.life = 0;
          sp.maxLife = 0.4 + Math.random() * 0.25;
          sp.x = camTarget.x + (Math.random() - 0.5) * 26;
          sp.z = camTarget.z + (Math.random() - 0.5) * 26;
        }
        const t = sp.life / sp.maxLife;
        this.dummy.position.set(sp.x, 0.058, sp.z);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(0.35 + t * 1.45);
        this.dummy.updateMatrix();
        this.splashMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.splashMesh.instanceMatrix.needsUpdate = true;
    }
  }
}
