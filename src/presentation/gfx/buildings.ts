import * as THREE from "three";
import { NOORABAD_BUILDINGS } from "../../systems/world/noorabad";
import type { AABB } from "../../contracts";
import type { CityAtlas } from "./atlas";
import { seededRandom } from "./common";
import { CityBatches, rgb, type Color3, type UvRect } from "./kit";
import { distanceToRoadEdge, type Glow } from "./lamps";

const plane = new THREE.PlaneGeometry(1, 1);
const cylinder = new THREE.CylinderGeometry(0.5, 0.5, 1, 14);

/** Buckets used by buildings; sceneBuilder supplies one material for each. */
export type BuildingBucket = "plaster" | "brick" | "concrete" | "trim" | "metal" | "glass" | "glow" | "cloth" | "occluder";

const WALL_TINTS = ["#d9c7a3", "#c99a63", "#bf8a72", "#7fa39c", "#8798ae", "#cbc5b6", "#cfb065", "#b9868b", "#a9b08a"];
const TRIM_TINTS = ["#e4dccb", "#8c3a34", "#2f5c55", "#c9bfa6", "#51473d", "#7a5434"];
const CLOTH = ["#a8323a", "#2e5f8a", "#d9a53a", "#e6dfd0", "#3f7a52", "#7a3f7c", "#c85a2c"];

export interface CityContext {
  batches: CityBatches;
  atlas: CityAtlas;
  glows: Glow[];
}

interface Face {
  /** Centre of the wall face at ground level. */
  x: number;
  z: number;
  yaw: number;
  width: number;
}

const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const p = new THREE.Vector3();
const s = new THREE.Vector3();
const e = new THREE.Euler();

/** Writes parts in face-local space: u along the wall, y up, n out from the wall. */
function facePainter(ctx: CityContext, face: Face) {
  const nx = Math.sin(face.yaw);
  const nz = Math.cos(face.yaw);
  const tx = Math.cos(face.yaw);
  const tz = -Math.sin(face.yaw);
  const wx = (u: number, n: number) => face.x + tx * u + nx * n;
  const wz = (u: number, n: number) => face.z + tz * u + nz * n;
  const batch = (bucket: BuildingBucket) => ctx.batches.at(bucket, face.x, face.z);
  return {
    wx,
    wz,
    nx,
    nz,
    box(bucket: BuildingBucket, u: number, y: number, n: number, w: number, h: number, d: number, color: Color3, pitch = 0, roll = 0) {
      batch(bucket).box(wx(u, n), y, wz(u, n), w, h, d, color, face.yaw, pitch, roll);
    },
    quad(bucket: BuildingBucket, u: number, y: number, n: number, w: number, h: number, color: Color3, uv?: UvRect, pitch = 0) {
      q.setFromEuler(e.set(pitch, face.yaw, 0, "YXZ"));
      m.compose(p.set(wx(u, n), y, wz(u, n)), q, s.set(w, h, 1));
      batch(bucket).add(plane, m, color, uv);
    },
    cyl(bucket: BuildingBucket, u: number, y: number, n: number, d: number, h: number, color: Color3) {
      m.compose(p.set(wx(u, n), y, wz(u, n)), q.identity(), s.set(d, h, d));
      batch(bucket).add(cylinder, m, color);
    }
  };
}

type Painter = ReturnType<typeof facePainter>;

interface Style {
  wall: "plaster" | "brick" | "concrete";
  tint: Color3;
  trim: Color3;
  floorHeight: number;
  shops: boolean;
  balconies: number;
  lit: number;
  deco: boolean;
}

function addWindow(ctx: CityContext, f: Painter, rand: () => number, u: number, y: number, w: number, h: number, st: Style) {
  f.box("trim", u, y, 0.03, w + 0.14, h + 0.14, 0.08, st.trim);
  if (rand() < st.lit) {
    const uv = ctx.atlas.windows[Math.floor(rand() * ctx.atlas.windows.length)];
    const k = 0.75 + rand() * 0.9;
    f.quad("glow", u, y, 0.085, w - 0.04, h - 0.04, [k, k, k], uv);
  } else {
    f.quad("glass", u, y, 0.085, w - 0.04, h - 0.04, rgb(rand() < 0.3 ? "#2b3848" : "#141b27"));
    f.box("trim", u, y, 0.095, 0.05, h - 0.02, 0.02, st.trim);
    f.box("trim", u, y + h * 0.18, 0.095, w - 0.02, 0.045, 0.02, st.trim);
    // Old wooden shutter half open.
    if (rand() < 0.2) f.box("trim", u - w * 0.72, y, 0.09, w * 0.46, h, 0.05, rgb(rand() < 0.5 ? "#2f5c55" : "#5a3b26"));
  }
  f.box("trim", u, y - h / 2 - 0.09, 0.11, w + 0.3, 0.09, 0.22, st.trim);
  // Chajja: the concrete sunshade over every window.
  f.box("concrete", u, y + h / 2 + 0.16, 0.26, w + 0.42, 0.09, 0.55, rgb("#b9b2a4"), 0.1);
}

