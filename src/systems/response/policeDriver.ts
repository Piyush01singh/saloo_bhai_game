/**
 * What a police driver can see and where it wants to go. Used by both the
 * physics world (forces) and the kinematic fallback.
 */
import type { BuildingCollider, PursuitState, PursuitUnitState, ProtectedBay, Vec3 } from "../../contracts";
import type { SimCoreState } from "../../simulation";
import {
  clamp,
  distXZ,
  forwardFromYaw,
  hasSolidLineOfSight,
  segmentIntersectsAABB,
  wrapAngle
} from "../../simulation";
import { findRoadRoute, projectToRoad, ROAD_GRAPH } from "../world/roadGraph";

export const MAX_STARS = 5;

export function getPoliceStatsForStars(stars: number): {
  maxSpeed: number;
  accelRate: number;
  sightRange: number;
  sightHalfAngleRad: number;
} {
  const s = clamp(stars, 1, MAX_STARS);
  return {
    maxSpeed: 19.5 + (s - 1) * 2,                 // 70 -> 99 km/h
    accelRate: 1.6 + (s - 1) * 0.35,
    sightRange: 34 + (s - 1) * 5,                 // 34 -> 54 m
    sightHalfAngleRad: Math.PI / 3.2 + (s - 1) * 0.11 // wider search cone
  };
}

export function policeCarsForStars(stars: number): number {
  return stars >= 4 ? 3 : stars === 3 ? 2 : 1;
}

/** Radio knowledge shared by every car in one pursuit. */
export interface PursuitMemory {
  lastKnown: Vec3 | null;
  hadContact: boolean;
  /** No arrest progress before this many seconds of the pursuit. */
  graceSec: number;
  /** Star level the current police cars were dispatched for. */
  dispatchedStars: number;
  /** Wrecked cars that have been cleared away. */
  retired: Set<string>;
}

const memories = new WeakMap<PursuitState, PursuitMemory>();

export function resetPursuitMemory(p: PursuitState): PursuitMemory {
  const m: PursuitMemory = { lastKnown: null, hadContact: false, graceSec: 0, dispatchedStars: 0, retired: new Set() };
  memories.set(p, m);
  return m;
}

export function pursuitMemory(p: PursuitState): PursuitMemory {
  return memories.get(p) ?? resetPursuitMemory(p);
}

export function canObserverSeePlayer(
  unit: PursuitUnitState,
  playerPos: Vec3,
  colliders: readonly BuildingCollider[]
): boolean {
  if (!unit.active || !unit.isObserver || unit.wrecked) return false;
  const dist = distXZ(unit.position, playerPos);
  if (dist > unit.sightRange) return false;

  const lookYaw = unit.yaw + (unit.sweepAngle ?? 0);
  const fwd = forwardFromYaw(lookYaw);
  const dx = playerPos.x - unit.position.x;
  const dz = playerPos.z - unit.position.z;
  const len = Math.max(1e-4, Math.hypot(dx, dz));
  const dot = (dx * fwd.x + dz * fwd.z) / len;
  if (dot < Math.cos(unit.sightHalfAngleRad)) return false;

  const eyeFrom = { x: unit.position.x, y: unit.kind === "searchlight" ? 4.0 : 1.55, z: unit.position.z };
  const eyeTo = { x: playerPos.x, y: 1.25, z: playerPos.z };
  return hasSolidLineOfSight(eyeFrom, eyeTo, colliders);
}

/** True when a car-width straight line between two points is free. */
export function corridorClear(
  a: Vec3,
  b: Vec3,
  colliders: readonly BuildingCollider[],
  bays: readonly ProtectedBay[],
  margin = 1.3
): boolean {
  const from = { x: a.x, y: 1, z: a.z };
  const to = { x: b.x, y: 1, z: b.z };
  for (const list of [colliders, bays]) {
    for (const c of list) {
      const box = c.bounds;
      if (segmentIntersectsAABB(from, to, {
        minX: box.minX - margin, maxX: box.maxX + margin,
        minY: 0, maxY: 4,
        minZ: box.minZ - margin, maxZ: box.maxZ + margin
      }) !== null) return false;
    }
  }
  return true;
}

export interface PolicePlan {
  aim: Vec3;
  speed: number;
  seesPlayer: boolean;
  /** Driving straight at the player or last known point. */
  direct: boolean;
}

