import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { radialTexture, REFLECT_LAYER } from "./common";
import { MeshBatch, rgb, trs, type Color3 } from "./kit";
import { createBeamMaterial } from "./lamps";
import { worldUniforms } from "./surfaces";

/** [roughness, metalness, clearcoat] carried per vertex so a whole vehicle is one draw call. */
export type Finish = readonly [number, number, number];
export const FINISH = {
  paint: [0.32, 0.42, 1] as Finish,
  matte: [0.82, 0.05, 0.1] as Finish,
  rubber: [0.92, 0.0, 0.0] as Finish,
  chrome: [0.16, 1.0, 0.3] as Finish,
  steel: [0.45, 0.8, 0.2] as Finish,
  glass: [0.04, 0.9, 1] as Finish,
  vinyl: [0.55, 0.05, 0.25] as Finish
};

export const FACTORY_RED = "#a3120f";

export type VehicleMaterial = THREE.MeshPhysicalMaterial & {
  userData: { damage: { value: number }; paint: { value: THREE.Color } };
};

export function createVehicleMaterial(): VehicleMaterial {
  const mat = new THREE.MeshPhysicalMaterial({ vertexColors: true, clearcoat: 1, clearcoatRoughness: 0.08 }) as VehicleMaterial;
  const damage = { value: 0 };
  mat.userData.damage = damage;
  // Garage paints swap every factory-red vertex for this colour.
  const paint = { value: new THREE.Color(FACTORY_RED) };
  mat.userData.paint = paint;
  const factory = { value: new THREE.Color(FACTORY_RED) };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uLightField: worldUniforms.uLightField,
      uLightRect: worldUniforms.uLightRect,
      uLightGain: worldUniforms.uLightGain,
      uNoise: worldUniforms.uNoise,
      uDamage: damage,
      uPaint: paint,
      uFactory: factory
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
         attribute vec3 surf;
         varying vec3 vSurf;
         varying vec3 vWPos;
         varying vec3 vLocal;`
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
         vSurf = surf;
         vLocal = position;
         #ifdef USE_INSTANCING
           vWPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
         #else
           vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
         #endif`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
         uniform sampler2D uLightField;
         uniform sampler2D uNoise;
         uniform vec4 uLightRect;
         uniform float uLightGain;
         uniform float uDamage;
         uniform vec3 uPaint;
         uniform vec3 uFactory;
         varying vec3 vSurf;
         varying vec3 vWPos;
         varying vec3 vLocal;`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
         if (distance(vColor.rgb, uFactory) < 0.004) diffuseColor.rgb = uPaint;
         float scrape = 0.0;
         // Only lacquered panels scrape: thin streaks along the body, worst at the ends where hits land.
         if (uDamage > 0.01 && vSurf.z > 0.4) {
           float patchy = texture2D(uNoise, vec2(vLocal.z + vLocal.x * 0.7, vLocal.y * 1.4) * 0.31).g;
           float streak = texture2D(uNoise, vec2(vLocal.z * 0.42 + vLocal.x * 0.3, vLocal.y * 5.3 + vLocal.x * 1.7)).b;
           float ends = smoothstep(0.6, 1.8, abs(vLocal.z));
           float wear = patchy * 0.6 + streak * 0.6 + ends * 0.14;
           scrape = smoothstep(0.9 - uDamage * 0.2, 0.97 - uDamage * 0.2, wear);
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.28, 0.27), scrape * 0.75);
           diffuseColor.rgb *= 1.0 - uDamage * 0.18 * patchy;
         }`
      )
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(vSurf.x, 0.78, scrape);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vSurf.y;")
      .replace(
        "#include <lights_physical_fragment>",
        `#include <lights_physical_fragment>
         material.clearcoat *= vSurf.z * (1.0 - scrape);`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
         {
           vec2 luv = (vWPos.xz - uLightRect.xy) * uLightRect.zw;
           totalEmissiveRadiance += diffuseColor.rgb * texture2D(uLightField, luv).rgb * uLightGain * 0.3 * (1.0 - vSurf.y * 0.85);
         }`
      );
  };
  mat.customProgramCacheKey = () => "vehicle";
  return mat;
}

/** Shared by traffic; the hero and police jeeps own instances so damage is per car. */
let sharedBody: VehicleMaterial | null = null;
let sharedLight: THREE.MeshBasicMaterial | null = null;
export function bodyMaterial(): VehicleMaterial {
  return (sharedBody ??= createVehicleMaterial());
}
export function lightMaterial(): THREE.MeshBasicMaterial {
  return (sharedLight ??= new THREE.MeshBasicMaterial({ vertexColors: true }));
}

export class VehicleBatch {
  private batch = new MeshBatch();
  private surf: number[] = [];

  add(geo: THREE.BufferGeometry, matrix: THREE.Matrix4 | null, color: Color3, finish: Finish): void {
    this.batch.add(geo, matrix, color);
    const n = geo.getAttribute("position").count;
    for (let i = 0; i < n; i++) this.surf.push(finish[0], finish[1], finish[2]);
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number, color: Color3, finish: Finish, rx = 0, ry = 0, rz = 0): void {
    this.add(UNIT, trs(x, y, z, rx, ry, rz, w, h, d), color, finish);
  }

  /** Rounded box: every edge softened so highlights roll over it like pressed steel. */
  soft(x: number, y: number, z: number, w: number, h: number, d: number, color: Color3, finish: Finish, radius = 0.05, rx = 0, ry = 0, rz = 0): void {
    const geo = roundedBox(w, h, d, radius);
    this.add(geo, trs(x, y, z, rx, ry, rz), color, finish);
  }

  /** Round bar between two points. */
  tube(a: [number, number, number], b: [number, number, number], radius: number, color: Color3, finish: Finish): void {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const dir = vb.clone().sub(va);
    const len = dir.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    const m = new THREE.Matrix4().compose(va.add(vb).multiplyScalar(0.5), q, new THREE.Vector3(radius, len, radius));
    this.add(CYL, m, color, finish);
  }

  geometry(): THREE.BufferGeometry {
    const geo = this.batch.geometry();
    geo.setAttribute("surf", new THREE.Float32BufferAttribute(this.surf, 3));
    this.surf = [];
    return geo;
  }

  mesh(material: THREE.Material = bodyMaterial()): THREE.Mesh {
    const mesh = new THREE.Mesh(this.geometry(), material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }
}

const UNIT = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 10);
const boxCache = new Map<string, THREE.BufferGeometry>();

export function roundedBox(w: number, h: number, d: number, radius: number): THREE.BufferGeometry {
  const key = `${w},${h},${d},${radius}`;
  let geo = boxCache.get(key);
  if (geo) return geo;
  const r = Math.min(radius, w / 2.05, h / 2.05, d / 2.05);
  const source = new THREE.BoxGeometry(1, 1, 1, 6, 6, 6);
  const pos = source.getAttribute("position") as THREE.BufferAttribute;
  const nor = source.getAttribute("normal") as THREE.BufferAttribute;
  const inner = new THREE.Vector3(w / 2 - r, h / 2 - r, d / 2 - r);
  const v = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  // Pull the grid toward the edges, then project the rim onto a rounded corner.
  const remap = (t: number, half: number, flat: number) => {
    const i = Math.round((t + 0.5) * 6);
    const stops = [-half, -flat - (half - flat) * 0.6, -flat, 0, flat, flat + (half - flat) * 0.6, half];
    return stops[i];
  };
  for (let i = 0; i < pos.count; i++) {
    v.set(remap(pos.getX(i), w / 2, inner.x), remap(pos.getY(i), h / 2, inner.y), remap(pos.getZ(i), d / 2, inner.z));
    c.copy(v).clamp(inner.clone().negate(), inner);
    n.copy(v).sub(c);
    if (n.lengthSq() > 1e-10) {
      n.normalize();
      v.copy(c).addScaledVector(n, r);
      nor.setXYZ(i, n.x, n.y, n.z);
    }
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  boxCache.set(key, source);
  return source;
}

/** Extrudes a side outline given as (z, y) points across the given width, centred on x. */
export function sideProfile(points: [number, number][], width: number, bevel = 0.03): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  points.forEach(([z, y], i) => (i ? shape.lineTo(z, y) : shape.moveTo(z, y)));
  shape.closePath();
  const depth = Math.max(0.005, width - bevel * 2);
  const raw = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 2,
    curveSegments: 10
  });
  raw.rotateY(-Math.PI / 2);
  raw.translate(depth / 2, 0, 0);
  const geo = toCreasedNormals(raw, Math.PI / 4.2);
  raw.dispose();
  return geo;
}

/** Points of an arc in the (z, y) side plane, angles measured from +z. */
export function arc(cz: number, cy: number, radius: number, from: number, to: number, steps = 10): [number, number][] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / steps;
    return [cz + Math.cos(a) * radius, cy + Math.sin(a) * radius] as [number, number];
  });
}

/** Tyre with rounded sidewalls, tread blocks and a spoked rim; axle along X. */
export function addWheel(batch: VehicleBatch, x: number, y: number, z: number, radius: number, width: number, rimColor: Color3, yaw = 0, detail = true): void {
  const base = trs(x, y, z, 0, yaw, 0);
  const place = (m: THREE.Matrix4) => base.clone().multiply(m);
  const hw = width / 2;
  const rimR = radius * 0.6;
  const profile = [
    [rimR, -hw * 0.82], [radius * 0.78, -hw], [radius * 0.92, -hw * 0.96], [radius * 0.975, -hw * 0.72],
    [radius * 0.975, hw * 0.72], [radius * 0.92, hw * 0.96], [radius * 0.78, hw], [rimR, hw * 0.82]
  ].map(([r, h]) => new THREE.Vector2(r, h));
  const tyre = new THREE.LatheGeometry(profile, detail ? 28 : 16);
  batch.add(tyre, place(trs(0, 0, 0, 0, 0, Math.PI / 2)), rgb("#17181a"), FINISH.rubber);
  tyre.dispose();
  if (detail) {
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2;
      for (const side of [-1, 1]) {
        batch.add(
          UNIT,
          place(trs(side * hw * 0.38, Math.cos(a) * radius * 0.978, Math.sin(a) * radius * 0.978, a, side * 0.28, 0, hw * 0.82, radius * 0.07, radius * 0.14)),
          rgb("#101113"),
          FINISH.rubber
        );
      }
    }
  }
  const cyl = new THREE.CylinderGeometry(1, 1, 1, detail ? 24 : 12);
  const disc = (r: number, w: number, color: Color3, finish: Finish, ox = 0) =>
    batch.add(cyl, place(trs(ox, 0, 0, 0, 0, Math.PI / 2, r, w, r)), color, finish);
  disc(rimR * 1.02, width * 0.72, rgb("#24262a"), FINISH.steel);
  for (const side of [-1, 1]) {
    const lip = new THREE.TorusGeometry(rimR * 0.94, radius * 0.035, 6, detail ? 28 : 14);
    batch.add(lip, place(trs(side * hw * 0.84, 0, 0, 0, Math.PI / 2, 0)), rimColor, FINISH.chrome);
    lip.dispose();
    disc(rimR * 0.34, 0.05, rimColor, FINISH.chrome, side * hw * 0.82);
    disc(rimR * 0.16, 0.1, rgb("#c9ced4"), FINISH.chrome, side * hw * 0.84);
    const spokes = detail ? 6 : 4;
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      batch.add(UNIT, place(trs(side * hw * 0.76, Math.cos(a) * rimR * 0.55, Math.sin(a) * rimR * 0.55, a, 0, 0, 0.035, rimR * 0.72, rimR * 0.2)), rimColor, FINISH.chrome);
    }
  }
  cyl.dispose();
}

let shadowMat: THREE.MeshBasicMaterial | null = null;
let poolMat: THREE.MeshBasicMaterial | null = null;
const FLOOR = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

/** Soft contact shadow so vehicles sit on the road even without shadow maps. */
export function contactShadow(width: number, length: number): THREE.Mesh {
  shadowMat ??= new THREE.MeshBasicMaterial({
    map: radialTexture([[0, "rgba(0,0,0,0.88)"], [0.5, "rgba(0,0,0,0.6)"], [1, "rgba(0,0,0,0)"]], 128),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2
  });
  const m = new THREE.Mesh(FLOOR, shadowMat);
  m.scale.set(width * 1.45, 1, length * 1.35);
  m.position.y = 0.062;
  m.renderOrder = 2;
  return m;
}

/** Bright patch thrown on the road ahead of a vehicle that has no real spot light. */
export function headlightPool(z: number, length = 9, width = 4.2): THREE.Mesh {
  poolMat ??= new THREE.MeshBasicMaterial({
    map: radialTexture([[0, "rgba(255,238,205,0.5)"], [0.45, "rgba(255,230,190,0.2)"], [1, "rgba(255,230,190,0)"]], 128),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    opacity: 0.55
  });
  const m = new THREE.Mesh(FLOOR, poolMat);
  m.scale.set(width, 1, length);
  m.position.set(0, 0.075, z + length / 2);
  m.renderOrder = 3;
  return m;
}

const beamCone = new THREE.ConeGeometry(1.15, 7.5, 18, 1, true).translate(0, -3.75, 0).rotateX(-Math.PI / 2);
let beamMat: THREE.ShaderMaterial | null = null;

/** Visible shafts of headlight in the drizzle. */
export function headlightBeams(xs: number[], y: number, z: number): THREE.InstancedMesh {
  beamMat ??= createBeamMaterial("#ffedca", 0.11);
  const inst = new THREE.InstancedMesh(beamCone, beamMat, xs.length);
  xs.forEach((x, i) => inst.setMatrixAt(i, trs(x, y, z, 0.07, 0, 0)));
  inst.computeBoundingSphere();
  inst.renderOrder = 56;
  return inst;
}

export function lightMesh(batch: MeshBatch): THREE.Mesh {
  const mesh = new THREE.Mesh(batch.geometry(), lightMaterial());
  mesh.layers.enable(REFLECT_LAYER);
  return mesh;
}

export interface VehicleFxSpec {
  width: number;
  length: number;
  /** [length, width] of the light patch on the road. */
  pool: number[] | null;
  beams: boolean;
}

/** Contact shadows, road light patches and headlight beams for all traffic in three draw calls. */
export class VehicleFxPool {
  readonly group = new THREE.Group();
  private shadows: THREE.InstancedMesh;
  private pools: THREE.InstancedMesh;
  private beams: THREE.InstancedMesh;
  private m = new THREE.Matrix4();

  constructor(private capacity = 24) {
    const shadow = contactShadow(1, 1);
    const pool = headlightPool(0, 1, 1);
    const beam = headlightBeams([0], 0, 0);
    const make = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], count: number, order: number) => {
      const inst = new THREE.InstancedMesh(geo, mat, count);
      inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      inst.frustumCulled = false;
      inst.renderOrder = order;
      inst.count = 0;
      this.group.add(inst);
      return inst;
    };
    this.shadows = make(shadow.geometry, shadow.material, capacity, 2);
    this.pools = make(pool.geometry, pool.material, capacity, 3);
    this.beams = make(beam.geometry, beam.material, capacity * 2, 56);
  }

  begin(): void {
    this.shadows.count = this.pools.count = this.beams.count = 0;
  }

  /** Call once per visible vehicle, after its position and rotation are set. */
  add(vehicle: THREE.Object3D): void {
    const fx = vehicle.userData.fx as VehicleFxSpec | undefined;
    if (!fx || this.shadows.count >= this.capacity) return;
    vehicle.updateMatrix();
    const place = (inst: THREE.InstancedMesh, local: THREE.Matrix4) => inst.setMatrixAt(inst.count++, this.m.multiplyMatrices(vehicle.matrix, local));
    place(this.shadows, trs(0, 0.062, 0, 0, 0, 0, fx.width * 1.45, 1, fx.length * 1.35));
    if (fx.pool) {
      const [length, width] = fx.pool;
      place(this.pools, trs(0, 0.075, fx.length / 2 + 0.3 + length / 2, 0, 0, 0, width, 1, length));
    }
    if (fx.beams) for (const side of [-0.3, 0.3]) place(this.beams, trs(side * fx.width, 0.72, fx.length / 2, 0.07, 0, 0));
  }

  end(): void {
    for (const inst of [this.shadows, this.pools, this.beams]) {
      inst.visible = inst.count > 0;
      if (inst.visible) inst.instanceMatrix.needsUpdate = true;
    }
  }
}
