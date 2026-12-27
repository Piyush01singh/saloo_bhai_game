import type { AABB, Vec3 } from "../contracts";

export function vec3(x = 0, y = 0, z = 0): Vec3 {
  return { x, y, z };
}

export function cloneVec3(v: Vec3): Vec3 {
  return { x: v.x, y: v.y, z: v.z };
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function wrapAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function lerpAngle(a: number, b: number, t: number): number {
  return a + wrapAngle(b - a) * t;
}

export function distXZ(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return Math.hypot(dx, dz);
}

export function dist3(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/**
 * Forward direction for yaw where yaw=0 faces +Z, yaw=+PI/2 faces +X.
 * Note: Turning LEFT from +Z goes toward +X (in right-handed Y-up: +Z forward, +X left, -X right).
 */
export function forwardFromYaw(yaw: number): Vec3 {
  return { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) };
}

export function rightFromYaw(yaw: number): Vec3 {
  // In right-handed coords where forward=(sin(y),0,cos(y)), right=(-cos(y),0,sin(y)).
  return { x: -Math.cos(yaw), y: 0, z: Math.sin(yaw) };
}

export function pointInAABB(p: Vec3, box: AABB, margin = 0): boolean {
  return (
    p.x >= box.minX - margin &&
    p.x <= box.maxX + margin &&
    p.y >= box.minY - margin &&
    p.y <= box.maxY + margin &&
    p.z >= box.minZ - margin &&
    p.z <= box.maxZ + margin
  );
}

export function pointInAABBXZ(p: Vec3, box: AABB, margin = 0): boolean {
  return (
    p.x >= box.minX - margin &&
    p.x <= box.maxX + margin &&
    p.z >= box.minZ - margin &&
    p.z <= box.maxZ + margin
  );
}

export function resolveCircleAABBXZ(
  pos: Vec3,
  radius: number,
  box: AABB
): { hit: boolean; x: number; z: number; nx: number; nz: number } {
  const closestX = clamp(pos.x, box.minX, box.maxX);
  const closestZ = clamp(pos.z, box.minZ, box.maxZ);
  const dx = pos.x - closestX;
  const dz = pos.z - closestZ;
  const d2 = dx * dx + dz * dz;
  if (d2 >= radius * radius) {
    return { hit: false, x: pos.x, z: pos.z, nx: 0, nz: 0 };
  }
  const d = Math.sqrt(d2);
  if (d > 1e-6) {
    const nx = dx / d;
    const nz = dz / d;
    const push = radius - d;
    return { hit: true, x: pos.x + nx * push, z: pos.z + nz * push, nx, nz };
  }
  // Inside box: push out along shallowest axis
  const left = pos.x - box.minX;
  const right = box.maxX - pos.x;
  const back = pos.z - box.minZ;
  const front = box.maxZ - pos.z;
  const m = Math.min(left, right, back, front);
  if (m === left) return { hit: true, x: box.minX - radius, z: pos.z, nx: -1, nz: 0 };
  if (m === right) return { hit: true, x: box.maxX + radius, z: pos.z, nx: 1, nz: 0 };
  if (m === back) return { hit: true, x: pos.x, z: box.minZ - radius, nx: 0, nz: -1 };
  return { hit: true, x: pos.x, z: box.maxZ + radius, nx: 0, nz: 1 };
}

/**
 * Slab-method ray/segment intersection against an AABB.
 * Returns parametric t in [0, 1] of first hit, or null if no hit.
 */
export function segmentIntersectsAABB(a: Vec3, b: Vec3, box: AABB): number | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;

  let tMin = 0;
  let tMax = 1;

  const axes: [number, number, number, number][] = [
    [a.x, dx, box.minX, box.maxX],
    [a.y, dy, box.minY, box.maxY],
    [a.z, dz, box.minZ, box.maxZ]
  ];

  for (const [origin, dir, minB, maxB] of axes) {
    if (Math.abs(dir) < 1e-8) {
      if (origin < minB || origin > maxB) return null;
    } else {
      let t1 = (minB - origin) / dir;
      let t2 = (maxB - origin) / dir;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return null;
    }
  }
  return tMin;
}

export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
