import type {
  BuildingCollider,
  InputState,
  ProtectedBay,
  PursuitUnitState,
  ServiceKind,
  Vec3
} from "../../contracts";
import type { SimCoreState } from "../../simulation";
import {
  clamp,
  distXZ,
  forwardFromYaw,
  hasSolidLineOfSight,
  lerp,
  pointInAABBXZ,
  resolveCircleAABBXZ,
  segmentIntersectsAABB,
  wrapAngle
} from "../../simulation";
import { clampAgainstProtectedBays, guardDamageAllowed, isProtectedEntity } from "../actors";

export const PURSUIT_DEADLINE_SEC = 180;
export const PURSUIT_ESCAPE_SEC = 15;
export const MAX_STARS = 5;
export const ARREST_RANGE_M = 4.2;

export interface FirearmCheckResult {
  allowed: boolean;
  blockedReason: string | null;
  aimingAtProtected: boolean;
  aimHitTarget: { id: string; kind: "adult" | "deer" | "none"; position: Vec3 } | null;
}

export function isFirearmAllowed(
  state: SimCoreState,
  inScene: boolean,
  inInterior: boolean,
  bays: readonly ProtectedBay[]
): { allowed: boolean; reason: string | null } {
  if (!state.playerOnFoot) return { allowed: false, reason: "Stowed in vehicle" };
  if (inScene) return { allowed: false, reason: "Disabled during story scene" };
  if (inInterior) return { allowed: false, reason: "Disabled inside interior" };
  for (const bay of bays) {
    if (bay.hasChildren && pointInAABBXZ(state.playerTransform.position, bay.bounds, 2.0)) {
      return { allowed: false, reason: "Protected area — firing disabled" };
    }
  }
  return { allowed: true, reason: null };
}

function getAimRayEnd(state: SimCoreState, range = 36): { origin: Vec3; end: Vec3; dir: Vec3 } {
  const origin = {
    x: state.playerTransform.position.x,
    y: 1.35,
    z: state.playerTransform.position.z
  };
  const dir = forwardFromYaw(state.playerTransform.yaw);
  return {
    origin,
    dir,
    end: {
      x: origin.x + dir.x * range,
      y: 1.15,
      z: origin.z + dir.z * range
    }
  };
}

function rayHitsProtectedBay(origin: Vec3, end: Vec3, bays: readonly ProtectedBay[]): ProtectedBay | null {
  for (const bay of bays) {
    if (!bay.hasChildren) continue;
    if (segmentIntersectsAABB(origin, end, bay.bounds) !== null) {
      return bay;
    }
  }
  return null;
}

function findAimTarget(
  state: SimCoreState,
  colliders: readonly BuildingCollider[],
  bays: readonly ProtectedBay[]
): { aimingAtProtected: boolean; protectedBay: ProtectedBay | null; target: { id: string; kind: "adult" | "deer"; position: Vec3 } | null } {
  const { origin, dir, end } = getAimRayEnd(state, 36);
  const blockedBay = rayHitsProtectedBay(origin, end, bays);
  if (blockedBay) {
    return { aimingAtProtected: true, protectedBay: blockedBay, target: null };
  }

  let bestDist = 36;
  let bestTarget: { id: string; kind: "adult" | "deer"; position: Vec3 } | null = null;

  // Check unprotected adults (NEVER children!)
  for (const actor of state.actors) {
    if (actor.inVehicle || actor.role === "lead" || actor.injured) continue;
    if (isProtectedEntity(actor)) {
      // Never lock or target a child
      continue;
    }
    const dx = actor.position.x - origin.x;
    const dz = actor.position.z - origin.z;
    const d = Math.hypot(dx, dz);
    if (d > bestDist || d < 0.2) continue;
    const dot = (dx * dir.x + dz * dir.z) / d;
    if (dot > 0.96 && hasSolidLineOfSight(origin, { x: actor.position.x, y: 1.2, z: actor.position.z }, colliders)) {
      bestDist = d;
      bestTarget = { id: actor.id, kind: "adult", position: { ...actor.position } };
    }
  }

  // Check deer
  for (const w of state.wildlife) {
    if (w.kind !== "deer" || w.injured) continue;
    const dx = w.position.x - origin.x;
    const dz = w.position.z - origin.z;
    const d = Math.hypot(dx, dz);
    if (d > bestDist || d < 0.2) continue;
    const dot = (dx * dir.x + dz * dir.z) / d;
    if (dot > 0.96 && hasSolidLineOfSight(origin, { x: w.position.x, y: 0.9, z: w.position.z }, colliders)) {
      bestDist = d;
      bestTarget = { id: w.id, kind: "deer", position: { ...w.position } };
    }
  }

  return { aimingAtProtected: false, protectedBay: null, target: bestTarget };
}

