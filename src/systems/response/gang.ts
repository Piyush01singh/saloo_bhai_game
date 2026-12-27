/**
 * Moti Seth, an invented film-mafia don, and his black 4x4s. Passing his studio provokes them.
 * Unlike the police they never lose sight of the player and they ram: outrun them or wreck them.
 */
import type { BuildingCollider, ProtectedBay, PursuitUnitState, Vec3 } from "../../contracts";
import type { SimCoreState } from "../../simulation";
import { clamp, distXZ, forwardFromYaw, wrapAngle } from "../../simulation";
import { isPhysicsDriven } from "../vehicles/physicsRegistry";
import { findRoadRoute } from "../world/roadGraph";
import { corridorClear, findPoliceSpawn, type PolicePlan } from "./policeDriver";

/** The studio gate and the stretch of road in front of it. */
export const STUDIO_ZONE = { minX: 122, maxX: 180, minZ: -2, maxZ: 60 };
export const GANG_LOST_DIST_M = 62;
export const GANG_LOST_SEC = 5;
/** They give up after this long even if the player never shakes them. */
export const GANG_LIMIT_SEC = 60;
export const GANG_COOLDOWN_SEC = 40;
const GRAB_RANGE_M = 5.5;
const GRAB_HOLD_SEC = 3;
const GRACE_SEC = 5;
/** Slower than a jeep flat out (about 24 m/s in the rain), quicker than a hesitant one. */
const CRUISE = 20;
/** Nose to the gate inside the studio lot, so they burst out through it. */
const GATE_SPOTS: readonly Vec3[] = [{ x: 164.5, y: 0, z: 41 }, { x: 169.5, y: 0, z: 46 }];

export function inStudioZone(p: Vec3): boolean {
  return p.x >= STUDIO_ZONE.minX && p.x <= STUDIO_ZONE.maxX && p.z >= STUDIO_ZONE.minZ && p.z <= STUDIO_ZONE.maxZ;
}

function startGang(state: SimCoreState, tick: number, playerPos: Vec3, colliders: readonly BuildingCollider[]): void {
  const g = state.gang;
  g.active = true;
  g.elapsedSec = 0;
  g.lostSec = 0;
  g.units = [];
  const taken = state.pursuit.units.map((u) => u.position);
  for (const [i, id] of ["gang.boss", "gang.crew"].entries()) {
    const gate = GATE_SPOTS[i];
    const position = distXZ(gate, playerPos) > 14 ? { ...gate } : findPoliceSpawn(playerPos, taken, colliders, 20);
    taken.push(position);
    g.units.push({
      id,
      service: "gang",
      kind: "jeep",
      position,
      yaw: Math.atan2(150 - position.x, 26 - position.z),
      speed: 8,
      isObserver: false,
      sightRange: 0,
      sightHalfAngleRad: 0,
      canSeePlayer: true,
      arrestProgress: 0,
      active: true
    });
  }
  state.events.push({ type: "GangStarted", tick });
}

function endGang(state: SimCoreState, tick: number, result: "lost" | "wrecked" | "caught"): void {
  const g = state.gang;
  g.active = false;
  g.lostSec = 0;
  g.cooldownSec = GANG_COOLDOWN_SEC;
  g.units = [];
  state.events.push({ type: "GangEnded", result, tick });
}