function addBalcony(ctx: CityContext, f: Painter, rand: () => number, u: number, floorY: number, st: Style) {
  const w = 2.45;
  addWindow(ctx, f, rand, u, floorY + 1.25, 1.2, 2.1, st);
  f.box("concrete", u, floorY + 0.07, 0.52, w, 0.14, 1.06, rgb("#c3bba9"));
  const iron = rgb("#30353b");
  f.box("metal", u, floorY + 1.05, 1.01, w, 0.06, 0.06, iron);
  for (let i = 0; i <= 8; i++) f.box("metal", u - w / 2 + 0.03 + (i * (w - 0.06)) / 8, floorY + 0.6, 1.01, 0.028, 0.92, 0.028, iron);
  for (const side of [-1, 1]) f.box("metal", u + side * (w / 2 - 0.03), floorY + 1.05, 0.52, 0.05, 0.05, 0.98, iron);
  if (rand() < 0.62) {
    // Washing left out on the rail.
    let cu = u - w / 2 + 0.25;
    while (cu < u + w / 2 - 0.3) {
      const cw = 0.26 + rand() * 0.4;
      const ch = 0.35 + rand() * 0.55;
      f.quad("cloth", cu + cw / 2, floorY + 1.05 - ch / 2, 1.07 + rand() * 0.03, cw, ch, rgb(CLOTH[Math.floor(rand() * CLOTH.length)]));
      cu += cw + 0.06;
    }
  } else if (rand() < 0.6) {
    for (let i = 0; i < 3; i++) {
      const pu = u - 0.8 + i * 0.75;
      f.cyl("trim", pu, floorY + 0.28, 0.82, 0.24, 0.26, rgb("#8a4a32"));
      f.box("cloth", pu, floorY + 0.52, 0.82, 0.26, 0.26, 0.26, rgb("#2c5233"), rand(), rand());
    }
  }
}

function addShop(ctx: CityContext, f: Painter, rand: () => number, u: number, w: number, st: Style) {
  const inner = w - 0.5;
  const roll = rand();
  f.box("concrete", u, 0.12, 0.3, w - 0.1, 0.24, 0.6, rgb("#8b867c"));
  if (roll < 0.46) {
    const uv = ctx.atlas.shops[Math.floor(rand() * ctx.atlas.shops.length)];
    f.quad("glow", u, 1.48, 0.06, inner, 2.45, [0.6, 0.57, 0.52], uv);
    // Half-raised roller shutter box.
    f.box("metal", u, 2.82, 0.16, inner + 0.1, 0.28, 0.26, rgb("#5b6470"));
    f.box("trim", u, 0.55, 0.28, inner * 0.7, 0.62, 0.34, rgb("#6b4a30"));
    ctx.glows.push({ x: f.wx(u, 2.1), z: f.wz(u, 2.1), radius: 6.5, color: rand() < 0.3 ? "#cfe8ff" : "#ffc277", strength: 0.62 });
  } else {
    const shutter = rgb(["#5d6b74", "#3f6073", "#6d5a48", "#48694f", "#77443c"][Math.floor(rand() * 5)]);
    f.box("metal", u, 1.48, 0.05, inner, 2.5, 0.08, shutter);
    for (let i = 0; i < 13; i++) f.box("metal", u, 0.36 + i * 0.185, 0.105, inner, 0.055, 0.035, shutter);
    f.box("metal", u, 2.85, 0.14, inner + 0.12, 0.26, 0.22, rgb("#3a4048"));
    if (rand() < 0.45) {
      const uv = ctx.atlas.posters[Math.floor(rand() * ctx.atlas.posters.length)];
      f.quad("glow", u + (rand() - 0.5) * (inner - 1), 1.5, 0.13, 0.72, 0.92, [0.2, 0.2, 0.2], uv);
    }
  }
  // Pillar between shops.
  f.box("concrete", u - w / 2, 1.7, 0.14, 0.34, 3.4, 0.3, rgb("#a49c8d"));
  // Signboard with a little tube light above it.
  const signUv = ctx.atlas.signs[Math.floor(rand() * ctx.atlas.signs.length)];
  f.box("metal", u, 3.36, 0.14, inner + 0.3, 0.74, 0.12, rgb("#20242a"));
  const lit = rand() < 0.75;
  f.quad("glow", u, 3.36, 0.205, inner + 0.18, 0.66, lit ? [0.82, 0.82, 0.82] : [0.16, 0.16, 0.17], signUv);
  if (lit) f.box("glow", u, 3.79, 0.34, inner * 0.6, 0.05, 0.05, rgb("#f1f7ff", 3.2));
  // Sloping canvas awning.
  if (st.shops && rand() < 0.6) {
    const a = rgb(CLOTH[Math.floor(rand() * CLOTH.length)]);
    const b = rgb("#d8d0bd");
    const strips = 7;
    for (let i = 0; i < strips; i++) {
      const su = u - inner / 2 + ((i + 0.5) * inner) / strips;
      f.box("cloth", su, 2.78, 0.74, inner / strips, 0.035, 1.18, i % 2 ? a : b, 0.3);
      f.quad("cloth", su, 2.5, 1.3, inner / strips, 0.2, i % 2 ? a : b);
    }
  }
}