function createServiceUnitsForStars(
  state: SimCoreState,
  service: ServiceKind,
  stars: number,
  targetPos: Vec3
): void {
  const existing = state.pursuit.units;
  const ensureUnit = (unit: PursuitUnitState) => {
    if (!existing.some((u) => u.id === unit.id)) {
      existing.push(unit);
    }
  };

  // 1★ nearest appropriate jeep responds
  ensureUnit({
    id: `${service}.jeep_1`,
    service,
    kind: "jeep",
    position: {
      x: targetPos.x + (service === "police" ? -28 : 28),
      y: 0,
      z: targetPos.z + (service === "police" ? 22 : -22)
    },
    yaw: 0,
    speed: 0,
    isObserver: true,
    sightRange: 34,
    sightHalfAngleRad: Math.PI / 3.2,
    canSeePlayer: false,
    arrestProgress: 0,
    cellId: state.activeCellId,
    active: true
  });

  if (stars >= 2) {
    ensureUnit({
      id: `${service}.patrol_2`,
      service,
      kind: "patrol",
      position: { x: 62, y: 0, z: service === "police" ? 26 : -56 },
      yaw: 0,
      speed: 0,
      isObserver: true,
      sightRange: 30,
      sightHalfAngleRad: Math.PI / 3.4,
      canSeePlayer: false,
      arrestProgress: 0,
      cellId: "pharmacy",
      active: true
    });
  }
  if (stars >= 3) {
    ensureUnit({
      id: `${service}.checkpoint_3`,
      service,
      kind: "checkpoint",
      position: { x: 0, y: 0, z: -26 },
      yaw: 0,
      speed: 0,
      isObserver: true,
      sightRange: 26,
      sightHalfAngleRad: Math.PI,
      canSeePlayer: false,
      arrestProgress: 0,
      cellId: "naaz",
      active: true
    });
  }
  if (stars >= 4) {
    ensureUnit({
      id: `${service}.barrier_4`,
      service,
      kind: "barrier",
      position: { x: 40, y: 0, z: 24.2 },
      yaw: Math.PI / 2,
      speed: 0,
      isObserver: false,
      sightRange: 0,
      sightHalfAngleRad: 0,
      canSeePlayer: false,
      arrestProgress: 0,
      cellId: "pharmacy",
      active: true
    });
  }
  if (stars >= 5) {
    ensureUnit({
      id: `${service}.searchlight_5`,
      service,
      kind: "searchlight",
      position: { x: 26, y: 0, z: -4 },
      yaw: 0,
      speed: 0,
      isObserver: true,
      sightRange: 44,
      sightHalfAngleRad: Math.PI / 7,
      canSeePlayer: false,
      arrestProgress: 0,
      cellId: "naaz",
      active: true,
      sweepAngle: 0
    });
  }
}

export function registerConfirmedIncident(
  state: SimCoreState,
  victimId: string,
  kind: "adult" | "deer",
  source: "vehicle" | "firearm",
  tick: number,
  incidentPos: Vec3
): void {
  // Double-check child protection before anything touches pursuit
  const actor = state.actors.find((a) => a.id === victimId);
  if (actor && !guardDamageAllowed(state, actor, source)) {
    return;
  }

  const p = state.pursuit;
  const requiredService: ServiceKind = kind === "deer" ? "ranger" : "police";

  // Dispatch rescue crew (NOT an observer!) for injured deer or adult assistance
  const rescueId = `rescue.${victimId}`;
  if (!p.units.some((u) => u.id === rescueId)) {
    p.units.push({
      id: rescueId,
      service: requiredService,
      kind: "rescue",
      position: { x: incidentPos.x + 8, y: 0, z: incidentPos.z + 6 },
      yaw: 0,
      speed: 0,
      isObserver: false, // Rescue crews are NEVER observers!
      sightRange: 0,
      sightHalfAngleRad: 0,
      canSeePlayer: false,
      arrestProgress: 0,
      cellId: state.activeCellId,
      active: true
    });
  }

  if (!p.active) {
    p.active = true;
    p.startTick = tick;
    p.elapsedSec = 0;
    p.deadlineSec = PURSUIT_DEADLINE_SEC;
    p.unseenSec = 0;
    p.stars = 1;
    p.lastResult = "none";
    p.victimIds = [victimId];
    p.activeServices = [requiredService];
  } else {
    // NEVER extend deadline!
    if (!p.activeServices.includes(requiredService)) {
      // Dispatch newly implicated service EVEN AT THE 5-STAR CAP
      p.activeServices.push(requiredService);
    }
    if (!p.victimIds.includes(victimId)) {
      p.victimIds.push(victimId);
      p.stars = Math.min(MAX_STARS, p.stars + 1);
    }
  }

  for (const svc of p.activeServices) {
    createServiceUnitsForStars(state, svc, p.stars, state.playerOnFoot ? state.playerTransform.position : state.jeep.position);
  }

  state.events.push({ type: "Injury", victim: victimId, kind, source, tick });
}