export function planGangMove(
  state: SimCoreState,
  unit: PursuitUnitState,
  playerPos: Vec3,
  colliders: readonly BuildingCollider[],
  bays: readonly ProtectedBay[]
): PolicePlan {
  const jeep = state.jeep;
  const playerSpeed = state.playerOnFoot ? 0 : Math.abs(jeep.speed);
  const dist = distXZ(unit.position, playerPos);
  let target = playerPos;
  if (dist > 9 && playerSpeed > 4) {
    // The boss chases; the crew car aims further ahead to box the player in.
    const lead = clamp(dist / (CRUISE + 4), 0, 1.2) + (unit.id === "gang.crew" ? 0.5 : 0);
    const heading = forwardFromYaw(jeep.yaw);
    const ahead = { x: playerPos.x + heading.x * jeep.speed * lead, y: 0, z: playerPos.z + heading.z * jeep.speed * lead };
    if (corridorClear(playerPos, ahead, colliders, bays, 0.8)) target = ahead;
  }

  const direct = corridorClear(unit.position, target, colliders, bays);
  let aim = target;
  let corner = 0;
  if (!direct) {
    const route = findRoadRoute(unit.position, target);
    let i = route.length - 1;
    while (i > 0 && !corridorClear(unit.position, route[i], colliders, bays)) i--;
    while (i < route.length - 1 && distXZ(unit.position, route[i]) < 4.5) i++;
    aim = route[i] ?? target;
    const after = route[i + 1];
    if (after) {
      corner = Math.abs(wrapAngle(
        Math.atan2(after.x - aim.x, after.z - aim.z) - Math.atan2(aim.x - unit.position.x, aim.z - unit.position.z)
      ));
    }
  }

  let speed = dist > 35 ? CRUISE + 2 : CRUISE;
  if (corner > 0.5) speed = Math.min(speed, Math.sqrt(64 + 16 * Math.max(0, distXZ(unit.position, aim) - 3)));
  if (state.playerOnFoot && direct) {
    // They stop and get out rather than run a walking man over.
    speed = Math.min(speed, Math.sqrt(9 * Math.max(0, dist - 4.6)));
  } else if (dist < 10) {
    speed = Math.min(speed, Math.max(9, playerSpeed + 5));
  }
  return { aim, speed, seesPlayer: true, direct };
}

/** Straight-line stand-in for when the physics engine could not start. */
function moveWithoutPhysics(unit: PursuitUnitState, plan: PolicePlan, dt: number, playerPos: Vec3): void {
  unit.yaw = wrapAngle(unit.yaw + clamp(
    wrapAngle(Math.atan2(plan.aim.x - unit.position.x, plan.aim.z - unit.position.z) - unit.yaw), -2.8 * dt, 2.8 * dt));
  const goal = distXZ(unit.position, playerPos) < 4.4 ? 0 : plan.speed;
  unit.speed += clamp(goal - unit.speed, -14 * dt, 8 * dt);
  unit.position.x += Math.sin(unit.yaw) * unit.speed * dt;
  unit.position.z += Math.cos(unit.yaw) * unit.speed * dt;
}

export function stepGang(
  state: SimCoreState,
  dt: number,
  tick: number,
  playerPos: Vec3,
  colliders: readonly BuildingCollider[],
  bays: readonly ProtectedBay[]
): void {
  const g = state.gang;
  if (!g.active) {
    g.cooldownSec = Math.max(0, g.cooldownSec - dt);
    if (g.cooldownSec === 0 && !state.playerOnFoot && Math.abs(state.jeep.speed) > 1.5 && inStudioZone(playerPos)) {
      startGang(state, tick, playerPos, colliders);
    }
    return;
  }

  g.elapsedSec += dt;
  const working = g.units.filter((u) => !u.wrecked);
  if (!working.length) {
    endGang(state, tick, "wrecked");
    return;
  }

  const slow = state.playerOnFoot || Math.abs(state.jeep.speed) < 1.2;
  let nearest = Infinity;
  for (const unit of working) {
    if (!isPhysicsDriven(unit)) {
      moveWithoutPhysics(unit, planGangMove(state, unit, playerPos, colliders, bays), Math.min(dt, 0.1), playerPos);
    }
    const dist = distXZ(unit.position, playerPos);
    nearest = Math.min(nearest, dist);
    unit.arrestProgress = g.elapsedSec > GRACE_SEC && slow && dist < GRAB_RANGE_M
      ? Math.min(1, unit.arrestProgress + dt / GRAB_HOLD_SEC)
      : Math.max(0, unit.arrestProgress - dt);
    if (unit.arrestProgress >= 1) {
      endGang(state, tick, "caught");
      return;
    }
  }

  g.lostSec = nearest > GANG_LOST_DIST_M ? g.lostSec + dt : 0;
  if (g.lostSec >= GANG_LOST_SEC || g.elapsedSec >= GANG_LIMIT_SEC) endGang(state, tick, "lost");
}
