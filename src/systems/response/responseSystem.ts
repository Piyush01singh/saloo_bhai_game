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

// Last known player position per pursuit object for smart single-unit search without extra vehicles.
const lastKnownTargets = new WeakMap<object, Vec3>();

export function getPoliceStatsForStars(stars: number): {
  maxSpeed: number;
  accelRate: number;
  sightRange: number;
  sightHalfAngleRad: number;
} {
  const s = clamp(stars, 1, MAX_STARS);
  return {
    maxSpeed: 9.5 + (s - 1) * 1.25,               // 9.5 -> 14.5 m/s
    accelRate: 2.6 + (s - 1) * 0.55,              // sharper closing speed
    sightRange: 34 + (s - 1) * 5,                 // 34 -> 54 m
    sightHalfAngleRad: Math.PI / 3.2 + (s - 1) * 0.11 // wider search cone
  };
}

function ensureSinglePoliceUnit(
  state: SimCoreState,
  stars: number,
  targetPos: Vec3,
  spawnOverride?: Vec3
): PursuitUnitState {
  const stats = getPoliceStatsForStars(stars);
  // Enforce Phase 16: strictly ONE vehicle unit ("police.jeep_1") across all stars & services.
  state.pursuit.units = state.pursuit.units.filter(
    (u) => u.id === "police.jeep_1" || u.kind === "rescue"
  );

  let police = state.pursuit.units.find((u) => u.id === "police.jeep_1");
  if (!police) {
    const pos = spawnOverride
      ? { ...spawnOverride }
      : { x: targetPos.x - 24, y: 0, z: targetPos.z + 2.0 };
    const dx = targetPos.x - pos.x;
    const dz = targetPos.z - pos.z;
    police = {
      id: "police.jeep_1",
      service: "police",
      kind: "jeep",
      position: pos,
      yaw: Math.atan2(dx, dz),
      speed: 0,
      isObserver: true,
      sightRange: stats.sightRange,
      sightHalfAngleRad: stats.sightHalfAngleRad,
      canSeePlayer: false,
      arrestProgress: 0,
      cellId: state.activeCellId,
      active: true
    };
    state.pursuit.units.push(police);
  } else {
    police.sightRange = stats.sightRange;
    police.sightHalfAngleRad = stats.sightHalfAngleRad;
    police.active = true;
    police.isObserver = true;
  }

  lastKnownTargets.set(state.pursuit, { ...targetPos });
  return police;
}

/**
 * Starts an immediate playable single-police-jeep chase (Quick Chase mode)
 * with zero victims, zero injuries, and strictly two vehicles total.
 */
