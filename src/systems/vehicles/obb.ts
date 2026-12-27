/** Flat oriented boxes for yielding, near-miss gaps and overlap checks. */
export interface Box2 {
  x: number;
  z: number;
  yaw: number;
  halfW: number;
  halfL: number;
}

export function pointBoxDistance(b: Box2, px: number, pz: number): number {
  const fx = Math.sin(b.yaw);
  const fz = Math.cos(b.yaw);
  const dx = px - b.x;
  const dz = pz - b.z;
  const lon = Math.abs(dx * fx + dz * fz) - b.halfL;
  const lat = Math.abs(dx * fz - dz * fx) - b.halfW;
  return Math.hypot(Math.max(0, lon), Math.max(0, lat));
}

function corners(b: Box2): [number, number][] {
  const fx = Math.sin(b.yaw);
  const fz = Math.cos(b.yaw);
  return [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([l, w]) => [
    b.x + fx * b.halfL * l + fz * b.halfW * w,
    b.z + fz * b.halfL * l - fx * b.halfW * w
  ]);
}

function separated(a: Box2, b: Box2): boolean {
  const pa = corners(a);
  const pb = corners(b);
  for (const yaw of [a.yaw, b.yaw]) {
    for (const [ax, az] of [[Math.sin(yaw), Math.cos(yaw)], [Math.cos(yaw), -Math.sin(yaw)]]) {
      const ra = pa.map(([x, z]) => x * ax + z * az);
      const rb = pb.map(([x, z]) => x * ax + z * az);
      if (Math.max(...ra) < Math.min(...rb) || Math.max(...rb) < Math.min(...ra)) return true;
    }
  }
  return false;
}

/** Clear distance between two boxes, 0 when they touch or overlap. */
export function boxGap(a: Box2, b: Box2): number {
  if (!separated(a, b)) return 0;
  let best = Infinity;
  for (const [x, z] of corners(a)) best = Math.min(best, pointBoxDistance(b, x, z));
  for (const [x, z] of corners(b)) best = Math.min(best, pointBoxDistance(a, x, z));
  return best;
}