/** A projecting neon blade sign, the kind that paints wet Mumbai roads. */
function addNeon(ctx: CityContext, f: Painter, rand: () => number, u: number, y: number) {
  const i = Math.floor(rand() * ctx.atlas.neons.length);
  const uv = ctx.atlas.neons[i];
  const colors = ["#ff3d7a", "#ffb030", "#46e0ff", "#ffe23a", "#46ff8e", "#ff5a3c", "#8dff4a", "#b98cff"];
  f.box("metal", u, y, 0.14, 1.72, 0.9, 0.16, rgb("#15181f"));
  f.quad("glow", u, y, 0.23, 1.6, 0.8, [3.1, 3.1, 3.1], uv);
  ctx.glows.push({ x: f.wx(u, 2.4), z: f.wz(u, 2.4), radius: 7, color: colors[i], strength: 0.55 });
}

function addRoofClutter(ctx: CityContext, rand: () => number, b: AABB, h: number) {
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  const w = b.maxX - b.minX;
  const d = b.maxZ - b.minZ;
  const trim = ctx.batches.at("concrete", cx, cz);
  const c = rgb("#9c968a");
  trim.box(cx, h + 0.45, b.minZ + 0.12, w, 0.9, 0.24, c);
  trim.box(cx, h + 0.45, b.maxZ - 0.12, w, 0.9, 0.24, c);
  trim.box(b.minX + 0.12, h + 0.45, cz, 0.24, 0.9, d - 0.48, c);
  trim.box(b.maxX - 0.12, h + 0.45, cz, 0.24, 0.9, d - 0.48, c);
  const metal = ctx.batches.at("metal", cx, cz);
  for (let i = 0; i < Math.min(4, Math.floor((w * d) / 60) + 1); i++) {
    const x = b.minX + 1.2 + rand() * Math.max(0.1, w - 2.4);
    const z = b.minZ + 1.2 + rand() * Math.max(0.1, d - 2.4);
    m.compose(p.set(x, h + 1.45, z), q.identity(), s.set(1.3, 1.25, 1.3));
    ctx.batches.at("trim", cx, cz).add(cylinder, m, rgb(rand() < 0.7 ? "#15171b" : "#8f8f88"));
    metal.box(x, h + 0.45, z, 1.1, 0.75, 1.1, rgb("#3c4048"));
    metal.box(x + 1.1, h + 1.6, z, 0.05, 3.2, 0.05, rgb("#565c64"));
    metal.box(x + 1.1, h + 2.9, z, 0.9, 0.035, 0.035, rgb("#565c64"));
  }
}