export function startQuickPursuit(
  state: SimCoreState,
  tick: number,
  spawnPos?: Vec3
): void {
  const targetPos = state.playerOnFoot ? state.playerTransform.position : state.jeep.position;
  const p = state.pursuit;
  p.active = true;
  p.startTick = tick;
  p.elapsedSec = 0;
  p.deadlineSec = PURSUIT_DEADLINE_SEC;
  p.unseenSec = 0;
  p.stars = 1;
  p.lastResult = "none";
  p.victimIds = [];
  p.activeServices = ["police"];
  p.anyObserverSeesPlayer = true;
  p.units = [];

  const policePos = spawnPos ?? { x: targetPos.x - 20, y: 0, z: targetPos.z };
  const police = ensureSinglePoliceUnit(state, 1, targetPos, policePos);
  police.speed = 6.5;
  police.canSeePlayer = true;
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

  // Dispatch on-foot / radio wildlife rescue responder (NOT a vehicle and NOT an observer!)
  const rescueId = `rescue.${victimId}`;
  if (!p.units.some((u) => u.id === rescueId)) {
    p.units.push({
      id: rescueId,
      service: requiredService,
      kind: "rescue",
      position: { x: incidentPos.x + 2.6, y: 0, z: incidentPos.z + 2.2 },
      yaw: Math.atan2(-2.6, -2.2),
      speed: 0,
      isObserver: false, // Rescue responders are NEVER observers!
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
      // Implicate newly involved service (radio wildlife response) EVEN AT 5-STAR CAP without spawning extra vehicles
      p.activeServices.push(requiredService);
    }
    if (!p.victimIds.includes(victimId)) {
      p.victimIds.push(victimId);
      p.stars = Math.min(MAX_STARS, p.stars + 1);
    }
  }

  const targetPos = state.playerOnFoot ? state.playerTransform.position : state.jeep.position;
  ensureSinglePoliceUnit(state, p.stars, targetPos);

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
  const stats = getPoliceStatsForStars(p.stars);

  for (const unit of p.units) {
    if (!unit.active) continue;

    // Move the single marked police jeep toward live player (if seen) or last-known position (smart search!)
    if (unit.kind === "jeep") {
      unit.sightRange = stats.sightRange;
      unit.sightHalfAngleRad = stats.sightHalfAngleRad;
      const seesLive = canObserverSeePlayer(unit, playerPos, colliders);
      if (seesLive) {
        lastKnownTargets.set(p, { ...playerPos });
      }
      const target = seesLive ? playerPos : lastKnownTargets.get(p) ?? playerPos;
      const dx = target.x - unit.position.x;
      const dz = target.z - unit.position.z;
      const d = Math.hypot(dx, dz);
      const searchSpeed = seesLive ? stats.maxSpeed : stats.maxSpeed * 0.78;
      // Keep cinematic standoff spacing while player is rolling; close in to arrest when slowed/on foot
      const desiredStandOff = vehicleStoppedOrFoot ? ARREST_RANGE_M * 0.85 : 6.2;
      if (d > desiredStandOff) {
        const desiredYaw = Math.atan2(dx, dz);
        const turnStep = wrapAngle(desiredYaw - unit.yaw);
        const maxTurnRate = lerp(3.8, 2.2, clamp(unit.speed / 16, 0, 1));
        unit.yaw = wrapAngle(unit.yaw + clamp(turnStep, -dt * maxTurnRate, dt * maxTurnRate));
        unit.speed = lerp(unit.speed, searchSpeed, Math.min(1, dt * stats.accelRate));
        unit.position.x += Math.sin(unit.yaw) * unit.speed * dt;
        unit.position.z += Math.cos(unit.yaw) * unit.speed * dt;
      } else {
        unit.speed = lerp(unit.speed, vehicleStoppedOrFoot ? 0 : Math.min(searchSpeed, Math.abs(state.jeep.speed)), Math.min(1, dt * 5));
        if (!seesLive) {
          // Sweep search cone at last-known corner when player hides
          unit.sweepAngle = Math.sin(p.elapsedSec * (0.9 + p.stars * 0.16)) * 0.45;
        } else {
          unit.sweepAngle = 0;
        }
      }

      // Physical two-vehicle separation so the police jeep never clips into the player jeep or chase camera
      if (!state.playerOnFoot) {
        const vx = unit.position.x - state.jeep.position.x;
        const vz = unit.position.z - state.jeep.position.z;
        const vd = Math.hypot(vx, vz);
        const minVehicleSep = 4.1;
        if (vd < minVehicleSep) {
          const nx = vd > 1e-4 ? vx / vd : -Math.sin(state.jeep.yaw);
          const nz = vd > 1e-4 ? vz / vd : -Math.cos(state.jeep.yaw);
          unit.position.x = state.jeep.position.x + nx * minVehicleSep;
          unit.position.z = state.jeep.position.z + nz * minVehicleSep;
          unit.speed *= 0.5;
          if (Math.abs(state.jeep.speed) > 1.0) {
            state.jeep.suspensionVel -= 0.75;
          }
        }
      }

      for (const c of colliders) {
        const hit = resolveCircleAABBXZ(unit.position, 1.25, c.bounds);
        if (hit.hit) {
          unit.position.x = hit.x;
          unit.position.z = hit.z;
          if (seesLive) {
            unit.yaw = wrapAngle(unit.yaw + 0.35 * dt * 10);
          } else {
            // Do not cheat around solid cover when LOS is broken; hold & sweep the corner
            unit.speed = 0;
            unit.sweepAngle = Math.sin(p.elapsedSec * (0.9 + p.stars * 0.16)) * 0.45;
          }
        }
      }
      unit.position = clampAgainstProtectedBays(unit.position, 1.25, bays);
    }

    // Arrest progress check (single police jeep only; never through solid walls!)
    if (unit.isObserver && unit.kind === "jeep") {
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

function launchFromJeepImpact(
  jeep: SimCoreState["jeep"],
  targetPos: Vec3,
  isDeer: boolean
): { vel: Vec3; spin: number; initialPos: Vec3 } {
  const spd = Math.abs(jeep.speed);
  const dirSign = jeep.speed >= 0 ? 1 : -1;
  const fwdX = Math.sin(jeep.yaw) * dirSign;
  const fwdZ = Math.cos(jeep.yaw) * dirSign;
  const rightX = Math.cos(jeep.yaw);
  const rightZ = -Math.sin(jeep.yaw);

  const dx = targetPos.x - jeep.position.x;
  const dz = targetPos.z - jeep.position.z;
  const side = dx * rightX + dz * rightZ >= 0 ? 1 : -1;

  // Searle-informed vehicle-to-body momentum transfer: forward projection + slight hood wrap loft + side deflection
  const fwdLaunch = clamp(spd * (isDeer ? 0.68 : 0.74), 2.4, 12.5);
  const lateralDeflect = side * clamp(spd * 0.24 + 1.25, 1.4, 3.6);
  const loftVy = clamp(spd * (isDeer ? 0.34 : 0.28) + (isDeer ? 1.6 : 1.15), 1.9, 5.2);

  // Move slightly clear of the bumper immediately so the body never rides inside the grille
  const initialPos: Vec3 = {
    x: jeep.position.x + fwdX * 1.95 + rightX * side * (isDeer ? 0.75 : 0.9),
    y: isDeer ? 0.38 : 0.32,
    z: jeep.position.z + fwdZ * 1.95 + rightZ * side * (isDeer ? 0.75 : 0.9)
  };
  return {
    vel: {
      x: fwdX * fwdLaunch + rightX * lateralDeflect,
      y: loftVy,
      z: fwdZ * fwdLaunch + rightZ * lateralDeflect
    },
    spin: side * clamp(spd * 0.65 + 2.2, 2.8, 9.5),
    initialPos
  };
}

function stepEntityImpact(
  entity: { position: Vec3; yaw: number; impactVel?: Vec3; impactSpin?: number; impactTime?: number },
  dt: number,
  radius: number,
  colliders: readonly BuildingCollider[],
  bays: readonly ProtectedBay[]
): void {
  if (!entity.impactVel) return;
  entity.impactTime = (entity.impactTime ?? 0) + dt;
  const v = entity.impactVel;
  const GRAVITY = -9.81;
  const ASPHALT_MU = 0.66; // Wet asphalt sliding drag coefficient

  v.y += GRAVITY * dt;
  entity.position.x += v.x * dt;
  entity.position.y += v.y * dt;
  entity.position.z += v.z * dt;

  // Ground contact: damped bounce & Coulomb friction slide
  if (entity.position.y <= 0) {
    entity.position.y = 0;
    if (v.y < -1.1) {
      v.y = -v.y * 0.24;
      v.x *= 0.82;
      v.z *= 0.82;
      entity.impactSpin = (entity.impactSpin ?? 0) * 0.68;
    } else {
      v.y = 0;
      const horiz = Math.hypot(v.x, v.z);
      if (horiz > 0.08) {
        const decel = ASPHALT_MU * 9.81 * dt;
        const scale = Math.max(0, horiz - decel) / horiz;
        v.x *= scale;
        v.z *= scale;
        entity.impactSpin = (entity.impactSpin ?? 0) * Math.max(0, 1 - dt * 5.2);
      } else {
        entity.impactVel = undefined;
        entity.impactSpin = 0;
      }
    }
  }

  // Clamp cleanly against solid walls and protected children's bays
  for (const c of colliders) {
    const hit = resolveCircleAABBXZ(entity.position, radius, c.bounds);
    if (hit.hit) {
      entity.position.x = hit.x;
      entity.position.z = hit.z;
      v.x *= -0.25;
      v.z *= -0.25;
    }
  }
  const safe = clampAgainstProtectedBays(entity.position, radius, bays);
  entity.position.x = safe.x;
  entity.position.z = safe.z;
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
      if (distXZ(state.jeep.position, actor.position) < 1.95) {
        if (guardDamageAllowed(state, actor, "vehicle")) {
          const launch = launchFromJeepImpact(state.jeep, actor.position, false);
          let safeStart = launch.initialPos;
          for (const c of colliders) {
            const hit = resolveCircleAABBXZ(safeStart, 0.45, c.bounds);
            if (hit.hit) { safeStart.x = hit.x; safeStart.z = hit.z; }
          }
          safeStart = clampAgainstProtectedBays(safeStart, 0.45, bays);
          actor.injured = true;
          actor.pose = "injure";
          actor.position = safeStart;
          actor.impactVel = launch.vel;
          actor.impactSpin = launch.spin;
          actor.impactTime = 0;
          state.jeep.speed *= 0.62;
          state.jeep.suspensionVel -= 1.45;
          state.jeep.pitch = clamp(state.jeep.pitch + 0.032, -0.095, 0.095);
          registerConfirmedIncident(state, actor.id, "adult", "vehicle", tick, actor.position);
        }
      }
    }

    // Deer vehicle collision detection: realistic knockback, tumble, rescue & police pursuit!
    for (const w of state.wildlife) {
      if (w.kind !== "deer" || w.injured) continue;
      if (distXZ(state.jeep.position, w.position) < 2.15) {
        const launch = launchFromJeepImpact(state.jeep, w.position, true);
        let safeStart = launch.initialPos;
        for (const c of colliders) {
          const hit = resolveCircleAABBXZ(safeStart, 0.55, c.bounds);
          if (hit.hit) { safeStart.x = hit.x; safeStart.z = hit.z; }
        }
        safeStart = clampAgainstProtectedBays(safeStart, 0.55, bays);
        w.injured = true;
        w.rescueDispatched = true;
        w.position = safeStart;
        w.impactVel = launch.vel;
        w.impactSpin = launch.spin;
        w.impactTime = 0;
        state.jeep.speed *= 0.56;
        state.jeep.suspensionVel -= 1.85;
        state.jeep.pitch = clamp(state.jeep.pitch + 0.045, -0.095, 0.095);
        registerConfirmedIncident(state, w.id, "deer", "vehicle", tick, w.position);
      }
    }
  }

  // Advance post-impact ballistic flight, ground bounce & wet-asphalt slide for injured adults and deer
  for (const actor of state.actors) {
    if (actor.injured && actor.impactVel) {
      stepEntityImpact(actor, dt, 0.45, colliders, bays);
    }
  }
  for (const w of state.wildlife) {
    if (w.injured && w.impactVel) {
      stepEntityImpact(w, dt, 0.55, colliders, bays);
    }
  }

  // Original fictional Old Studio / Film Industry District rival chase trigger
  // (Strictly preserves the 2-vehicle cap: reuses single pursuit jeep, zero real-world criminal figures!)
  if (
    !state.playerOnFoot &&
    !state.facts.has("studio_rival_triggered") &&
    state.jeep.position.x >= 122 &&
    state.jeep.position.x <= 165 &&
    state.jeep.position.z >= 6 &&
    state.jeep.position.z <= 40 &&
    Math.abs(state.jeep.speed) > 1.5
  ) {
    state.facts.add("studio_rival_triggered");
    if (!state.pursuit.active) {
      startQuickPursuit(state, tick, { x: state.jeep.position.x - 20, y: 0, z: state.jeep.position.z });
    } else {
      state.pursuit.stars = Math.min(MAX_STARS, Math.max(state.pursuit.stars, 2));
      ensureSinglePoliceUnit(state, state.pursuit.stars, state.jeep.position);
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
