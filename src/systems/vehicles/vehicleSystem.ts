import type {
  BuildingCollider,
  InputState,
  ProtectedBay,
  SpeedHump,
  TrafficVehicleState,
  Vec3
} from "../../contracts";
import type { SimCoreState } from "../../simulation";
import {
  clamp,
  distXZ,
  forwardFromYaw,
  lerp,
  resolveCircleAABBXZ,
  weatherToRainIntensity,
  wrapAngle
} from "../../simulation";
import { clampAgainstProtectedBays, syncSeatedActors } from "../actors";
import { NOORABAD_TRAFFIC_LANES } from "../world/noorabad";

export const JEEP_RADIUS = 1.35;
export const MAX_FORWARD_SPEED = 16.5; // ~59 km/h city/rain max
export const MAX_REVERSE_SPEED = 5.2;
export const WHEELBASE = 2.45;
export const MAX_STEER_ANGLE = 0.58; // ~33 deg

export interface VehicleStepParams {
  dt: number;
  input: InputState;
  colliders: readonly BuildingCollider[];
  bays: readonly ProtectedBay[];
  speedHumps: readonly SpeedHump[];
}

export function stepJeepPhysics(state: SimCoreState, params: VehicleStepParams): void {
  const { dt, input, colliders, bays, speedHumps } = params;
  const jeep = state.jeep;
  const rain = weatherToRainIntensity(state.weather);

  // Wet grip reduces tire grip and lengthens braking distance noticeably
  const surfaceGrip = lerp(1.0, 0.62, rain);
  const driving = !state.playerOnFoot && jeep.starterReady;

  const targetThrottle = driving ? clamp(input.throttle, 0, 1) : 0;
  const targetBrake = driving ? clamp(input.brake, 0, 1) : 0;
  const targetHandbrake = driving ? clamp(input.handbrake, 0, 1) : 1;

  jeep.throttle = lerp(jeep.throttle, targetThrottle, Math.min(1, dt * 10));
  jeep.brake = lerp(jeep.brake, targetBrake, Math.min(1, dt * 12));
  jeep.handbrake = lerp(jeep.handbrake, targetHandbrake, Math.min(1, dt * (targetHandbrake < jeep.handbrake ? 28 : 14)));

  // Steering with smooth progressive response & self-centering return force
  if (driving && Math.abs(input.steer) > 0.02) {
    const speedFactor = clamp(1 - Math.abs(jeep.speed) / 26, 0.48, 1);
    const desired = clamp(input.steer, -1, 1) * MAX_STEER_ANGLE * speedFactor;
    jeep.steerAngle = lerp(jeep.steerAngle, desired, Math.min(1, dt * 6.8));
  } else {
    const returnRate = 4.8 + Math.abs(jeep.speed) * 0.52;
    jeep.steerAngle = lerp(jeep.steerAngle, 0, Math.min(1, dt * returnRate));
  }

  let accel = 0;
  jeep.braking = false;
  jeep.reversing = false;

  if (jeep.throttle > 0.02) {
    if (jeep.speed < -0.2) {
      accel += 11.2 * surfaceGrip * jeep.throttle;
      jeep.braking = true;
    } else {
      accel += 7.4 * surfaceGrip * jeep.throttle * (1 - jeep.speed / (MAX_FORWARD_SPEED + 3));
    }
  }

  if (jeep.brake > 0.02) {
    if (jeep.speed > 0.25) {
      // Rain lengthens stops (reduced decel from ~9.8 to ~6.1 m/s²)
      accel -= 9.8 * surfaceGrip * jeep.brake;
      jeep.braking = true;
    } else {
      // Reverse once stopped
      accel -= 4.2 * jeep.brake;
      jeep.reversing = true;
    }
  }

  if (jeep.handbrake > 0.05) {
    const hbDecel = 11.5 * surfaceGrip * jeep.handbrake;
    if (Math.abs(jeep.speed) <= hbDecel * dt) {
      jeep.speed = 0;
    } else {
      accel -= Math.sign(jeep.speed) * hbDecel;
    }
    jeep.braking = jeep.braking || Math.abs(jeep.speed) > 0.1;
  }

  // Rolling resistance & aerodynamic drag
  accel -= jeep.speed * 0.32 + jeep.speed * Math.abs(jeep.speed) * 0.015;

  const prevSpeed = jeep.speed;
  jeep.speed = clamp(jeep.speed + accel * dt, -MAX_REVERSE_SPEED, MAX_FORWARD_SPEED);
  if (Math.abs(jeep.speed) < 0.03 && jeep.throttle < 0.05 && jeep.brake < 0.05) {
    jeep.speed = 0;
  }

  // Bicycle steering model (yaw += v / L * tan(steer))
  const turnGrip = clamp(surfaceGrip + 0.18, 0.72, 1.0);
  if (Math.abs(jeep.speed) > 0.05) {
    const angVel = (jeep.speed / WHEELBASE) * Math.tan(jeep.steerAngle) * turnGrip;
    jeep.angularVel = lerp(jeep.angularVel, angVel, Math.min(1, dt * 10));
    jeep.yaw = wrapAngle(jeep.yaw + jeep.angularVel * dt);
  } else {
    jeep.angularVel = lerp(jeep.angularVel, 0, Math.min(1, dt * 12));
  }

  const fwd = forwardFromYaw(jeep.yaw);
  let nextPos: Vec3 = {
    x: jeep.position.x + fwd.x * jeep.speed * dt,
    y: 0,
    z: jeep.position.z + fwd.z * jeep.speed * dt
  };

  // World bounds
  nextPos.x = clamp(nextPos.x, -42, 192);
  nextPos.z = clamp(nextPos.z, -122, 62);

  // Solid buildings collision (keep jeep recoverable, slide & damp speed)
  for (const c of colliders) {
    const res = resolveCircleAABBXZ(nextPos, JEEP_RADIUS, c.bounds);
    if (res.hit) {
      nextPos.x = res.x;
      nextPos.z = res.z;
      jeep.speed *= 0.45;
    }
  }

  // Protected bays (rails/bollards intercept vehicle BEFORE any child can ever be touched)
  nextPos = clampAgainstProtectedBays(nextPos, JEEP_RADIUS, bays, (bayId) => {
    jeep.speed *= 0.25;
    const bay = bays.find((b) => b.id === bayId);
    if (bay?.hasChildren && bay.childIds[0]) {
      state.events.push({
        type: "ChildProtectionBlocked",
        entityId: bay.childIds[0],
        reason: "vehicle"
      });
    }
  });

  // Gentle bump vs traffic vehicles (stop/rebound without glitching)
  for (const tv of state.traffic) {
    const minDist = JEEP_RADIUS + Math.max(tv.width, tv.length * 0.45) * 0.65;
    const d = distXZ(nextPos, tv.position);
    if (d < minDist && d > 1e-4) {
      const nx = (nextPos.x - tv.position.x) / d;
      const nz = (nextPos.z - tv.position.z) / d;
      const push = minDist - d;
      nextPos.x += nx * push * 0.7;
      nextPos.z += nz * push * 0.7;
      jeep.speed *= 0.5;
    }
  }

  // A traffic bump must not push the jeep through a sheltered pavement.
  nextPos = clampAgainstProtectedBays(nextPos,JEEP_RADIUS,bays);
  for (const u of state.pursuit.units) {
    if (!u.active || u.kind !== "barrier") continue;
    const contact = resolveCircleAABBXZ(nextPos,JEEP_RADIUS,{
      minX:u.position.x-.35, maxX:u.position.x+.35, minY:0, maxY:2,
      minZ:u.position.z-1.65, maxZ:u.position.z+1.65
    });
    if (contact.hit) {
      nextPos.x = contact.x;
      nextPos.z = contact.z;
      jeep.speed *= .2;
    }
  }
  jeep.position.x = nextPos.x;
  jeep.position.z = nextPos.z;

  // Suspension over Indian speed humps + longitudinal weight transfer
  let humpTargetY = 0;
  for (const hump of speedHumps) {
    const dx = jeep.position.x - hump.position.x;
    const dz = jeep.position.z - hump.position.z;
    const cosY = Math.cos(-hump.yaw);
    const sinY = Math.sin(-hump.yaw);
    const lx = dx * cosY - dz * sinY;
    const lz = dx * sinY + dz * cosY;
    if (Math.abs(lx) <= hump.width * 0.5 && Math.abs(lz) <= hump.length * 0.5) {
      const phase = (lz / (hump.length * 0.5)) * (Math.PI * 0.5);
      humpTargetY = Math.max(humpTargetY, Math.cos(phase) * hump.height);
    }
  }

  const kSpring = 46;
  const kDamp = 8.5;
  const suspForce = (humpTargetY - jeep.suspensionY) * kSpring - jeep.suspensionVel * kDamp;
  jeep.suspensionVel += suspForce * dt;
  jeep.suspensionY = clamp(jeep.suspensionY + jeep.suspensionVel * dt, -0.08, 0.24);
  jeep.position.y = jeep.suspensionY;

  const longAccel = (jeep.speed - prevSpeed) / Math.max(dt, 1e-4);
  const targetPitch = clamp(-longAccel * 0.011 + humpTargetY * 0.22, -0.08, 0.08);
  const targetRoll = clamp(jeep.angularVel * jeep.speed * 0.012, -0.07, 0.07);
  jeep.pitch = lerp(jeep.pitch, targetPitch, Math.min(1, dt * 8));
  jeep.roll = lerp(jeep.roll, targetRoll, Math.min(1, dt * 8));

  // Engine RPM & wheel spin
  jeep.engineRpm = lerp(
    jeep.engineRpm,
    jeep.starterReady ? 820 + Math.abs(jeep.speed) * 240 + jeep.throttle * 650 : 0,
    Math.min(1, dt * 7)
  );
  jeep.wheelSpin += (jeep.speed / 0.38) * dt;

  // Sync driver/passenger seats
  syncSeatedActors(state);
}