function addFacade(ctx: CityContext, rand: () => number, face: Face, height: number, st: Style, detailed: boolean) {
  const f = facePainter(ctx, face);
  const w = face.width;
  const groundH = 4.0;
  const bays = Math.max(1, Math.floor(w / (detailed ? 3.1 : 3.6)));
  const bayW = w / bays;
  if (detailed) {
    if (st.shops && w > 5) {
      const shopCount = Math.max(1, Math.round(w / 3.7));
      for (let i = 0; i < shopCount; i++) addShop(ctx, f, rand, -w / 2 + ((i + 0.5) * w) / shopCount, w / shopCount, st);
      f.box("concrete", w / 2, 1.7, 0.14, 0.34, 3.4, 0.3, rgb("#a49c8d"));
    }
    f.box("trim", 0, groundH, 0.2, w + 0.3, 0.2, 0.46, st.trim);
  }
  for (let floorY = detailed ? groundH : 1.0, level = 0; floorY + 2.3 <= height; floorY += st.floorHeight, level++) {
    for (let i = 0; i < bays; i++) {
      const u = -w / 2 + (i + 0.5) * bayW;
      if (!detailed) {
        const litHere = rand() < st.lit * 0.6;
        f.box("trim", u, floorY + 1.45, 0.02, 1.3, 1.45, 0.05, st.trim);
        if (litHere) {
          const k = 0.6 + rand() * 0.8;
          f.quad("glow", u, floorY + 1.45, 0.06, 1.16, 1.3, [k, k, k], ctx.atlas.windows[Math.floor(rand() * ctx.atlas.windows.length)]);
        } else f.quad("glass", u, floorY + 1.45, 0.06, 1.16, 1.3, rgb("#141b27"));
        continue;
      }
      const pick = rand();
      if (pick < st.balconies && bayW > 2.55) addBalcony(ctx, f, rand, u, floorY, st);
      else {
        addWindow(ctx, f, rand, u, floorY + 1.45, Math.min(1.35, bayW - 1.0), 1.4, st);
        if (rand() < 0.17) {
          const au = u + Math.min(1.0, bayW * 0.34);
          f.box("trim", au, floorY + 0.55, 0.22, 0.78, 0.5, 0.36, rgb("#c4c7c4"));
          f.box("metal", au - 0.12, floorY + 0.55, 0.41, 0.34, 0.34, 0.02, rgb("#2a2f35"));
          f.box("metal", au + 0.3, floorY + 0.12, 0.06, 0.035, 0.55, 0.035, rgb("#22262c"));
        }
      }
    }
    if (detailed) f.box("trim", 0, floorY + st.floorHeight - 0.04, st.deco ? 0.2 : 0.09, w + 0.2, st.deco ? 0.24 : 0.11, st.deco ? 0.46 : 0.2, st.trim);
    if (detailed && level === 0 && rand() < 0.55 && w > 6) addNeon(ctx, f, rand, -w / 2 + bayW * (1 + Math.floor(rand() * Math.max(1, bays - 1))), floorY + 0.35);
  }
  if (!detailed) return;
  // Drain pipes and sagging service cables.
  for (const u of [-w / 2 + 0.28, w / 2 - 0.28]) {
    f.box("metal", u, height / 2, 0.16, 0.13, height, 0.13, rgb("#4b423a"));
  }
  if (w > 9) f.box("metal", 0, groundH + 0.42, 0.2, w * 0.92, 0.035, 0.035, rgb("#111318"), 0, (rand() - 0.5) * 0.02);
}

function styleFor(id: string, rand: () => number): Style {
  const tint = rgb(WALL_TINTS[Math.floor(rand() * WALL_TINTS.length)]);
  const trim = rgb(TRIM_TINTS[Math.floor(rand() * TRIM_TINTS.length)]);
  const base: Style = { wall: "plaster", tint, trim, floorHeight: 3.05, shops: true, balconies: 0.26, lit: 0.24, deco: false };
  if (id === "b.depot_wall") return { ...base, wall: "brick", tint: rgb("#d8c7bd"), shops: false, balconies: 0, lit: 0.12 };
  if (id.startsWith("b.naaz")) return { ...base, tint: rgb("#e2d3ae"), trim: rgb("#8c2f31"), shops: false, balconies: 0, lit: 0.12, deco: true, floorHeight: 3.2 };
  if (id === "b.row_east" || id === "b.balcony_base") return { ...base, deco: true, trim: rgb("#8c3a34"), balconies: 0.4 };
  if (id === "b.pump_house") return { ...base, tint: rgb("#e6e2d4"), shops: false, balconies: 0, lit: 0.3 };
  if (id.startsWith("b.garage")) return { ...base, wall: "brick", tint: rgb("#cfc0b4"), shops: false, balconies: 0, lit: 0.0 };
  return base;
}

