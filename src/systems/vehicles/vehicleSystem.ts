import type { BuildingCollider, InputState, ProtectedBay, SpeedHump, Vec3 } from "../../contracts";
import type { SimCoreState } from "../../simulation";
import {
  clamp,
  forwardFromYaw,
  lerp,
  resolveCircleAABBXZ,
  weatherToRainIntensity,
  wrapAngle
} from "../../simulation";
import { clampAgainstProtectedBays, syncSeatedActors } from "../actors";
import {
  BRAKE_DECEL,
  MAX_REVERSE_SPEED,
  NITRO_MAX_SPEED,
  WHEELBASE,
  dragDecel,
  maxSteerAngle,
  stepEngine,
  stepEngineRpm,
  stepNitro,
  surfaceGrip as gripForRain,
  topSpeed
} from "./drivetrain";
import { pointBoxDistance } from "./obb";

export const JEEP_RADIUS = 1.35;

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

  // Wet grip reduces tire grip and lengthens braking distance noticeably (parity with Rapier adapter)
  const surfaceGrip = gripForRain(rain);
  const driving = !state.playerOnFoot && jeep.starterReady;

  const targetThrottle = driving ? clamp(input.throttle, 0, 1) : 0;
  const targetBrake = driving ? clamp(input.brake, 0, 1) : 0;
  const targetHandbrake = driving ? clamp(input.handbrake, 0, 1) : 1;

  const nitro = stepNitro(jeep, driving && (input.nitro ?? 0) > 0.5 && jeep.speed > -0.5, jeep.speed, jeep.drifting === true, dt);
  jeep.throttle = lerp(jeep.throttle, nitro ? 1 : targetThrottle, Math.min(1, dt * 10));
  jeep.brake = lerp(jeep.brake, targetBrake, Math.min(1, dt * 12));
  jeep.handbrake = lerp(jeep.handbrake, targetHandbrake, Math.min(1, dt * (targetHandbrake < jeep.handbrake ? 28 : 14)));

  // Steering with smooth progressive response & self-centering return force
  if (driving && Math.abs(input.steer) > 0.02) {
    const desired = clamp(input.steer, -1, 1) * maxSteerAngle(jeep.speed, surfaceGrip);
    jeep.steerAngle = lerp(jeep.steerAngle, desired, Math.min(1, dt * 6.8));
  } else {
    const returnRate = 4.8 + Math.abs(jeep.speed) * 0.52;
    jeep.steerAngle = lerp(jeep.steerAngle, 0, Math.min(1, dt * returnRate));
  }

  let accel = 0;
  const power = stepEngine(jeep, jeep.speed, rain, nitro, dt);
  jeep.braking = false;
  jeep.reversing = false;

  if (jeep.throttle > 0.02) {
    if (jeep.speed < -0.2) {
      accel += 11.2 * surfaceGrip * jeep.throttle;
      jeep.braking = true;
    } else {
      accel += power * jeep.throttle;
    }
  }

  if (jeep.brake > 0.02) {
    if (jeep.speed > 0.25) {
      // Rain lengthens stops
      accel -= BRAKE_DECEL * 0.9 * surfaceGrip * jeep.brake;
      jeep.braking = true;
    } else {
      // Reverse once stopped
      accel -= 4.2 * jeep.brake;
      jeep.reversing = true;
    }
  }

  if (jeep.handbrake > 0.05) {
    // At speed a locked rear axle slides more than it stops.
    const hbDecel = (Math.abs(jeep.speed) > 7 ? 5 : 11.5) * surfaceGrip * jeep.handbrake;
    if (Math.abs(jeep.speed) <= hbDecel * dt) {
      jeep.speed = 0;
    } else {
      accel -= Math.sign(jeep.speed) * hbDecel;
    }
    jeep.braking = jeep.braking || Math.abs(jeep.speed) > 0.1;
  }

  // Rolling resistance & aerodynamic drag
  if (Math.abs(jeep.speed) > 0.05) accel -= Math.sign(jeep.speed) * dragDecel(Math.abs(jeep.speed));
  if (jeep.speed > topSpeed(rain, nitro) + 0.4) accel -= 2;

  const prevSpeed = jeep.speed;
  jeep.speed = clamp(jeep.speed + accel * dt, -MAX_REVERSE_SPEED, NITRO_MAX_SPEED);
  if (Math.abs(jeep.speed) < 0.03 && jeep.throttle < 0.05 && jeep.brake < 0.05) {
    jeep.speed = 0;
  }

  // Bicycle steering model (yaw += v / L * tan(steer))
  const turnGrip = clamp(surfaceGrip + 0.18, 0.72, 1.0);
  if (Math.abs(jeep.speed) > 0.05) {
    const sliding = jeep.handbrake > 0.3 && Math.abs(jeep.speed) > 6;
    const angVel = (jeep.speed / WHEELBASE) * Math.tan(jeep.steerAngle) * turnGrip * (sliding ? 2.2 : 1);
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

  nextPos = clampAgainstProtectedBays(nextPos, JEEP_RADIUS, bays);
  // Traffic is solid here too (the physics engine handles it when Rapier is running).
  for (const t of state.traffic) {
    const box = { x: t.position.x, z: t.position.z, yaw: t.yaw, halfW: t.width / 2, halfL: t.length / 2 };
    const gap = pointBoxDistance(box, nextPos.x, nextPos.z);
    if (gap >= JEEP_RADIUS) continue;
    const away = Math.hypot(nextPos.x - box.x, nextPos.z - box.z) || 1;
    nextPos.x += ((nextPos.x - box.x) / away) * (JEEP_RADIUS - gap);
    nextPos.z += ((nextPos.z - box.z) / away) * (JEEP_RADIUS - gap);
    jeep.speed *= 0.8;
  }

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

  const slip = jeep.handbrake > 0.3 && Math.abs(jeep.speed) > 6 ? Math.abs(jeep.angularVel) * 1.6 : 0;
  jeep.slip = slip;
  jeep.drifting = slip > 2;
  jeep.rotation = undefined;
  jeep.wheelContact = [true, true, true, true];
  jeep.damage ??= 0;

  // Engine RPM & wheel spin
  stepEngineRpm(jeep, jeep.speed, dt);
  jeep.wheelSpin += (jeep.speed / 0.38) * dt;

  // Sync driver/passenger seats
  syncSeatedActors(state);
}
