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
import { isPhysicsDriven, noteSimTick } from "../vehicles/physicsRegistry";
import { NOORABAD_BUILDINGS } from "../world/noorabad";
import {
  MAX_STARS,
  canObserverSeePlayer,
  findPoliceSpawn,
  getPoliceStatsForStars,
  planPoliceMove,
  policeCarsForStars,
  pursuitMemory,
  resetPursuitMemory
} from "./policeDriver";

export { MAX_STARS, canObserverSeePlayer, getPoliceStatsForStars, policeCarsForStars };

export const PURSUIT_DEADLINE_SEC = 180;
export const PURSUIT_ESCAPE_SEC = 15;
export const ARREST_RANGE_M = 5.0;
/** A fresh chase cannot detain anyone for this long. */
export const CHASE_GRACE_SEC = 6;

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

/**
 * Brings the number of working police cars up to what the star level calls for.
 * Wrecked cars are only replaced when the chase escalates.
 */
function dispatchPolice(
  state: SimCoreState,
  targetPos: Vec3,
  spawnOverride?: Vec3
): PursuitUnitState | undefined {
  const p = state.pursuit;
  const memory = pursuitMemory(p);
  const stats = getPoliceStatsForStars(p.stars);
  const wanted = policeCarsForStars(p.stars);
  const cars = () => p.units.filter((u) => u.kind === "jeep");

  for (let n = 1; cars().filter((u) => !u.wrecked).length < wanted && n <= 9; n++) {
    const id = `police.jeep_${n}`;
    if (memory.retired.has(id) || p.units.some((u) => u.id === id)) continue;
    const pos = spawnOverride && cars().length === 0
      ? { ...spawnOverride }
      : findPoliceSpawn(
          targetPos,
          cars().map((u) => u.position),
          NOORABAD_BUILDINGS,
          cars().length === 0 ? 22 : 36
        );
    p.units.push({
      id,
      service: "police",
      kind: "jeep",
      position: pos,
      yaw: Math.atan2(targetPos.x - pos.x, targetPos.z - pos.z),
      speed: 0,
      isObserver: true,
      sightRange: stats.sightRange,
      sightHalfAngleRad: stats.sightHalfAngleRad,
      canSeePlayer: false,
      arrestProgress: 0,
      cellId: state.activeCellId,
      active: true
    });
  }
  memory.dispatchedStars = p.stars;

  for (const u of cars()) {
    if (u.wrecked) continue;
    u.sightRange = stats.sightRange;
    u.sightHalfAngleRad = stats.sightHalfAngleRad;
    u.active = true;
    u.isObserver = true;
  }
  memory.lastKnown = { ...targetPos };
  return cars()[0];
}

