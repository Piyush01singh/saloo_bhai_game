/** Junction graph over NOORABAD_ROADS so pursuers drive round blocks, not through them. */
import type { Vec3 } from "../../contracts";
import { NOORABAD_ROADS } from "./noorabad";

export interface RoadGraph {
  nodes: Vec3[];
  links: { to: number; cost: number }[][];
}

function closestT(p: Vec3, a: Vec3, b: Vec3): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-8) return 0;
  return Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2));
}

function crossing(a: Vec3, b: Vec3, c: Vec3, d: Vec3): Vec3 | null {
  const rx = b.x - a.x;
  const rz = b.z - a.z;
  const sx = d.x - c.x;
  const sz = d.z - c.z;
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-8) return null;
  const t = ((c.x - a.x) * sz - (c.z - a.z) * sx) / den;
  const u = ((c.x - a.x) * rz - (c.z - a.z) * rx) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: a.x + rx * t, y: 0, z: a.z + rz * t };
}

function build(): RoadGraph {
  const nodes: Vec3[] = [];
  const nodeAt = (p: Vec3): number => {
    const i = nodes.findIndex((n) => Math.hypot(n.x - p.x, n.z - p.z) < 0.5);
    if (i >= 0) return i;
    nodes.push({ x: p.x, y: 0, z: p.z });
    return nodes.length - 1;
  };
  for (const r of NOORABAD_ROADS) {
    nodeAt(r.a);
    nodeAt(r.b);
    for (const o of NOORABAD_ROADS) {
      const hit = o === r ? null : crossing(r.a, r.b, o.a, o.b);
      if (hit) nodeAt(hit);
    }
  }
  const links: RoadGraph["links"] = nodes.map(() => []);
  for (const r of NOORABAD_ROADS) {
    const on = nodes
      .map((n, i) => {
        const t = closestT(n, r.a, r.b);
        const off = Math.hypot(n.x - (r.a.x + (r.b.x - r.a.x) * t), n.z - (r.a.z + (r.b.z - r.a.z) * t));
        return { i, t, off };
      })
      .filter((e) => e.off < 0.5)
      .sort((p, q) => p.t - q.t);
    for (let k = 1; k < on.length; k++) {
      const i = on[k - 1].i;
      const j = on[k].i;
      const cost = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].z - nodes[j].z);
      links[i].push({ to: j, cost });
      links[j].push({ to: i, cost });
    }
  }
  return { nodes, links };
}

export const ROAD_GRAPH: RoadGraph = build();

export function projectToRoad(p: Vec3): { point: Vec3; a: number; b: number; dist: number } {
  let best = { point: ROAD_GRAPH.nodes[0], a: 0, b: 0, dist: Infinity };
  ROAD_GRAPH.links.forEach((list, a) => {
    for (const { to: b } of list) {
      if (b < a) continue;
      const na = ROAD_GRAPH.nodes[a];
      const nb = ROAD_GRAPH.nodes[b];
      const t = closestT(p, na, nb);
      const point = { x: na.x + (nb.x - na.x) * t, y: 0, z: na.z + (nb.z - na.z) * t };
      const dist = Math.hypot(p.x - point.x, p.z - point.z);
      if (dist < best.dist) best = { point, a, b, dist };
    }
  });
  return best;
}

/** Shortest road route between two positions, as waypoints ending at the target. */
export function findRoadRoute(from: Vec3, to: Vec3): Vec3[] {
  const s = projectToRoad(from);
  const g = projectToRoad(to);
  const { nodes, links } = ROAD_GRAPH;
  if ((s.a === g.a && s.b === g.b) || (s.a === g.b && s.b === g.a)) return [s.point, g.point, to];

  const dist = nodes.map(() => Infinity);
  const prev = nodes.map(() => -1);
  const done = nodes.map(() => false);
  const d2 = (p: Vec3, q: Vec3) => Math.hypot(p.x - q.x, p.z - q.z);
  dist[s.a] = d2(s.point, nodes[s.a]);
  dist[s.b] = d2(s.point, nodes[s.b]);
  for (;;) {
    let u = -1;
    for (let i = 0; i < nodes.length; i++) if (!done[i] && dist[i] < (u < 0 ? Infinity : dist[u])) u = i;
    if (u < 0) break;
    done[u] = true;
    for (const { to: v, cost } of links[u]) {
      if (dist[u] + cost < dist[v]) {
        dist[v] = dist[u] + cost;
        prev[v] = u;
      }
    }
  }
  const viaA = dist[g.a] + d2(nodes[g.a], g.point);
  const viaB = dist[g.b] + d2(nodes[g.b], g.point);
  let at = viaA <= viaB ? g.a : g.b;
  const path: Vec3[] = [];
  while (at >= 0) {
    path.push(nodes[at]);
    at = prev[at];
  }
  path.reverse();
  return [s.point, ...path, g.point, to];
}
