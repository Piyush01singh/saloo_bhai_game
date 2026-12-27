import type {
  ActorState,
  BuildingCollider,
  InputState,
  Lead,
  ProtectedBay,
  SeatId,
  Vec3
} from "../../contracts";
import type { SimCoreState } from "../../simulation";
import {
  clamp,
  distXZ,
  forwardFromYaw,
  pointInAABBXZ,
  resolveCircleAABBXZ,
  rightFromYaw,
  segmentIntersectsAABB,
  wrapAngle
} from "../../simulation";
import { FOOTPATH_WALKER_SPECS } from "../world/noorabad";

export const PLAYER_RADIUS = 0.42;
export const WALK_SPEED = 2.9;
export const JOG_SPEED = 5.4;
export const DOOR_INTERACT_RANGE = 3.2;

/**
 * Seat local offsets relative to jeep center (right-handed Y-up: +Z forward, +X left, -X right).
 * Note: Indian right-hand drive jeep! Driver sits on the RIGHT side (-X), front passenger on LEFT (+X).
 */
export const JEEP_SEAT_OFFSETS: Record<SeatId, Vec3> = {
  driver: { x: -0.46, y: 0.72, z: 0.1 },
  front_passenger: { x: 0.46, y: 0.72, z: 0.1 },
  rear_left: { x: 0.44, y: 0.78, z: -0.95 }
};

export const JEEP_DOOR_OFFSETS: Record<SeatId, Vec3> = {
  driver: { x: -1.72, y: 0, z: 0.1 },
  front_passenger: { x: 1.72, y: 0, z: 0.1 },
  rear_left: { x: 1.72, y: 0, z: -1.05 }
};

export function localToWorld(origin: Vec3, yaw: number, local: Vec3): Vec3 {
  const fwd = forwardFromYaw(yaw);
  const right = rightFromYaw(yaw);
  return {
    x: origin.x + fwd.x * local.z - right.x * local.x,
    y: origin.y + local.y,
    z: origin.z + fwd.z * local.z - right.z * local.x
  };
}

/**
 * Hard simulation rule: children are ambient only.
 * They can NEVER be damaged, targeted, locked, or injured — even if a barrier fails.
 */
export function isProtectedEntity(actor: ActorState): boolean {
  return (
    actor.protected ||
    actor.ageGroup === "child" ||
    actor.role === "child_sleeper" ||
    actor.role === "child_bystander"
  );
}

/**
 * Enforces protected status BEFORE any damage is possible.
 * Returns true if damage is allowed, false if blocked (and records a ChildProtectionBlocked event).
 */
export function guardDamageAllowed(
  state: SimCoreState,
  actor: ActorState
): boolean {
  if (isProtectedEntity(actor)) {
    state.events.push({
      type: "ChildProtectionBlocked",
      entityId: actor.id,
      reason: "vehicle"
    });
    return false;
  }
  return true;
}

/**
 * Blocks movement into occupied protected bays (rails/bollards intercept unsafe movement).
 */
export function clampAgainstProtectedBays(
  pos: Vec3,
  radius: number,
  bays: readonly ProtectedBay[],
  onBlocked?: (bayId: string) => void
): Vec3 {
  let out = { ...pos };
  for (const bay of bays) {
    if (!bay.hasRail && !bay.hasChildren) continue;
    const res = resolveCircleAABBXZ(out, radius, bay.bounds);
    if (res.hit) {
      out.x = res.x;
      out.z = res.z;
      onBlocked?.(bay.id);
    }
  }
  return out;
}

export function getLeadActor(state: SimCoreState, lead: Lead): ActorState | undefined {
  return state.actors.find((a) => a.id === `lead.${lead}`);
}

export function isLeadSeated(state: SimCoreState, lead: Lead): boolean {
  return Object.values(state.jeep.seats).includes(lead);
}

export function seatAllParty(state: SimCoreState, lead: Lead, party: readonly Lead[]): void {
  state.jeep.seats.driver = lead;
  state.jeep.seats.front_passenger = party[0] ?? null;
  state.jeep.seats.rear_left = party[1] ?? null;
  state.playerOnFoot = false;
  syncSeatedActors(state);
}

