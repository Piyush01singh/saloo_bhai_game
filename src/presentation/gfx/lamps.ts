import * as THREE from "three";
import { NOORABAD_BUILDINGS, NOORABAD_PROTECTED_BAYS, NOORABAD_ROADS } from "../../systems/world/noorabad";
import { canvas2d, radialTexture, REFLECT_LAYER } from "./common";
import { LIGHT_RECT, worldUniforms } from "./surfaces";
import { MeshBatch, rgb, trs } from "./kit";

export interface Lamp {
  x: number;
  y: number;
  z: number;
  color: string;
  /** Direction of the arm toward the road. */
  yaw: number;
}

export interface Glow {
  x: number;
  z: number;
  radius: number;
  color: string;
  strength: number;
}

const SODIUM = "#ff9d45";
const LED = "#cfe4ff";

export function distanceToRoadEdge(x: number, z: number): number {
  let best = Infinity;
  for (const r of NOORABAD_ROADS) {
    const dx = r.b.x - r.a.x;
    const dz = r.b.z - r.a.z;
    const l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? THREE.MathUtils.clamp(((x - r.a.x) * dx + (z - r.a.z) * dz) / l2, 0, 1) : 0;
    best = Math.min(best, Math.hypot(x - r.a.x - dx * t, z - r.a.z - dz * t) - r.width / 2);
  }
  return best;
}

function insideSolid(x: number, z: number, margin: number): boolean {
  for (const list of [NOORABAD_BUILDINGS, NOORABAD_PROTECTED_BAYS]) {
    for (const { bounds: b } of list) {
      if (x > b.minX - margin && x < b.maxX + margin && z > b.minZ - margin && z < b.maxZ + margin) return true;
    }
  }
  return false;
}

/** Street lamps on the verge of every road, alternating sides. */
export function layoutLamps(): Lamp[] {
  const lamps: Lamp[] = [];
  for (const r of NOORABAD_ROADS) {
    if (r.kind === "bridge") continue;
    const dx = r.b.x - r.a.x;
    const dz = r.b.z - r.a.z;
    const len = Math.hypot(dx, dz);
    if (len < 10) continue;
    const gap = r.kind === "forest" ? 30 : 19;
    const n = Math.max(1, Math.floor(len / gap));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const first = i % 2 === 0 ? 1 : -1;
      for (const side of [first, -first]) {
        const off = r.width / 2 + 0.95;
        const x = r.a.x + dx * t + (-dz / len) * off * side;
        const z = r.a.z + dz * t + (dx / len) * off * side;
        if (insideSolid(x, z, 0.5) || distanceToRoadEdge(x, z) < 0.5) continue;
        if (lamps.some((l) => Math.hypot(l.x - x, l.z - z) < 9)) continue;
        const forest = r.kind === "forest" || z < -62;
        lamps.push({
          x, z, y: 5.9,
          color: forest ? "#ffb566" : r.kind === "service" ? LED : SODIUM,
          yaw: Math.atan2((dz / len) * side, (-dx / len) * side)
        });
        break;
      }
    }
  }
  return lamps;
}

/** Paints every lamp, shop front and neon sign into one top-down irradiance texture. */
export function bakeLightField(lamps: readonly Lamp[], glows: readonly Glow[]): void {
  const W = 1024;
  const H = 832;
  const [c, ctx] = canvas2d(W, H);
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = "lighter";
  const sx = W / LIGHT_RECT.width;
  const sz = H / LIGHT_RECT.depth;
  const blob = (x: number, z: number, radius: number, color: string, strength: number) => {
    const col = new THREE.Color(color);
    const px = (x - LIGHT_RECT.minX) * sx;
    const pz = (z - LIGHT_RECT.minZ) * sz;
    const r = radius * sx;
    const g = ctx.createRadialGradient(px, pz, 0, px, pz, r);
    // The texture stores linear light; write the linear components directly.
    const stop = (k: number) =>
      `rgb(${Math.round(255 * col.r * k)},${Math.round(255 * col.g * k)},${Math.round(255 * col.b * k)})`;
    g.addColorStop(0, stop(strength));
    g.addColorStop(0.22, stop(strength * 0.72));
    g.addColorStop(0.5, stop(strength * 0.28));
    g.addColorStop(0.78, stop(strength * 0.08));
    g.addColorStop(1, stop(0));
    ctx.fillStyle = g;
    ctx.fillRect(px - r, pz - r, r * 2, r * 2);
  };
  for (const l of lamps) {
    const hx = l.x + Math.sin(l.yaw) * 1.3;
    const hz = l.z + Math.cos(l.yaw) * 1.3;
    blob(hx, hz, 11.5, l.color, 0.95);
  }
  for (const g of glows) blob(g.x, g.z, g.radius, g.color, g.strength);

  const tex = new THREE.CanvasTexture(c);
  tex.flipY = false;
  worldUniforms.uLightField.value = tex;
}