function addBuilding(ctx: CityContext, rand: () => number, id: string, b: AABB, st: Style, detailedAll: boolean) {
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  const w = b.maxX - b.minX;
  const d = b.maxZ - b.minZ;
  const h = b.maxY;
  const shell = new THREE.BoxGeometry(w, h, d);
  m.makeTranslation(cx, h / 2, cz);
  ctx.batches.at(st.wall, cx, cz).add(shell, m, st.tint);
  ctx.batches.at("occluder", cx, cz).add(shell, m, [0, 0, 0]);
  shell.dispose();
  const faces: Face[] = [
    { x: cx, z: b.minZ, yaw: Math.PI, width: w },
    { x: cx, z: b.maxZ, yaw: 0, width: w },
    { x: b.maxX, z: cz, yaw: Math.PI / 2, width: d },
    { x: b.minX, z: cz, yaw: -Math.PI / 2, width: d }
  ];
  for (const face of faces) {
    if (face.width < 2.6) continue;
    const ox = face.x + Math.sin(face.yaw) * 5;
    const oz = face.z + Math.cos(face.yaw) * 5;
    addFacade(ctx, rand, face, h, st, detailedAll && distanceToRoadEdge(ox, oz) < 16 && !id.startsWith("b.garage"));
  }
  addRoofClutter(ctx, rand, b, h);
}

/**
 * Scenery-only blocks that fill the skyline beyond the drivable roads. They sit well back from
 * every road, or outside the world bounds.
 */
export function layoutBackdrop(): { bounds: AABB }[] {
  const rand = seededRandom(3310);
  const out: { bounds: AABB }[] = [];
  const clear = (b: AABB) => {
    for (const list of [NOORABAD_BUILDINGS, out]) {
      for (const { bounds: o } of list) {
        if (b.minX < o.maxX + 3 && b.maxX > o.minX - 3 && b.minZ < o.maxZ + 3 && b.maxZ > o.minZ - 3) return false;
      }
    }
    return true;
  };
  const tryAdd = (x: number, z: number, w: number, d: number, h: number, minRoad: number) => {
    const b: AABB = { minX: x - w / 2, maxX: x + w / 2, minY: 0, maxY: h, minZ: z - d / 2, maxZ: z + d / 2 };
    for (const px of [b.minX, x, b.maxX]) {
      for (const pz of [b.minZ, z, b.maxZ]) if (distanceToRoadEdge(px, pz) < minRoad) return;
    }
    // Keep the story landmarks, the film studio lot and the river open.
    if (b.maxX > 132 && b.minX < 196 && b.maxZ > (b.maxX > 154 ? -2 : 33) && b.minZ < 66) return;
    for (const [lx, lz, r] of [[0, 0, 20], [50, -28, 16]]) if (Math.hypot(x - lx, z - lz) < r) return;
    if (z < -60 && z > -130) return;
    if (clear(b)) out.push({ bounds: b });
  };
  // Infill behind the street frontage.
  for (let x = -26; x <= 182; x += 15) {
    for (let z = -46; z <= 52; z += 14) {
      tryAdd(x + (rand() - 0.5) * 4, z + (rand() - 0.5) * 3, 8 + rand() * 5, 7 + rand() * 5, 7 + rand() * 9, 9);
    }
  }
  // Ring just outside the drivable world.
  for (let x = -52; x <= 205; x += 13) tryAdd(x, 70 + rand() * 6, 10 + rand() * 4, 10, 10 + rand() * 16, 4);
  for (let z = -52; z <= 60; z += 13) {
    tryAdd(-52 - rand() * 6, z, 10, 10 + rand() * 4, 9 + rand() * 15, 4);
    tryAdd(202 + rand() * 6, z, 10, 10 + rand() * 4, 9 + rand() * 15, 4);
  }
  return out;
}

export function buildCity(ctx: CityContext, backdrop: readonly { bounds: AABB }[]): void {
  const rand = seededRandom(2711);
  // The studio lot has its own builder (gfx/studio.ts).
  for (const b of NOORABAD_BUILDINGS) if (!b.id.startsWith("b.studio")) addBuilding(ctx, rand, b.id, b.bounds, styleFor(b.id, rand), true);
  for (const b of backdrop) {
    const st = styleFor("backdrop", rand);
    const c = st.tint;
    st.tint = [c[0] * 0.66, c[1] * 0.66, c[2] * 0.7];
    st.balconies = 0;
    st.shops = false;
    addBuilding(ctx, rand, "backdrop", b.bounds, st, false);
  }
}
