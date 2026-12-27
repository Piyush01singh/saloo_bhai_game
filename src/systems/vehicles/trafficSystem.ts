/**
 * Lane-following traffic: brakes for anything on its path, gives way at
 * crossings, and hands over to the physics engine once it has been hit.
 */
import type { TrafficVehicleState } from "../../contracts";
import type { SimCoreState } from "../../simulation";
import { clamp, wrapAngle } from "../../simulation";
import { buildLoopPath, sampleLane, type LanePath, type LaneSample } from "../world/lanes";
import { NOORABAD_TRAFFIC_LANES } from "../world/noorabad";
import { createStreetProps } from "../world/props";
import { pointBoxDistance, type Box2 } from "./obb";
import { isPhysicsDriven } from "./physicsRegistry";

const paths = new Map<string, LanePath>();

export function lanePath(laneId: string): LanePath | null {
  let path = paths.get(laneId);
  if (!path) {
    const lane = NOORABAD_TRAFFIC_LANES.find((l) => l.id === laneId);
    if (!lane) return null;
    path = buildLoopPath(lane.points);
    paths.set(laneId, path);
  }
  return path;
}

interface Brain {
  aim: LaneSample;
  blockedSec: number;
}

const brains = new WeakMap<TrafficVehicleState, Brain>();

export function trafficAim(tv: TrafficVehicleState): LaneSample {
  return brains.get(tv)?.aim ?? { x: tv.position.x, z: tv.position.z, yaw: tv.yaw };
}

export function setTrafficAim(tv: TrafficVehicleState, aim: LaneSample): void {
  const brain = brains.get(tv);
  if (brain) brain.aim = aim;
  else brains.set(tv, { aim, blockedSec: 0 });
}

export function ensureStreetProps(state: SimCoreState): void {
  if (!state.props) state.props = createStreetProps();
}

export function vehicleBox(tv: TrafficVehicleState): Box2 {
  return { x: tv.position.x, z: tv.position.z, yaw: tv.yaw, halfW: tv.width / 2, halfL: tv.length / 2 };
}

/** Moves a vehicle to a free part of its lane well away from the player. */
export function respawnTraffic(state: SimCoreState, tv: TrafficVehicleState): LaneSample {
  const path = lanePath(tv.laneId)!;
  const jeep = state.jeep.position;
  let d = tv.progress * path.length + path.length * 0.37;
  for (let i = 0; i < 80; i++, d += 6) {
    const p = sampleLane(path, d);
    const far = Math.hypot(p.x - jeep.x, p.z - jeep.z) > 48;
    const free = state.traffic.every((o) => o === tv || Math.hypot(p.x - o.position.x, p.z - o.position.z) > (o.length + tv.length) / 2 + 4);
    if (far && free) break;
  }
  const p = sampleLane(path, d);
  tv.progress = (((d / path.length) % 1) + 1) % 1;
  tv.speed = 0;
  tv.hit = false;
  tv.position = { x: p.x, y: 0, z: p.z };
  tv.yaw = p.yaw;
  setTrafficAim(tv, p);
  brains.get(tv)!.blockedSec = 0;
  return p;
}

function obstaclesFor(state: SimCoreState): { box: Box2; owner: object | null }[] {
  const out: { box: Box2; owner: object | null }[] = [];
  const j = state.jeep;
  out.push({ box: { x: j.position.x, z: j.position.z, yaw: j.yaw, halfW: 0.95, halfL: 1.95 }, owner: j });
  for (const u of [...state.pursuit.units, ...state.gang.units]) {
    if (u.active && u.kind === "jeep") {
      out.push({ box: { x: u.position.x, z: u.position.z, yaw: u.yaw, halfW: 0.95, halfL: 1.95 }, owner: u });
    }
  }
  for (const a of state.actors) {
    if (a.inVehicle || a.bayId || a.pose === "sleep") continue;
    out.push({ box: { x: a.position.x, z: a.position.z, yaw: a.yaw, halfW: 0.35, halfL: 0.35 }, owner: a });
  }
  for (const w of state.wildlife) {
    out.push({ box: { x: w.position.x, z: w.position.z, yaw: w.yaw, halfW: 0.4, halfL: 0.7 }, owner: w });
  }
  for (const t of state.traffic) out.push({ box: vehicleBox(t), owner: t });
  return out;
}

