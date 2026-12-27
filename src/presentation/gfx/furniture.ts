import * as THREE from "three";
import { NOORABAD_BUILDINGS, NOORABAD_PROTECTED_BAYS, NOORABAD_ROADS } from "../../systems/world/noorabad";
import type { CityAtlas } from "./atlas";
import { seededRandom } from "./common";
import { CityBatches, rgb } from "./kit";
import { distanceToRoadEdge, type Glow } from "./lamps";

const plane = new THREE.PlaneGeometry(1, 1);
const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const p = new THREE.Vector3();
const s = new THREE.Vector3();

export interface FurnitureContext {
  batches: CityBatches;
  atlas: CityAtlas;
  glows: Glow[];
}

function floorQuad(batches: CityBatches, bucket: string, x: number, y: number, z: number, w: number, d: number, yaw: number, color: [number, number, number]) {
  q.setFromEuler(e.set(-Math.PI / 2, yaw, 0, "YXZ"));
  m.compose(p.set(x, y, z), q, s.set(w, d, 1));
  batches.at(bucket, x, z).add(plane, m, color);
}

/** Road surfaces, painted markings, paver footpaths and striped kerbs. */
export function buildStreetSurfaces(batches: CityBatches): void {
  const rand = seededRandom(1212);
  NOORABAD_ROADS.forEach((r, index) => {
    const dx = r.b.x - r.a.x;
    const dz = r.b.z - r.a.z;
    const len = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const fx = dx / len;
    const fz = dz / len;
    const lx = fz;
    const lz = -fx;
    const mx = (r.a.x + r.b.x) / 2;
    const mz = (r.a.z + r.b.z) / 2;
    const bridge = r.kind === "bridge";
    const forest = r.kind === "forest";
    // Each road sits a hair above the previous one so junction overlaps never z-fight.
    const y = 0.03 + (bridge ? 0.02 : 0) + index * 0.00012;
    const surface = bridge ? "deck" : "road";
    const base = bridge ? rgb("#8f8f8f") : forest ? rgb("#bdb4a4") : rgb("#ffffff");
    const pieces = Math.max(1, Math.ceil((len + 2.2) / 14));
    for (let i = 0; i < pieces; i++) {
      const d = (len + 2.2) / pieces;
      const t = -1.1 + d * (i + 0.5);
      floorQuad(batches, surface, r.a.x + fx * t, y, r.a.z + fz * t, r.width, d, yaw, base);
    }
    // Solid box below so the edge of the bridge deck has thickness.
    if (bridge) batches.at("metal", mx, mz).box(mx, -0.16, mz, r.width + 0.3, 0.32, len, rgb("#34383d"), yaw);

    const paint = rgb("#ffffff", 5.2);
    const yellow: [number, number, number] = [5.2, 3.6, 0.7];
    if (len > 14 && r.kind !== "lane" && !forest) {
      for (let t = 4; t < len - 3; t += 6) {
        floorQuad(batches, surface, r.a.x + fx * t, 0.043, r.a.z + fz * t, 0.14, 2.6, yaw, yellow);
      }
    }
    // Edge lines, broken wherever another road joins.
    if (r.kind !== "lane") {
      for (const side of [-1, 1]) {
        for (let t = 1.5; t < len - 1; t += 3) {
          const x = r.a.x + fx * t + lx * side * (r.width / 2 - 0.32);
          const z = r.a.z + fz * t + lz * side * (r.width / 2 - 0.32);
          const otherRoad = NOORABAD_ROADS.some((o) => {
            if (o === r) return false;
            const ox = o.b.x - o.a.x;
            const oz = o.b.z - o.a.z;
            const k = THREE.MathUtils.clamp(((x - o.a.x) * ox + (z - o.a.z) * oz) / (ox * ox + oz * oz), 0, 1);
            return Math.hypot(x - o.a.x - ox * k, z - o.a.z - oz * k) < o.width / 2 - 0.05;
          });
          if (!otherRoad) floorQuad(batches, surface, x, 0.042, z, 0.11, 3.02, yaw, forest ? [2.6, 2.6, 2.4] : paint);
        }
      }
    }

    if (bridge || r.kind === "lane") return;
    for (const side of [-1, 1]) {
      for (let t = 0.6; t < len; t += 1.2) {
        const at = (off: number) => [r.a.x + fx * t + lx * side * off, r.a.z + fz * t + lz * side * off] as const;
        const [kx, kz] = at(r.width / 2 + 0.13);
        if (distanceToRoadEdge(kx, kz) < 0.1) continue;
        if (forest) {
          // Gravel shoulder and scattered stones instead of a kerb.
          if (rand() < 0.5) {
            const [sx, sz] = at(r.width / 2 + 0.3 + rand() * 0.8);
            batches.at("concrete", sx, sz).box(sx, 0.05, sz, 0.1 + rand() * 0.2, 0.1, 0.1 + rand() * 0.2, rgb("#6f6a5e"), rand() * 3);
          }
          continue;
        }
        const odd = Math.floor(t / 1.2) % 2 === 1;
        batches.at("concrete", kx, kz).box(kx, 0.085, kz, 0.24, 0.17, 1.18, odd ? rgb("#e0ad33", 1.2) : rgb("#24272b"), yaw);
        const [px, pz] = at(r.width / 2 + 1.33);
        if (distanceToRoadEdge(px, pz) < 0.9) continue;
        batches.at("pave", px, pz).box(px, 0.052, pz, 2.16, 0.104, 1.2, rgb(rand() < 0.08 ? "#b9b2a6" : "#e8e2d8"), yaw);
      }
    }
  });
  // Recessed pharmacy bays keep their raised platform.
  for (const bay of NOORABAD_PROTECTED_BAYS) {
    const b = bay.bounds;
    batches.at("pave", (b.minX + b.maxX) / 2, b.minZ).box((b.minX + b.maxX) / 2, 0.05, (b.minZ + b.maxZ) / 2, b.maxX - b.minX + 1, 0.1, b.maxZ - b.minZ, rgb("#cfc9bd"));
  }
  // Zebra crossings.
  for (const [cx, cz, yaw, width] of [[0, 19, 0, 9.4], [30, 26, Math.PI / 2, 9.4], [96, -56, Math.PI / 2, 9]] as const) {
    for (let u = -width / 2 + 0.4; u < width / 2; u += 0.95) {
      floorQuad(batches, "road", cx + Math.cos(yaw) * u, 0.046, cz - Math.sin(yaw) * u, 0.48, 2.3, yaw, [4.6, 4.6, 4.4]);
    }
  }
  // Direction arrows (left-hand traffic).
  for (const [ax, az, yaw] of [
    [16, 23.6, Math.PI / 2], [38, 23.6, Math.PI / 2], [88, 23.6, Math.PI / 2], [48, 28.4, -Math.PI / 2],
    [24, 28.4, -Math.PI / 2], [63.8, -10, 0], [34, -58, -Math.PI / 2]
  ] as const) {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    floorQuad(batches, "road", ax, 0.047, az, 0.18, 1.8, yaw, [4.6, 4.6, 4.3]);
    for (const k of [-1, 1]) {
      floorQuad(batches, "road", ax + fx * 0.8 + fz * k * 0.2, 0.048, az + fz * 0.8 - fx * k * 0.2, 0.17, 0.78, yaw - k * 0.6, [4.6, 4.6, 4.3]);
    }
  }
  // Manhole covers and patched tarmac.
  for (let i = 0; i < 70; i++) {
    const r = NOORABAD_ROADS[Math.floor(rand() * NOORABAD_ROADS.length)];
    if (r.kind === "bridge" || r.kind === "forest") continue;
    const t = rand();
    const off = (rand() - 0.5) * (r.width - 2.4);
    const len = Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z);
    const x = r.a.x + (r.b.x - r.a.x) * t + ((r.b.z - r.a.z) / len) * off;
    const z = r.a.z + (r.b.z - r.a.z) * t - ((r.b.x - r.a.x) / len) * off;
    if (rand() < 0.4) floorQuad(batches, "road", x, 0.039, z, 0.8 + rand() * 1.8, 0.8 + rand() * 2.4, rand() * 0.1, rgb("#6a6a70"));
    else floorQuad(batches, "road", x, 0.04, z, 0.72, 0.72, rand() * 3, [0.35, 0.34, 0.33]);
  }
}