function sampleLanePoint(points: readonly Vec3[], tNormalized: number): { pos: Vec3; yaw: number } {
  const segLengths: number[] = [];
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const len = distXZ(points[i], points[i + 1]);
    segLengths.push(len);
    total += len;
  }
  const targetDist = ((tNormalized % 1) + 1) % 1 * total;
  let acc = 0;
  for (let i = 0; i < segLengths.length; i++) {
    const len = segLengths[i];
    if (acc + len >= targetDist || i === segLengths.length - 1) {
      const localT = len > 1e-4 ? (targetDist - acc) / len : 0;
      const a = points[i];
      const b = points[i + 1];
      return {
        pos: {
          x: lerp(a.x, b.x, localT),
          y: 0,
          z: lerp(a.z, b.z, localT)
        },
        yaw: Math.atan2(b.x - a.x, b.z - a.z)
      };
    }
    acc += len;
  }
  return { pos: { ...points[0] }, yaw: 0 };
}

function estimateLaneLength(points: readonly Vec3[]): number {
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    total += distXZ(points[i], points[i + 1]);
  }
  return Math.max(total, 1);
}

export function stepTrafficSystem(state: SimCoreState, dt: number): void {
  // Traffic pauses locally around any injured adult pedestrian
  const injuredAdults = state.actors.filter((a) => a.injured && !a.protected);

  for (const tv of state.traffic) {
    const lane = NOORABAD_TRAFFIC_LANES.find((l) => l.id === tv.laneId);
    if (!lane) continue;

    // Check give-way: injured adult, player jeep right ahead, or another vehicle ahead
    let shouldYield = false;
    const fwd = forwardFromYaw(tv.yaw);

    for (const inj of injuredAdults) {
      if (distXZ(tv.position, inj.position) < 12) {
        shouldYield = true;
        break;
      }
    }

    if (!shouldYield) {
      const toJeepX = state.jeep.position.x - tv.position.x;
      const toJeepZ = state.jeep.position.z - tv.position.z;
      const distJ = Math.hypot(toJeepX, toJeepZ);
      const dotJ = distJ > 1e-3 ? (toJeepX * fwd.x + toJeepZ * fwd.z) / distJ : 0;
      if (distJ < tv.length * 0.65 + 4.8 && dotJ > 0.7) {
        shouldYield = true;
      }
    }

    if (!shouldYield) {
      for (const other of state.traffic) {
        if (other.id === tv.id || other.laneId !== tv.laneId) continue;
        const dx = other.position.x - tv.position.x;
        const dz = other.position.z - tv.position.z;
        const d = Math.hypot(dx, dz);
        const dot = d > 1e-3 ? (dx * fwd.x + dz * fwd.z) / d : 0;
        if (d < tv.length * 0.6 + other.length * 0.6 + 4.0 && dot > 0.72) {
          shouldYield = true;
          break;
        }
      }
    }

    tv.waiting = shouldYield;
    const targetSpeed = shouldYield ? 0 : tv.maxSpeed;
    tv.speed = lerp(tv.speed, targetSpeed, Math.min(1, dt * (shouldYield ? 5.5 : 2.2)));

    const len = estimateLaneLength(lane.points);
    tv.progress = (tv.progress + (tv.speed * dt) / len) % 1;
    const nextSample = sampleLanePoint(lane.points, tv.progress);
    const lookAhead = sampleLanePoint(lane.points, (tv.progress + 0.02) % 1);
    const turnDiff = wrapAngle(lookAhead.yaw - nextSample.yaw);
    tv.indicator = turnDiff > 0.18 ? "left" : turnDiff < -0.18 ? "right" : "none";

    tv.position = nextSample.pos;
    tv.yaw = nextSample.yaw;
  }
}

export function getTrafficVehicleById(state: SimCoreState, id: string): TrafficVehicleState | undefined {
  return state.traffic.find((t) => t.id === id);
}