export function planPoliceMove(
  state: SimCoreState,
  unit: PursuitUnitState,
  playerPos: Vec3,
  colliders: readonly BuildingCollider[],
  bays: readonly ProtectedBay[]
): PolicePlan {
  const p = state.pursuit;
  const memory = pursuitMemory(p);
  const stats = getPoliceStatsForStars(p.stars);
  const seesPlayer = canObserverSeePlayer(unit, playerPos, colliders);
  if (seesPlayer) {
    memory.lastKnown = { ...playerPos };
    memory.hadContact = true;
  }

  const jeep = state.jeep;
  const playerSpeed = state.playerOnFoot ? 0 : Math.abs(jeep.speed);
  const distPlayer = distXZ(unit.position, playerPos);
  const rank = Math.max(0, p.units.filter((u) => u.kind === "jeep").indexOf(unit));
  let target = memory.lastKnown ?? playerPos;

  // Aim where the player is heading; the second car tries to get further ahead.
  if (seesPlayer && playerSpeed > 4) {
    const lead = clamp(distPlayer / (stats.maxSpeed + 4), 0, 1.4) + rank * 0.55;
    const heading = forwardFromYaw(jeep.yaw);
    const ahead = { x: playerPos.x + heading.x * jeep.speed * lead, y: 0, z: playerPos.z + heading.z * jeep.speed * lead };
    target = corridorClear(playerPos, ahead, colliders, bays, 0.8) ? ahead : playerPos;
    if (distPlayer < 9 && rank === 0) target = playerPos;
  }

  const direct = corridorClear(unit.position, target, colliders, bays);
  let aim = target;
  let corner = 0;
  if (!direct && memory.hadContact) {
    const route = findRoadRoute(unit.position, target);
    let i = 0;
    // Cut to the furthest waypoint that is reachable in a straight line.
    for (let k = route.length - 1; k >= 0; k--) {
      if (corridorClear(unit.position, route[k], colliders, bays)) {
        i = k;
        break;
      }
    }
    while (i < route.length - 1 && distXZ(unit.position, route[i]) < 4.5) i++;
    aim = route[i];
    const after = route[i + 1];
    if (after) {
      corner = Math.abs(wrapAngle(
        Math.atan2(after.x - aim.x, after.z - aim.z) - Math.atan2(aim.x - unit.position.x, aim.z - unit.position.z)
      ));
    }
  }

  let speed = seesPlayer ? stats.maxSpeed : stats.maxSpeed * 0.8;
  if (distPlayer > 40) speed += 4;
  if (corner > 0.5) speed = Math.min(speed, Math.sqrt(64 + 2 * 8 * Math.max(0, distXZ(unit.position, aim) - 3)));
  const slow = state.playerOnFoot || playerSpeed < 2.5;
  if (slow && seesPlayer && direct) {
    // Pull up short instead of ploughing into a stopped car.
    speed = Math.min(speed, Math.sqrt(2 * 4.5 * Math.max(0, distPlayer - 4.3 - rank * 1.5)));
  } else if (seesPlayer && distPlayer < 10) {
    speed = Math.min(speed, Math.max(7, playerSpeed + 3.5)); // gentle ram
  }
  if (!seesPlayer && distXZ(unit.position, target) < 5) speed = 0;
  if (!direct && !memory.hadContact) speed = 0;

  return { aim, speed, seesPlayer, direct };
}

/** A road position in a distance band from the player, preferably hidden. */
export function findPoliceSpawn(
  playerPos: Vec3,
  taken: readonly Vec3[],
  colliders: readonly BuildingCollider[],
  minDist = 34,
  maxDist = 70
): Vec3 {
  let best: Vec3 | null = null;
  let bestScore = -Infinity;
  ROAD_GRAPH.links.forEach((list, a) => {
    for (const { to: b, cost } of list) {
      if (b < a) continue;
      for (let s = 3; s < cost; s += 6) {
        const na = ROAD_GRAPH.nodes[a];
        const nb = ROAD_GRAPH.nodes[b];
        const pos = { x: na.x + ((nb.x - na.x) * s) / cost, y: 0, z: na.z + ((nb.z - na.z) * s) / cost };
        const d = distXZ(pos, playerPos);
        if (d < minDist || d > maxDist) continue;
        if (taken.some((t) => distXZ(t, pos) < 8)) continue;
        const hidden = !hasSolidLineOfSight({ ...pos, y: 1.5 }, { ...playerPos, y: 1.2 }, colliders);
        const score = (hidden ? 100 : 0) - d;
        if (score > bestScore) {
          bestScore = score;
          best = pos;
        }
      }
    }
  });
  return best ?? projectToRoad({ x: playerPos.x - minDist, y: 0, z: playerPos.z }).point;
}
