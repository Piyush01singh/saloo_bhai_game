import * as THREE from "three";
import type { QualityTier } from "../contracts";
import { canvas2d, canvasTexture, seededRandom } from "./gfx/common";
import { worldUniforms } from "./gfx/surfaces";

const RAIN_COUNT = 2600;
const RAIN_BOX = 34;
const RAIN_HEIGHT = 15;

/** Rain falls entirely in the vertex shader, and catches the colour of the lamps it passes. */
function createRain(): THREE.Mesh {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute("position", quad.getAttribute("position"));
  geo.setAttribute("uv", quad.getAttribute("uv"));
  const rand = seededRandom(606);
  const seeds = new Float32Array(RAIN_COUNT * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = rand();
  geo.setAttribute("seed", new THREE.InstancedBufferAttribute(seeds, 4));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: worldUniforms.uTime,
      uLightField: worldUniforms.uLightField,
      uLightRect: worldUniforms.uLightRect,
      uLightGain: worldUniforms.uLightGain,
      uCamera: { value: new THREE.Vector3() },
      uAlpha: { value: 0.3 }
    },
    vertexShader: /* glsl */ `
      attribute vec4 seed;
      uniform float uTime;
      uniform vec3 uCamera;
      uniform sampler2D uLightField;
      uniform vec4 uLightRect;
      uniform float uLightGain;
      varying vec3 vColor;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        float speed = 13.0 + seed.w * 6.0;
        vec3 p;
        p.xz = mod(seed.xz * ${RAIN_BOX.toFixed(1)} - uCamera.xz, ${RAIN_BOX.toFixed(1)}) - ${(RAIN_BOX / 2).toFixed(1)} + uCamera.xz;
        p.y = mod(seed.y * ${RAIN_HEIGHT.toFixed(1)} - uTime * speed, ${RAIN_HEIGHT.toFixed(1)});
        vec3 toCam = uCamera - p;
        vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), toCam));
        float len = 0.42 + seed.w * 0.42;
        vec3 world = p + side * position.x * 0.009 + vec3(position.y * 0.07, position.y * len, 0.0);
        float dist = length(toCam);
        vec3 lamp = texture2D(uLightField, (p.xz - uLightRect.xy) * uLightRect.zw).rgb * uLightGain;
        vColor = (vec3(0.14, 0.18, 0.25) + lamp * 0.75 * (1.0 - smoothstep(4.0, 9.0, p.y))) * smoothstep(0.8, 3.0, dist);
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uAlpha;
      varying vec3 vColor;
      varying vec2 vUv;
      void main() {
        float a = (1.0 - abs(vUv.x - 0.5) * 2.0) * sin(vUv.y * 3.14159);
        gl_FragColor = vec4(vColor * a * uAlpha * 2.0, 1.0);
      }`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 70;
  return mesh;
}

interface Puff {
  life: number;
  max: number;
  p: THREE.Vector3;
  v: THREE.Vector3;
  size: number;
  grow: number;
  alpha: number;
  gravity: number;
  color: [number, number, number];
}

