import * as THREE from "three";

export type Color3 = [number, number, number];

const colorCache = new Map<string, Color3>();

/** Hex colour to linear RGB, optionally pushed above 1 for HDR glow. */
export function rgb(hex: string, boost = 1): Color3 {
  let c = colorCache.get(hex);
  if (!c) {
    const col = new THREE.Color(hex);
    c = [col.r, col.g, col.b];
    colorCache.set(hex, c);
  }
  return boost === 1 ? c : [c[0] * boost, c[1] * boost, c[2] * boost];
}

/** [u0, v0, u1, v1] in texture space, v0 at the bottom. */
export type UvRect = [number, number, number, number];

const unitBox = new THREE.BoxGeometry(1, 1, 1);
const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpP = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const v = new THREE.Vector3();
const nm = new THREE.Matrix3();

/** Position/rotation/scale helper for building instance and part matrices. */
export function trs(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")),
    new THREE.Vector3(sx, sy, sz)
  );
}

/** Appends many coloured parts into one indexed geometry, so each material costs one draw call. */
export class MeshBatch {
  private pos: number[] = [];
  private nor: number[] = [];
  private uvs: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  /** UV rectangle used by parts that do not ask for one (atlas materials). */
  defaultUv?: UvRect;

  get empty(): boolean {
    return this.idx.length === 0;
  }

  add(geo: THREE.BufferGeometry, matrix: THREE.Matrix4 | null, color: Color3, uvRect?: UvRect): void {
    const p = geo.getAttribute("position") as THREE.BufferAttribute;
    const n = geo.getAttribute("normal") as THREE.BufferAttribute;
    const t = geo.getAttribute("uv") as THREE.BufferAttribute | undefined;
    const base = this.pos.length / 3;
    if (matrix) nm.getNormalMatrix(matrix);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      if (matrix) v.applyMatrix4(matrix);
      this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i);
      if (matrix) v.applyMatrix3(nm).normalize();
      this.nor.push(v.x, v.y, v.z);
      let u0 = t ? t.getX(i) : 0;
      let v0 = t ? t.getY(i) : 0;
      const rect = uvRect ?? this.defaultUv;
      if (rect) {
        u0 = rect[0] + (rect[2] - rect[0]) * u0;
        v0 = rect[1] + (rect[3] - rect[1]) * v0;
      }
      this.uvs.push(u0, v0);
      this.col.push(color[0], color[1], color[2]);
    }
    const flip = matrix ? matrix.determinant() < 0 : false;
    const index = geo.getIndex();
    const count = index ? index.count : p.count;
    for (let i = 0; i < count; i += 3) {
      const a = base + (index ? index.getX(i) : i);
      const b = base + (index ? index.getX(i + 1) : i + 1);
      const c = base + (index ? index.getX(i + 2) : i + 2);
      if (flip) this.idx.push(a, c, b);
      else this.idx.push(a, b, c);
    }
  }

  /** Axis box centred at (x,y,z) with full size (w,h,d), yawed about Y. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: Color3, yaw = 0, pitch = 0, roll = 0): void {
    tmpQ.setFromEuler(tmpE.set(pitch, yaw, roll, "YXZ"));
    tmpM.compose(tmpP.set(x, y, z), tmpQ, tmpS.set(w, h, d));
    this.add(unitBox, tmpM, color);
  }

  build(material: THREE.Material): THREE.Mesh | null {
    if (this.empty) return null;
    return new THREE.Mesh(this.geometry(), material);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    this.pos = [];
    this.nor = [];
    this.uvs = [];
    this.col = [];
    this.idx = [];
    return g;
  }
}

/** Batches keyed by material name and map cell, so off-screen districts are frustum culled. */
export class CityBatches {
  private cells = new Map<string, { bucket: string; batch: MeshBatch }>();

  /** Default UV rectangle per bucket. */
  readonly defaults: Record<string, UvRect> = {};

  constructor(private cellSize = 96) {}

  at(bucket: string, x: number, z: number): MeshBatch {
    // The flat ground is a few hundred triangles: one draw beats culling it.
    const size = bucket === "ground" ? 100000 : this.cellSize;
    const key = `${bucket}|${Math.floor(x / size)}|${Math.floor(z / size)}`;
    let e = this.cells.get(key);
    if (!e) {
      e = { bucket, batch: new MeshBatch() };
      e.batch.defaultUv = this.defaults[bucket];
      this.cells.set(key, e);
    }
    return e.batch;
  }

  build(root: THREE.Object3D, materials: Record<string, THREE.Material>, setup?: (mesh: THREE.Mesh, bucket: string) => void): void {
    for (const { bucket, batch } of this.cells.values()) {
      const mesh = batch.build(materials[bucket]);
      if (!mesh) continue;
      mesh.name = `city:${bucket}`;
      mesh.matrixAutoUpdate = false;
      setup?.(mesh, bucket);
      root.add(mesh);
    }
    this.cells.clear();
  }
}