function insideBuilding(x: number, z: number, margin: number) {
  return NOORABAD_BUILDINGS.some(({ bounds: b }) => x > b.minX - margin && x < b.maxX + margin && z > b.minZ - margin && z < b.maxZ + margin);
}

function teaStall(ctx: FurnitureContext, rand: () => number, x: number, z: number, yaw: number) {
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const tx = Math.cos(yaw);
  const tz = -Math.sin(yaw);
  const at = (u: number, n: number) => [x + tx * u + fx * n, z + tz * u + fz * n] as const;
  const box = (bucket: string, u: number, y: number, n: number, w: number, h: number, d: number, color: [number, number, number], pitch = 0) => {
    const [bx, bz] = at(u, n);
    ctx.batches.at(bucket, x, z).box(bx, y, bz, w, h, d, color, yaw, pitch);
  };
  box("trim", 0, 0.55, 0, 2.2, 0.85, 0.9, rgb(rand() < 0.5 ? "#2f6f68" : "#8c4a2a"));
  box("metal", 0, 1.0, 0, 2.3, 0.06, 1.0, rgb("#b9bec4"));
  for (const u of [-1.05, 1.05]) {
    box("metal", u, 1.6, -0.4, 0.05, 1.3, 0.05, rgb("#50565e"));
    box("metal", u, 1.55, 0.42, 0.05, 1.2, 0.05, rgb("#50565e"));
  }
  const canopy = rgb(rand() < 0.5 ? "#1f4f8f" : "#b0332c");
  box("cloth", 0, 2.28, 0.05, 2.6, 0.05, 1.5, canopy, 0.12);
  box("glow", 0, 2.14, 0.35, 0.16, 0.16, 0.16, rgb("#ffd48a", 6));
  // Kettle, stove flame and glasses.
  box("metal", -0.55, 1.19, 0, 0.3, 0.3, 0.3, rgb("#d8dde2"));
  box("glow", -0.55, 1.05, 0.02, 0.2, 0.04, 0.2, rgb("#ff7a1e", 3));
  for (let i = 0; i < 5; i++) box("glass", 0.1 + i * 0.17, 1.1, 0.18, 0.09, 0.14, 0.09, rgb("#8a6a40"));
  const [sx, sz] = at(0, 0.47);
  q.setFromEuler(e.set(0, yaw, 0));
  m.compose(p.set(sx, 0.58, sz), q, s.set(1.8, 0.45, 1));
  ctx.batches.at("glow", x, z).add(plane, m, [0.55, 0.55, 0.55], ctx.atlas.signs[7]);
  ctx.glows.push({ x: x + fx, z: z + fz, radius: 6, color: "#ffc070", strength: 0.75 });
}