/** A ragged cloud made of many small soft dots, transparent well before the quad's edge. */
function puffTexture(): THREE.Texture {
  if (typeof document === "undefined") return new THREE.Texture();
  const size = 128;
  const [canvas, g] = canvas2d(size, size);
  for (let i = 0; i < 46; i++) {
    const a = i * 2.4;
    const out = Math.sqrt(i / 46) * size * 0.33;
    const x = size / 2 + Math.cos(a) * out;
    const y = size / 2 + Math.sin(a) * out;
    const radius = size * (0.05 + 0.11 * Math.abs(Math.sin(i * 12.9898)));
    const dot = g.createRadialGradient(x, y, 0, x, y, radius);
    dot.addColorStop(0, "rgba(255,255,255,0.42)");
    dot.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = dot;
    g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
  return canvasTexture(canvas);
}

/** One instanced draw of soft camera-facing puffs: tyre spray, smoke, dust and steam. */
class PuffPool {
  readonly mesh: THREE.Mesh;
  private puffs: Puff[];
  private cursor = 0;
  private pos: THREE.InstancedBufferAttribute;
  private col: THREE.InstancedBufferAttribute;
  private geo = new THREE.InstancedBufferGeometry();

  constructor(private count: number) {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geo.index = quad.index;
    this.geo.setAttribute("position", quad.getAttribute("position"));
    this.geo.setAttribute("uv", quad.getAttribute("uv"));
    this.pos = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    this.col = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    this.pos.setUsage(THREE.DynamicDrawUsage);
    this.col.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute("iPos", this.pos);
    this.geo.setAttribute("iCol", this.col);
    this.puffs = Array.from({ length: count }, () => ({
      life: 1, max: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), size: 0, grow: 0, alpha: 0, gravity: 0, color: [1, 1, 1] as [number, number, number]
    }));
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: puffTexture() },
        uLightField: worldUniforms.uLightField,
        uLightRect: worldUniforms.uLightRect,
        uLightGain: worldUniforms.uLightGain
      },
      vertexShader: /* glsl */ `
        attribute vec4 iPos;
        attribute vec4 iCol;
        uniform sampler2D uLightField;
        uniform vec4 uLightRect;
        uniform float uLightGain;
        varying vec2 vUv;
        varying vec4 vColor;
        void main() {
          // Mirrored copies of one ragged puff, so neighbours do not look stamped.
          vUv = vec2((gl_InstanceID & 1) == 0 ? uv.x : 1.0 - uv.x, (gl_InstanceID & 2) == 0 ? uv.y : 1.0 - uv.y);
          vec3 lamp = texture2D(uLightField, (iPos.xz - uLightRect.xy) * uLightRect.zw).rgb * uLightGain;
          vColor = vec4(iCol.rgb * (vec3(0.16, 0.19, 0.25) + lamp * 0.55), iCol.a);
          vec4 mv = viewMatrix * vec4(iPos.xyz, 1.0);
          // A puff right in front of the lens would read as a white disc.
          vColor.a *= smoothstep(1.6, 5.5, -mv.z);
          mv.xy += position.xy * iPos.w;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying vec2 vUv;
        varying vec4 vColor;
        void main() {
          float a = texture2D(uMap, vUv).a * vColor.a;
          if (a < 0.004) discard;
          gl_FragColor = vec4(vColor.rgb, a);
        }`,
      transparent: true,
      depthWrite: false
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 65;
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, opts: { max: number; size: number; grow: number; alpha: number; gravity?: number; color?: [number, number, number] }): void {
    const p = this.puffs[this.cursor];
    this.cursor = (this.cursor + 1) % this.count;
    p.life = 0;
    p.max = opts.max;
    p.p.set(x, y, z);
    p.v.set(vx, vy, vz);
    p.size = opts.size;
    p.grow = opts.grow;
    p.alpha = opts.alpha;
    p.gravity = opts.gravity ?? 0;
    p.color = opts.color ?? [1, 1, 1];
  }

  update(dt: number): void {
    let alive = 0;
    for (const p of this.puffs) {
      if (p.life >= p.max) continue;
      p.life += dt;
      if (p.life >= p.max) continue;
      p.v.y -= p.gravity * dt;
      p.p.addScaledVector(p.v, dt);
      if (p.p.y < 0.08) p.p.y = 0.08;
      const t = p.life / p.max;
      this.pos.setXYZW(alive, p.p.x, p.p.y, p.p.z, p.size + p.grow * t);
      this.col.setXYZW(alive, p.color[0], p.color[1], p.color[2], p.alpha * (1 - t) * Math.min(1, t * 8));
      alive++;
    }
    this.geo.instanceCount = alive;
    this.mesh.visible = alive > 0;
    if (alive > 0) {
      this.pos.needsUpdate = true;
      this.col.needsUpdate = true;
    }
  }
}

/** Glowing streaks thrown off metal on impact. */
class SparkPool {
  readonly mesh: THREE.LineSegments;
  private readonly count = 140;
  private life = new Float32Array(this.count);
  private max = new Float32Array(this.count);
  private p = new Float32Array(this.count * 3);
  private v = new Float32Array(this.count * 3);
  private verts = new Float32Array(this.count * 6);
  private cursor = 0;