export function canObserverSeePlayer(
  unit: PursuitUnitState,
  playerPos: Vec3,
  colliders: readonly BuildingCollider[]
): boolean {
  if (!unit.active || !unit.isObserver) return false;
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

/**
 * Pure deterministic pursuit timing step.
 * Resolves capture/expiry FIRST, then updates unseen vs spotted state!
 */
export function advancePursuitClock(
  state: SimCoreState,
  dt: number,
  tick: number,
  playerPos: Vec3,
  colliders: readonly BuildingCollider[],
  forceAnySeenOverride?: boolean,
  bays: readonly ProtectedBay[] = []
): "active" | "escaped" | "caught" | "timeout" | "idle" {
  const p = state.pursuit;
  if (!p.active) return "idle";

  p.elapsedSec += dt;

  // 1. Check capture or expiry FIRST on every active tick
  const vehicleStoppedOrFoot = state.playerOnFoot || Math.abs(state.jeep.speed) < 1.2;
  let captured = false;

  for (const unit of p.units) {
    if (!unit.active) continue;
    if (unit.kind === "searchlight") {
      unit.sweepAngle = Math.sin(p.elapsedSec * 0.65) * 0.9;
    }

    // Move mobile police/ranger units toward player
    if (unit.kind === "jeep" || unit.kind === "patrol") {
      const dx = playerPos.x - unit.position.x;
      const dz = playerPos.z - unit.position.z;
      const d = Math.hypot(dx, dz);
      const maxSpd = unit.kind === "jeep" ? 9.5 : 8.2;
      if (d > ARREST_RANGE_M * 0.85) {
        const desiredYaw = Math.atan2(dx, dz);
        unit.yaw = wrapAngle(desiredYaw);
        unit.speed = lerp(unit.speed, maxSpd, Math.min(1, dt * 2.5));
        unit.position.x += Math.sin(unit.yaw) * unit.speed * dt;
        unit.position.z += Math.cos(unit.yaw) * unit.speed * dt;
      } else {
        unit.speed = lerp(unit.speed, 0, Math.min(1, dt * 5));
      }
    }

    if (unit.kind === "jeep" || unit.kind === "patrol") {
      for (const c of colliders) {
        const hit = resolveCircleAABBXZ(unit.position,1.2,c.bounds);
        if (hit.hit) {
          unit.position.x = hit.x;
          unit.position.z = hit.z;
        }
      }
      unit.position = clampAgainstProtectedBays(unit.position,1.2,bays);
    }

    // Arrest progress check
    if (unit.isObserver && (unit.kind === "jeep" || unit.kind === "patrol" || unit.kind === "checkpoint")) {
      const d = distXZ(unit.position, playerPos);
      if (d <= ARREST_RANGE_M && vehicleStoppedOrFoot && hasSolidLineOfSight(
        {...unit.position, y: 1.5}, {...playerPos, y: 1.2}, colliders)) {
        unit.arrestProgress = clamp(unit.arrestProgress + dt / p.arrestHoldSec, 0, 1);
        if (unit.arrestProgress >= 1) {
          captured = true;
        }
      } else {
        unit.arrestProgress = Math.max(0, unit.arrestProgress - dt * 1.5);
      }
    }
  }

  if (captured) {
    p.active = false;
    p.lastResult = "caught";
    p.units = [];
    state.events.push({ type: "PursuitEnded", result: "caught", tick });
    return "caught";
  }

  // Exact expiry tie fails even if unseen reaches 15 at the exact same tick (e.g. hiding from 165s -> 180s)
  if (p.elapsedSec >= p.deadlineSec - 1e-9) {
    p.active = false;
    p.lastResult = "timeout";
    p.units = [];
    state.events.push({ type: "PursuitEnded", result: "timeout", tick });
    return "timeout";
  }

  // 2. Observer visibility checks
  let anySeen = false;
  if (forceAnySeenOverride !== undefined) {
    anySeen = forceAnySeenOverride;
  } else {
    for (const unit of p.units) {
      unit.canSeePlayer = canObserverSeePlayer(unit, playerPos, colliders);
      if (unit.canSeePlayer) anySeen = true;
    }
  }

  p.anyObserverSeesPlayer = anySeen;
  if (anySeen) {
    p.unseenSec = 0;
  } else {
    p.unseenSec += dt;
    if (p.unseenSec >= p.escapeThresholdSec - 1e-9) {
      p.active = false;
      p.lastResult = "escaped";
      p.stars = 0;
      p.activeServices = [];
      p.victimIds = [];
      p.unseenSec = 0;
      p.units = [];
      state.events.push({ type: "PursuitEnded", result: "escaped", tick });
      return "escaped";
    }
  }

  return "active";
}

export function stepResponseSystem(
  state: SimCoreState,
  input: InputState,
  dt: number,
  tick: number,
  options: {
    inScene: boolean;
    inInterior: boolean;
    colliders: readonly BuildingCollider[];
    bays: readonly ProtectedBay[];
  }
): FirearmCheckResult {
  const { inScene, inInterior, colliders, bays } = options;

  // Firearm toggle/holster (stowed by default)
  const allowCheck = isFirearmAllowed(state, inScene, inInterior, bays);
  if (input.firearmHolsterPressed || !allowCheck.allowed) {
    state.firearmEquipped = false;
  } else if (input.firearmTogglePressed) {
    state.firearmEquipped = !state.firearmEquipped;
  }

  let aimingAtProtected = false;
  let aimHitTarget: { id: string; kind: "adult" | "deer" | "none"; position: Vec3 } | null = null;

  if (state.firearmEquipped && allowCheck.allowed) {
    const aimRes = findAimTarget(state, colliders, bays);
    aimingAtProtected = aimRes.aimingAtProtected;
    aimHitTarget = aimRes.target;

    if (input.firearmFirePressed) {
      if (aimRes.aimingAtProtected && aimRes.protectedBay?.childIds[0]) {
        // Hard block firing through occupied protected bays
        state.events.push({
          type: "ChildProtectionBlocked",
          entityId: aimRes.protectedBay.childIds[0],
          reason: "aim"
        });
      } else if (aimRes.target) {
        if (aimRes.target.kind === "adult") {
          const actor = state.actors.find((a) => a.id === aimRes.target!.id);
          if (actor && guardDamageAllowed(state, actor, "firearm")) {
            actor.injured = true;
            actor.pose = "injure";
            registerConfirmedIncident(state, actor.id, "adult", "firearm", tick, actor.position);
          }
        } else {
          const deer = state.wildlife.find((w) => w.id === aimRes.target!.id);
          if (deer && !deer.injured) {
            deer.injured = true;
            deer.rescueDispatched = true;
            registerConfirmedIncident(state, deer.id, "deer", "firearm", tick, deer.position);
          }
        }
      }
    }
  }

  // Adult pedestrian vehicle collision detection (children are ALWAYS protected!)
  if (!state.playerOnFoot && Math.abs(state.jeep.speed) > 2.2) {
    for (const actor of state.actors) {
      if (actor.inVehicle || actor.role === "lead" || actor.injured) continue;
      if (distXZ(state.jeep.position, actor.position) < 1.85) {
        if (guardDamageAllowed(state, actor, "vehicle")) {
          actor.injured = true;
          actor.pose = "injure";
          registerConfirmedIncident(state, actor.id, "adult", "vehicle", tick, actor.position);
        }
      }
    }
  }

  const playerPos = state.playerOnFoot ? state.playerTransform.position : state.jeep.position;
  advancePursuitClock(state, dt, tick, playerPos, colliders, undefined, bays);

  return {
    allowed: allowCheck.allowed,
    blockedReason: allowCheck.reason,
    aimingAtProtected,
    aimHitTarget
  };
}