export function syncSeatedActors(state: SimCoreState): void {
  const jeep = state.jeep;
  const seatEntries = Object.entries(jeep.seats) as [SeatId, Lead | null][];
  for (const [seatId, lead] of seatEntries) {
    if (!lead) continue;
    const actor = getLeadActor(state, lead);
    if (!actor) continue;
    actor.inVehicle = true;
    actor.seat = seatId;
    actor.pose = "sit";
    actor.position = localToWorld(jeep.position, jeep.yaw, JEEP_SEAT_OFFSETS[seatId]);
    actor.yaw = jeep.yaw;
    // Passengers look into turns slightly
    actor.gazeYaw = clamp(jeep.steerAngle * 0.45, -0.35, 0.35);
    actor.gazePitch = jeep.braking ? 0.12 : 0;
    if (seatId === "driver" && state.playerOnFoot === false) {
      state.playerTransform = {
        position: { ...jeep.position },
        yaw: jeep.yaw
      };
    }
  }
}

export function canBoardJeep(state: SimCoreState): boolean {
  if (!state.playerOnFoot) return false;
  if (Math.abs(state.jeep.speed) > 1.2) return false;
  const doorPos = localToWorld(state.jeep.position, state.jeep.yaw, JEEP_DOOR_OFFSETS.driver);
  const distToJeep = Math.min(
    distXZ(state.playerTransform.position, doorPos),
    distXZ(state.playerTransform.position, state.jeep.position)
  );
  return distToJeep <= DOOR_INTERACT_RANGE + 1.2;
}

export function tryBoardJeep(state: SimCoreState): boolean {
  if (!canBoardJeep(state)) return false;

  // Reserve driver seat for active player lead and recover companions safely off-camera
  const lead = state.playerLead;
  state.jeep.seats.driver = lead;
  const others: Lead[] = (["kabir", "meera", "raghu"] as Lead[]).filter((l) => l !== lead);
  if (!state.jeep.seats.front_passenger || state.jeep.seats.front_passenger === lead) {
    state.jeep.seats.front_passenger = others[0];
  }
  if (!state.jeep.seats.rear_left || state.jeep.seats.rear_left === lead) {
    state.jeep.seats.rear_left = others[1];
  }
  state.playerOnFoot = false;
  state.jeep.handbrake = 0; // Release parking brake so driving responds immediately
  syncSeatedActors(state);
  return true;
}

// Local bounds include the mirrors, wheel arches, bumpers and rear spare.
// Transforming the player into jeep space keeps the corners rounded at any yaw.
const JEEP_BODY = { minX: -1.19, maxX: 1.19, minZ: -2.2, maxZ: 2.13, minY: 0, maxY: 2.1 };

function jeepSpace(pos: Vec3, jeep: SimCoreState["jeep"]): Vec3 {
  const dx = pos.x - jeep.position.x, dz = pos.z - jeep.position.z;
  const c = Math.cos(jeep.yaw), s = Math.sin(jeep.yaw);
  return { x: dx * c - dz * s, y: pos.y - jeep.position.y, z: dx * s + dz * c };
}

export function jeepObstructsView(from: Vec3, to: Vec3, jeep: SimCoreState["jeep"]): boolean {
  return segmentIntersectsAABB(jeepSpace(from, jeep), jeepSpace(to, jeep), JEEP_BODY) !== null;
}

function clearJeep(pos: Vec3, jeep: SimCoreState["jeep"]): Vec3 {
  const local = jeepSpace(pos, jeep);
  const contact = resolveCircleAABBXZ(local, PLAYER_RADIUS + 0.06, JEEP_BODY);
  if (!contact.hit) return pos;
  const point = localToWorld(jeep.position, jeep.yaw, { x: contact.x, y: 0, z: contact.z });
  return { ...point, y: pos.y };
}