export function buildFurniture(ctx: FurnitureContext, root: THREE.Group): void {
  const rand = seededRandom(5150);
  const stalls: [number, number, number][] = [
    [-9.6, 14.5, Math.PI / 2], [13.5, 19.6, 0], [58, 32.6, Math.PI], [78, 19.2, 0], [100, -62.4, 0],
    [40, -62.4, 0], [-28.6, -8, Math.PI / 2], [124, 33, Math.PI]
  ];
  for (const [x, z, yaw] of stalls) if (distanceToRoadEdge(x, z) > 0.7) teaStall(ctx, rand, x, z, yaw);

  // Bins, hydrant-like posts, stacked crates and sacks along the footpaths.
  for (const r of NOORABAD_ROADS) {
    if (r.kind === "bridge" || r.kind === "forest" || r.kind === "lane") continue;
    const dx = r.b.x - r.a.x;
    const dz = r.b.z - r.a.z;
    const len = Math.hypot(dx, dz);
    for (let t = 6; t < len - 4; t += 9 + rand() * 6) {
      const side = rand() < 0.5 ? -1 : 1;
      const off = r.width / 2 + 2.0;
      const x = r.a.x + (dx / len) * t + (dz / len) * off * side;
      const z = r.a.z + (dz / len) * t - (dx / len) * off * side;
      if (distanceToRoadEdge(x, z) < 1.5 || insideBuilding(x, z, 0.3)) continue;
      const kind = rand();
      if (kind < 0.3) {
        for (let i = 0; i < 3; i++) {
          ctx.batches.at("trim", x, z).box(x + (rand() - 0.5) * 0.8, 0.28 + (i === 2 ? 0.45 : 0), z + (rand() - 0.5) * 0.6, 0.55, 0.42, 0.45, rgb(i % 2 ? "#8a6236" : "#a57b48"), rand());
        }
      } else if (kind < 0.55) {
        ctx.batches.at("metal", x, z).box(x, 0.5, z, 0.55, 0.9, 0.55, rgb("#2f6b45"), rand());
        ctx.batches.at("metal", x, z).box(x, 1.0, z, 0.62, 0.08, 0.62, rgb("#1f4a30"), rand());
      } else if (kind < 0.8) {
        ctx.batches.at("cloth", x, z).box(x, 0.3, z, 0.9, 0.5, 0.6, rgb("#b7a277"), rand(), 0.06, 0.05);
      } else {
        ctx.batches.at("metal", x, z).box(x, 0.45, z, 0.16, 0.9, 0.16, rgb("#d0b23c"));
        ctx.batches.at("metal", x, z).box(x, 0.92, z, 0.22, 0.1, 0.22, rgb("#23262a"));
      }
    }
  }

  // Utility poles strung with sagging cables: the Mumbai skyline at eye level.
  const wires: number[] = [];
  const runs: [number, number, number, number][] = [
    [-20, 19.4, 148, 19.4], [-20, 32.9, 148, 32.9], [-20, -62.6, 146, -62.6], [69, -54, 69, 14]
  ];
  for (const [ax, az, bx, bz] of runs) {
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.floor(len / 17);
    let prev: [number, number] | null = null;
    for (let i = 0; i <= n; i++) {
      const x = ax + ((bx - ax) * i) / n;
      const z = az + ((bz - az) * i) / n;
      // No pole across the film studio's frontage: it would cut through the gate sign.
      if (distanceToRoadEdge(x, z) < 0.5 || insideBuilding(x, z, 0.2) || (x > 140 && z > 30 && z < 40)) {
        prev = null;
        continue;
      }
      ctx.batches.at("concrete", x, z).box(x, 3.7, z, 0.19, 7.4, 0.19, rgb("#8c877c"));
      ctx.batches.at("metal", x, z).box(x, 7.1, z, 0.9, 0.07, 0.09, rgb("#3c4046"), Math.atan2(bx - ax, bz - az));
      ctx.batches.at("metal", x, z).box(x, 5.9, z, 0.36, 0.5, 0.26, rgb("#5b6066"));
      if (prev) {
        for (let w = 0; w < 4; w++) {
          const sag = 0.3 + rand() * 0.55;
          const y = 7.15 - w * 0.34;
          const off = (w - 1.5) * 0.2;
          for (let k = 0; k < 8; k++) {
            const t0 = k / 8;
            const t1 = (k + 1) / 8;
            wires.push(
              prev[0] + (x - prev[0]) * t0, y - Math.sin(t0 * Math.PI) * sag, prev[1] + (z - prev[1]) * t0 + off,
              prev[0] + (x - prev[0]) * t1, y - Math.sin(t1 * Math.PI) * sag, prev[1] + (z - prev[1]) * t1 + off
            );
          }
        }
      }
      prev = [x, z];
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(wires, 3));
  const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: "#090b10" }));
  lines.name = "cables";
  root.add(lines);
}