export function stepTrafficSystem(state: SimCoreState, dt: number): void {
  ensureStreetProps(state);
  if (state.traffic.length === 0) return;

  const obstacles = obstaclesFor(state);
  const injuredAdults = state.actors.filter((a) => a.injured && !a.protected);
  const jeep = state.jeep;

  // Planned path ahead of every moving vehicle, for giving way at crossings.
  const plans = new Map<TrafficVehicleState, { s: number; p: LaneSample }[]>();
  for (const tv of state.traffic) {
    const path = lanePath(tv.laneId);
    if (!path || tv.hit) continue;
    const d0 = tv.progress * path.length;
    const reach = tv.length / 2 + 4 + (tv.speed * tv.speed) / 5 + tv.speed;
    const plan: { s: number; p: LaneSample }[] = [];
    for (let s = tv.length / 2; s <= reach; s += 1.3) plan.push({ s, p: sampleLane(path, d0 + s) });
    plans.set(tv, plan);
  }

  for (const tv of state.traffic) {
    const path = lanePath(tv.laneId);
    if (!path) continue;
    let brain = brains.get(tv);
    if (!brain) {
      brain = { aim: { x: tv.position.x, z: tv.position.z, yaw: tv.yaw }, blockedSec: 0 };
      brains.set(tv, brain);
    }
    if (tv.hit) {
      tv.waiting = true;
      tv.indicator = "none";
      continue;
    }

    const halfL = tv.length / 2;
    const halfW = tv.width / 2;
    const d0 = tv.progress * path.length;
    const plan = plans.get(tv)!;
    const reach = plan[plan.length - 1]?.s ?? halfL;
    let gap = Infinity;
    let blockedByPlayer = false;

    for (const o of obstacles) {
      if (o.owner === tv) continue;
      if (Math.hypot(o.box.x - tv.position.x, o.box.z - tv.position.z) > reach + o.box.halfL + 1) continue;
      for (const { s, p } of plan) {
        if (s - halfL >= gap) break;
        if (pointBoxDistance(o.box, p.x, p.z) < halfW + 0.2) {
          gap = s - halfL;
          blockedByPlayer = o.owner === jeep;
          break;
        }
      }
    }

    // The jeep cutting across: brake for where it is about to be.
    const jeepSpeed = Math.abs(jeep.speed);
    if (jeepSpeed > 4 && Math.cos(jeep.yaw - tv.yaw) < 0.7) {
      for (const t of [0.4, 0.8, 1.2]) {
        const ahead: Box2 = {
          x: jeep.position.x + Math.sin(jeep.yaw) * jeep.speed * t,
          z: jeep.position.z + Math.cos(jeep.yaw) * jeep.speed * t,
          yaw: jeep.yaw, halfW: 0.95, halfL: 1.95
        };
        for (const { s, p } of plan) {
          if (s - halfL >= gap) break;
          if (pointBoxDistance(ahead, p.x, p.z) < halfW + 0.2) {
            gap = s - halfL;
            break;
          }
        }
      }
    }

    // Crossing paths: whoever arrives first goes first.
    if (brain.blockedSec < 5) {
      for (const [other, theirs] of plans) {
        if (other === tv || (other.waiting && other.speed < 0.4)) continue;
        if (Math.cos(other.yaw - tv.yaw) > 0.85) continue;
        if (Math.hypot(other.position.x - tv.position.x, other.position.z - tv.position.z) > 36) continue;
        const clearance = halfW + other.width / 2 + 0.5;
        const myHalf = halfL;
        search: for (const mine of plan) {
          if (mine.s - myHalf >= gap) break;
          for (const their of theirs) {
            if (Math.hypot(mine.p.x - their.p.x, mine.p.z - their.p.z) > clearance) continue;
            const tMine = (mine.s - myHalf) / Math.max(tv.speed, 2);
            const tTheirs = (their.s - other.length / 2) / Math.max(other.speed, 2);
            if (tTheirs < tMine - 0.05 || (tTheirs <= tMine + 0.05 && other.id < tv.id)) {
              gap = Math.max(0, mine.s - myHalf - 1);
            }
            break search;
          }
        }
      }
    }

    if (injuredAdults.some((a) => Math.hypot(a.position.x - tv.position.x, a.position.z - tv.position.z) < 12)) gap = 0;

    let target = tv.maxSpeed;
    const bend = Math.abs(wrapAngle(sampleLane(path, d0 + 7).yaw - sampleLane(path, d0).yaw));
    if (bend > 0.6) target = Math.min(target, 3.8);
    else if (bend > 0.15) target = Math.min(target, 5.5);
    if (gap < Infinity) target = Math.min(target, Math.sqrt(2 * 3.2 * Math.max(0, gap - 1.4)));

    tv.speed += clamp(target - tv.speed, -10 * dt, 2.6 * dt);
    if (gap < 0.6) tv.speed = 0;
    tv.waiting = tv.speed < 0.5 && gap < Infinity;
    brain.blockedSec = tv.waiting ? brain.blockedSec + dt : 0;

    // A knot that never clears is untied out of the player's sight.
    const unseen = Math.hypot(tv.position.x - jeep.position.x, tv.position.z - jeep.position.z);
    if (!blockedByPlayer && ((brain.blockedSec > 12 && unseen > 48) || (brain.blockedSec > 30 && unseen > 26))) {
      respawnTraffic(state, tv);
      continue;
    }

    tv.progress = (tv.progress + (tv.speed * dt) / path.length) % 1;
    const next = sampleLane(path, tv.progress * path.length);
    const turn = wrapAngle(sampleLane(path, tv.progress * path.length + 10).yaw - next.yaw);
    tv.indicator = turn > 0.25 ? "left" : turn < -0.25 ? "right" : "none";
    brain.aim = next;

    if (!isPhysicsDriven(tv)) {
      tv.position = { x: next.x, y: 0, z: next.z };
      tv.yaw = next.yaw;
      tv.rotation = undefined;
    }
  }
}

export function getTrafficVehicleById(state: SimCoreState, id: string): TrafficVehicleState | undefined {
  return state.traffic.find((t) => t.id === id);
}