/** Traffic and police are solid to someone on foot. */
function clearVehicles(pos: Vec3, state: SimCoreState): Vec3 {
  let out = pos;
  const solid = (p: Vec3, yaw: number, halfW: number, halfL: number) => {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const dx = out.x - p.x;
    const dz = out.z - p.z;
    const local = { x: dx * c - dz * s, y: 0, z: dx * s + dz * c };
    const hit = resolveCircleAABBXZ(local, PLAYER_RADIUS, { minX: -halfW, maxX: halfW, minY: 0, maxY: 3, minZ: -halfL, maxZ: halfL });
    if (hit.hit) out = { x: p.x + hit.x * c + hit.z * s, y: out.y, z: p.z - hit.x * s + hit.z * c };
  };
  for (const t of state.traffic) solid(t.position, t.yaw, t.width / 2, t.length / 2);
  for (const u of [...state.pursuit.units, ...state.gang.units]) if (u.active && u.kind === "jeep") solid(u.position, u.yaw, 0.95, 1.95);
  return out;
}

function clearOfWorld(pos: Vec3, colliders: readonly BuildingCollider[], bays: readonly ProtectedBay[]): boolean {
  const radius = PLAYER_RADIUS - 1e-6;
  return pos.x >= -45 && pos.x <= 195 && pos.z >= -125 && pos.z <= 65 &&
    !colliders.some(c => resolveCircleAABBXZ(pos, radius, c.bounds).hit) &&
    !bays.some(b => (b.hasRail || b.hasChildren) && resolveCircleAABBXZ(pos, radius, b.bounds).hit);
}

export function tryExitJeep(
  state: SimCoreState,
  colliders: readonly BuildingCollider[],
  bays: readonly ProtectedBay[]
): boolean {
  if (state.playerOnFoot) return false;
  if (Math.abs(state.jeep.speed) > 1.2) return false;

  // Leave the seat occupied when both sides are obstructed.
  const exitPos = Object.values(JEEP_DOOR_OFFSETS)
    .map(offset => localToWorld(state.jeep.position, state.jeep.yaw, offset))
    .find(pos => clearOfWorld(pos, colliders, bays));
  if (!exitPos) return false;
  state.jeep.speed = 0;
  state.jeep.handbrake = 1;
  state.jeep.seats.driver = null;
  state.playerOnFoot = true;
  state.playerTransform = {
    position: { x: exitPos.x, y: 0, z: exitPos.z },
    yaw: state.jeep.yaw
  };
  const actor = getLeadActor(state, state.playerLead);
  if (actor) {
    actor.inVehicle = false;
    actor.seat = undefined;
    actor.pose = "stand";
    actor.position = { ...state.playerTransform.position };
    actor.yaw = state.playerTransform.yaw;
  }
  return true;
}

/** People notice late and are not athletes: easy to miss at town speed, easy to hit when racing. */
const DODGE_SPEED = 3.4;
const DODGE_NOTICE_SEC = 0.45;

function approach(value: number, goal: number, step: number): number {
  return value + clamp(goal - value, -step, step);
}

interface Threat {
  position: Vec3;
  yaw: number;
  speed: number;
  angularVel?: number;
}

/**
 * If a jeep is about to reach this adult, sidestep out of its path.
 * Returns true while they are busy getting out of the way.
 */
function jumpClear(
  jeep: Threat,
  actor: ActorState,
  dt: number,
  colliders: readonly BuildingCollider[],
  bays: readonly ProtectedBay[]
): boolean {
  const speed = Math.abs(jeep.speed);
  if (speed < 2.5) return false;
  const dir = jeep.speed >= 0 ? 1 : -1;
  const fx = Math.sin(jeep.yaw) * dir;
  const fz = Math.cos(jeep.yaw) * dir;
  const dx = actor.position.x - jeep.position.x;
  const dz = actor.position.z - jeep.position.z;
  const ahead = dx * fx + dz * fz;
  const side = dx * fz - dz * fx;
  // Where the path will be, allowing for the current turn.
  const t = Math.max(0, ahead - 2) / speed;
  const bend = 0.5 * (jeep.angularVel ?? 0) * dir * t * Math.max(0, ahead);
  const miss = side - bend;
  if (ahead < -1.5 || ahead > 4 + speed * DODGE_NOTICE_SEC || Math.abs(miss) > 2.1) return false;

  const away = miss >= 0 ? 1 : -1;
  let next: Vec3 = {
    x: actor.position.x + fz * away * DODGE_SPEED * dt,
    y: actor.position.y,
    z: actor.position.z - fx * away * DODGE_SPEED * dt
  };
  for (const c of colliders) {
    const res = resolveCircleAABBXZ(next, PLAYER_RADIUS, c.bounds);
    if (res.hit) next = { x: res.x, y: next.y, z: res.z };
  }
  next = clampAgainstProtectedBays(next, PLAYER_RADIUS, bays);
  actor.velocity = { x: (next.x - actor.position.x) / dt, y: 0, z: (next.z - actor.position.z) / dt };
  actor.position = next;
  actor.yaw = Math.atan2(fz * away, -fx * away);
  actor.pose = "jog";
  return true;
}