const haloVert = /* glsl */ `
  attribute vec3 iPos;
  attribute vec4 iColor; // rgb, size
  varying vec2 vUv;
  varying vec3 vColor;
  uniform float uScale;
  void main() {
    vUv = uv;
    vec4 mv = viewMatrix * vec4(iPos, 1.0);
    float dist = -mv.z;
    float fade = exp(-dist * dist * 0.00004) * smoothstep(1.0, 9.0, dist);
    vColor = iColor.rgb * fade;
    // Pull toward the camera so the lamp head never clips its own halo.
    mv.xyz *= (dist - 0.6) / max(dist, 0.001);
    mv.xy += position.xy * iColor.a * uScale;
    gl_Position = projectionMatrix * mv;
  }`;

/** Camera-facing additive halos; one draw call for every light source in the city. */
export function createHalos(items: readonly { x: number; y: number; z: number; color: string; size: number; power: number }[]): THREE.Mesh {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute("position", quad.getAttribute("position"));
  geo.setAttribute("uv", quad.getAttribute("uv"));
  const pos = new Float32Array(items.length * 3);
  const col = new Float32Array(items.length * 4);
  items.forEach((it, i) => {
    pos.set([it.x, it.y, it.z], i * 3);
    const c = new THREE.Color(it.color);
    col.set([c.r * it.power, c.g * it.power, c.b * it.power, it.size], i * 4);
  });
  geo.setAttribute("iPos", new THREE.InstancedBufferAttribute(pos, 3));
  geo.setAttribute("iColor", new THREE.InstancedBufferAttribute(col, 4));
  geo.instanceCount = items.length;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 1 }, uMap: { value: radialTexture([[0, "rgba(255,255,255,1)"], [0.16, "rgba(255,255,255,0.45)"], [0.45, "rgba(255,255,255,0.09)"], [1, "rgba(255,255,255,0)"]], 128) } },
    vertexShader: haloVert,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying vec3 vColor;
      void main() { gl_FragColor = vec4(vColor * texture2D(uMap, vUv).a, 1.0); }`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 60;
  return mesh;
}

/** Soft-edged cone material: brightest down the middle, fading toward silhouette and ground. */
export function createBeamMaterial(color: string, power: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color).multiplyScalar(power) } },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vView;
      varying float vAlong;
      varying float vHeight;
      void main() {
        vec4 wp = vec4(position, 1.0);
        vec3 n = normal;
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
          n = mat3(instanceMatrix) * n;
        #endif
        vHeight = (modelMatrix * wp).y;
        vec4 mv = modelViewMatrix * wp;
        vN = normalize(normalMatrix * n);
        vView = -mv.xyz;
        vAlong = uv.y;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying vec3 vN;
      varying vec3 vView;
      varying float vAlong;
      varying float vHeight;
      void main() {
        float facing = abs(dot(normalize(vN), normalize(vView)));
        float dist = length(vView);
        // Clamp: MSAA can extrapolate past the edge and pow() of a negative yields NaN.
        float a = pow(facing, 2.2) * pow(clamp(vAlong, 0.0, 1.0), 1.6) * smoothstep(1.5, 7.0, dist) * exp(-dist * dist * 0.00012) * smoothstep(0.05, 0.75, vHeight);
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
  });
}

export interface StreetLampMeshes {
  group: THREE.Group;
  lamps: Lamp[];
}

export function buildStreetLamps(lamps: Lamp[], metal: THREE.Material): StreetLampMeshes {
  const group = new THREE.Group();
  group.name = "street_lamps";
  const poles = new MeshBatch();
  const heads = new MeshBatch();
  const pole = new THREE.CylinderGeometry(0.07, 0.13, 6.1, 7);
  const steel = rgb("#4a505a");
  for (const l of lamps) {
    const fx = Math.sin(l.yaw);
    const fz = Math.cos(l.yaw);
    poles.add(pole, trs(l.x, 3.05, l.z), steel);
    poles.box(l.x, 0.22, l.z, 0.34, 0.44, 0.34, rgb("#353941"));
    poles.box(l.x + fx * 0.65, 6.14, l.z + fz * 0.65, 0.08, 0.08, 1.35, steel, l.yaw);
    poles.box(l.x + fx * 1.34, 6.11, l.z + fz * 1.34, 0.34, 0.14, 0.62, steel, l.yaw);
    heads.box(l.x + fx * 1.36, 6.03, l.z + fz * 1.36, 0.25, 0.05, 0.46, rgb(l.color, 9), l.yaw);
  }
  const poleMesh = poles.build(metal);
  if (poleMesh) group.add(poleMesh);
  const headMesh = heads.build(new THREE.MeshBasicMaterial({ vertexColors: true }));
  if (headMesh) {
    headMesh.layers.enable(REFLECT_LAYER);
    group.add(headMesh);
  }

  group.add(
    createHalos(
      lamps.map((l) => ({
        x: l.x + Math.sin(l.yaw) * 1.36,
        y: 5.98,
        z: l.z + Math.cos(l.yaw) * 1.36,
        color: l.color,
        size: 3.4,
        power: 0.75
      }))
    )
  );

  // Volumetric-looking cones of lit drizzle under each lamp.
  const coneGeo = new THREE.ConeGeometry(2.7, 5.9, 20, 1, true);
  const byColor = new Map<string, Lamp[]>();
  for (const l of lamps) byColor.set(l.color, [...(byColor.get(l.color) ?? []), l]);
  for (const [color, list] of byColor) {
    const inst = new THREE.InstancedMesh(coneGeo, createBeamMaterial(color, 0.07), list.length);
    list.forEach((l, i) => inst.setMatrixAt(i, trs(l.x + Math.sin(l.yaw) * 1.36, 3.05, l.z + Math.cos(l.yaw) * 1.36)));
    inst.computeBoundingSphere();
    inst.renderOrder = 55;
    group.add(inst);
  }
  return { group, lamps };
}

/**
 * Two real point lights that jump to the lamps nearest the player, so the jeep and people pick up
 * sodium highlights. The count never changes, which keeps shaders from recompiling.
 */
export class LampLightPool {
  readonly lights: THREE.PointLight[] = [];
  private bound: (Lamp | null)[] = [];

  constructor(private lamps: readonly Lamp[], count = 2) {
    for (let i = 0; i < count; i++) {
      const light = new THREE.PointLight(SODIUM, 0, 17, 1.6);
      light.layers.enable(REFLECT_LAYER);
      this.lights.push(light);
      this.bound.push(null);
    }
  }

  update(x: number, z: number, dt: number): void {
    const nearest = this.lamps
      .map((l) => ({ l, d: (l.x - x) ** 2 + (l.z - z) ** 2 }))
      .sort((a, b) => a.d - b.d)
      .slice(0, this.lights.length)
      .map((e) => e.l);
    for (let i = 0; i < this.lights.length; i++) {
      const light = this.lights[i];
      const current = this.bound[i];
      const keep = current && nearest.includes(current);
      if (!keep) {
        // Fade out, move, fade in: no visible popping.
        light.intensity = Math.max(0, light.intensity - dt * 160);
        if (light.intensity === 0) {
          const next = nearest.find((l) => !this.bound.includes(l));
          if (next) {
            this.bound[i] = next;
            light.position.set(next.x + Math.sin(next.yaw) * 1.36, 5.6, next.z + Math.cos(next.yaw) * 1.36);
            light.color.set(next.color);
          }
        }
      } else {
        light.intensity = Math.min(38, light.intensity + dt * 120);
      }
    }
  }
}