  constructor() {
    const geo = new THREE.BufferGeometry();
    const attr = new THREE.BufferAttribute(this.verts, 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("position", attr);
    this.mesh = new THREE.LineSegments(
      geo,
      new THREE.LineBasicMaterial({ color: new THREE.Color(8, 3.6, 0.9), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
    );
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  burst(x: number, y: number, z: number, amount: number, speed: number): void {
    for (let n = 0; n < amount; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.count;
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.75);
      this.life[i] = 0;
      this.max[i] = 0.25 + Math.random() * 0.45;
      this.p.set([x, y, z], i * 3);
      this.v.set([Math.cos(a) * s, 1 + Math.random() * speed * 0.6, Math.sin(a) * s], i * 3);
    }
  }

  update(dt: number): void {
    let any = false;
    for (let i = 0; i < this.count; i++) {
      const o = i * 3;
      if (this.life[i] >= this.max[i]) {
        this.verts.fill(0, i * 6, i * 6 + 6);
        continue;
      }
      any = true;
      this.life[i] += dt;
      this.v[o + 1] -= 14 * dt;
      this.p[o] += this.v[o] * dt;
      this.p[o + 1] += this.v[o + 1] * dt;
      this.p[o + 2] += this.v[o + 2] * dt;
      if (this.p[o + 1] < 0.07) {
        this.p[o + 1] = 0.07;
        this.v[o + 1] *= -0.4;
      }
      const tail = 0.028;
      this.verts.set([this.p[o], this.p[o + 1], this.p[o + 2], this.p[o] - this.v[o] * tail, this.p[o + 1] - this.v[o + 1] * tail, this.p[o + 2] - this.v[o + 2] * tail], i * 6);
    }
    if (any || this.mesh.visible) this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.visible = any;
  }
}

/** Rubber left on the road: a ring buffer of thin quads, one draw call. */
class SkidMarks {
  readonly mesh: THREE.Mesh;
  private readonly segments = 420;
  private cursor = 0;
  private used = 0;
  private verts = new Float32Array(this.segments * 4 * 3);
  private alpha = new Float32Array(this.segments * 4);
  private last: (THREE.Vector3 | null)[] = [null, null];

  constructor() {
    const geo = new THREE.BufferGeometry();
    const index: number[] = [];
    for (let i = 0; i < this.segments; i++) {
      const b = i * 4;
      index.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
    geo.setIndex(index);
    geo.setAttribute("position", new THREE.BufferAttribute(this.verts, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute("alpha", new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    const mat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute float alpha;
        varying float vAlpha;
        void main() {
          vAlpha = alpha;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        void main() { gl_FragColor = vec4(0.004, 0.004, 0.005, vAlpha); }`,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  lift(): void {
    this.last = [null, null];
  }

  add(wheel: 0 | 1, x: number, z: number, strength: number): void {
    const prev = this.last[wheel];
    const now = new THREE.Vector3(x, 0.058, z);
    if (!prev) {
      this.last[wheel] = now;
      return;
    }
    const dx = now.x - prev.x;
    const dz = now.z - prev.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.22) return;
    this.last[wheel] = now;
    if (len > 3) return;
    const sx = (-dz / len) * 0.12;
    const sz = (dx / len) * 0.12;
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.segments;
    this.used = Math.min(this.segments, this.used + 1);
    this.verts.set([prev.x + sx, 0.058, prev.z + sz, prev.x - sx, 0.058, prev.z - sz, now.x + sx, 0.058, now.z + sz, now.x - sx, 0.058, now.z - sz], i * 12);
    this.alpha.fill(Math.min(0.75, strength), i * 4, i * 4 + 4);
    const geo = this.mesh.geometry;
    geo.setDrawRange(0, this.used * 6);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.alpha.needsUpdate = true;
  }
}

export interface JeepFxState {
  x: number;
  z: number;
  yaw: number;
  speed: number;
  slip: number;
  drifting: boolean;
  damage: number;
}

/** Rain, tyre spray and smoke, skid marks, sparks and dust. Nothing graphic: impacts raise dust. */
export class EffectsSystem {
  readonly group = new THREE.Group();
  private rain = createRain();
  private puffs = new PuffPool(260);
  private sparks = new SparkPool();
  private skids = new SkidMarks();
  private sprayAccum = 0;
  private smokeAccum = 0;
  private engineAccum = 0;
  private dustCooldown = 0;
  private quality = 1;

  constructor() {
    this.group.add(this.rain, this.skids.mesh, this.puffs.mesh, this.sparks.mesh);
  }

  setQuality(tier: QualityTier): void {
    this.quality = tier === "high" ? 1 : tier === "medium" ? 0.65 : 0.35;
  }

  /** Impact with something hard: sparks scaled by strength, plus a knock of dust. */
  impact(x: number, y: number, z: number, strength: number, metal: boolean): void {
    const s = THREE.MathUtils.clamp(strength, 0, 1);
    if (metal && s > 0.08) this.sparks.burst(x, Math.max(0.5, y), z, Math.round(10 + s * 55), 4 + s * 7);
    // A jeep grinding along a wall reports many small knocks; only real hits raise a cloud.
    if (s > 0.15 && this.dustCooldown <= 0) {
      this.dustCooldown = 0.35;
      this.dust(x, Math.max(0.3, y), z, s * 0.8);
    }
  }

  dust(x: number, y: number, z: number, strength = 1): void {
    const n = Math.round(3 + strength * 9);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 0.4 + Math.random() * 1.8 * strength;
      this.puffs.emit(x, y + Math.random() * 0.4, z, Math.cos(a) * s, 0.3 + Math.random() * 1.1, Math.sin(a) * s, {
        max: 0.45 + Math.random() * 0.5, size: 0.28, grow: 0.8 * strength + 0.35, alpha: 0.22, gravity: 0.9, color: [1.15, 1.05, 0.9]
      });
    }
  }

  update(dt: number, camPos: THREE.Vector3, rainIntensity: number, jeep: JeepFxState | null): void {
    this.dustCooldown -= dt;
    const mat = this.rain.material as THREE.ShaderMaterial;
    mat.uniforms.uCamera.value.copy(camPos);
    mat.uniforms.uAlpha.value = Math.min(0.3, rainIntensity * 0.32);
    (this.rain.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.floor(RAIN_COUNT * this.quality * Math.min(1, rainIntensity));
    this.rain.visible = rainIntensity > 0.04;

    if (jeep) {
      const fx = Math.sin(jeep.yaw);
      const fz = Math.cos(jeep.yaw);
      const speed = Math.abs(jeep.speed);
      const rear = (side: number) => [jeep.x - fx * 1.35 + fz * side, jeep.z - fz * 1.35 - fx * side] as const;

      if (rainIntensity > 0.05 && speed > 2.5) {
        this.sprayAccum += dt * Math.min(55, speed * 3.6) * rainIntensity * this.quality;
        while (this.sprayAccum >= 1) {
          this.sprayAccum -= 1;
          const [x, z] = rear(Math.random() < 0.5 ? -0.86 : 0.86);
          const back = -jeep.speed * 0.22;
          this.puffs.emit(x, 0.16, z, fx * back + (Math.random() - 0.5) * 0.8, 0.7 + speed * 0.05, fz * back + (Math.random() - 0.5) * 0.8, {
            max: 0.35 + Math.random() * 0.25, size: 0.14, grow: 0.62, alpha: 0.24 * Math.min(1, speed / 14), gravity: 3.4, color: [1.05, 1.2, 1.35]
          });
        }
      }

      const slip = Math.abs(jeep.slip);
      const sliding = (jeep.drifting || slip > 2.4) && speed > 2;
      if (sliding) {
        const strength = Math.min(1, slip / 6 + 0.25);
        const [lx, lz] = rear(0.87);
        const [rx, rz] = rear(-0.87);
        this.skids.add(0, lx, lz, strength * 0.8);
        this.skids.add(1, rx, rz, strength * 0.8);
        this.smokeAccum += dt * 70 * strength * this.quality;
        while (this.smokeAccum >= 1) {
          this.smokeAccum -= 1;
          const left = Math.random() < 0.5;
          this.puffs.emit(left ? lx : rx, 0.22, left ? lz : rz, (Math.random() - 0.5) * 0.9, 0.5 + Math.random() * 0.7, (Math.random() - 0.5) * 0.9, {
            max: 0.8 + Math.random() * 0.6, size: 0.55, grow: 2.6, alpha: 0.2 * strength, color: [1.7, 1.7, 1.8]
          });
        }
      } else this.skids.lift();

      // A battered engine smokes from under the bonnet.
      if (jeep.damage > 0.55) {
        this.engineAccum += dt * (jeep.damage - 0.45) * 26;
        while (this.engineAccum >= 1) {
          this.engineAccum -= 1;
          this.puffs.emit(jeep.x + fx * 1.3, 1.15, jeep.z + fz * 1.3, (Math.random() - 0.5) * 0.3, 0.9 + Math.random() * 0.5, (Math.random() - 0.5) * 0.3, {
            max: 1.3, size: 0.25, grow: 1.4, alpha: 0.4, color: [0.35, 0.35, 0.37]
          });
        }
      }
    }

    this.puffs.update(dt);
    this.sparks.update(dt);
  }
}

// A single instanced draw also grounds walkers on devices without shadow maps.
export function buildContactShadows() {
  const [canvas, ctx] = canvas2d(64, 64);
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "rgba(3,5,9,0.82)");
  gradient.addColorStop(0.42, "rgba(3,5,9,0.43)");
  gradient.addColorStop(1, "rgba(3,5,9,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const geometry = new THREE.PlaneGeometry(1.25, 1.05).rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({ map: canvasTexture(canvas, false), transparent: true, depthWrite: false });
  const shadows = new THREE.InstancedMesh(geometry, material, 48);
  shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  shadows.frustumCulled = false;
  return shadows;
}
