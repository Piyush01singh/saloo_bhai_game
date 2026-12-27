/** Rounded-corner sampling of the traffic lane polylines. */
import type { Vec3 } from "../../contracts";
import { clamp, lerp } from "../../simulation";

export interface LanePath {
  points: Vec3[];
  cumulative: number[];
  length: number;
}

export interface LaneSample {
  x: number;
  z: number;
  yaw: number;
}

const CORNER_M = 5;

/** Builds a closed loop with a small curve at every corner. */
export function buildLoopPath(raw: readonly Vec3[]): LanePath {
  const verts = raw.slice();
  const first = verts[0];
  const last = verts[verts.length - 1];
  if (Math.hypot(first.x - last.x, first.z - last.z) < 0.01) verts.pop();

  const points: Vec3[] = [];
  const n = verts.length;
  for (let i = 0; i < n; i++) {
    const prev = verts[(i + n - 1) % n];
    const v = verts[i];
    const next = verts[(i + 1) % n];
    const inLen = Math.hypot(v.x - prev.x, v.z - prev.z);
    const outLen = Math.hypot(next.x - v.x, next.z - v.z);
    const a = Math.min(CORNER_M, inLen * 0.45) / (inLen || 1);
    const b = Math.min(CORNER_M, outLen * 0.45) / (outLen || 1);
    const p0 = { x: v.x + (prev.x - v.x) * a, z: v.z + (prev.z - v.z) * a };
    const p2 = { x: v.x + (next.x - v.x) * b, z: v.z + (next.z - v.z) * b };
    for (let s = 0; s <= 6; s++) {
      const t = s / 6;
      const u = 1 - t;
      points.push({
        x: u * u * p0.x + 2 * u * t * v.x + t * t * p2.x,
        y: 0,
        z: u * u * p0.z + 2 * u * t * v.z + t * t * p2.z
      });
    }
  }
  points.push({ ...points[0] });

  const cumulative = [0];
  for (let i = 1; i < points.length; i++) {
    cumulative.push(cumulative[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
  }
  return { points, cumulative, length: cumulative[cumulative.length - 1] };
}

export function sampleLane(path: LanePath, distance: number): LaneSample {
  const { points, cumulative, length } = path;
  const d = ((distance % length) + length) % length;
  let lo = 0;
  let hi = cumulative.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cumulative[mid] <= d) lo = mid;
    else hi = mid;
  }
  const a = points[lo];
  const b = points[hi];
  const seg = cumulative[hi] - cumulative[lo];
  const t = seg > 1e-4 ? clamp((d - cumulative[lo]) / seg, 0, 1) : 0;
  return { x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), yaw: Math.atan2(b.x - a.x, b.z - a.z) };
}

/** Distance along the loop of the point nearest to (x, z). */
export function nearestOnLane(path: LanePath, x: number, z: number): { distance: number; offset: number } {
  let best = { distance: 0, offset: Infinity };
  const { points, cumulative } = path;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len2 = dx * dx + dz * dz;
    const t = len2 > 1e-8 ? clamp(((x - a.x) * dx + (z - a.z) * dz) / len2, 0, 1) : 0;
    const off = Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
    if (off < best.offset) {
      best = { distance: cumulative[i] + Math.sqrt(len2) * t, offset: off };
    }
  }
  return best;
}