export function stepActorsSystem(
  state: SimCoreState,
  input: InputState,
  dt: number,
  colliders: readonly BuildingCollider[],
  bays: readonly ProtectedBay[]
): void {
  // Update breathing for all actors (slow, offset breathing for realistic sleepers)
  for (const actor of state.actors) {
    if (actor.injured) continue;
    actor.breathPhase += dt * actor.breathRate * Math.PI * 2;
  }

  // On-foot player movement
  if (state.playerOnFoot) {
    const speed = input.jog ? JOG_SPEED : WALK_SPEED;
    const fwd = forwardFromYaw(state.playerTransform.yaw);
    const right = rightFromYaw(state.playerTransform.yaw);

    // Move relative to player yaw (A/D turn smoothly when no camera drag, or strafe slightly)
    const moveZ = input.moveForward;
    const moveX = input.moveRight;
    if (Math.abs(moveX) > 0.05 && Math.abs(moveZ) < 0.05) {
      state.playerTransform.yaw = wrapAngle(state.playerTransform.yaw - moveX * dt * 2.4);
    } else if (Math.abs(moveX) > 0.05) {
      state.playerTransform.yaw = wrapAngle(state.playerTransform.yaw - moveX * dt * 1.9);
    }

    const vx = fwd.x * moveZ * speed + right.x * moveX * speed * 0.25;
    const vz = fwd.z * moveZ * speed + right.z * moveX * speed * 0.25;

    let nextPos: Vec3 = {
      x: state.playerTransform.position.x + vx * dt,
      y: 0,
      z: state.playerTransform.position.z + vz * dt
    };

    // World bounds
    nextPos.x = clamp(nextPos.x, -45, 195);
    nextPos.z = clamp(nextPos.z, -125, 65);

    // Solid building collisions
    for (const c of colliders) {
      const res = resolveCircleAABBXZ(nextPos, PLAYER_RADIUS, c.bounds);
      if (res.hit) {
        nextPos.x = res.x;
        nextPos.z = res.z;
      }
    }

    // Protected bay boundary enforcement (children cannot be entered/pushed)
    nextPos = clampAgainstProtectedBays(nextPos, PLAYER_RADIUS, bays, (bayId) => {
      const bay = bays.find((b) => b.id === bayId);
      if (bay?.hasChildren && bay.childIds[0]) {
        state.events.push({
          type: "ChildProtectionBlocked",
          entityId: bay.childIds[0],
          reason: "boundary"
        });
      }
    });

    const previous = state.playerTransform.position;
    nextPos = clearVehicles(nextPos, state);
    const resolved = clearJeep(nextPos, state.jeep);
    // A tight gap cannot push a player through a wall or a protected rail.
    nextPos = resolved !== nextPos && !clearOfWorld(resolved, colliders, bays) ? previous : resolved;
    state.playerTransform.position = nextPos;
    const distance = distXZ(previous, nextPos);
    const actualSpeed = dt > 0 ? Math.min(speed * 1.1, distance / dt) : 0;
    const scale = distance > 0 ? actualSpeed / distance : 0;
    state.playerVelocity = { x: (nextPos.x - previous.x) * scale, y: 0, z: (nextPos.z - previous.z) * scale };

    const leadActor = getLeadActor(state, state.playerLead);
    if (leadActor) {
      leadActor.inVehicle = false;
      leadActor.position = { ...nextPos };
      leadActor.yaw = state.playerTransform.yaw;
      leadActor.velocity = { ...state.playerVelocity };
      leadActor.pose = actualSpeed > 0.25 ? (input.jog ? "jog" : "walk") : "stand";
    }
  } else {
    state.playerVelocity = { x: 0, y: 0, z: 0 };
    syncSeatedActors(state);
  }

  // Adults in the jeep's way jump clear; children stay behind their rails.
  const dodging = new Set<ActorState>();
  for (const actor of state.actors) {
    if (actor.injured || actor.inVehicle || actor.role === "lead" || actor.bayId || isProtectedEntity(actor)) continue;
    const threats = state.playerOnFoot ? [] : [state.jeep as Threat];
    for (const u of state.pursuit.units) if (u.active && u.kind === "jeep" && !u.wrecked) threats.push(u);
    if (threats.some((v) => jumpClear(v, actor, dt, colliders, bays))) dodging.add(actor);
  }

  // Gentle ambient handcart porter walk near Naaz (stops if near player/jeep)
  const porter = state.actors.find((a) => a.id === "ped.naaz_porter");
  if (porter && !porter.injured && !dodging.has(porter)) {
    const distJeep = distXZ(porter.position, state.jeep.position);
    if (distJeep < 4.5) {
      // People have right of way & step aside
      porter.pose = "stand";
    } else {
      porter.pose = "walk";
      const goal = -5.2 + Math.sin(porter.breathPhase * 0.14) * 0.9;
      porter.position.x = approach(porter.position.x, goal, 1.4 * dt);
      porter.position.z = approach(porter.position.z, 21.5, 1.4 * dt);
      porter.yaw = Math.cos(porter.breathPhase * 0.14) >= 0 ? Math.PI / 2 : -Math.PI / 2;
    }
  }

  // Phase 17: Step continuous bidirectional footpath walkers across ALL city blocks
  for (const spec of FOOTPATH_WALKER_SPECS) {
    const w = state.actors.find((a) => a.id === spec.id);
    if (!w || w.injured || dodging.has(w)) continue;
    const distJeep = distXZ(w.position, state.jeep.position);
    if (distJeep < 3.2) {
      w.pose = "stand";
      w.velocity = { x: 0, y: 0, z: 0 };
      continue;
    }
    w.pose = "walk";
    const span = Math.max(0.5, spec.max - spec.min);
    const cur = spec.axis === "x" ? w.position.x : w.position.z;
    const curDir = spec.axis === "x"
      ? (Math.sin(w.yaw) >= 0 ? 1 : -1)
      : (Math.cos(w.yaw) >= 0 ? 1 : -1);
    let next = cur + curDir * spec.speed * dt;
    let nextDir = curDir;
    if (next >= spec.max) { next = spec.max; nextDir = -1; }
    else if (next <= spec.min) { next = spec.min; nextDir = 1; }
    // Keep strictly on raised footpath (never drift into road/bay)
    next = clamp(next, spec.min, spec.min + span);
    if (spec.axis === "x") {
      w.position.x = next;
      w.position.z = approach(w.position.z, spec.fixedCoord, spec.speed * 1.5 * dt);
      w.yaw = nextDir > 0 ? Math.PI / 2 : -Math.PI / 2;
      w.velocity = { x: nextDir * spec.speed, y: 0, z: 0 };
    } else {
      w.position.x = approach(w.position.x, spec.fixedCoord, spec.speed * 1.5 * dt);
      w.position.z = next;
      w.yaw = nextDir > 0 ? 0 : Math.PI;
      w.velocity = { x: 0, y: 0, z: nextDir * spec.speed };
    }
  }
}

export function isPointInProtectedBay(pos: Vec3, bays: readonly ProtectedBay[]): boolean {
  return bays.some((bay) => pointInAABBXZ(pos, bay.bounds, 0.35));
}