/**
 * Starts an immediate playable chase (Quick Chase mode) with zero victims,
 * zero injuries and one police jeep behind the player.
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

  const memory = resetPursuitMemory(p);
  memory.graceSec = CHASE_GRACE_SEC;
  memory.hadContact = true;

  const policePos = spawnPos ?? { x: targetPos.x - 20, y: 0, z: targetPos.z };
  const police = dispatchPolice(state, targetPos, policePos)!;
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
    resetPursuitMemory(p);
    p.units = p.units.filter((u) => u.kind === "rescue");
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
  dispatchPolice(state, targetPos);

  state.events.push({ type: "Injury", victim: victimId, kind, source, tick });
}

function moveKinematicPolice(
  state: SimCoreState,
  unit: PursuitUnitState,
  dt: number,
  playerPos: Vec3,
  colliders: readonly BuildingCollider[],
  bays: readonly ProtectedBay[]
): void {
  const p = state.pursuit;
  unit.rotation = undefined;
  const plan = planPoliceMove(state, unit, playerPos, colliders, bays);
  const slow = state.playerOnFoot || Math.abs(state.jeep.speed) < 1.2;
  const standOff = slow ? ARREST_RANGE_M * 0.85 : 6.2;
  const sweep = () => Math.sin(p.elapsedSec * (0.9 + p.stars * 0.16)) * 0.45;
  const approach = (target: number) => {
    unit.speed += clamp(target - unit.speed, -14 * dt, 8 * dt);
  };

  if (plan.seesPlayer && distXZ(unit.position, playerPos) <= standOff) {
    approach(slow ? 0 : Math.min(plan.speed, Math.abs(state.jeep.speed)));
    unit.sweepAngle = 0;
  } else if (plan.speed < 0.1) {
    approach(0);
    unit.sweepAngle = sweep();
  } else {
    const turnStep = wrapAngle(Math.atan2(plan.aim.x - unit.position.x, plan.aim.z - unit.position.z) - unit.yaw);
    const maxTurnRate = lerp(3.8, 2.6, clamp(unit.speed / 20, 0, 1));
    unit.yaw = wrapAngle(unit.yaw + clamp(turnStep, -dt * maxTurnRate, dt * maxTurnRate));
    approach(plan.speed * clamp(1 - Math.abs(turnStep) * 0.5, 0.3, 1));
    unit.position.x += Math.sin(unit.yaw) * unit.speed * dt;
    unit.position.z += Math.cos(unit.yaw) * unit.speed * dt;
    unit.sweepAngle = 0;
  }

  // Keep clear of the player jeep and of the other police cars.
  const others: Vec3[] = p.units.filter((u) => u !== unit && u.kind === "jeep").map((u) => u.position);
  if (!state.playerOnFoot) others.push(state.jeep.position);
  for (const o of others) {
    const vx = unit.position.x - o.x;
    const vz = unit.position.z - o.z;
    const vd = Math.hypot(vx, vz);
    const minVehicleSep = 4.1;
    if (vd < minVehicleSep) {
      const nx = vd > 1e-4 ? vx / vd : -Math.sin(state.jeep.yaw);
      const nz = vd > 1e-4 ? vz / vd : -Math.cos(state.jeep.yaw);
      unit.position.x = o.x + nx * minVehicleSep;
      unit.position.z = o.z + nz * minVehicleSep;
      unit.speed *= 0.5;
      if (o === state.jeep.position && Math.abs(state.jeep.speed) > 1.0) {
        state.jeep.suspensionVel -= 0.75;
      }
    }
  }

  for (const c of colliders) {
    const hit = resolveCircleAABBXZ(unit.position, 1.25, c.bounds);
    if (hit.hit) {
      unit.position.x = hit.x;
      unit.position.z = hit.z;
      if (plan.seesPlayer || pursuitMemory(p).hadContact) {
        unit.yaw = wrapAngle(unit.yaw + 0.35 * dt * 10);
      } else {
        // Do not cheat around solid cover when the player was never seen; hold & sweep the corner
        unit.speed = 0;
        unit.sweepAngle = sweep();
      }
    }
  }
  unit.position = clampAgainstProtectedBays(unit.position, 1.25, bays);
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
  const memory = pursuitMemory(p);

  for (const unit of p.units) {
    if (!unit.active || unit.wrecked) continue;

    // Cars without a rigid body (fallback / tests) are moved here; the others by the physics world.
    if (unit.kind === "jeep") {
      unit.sightRange = stats.sightRange;
      unit.sightHalfAngleRad = stats.sightHalfAngleRad;
      if (!isPhysicsDriven(unit)) {
        moveKinematicPolice(state, unit, Math.min(dt, 0.1), playerPos, colliders, bays);
      }
    }

    // Arrest progress check (never through solid walls, never in the opening seconds)
    if (unit.isObserver && unit.kind === "jeep") {
      const d = distXZ(unit.position, playerPos);
      if (p.elapsedSec >= memory.graceSec && d <= ARREST_RANGE_M && vehicleStoppedOrFoot && hasSolidLineOfSight(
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
    memory.lastKnown = { ...playerPos };
    memory.hadContact = true;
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

/** Is a point inside the jeep's footprint (plus the body it would strike)? */
function jeepStrikes(jeep: SimCoreState["jeep"], target: Vec3, pad: number): boolean {
  const dx = target.x - jeep.position.x;
  const dz = target.z - jeep.position.z;
  const lon = dx * Math.sin(jeep.yaw) + dz * Math.cos(jeep.yaw);
  const lat = dx * Math.cos(jeep.yaw) - dz * Math.sin(jeep.yaw);
  return Math.abs(lon) < 1.95 + pad && Math.abs(lat) < 0.9 + pad;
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

  // Searle-informed vehicle-to-body momentum transfer: crisp forward projection + modest low hood-wrap loft
  const fwdLaunch = clamp(spd * (isDeer ? 0.56 : 0.62), 2.2, 9.8);
  const lateralDeflect = side * clamp(spd * 0.22 + 1.1, 1.2, 3.0);
  const loftVy = clamp(spd * (isDeer ? 0.16 : 0.14) + (isDeer ? 0.75 : 0.55), 1.0, 2.35);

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
  noteSimTick(state, tick);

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
      if (jeepStrikes(state.jeep, actor.position, 0.3)) {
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
      if (jeepStrikes(state.jeep, w.position, 0.45)) {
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
      dispatchPolice(state, state.jeep.position);
    }
  }

  // Stars raised from outside (scoring, scripted beats) bring more cars too.
  if (state.pursuit.active && state.pursuit.stars > pursuitMemory(state.pursuit).dispatchedStars) {
    dispatchPolice(state, state.playerOnFoot ? state.playerTransform.position : state.jeep.position);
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
