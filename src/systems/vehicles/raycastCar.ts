/**
 * Four-ray suspension and tyre model on a single Rapier rigid body.
 * Weight transfer, dive, squat and body roll come out of the spring loads.
 */
import type { Quat, Vec3 } from "../../contracts";
import { clamp, lerp } from "../../simulation";
import { BRAKE_DECEL, WHEELBASE } from "./drivetrain";

type Rapier = typeof import("@dimforge/rapier3d-compat");
type World = import("@dimforge/rapier3d-compat").World;
type Body = import("@dimforge/rapier3d-compat").RigidBody;

export const GROUP_STATIC = 1;
export const GROUP_HUMP = 2;
export const GROUP_VEHICLE = 4;
export const GROUP_PROP = 8;

export function groups(member: number, filter: number): number {
  return ((member << 16) | filter) >>> 0;
}

export const CHASSIS_HALF = { x: 0.86, y: 0.32, z: 1.88 };
export const WHEEL_RADIUS = 0.38;
export const SUSP_REST = 0.42;
export const REST_Y = 0.9;

const HARD_Y = -0.2;
const STIFFNESS = 36000;
const DAMPING = 4600;
const COM_Y = -0.25;
const WHEELS = [
  { x: 0.86, z: 1.25, front: true },
  { x: -0.86, z: 1.25, front: true },
  { x: 0.86, z: -1.2, front: false },
  { x: -0.86, z: -1.2, front: false }
] as const;

export function rotate(q: Quat, v: Vec3): Vec3 {
  const tx = 2 * (q.y * v.z - q.z * v.y);
  const ty = 2 * (q.z * v.x - q.x * v.z);
  const tz = 2 * (q.x * v.y - q.y * v.x);
  return {
    x: v.x + q.w * tx + q.y * tz - q.z * ty,
    y: v.y + q.w * ty + q.z * tx - q.x * tz,
    z: v.z + q.w * tz + q.x * ty - q.y * tx
  };
}

export function quatFromYaw(yaw: number): Quat {
  return { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) };
}

export function yawPitchRoll(q: Quat): { yaw: number; pitch: number; roll: number } {
  const f = rotate(q, { x: 0, y: 0, z: 1 });
  const l = rotate(q, { x: 1, y: 0, z: 0 });
  return { yaw: Math.atan2(f.x, f.z), pitch: Math.asin(clamp(-f.y, -1, 1)), roll: Math.asin(clamp(l.y, -1, 1)) };
}

export interface CarControls {
  /** Engine acceleration request in m/s², negative for reverse. */
  drive: number;
  /** Service brake 0..1. */
  brake: number;
  handbrake: number;
  /** Front wheel angle in radians, positive turns left. */
  steer: number;
  /** Surface grip 0..1. */
  grip: number;
}

export interface CarTelemetry {
  contacts: [boolean, boolean, boolean, boolean];
  lengths: number[];
  forwardSpeed: number;
  lateralSpeed: number;
  rearSlip: number;
  upY: number;
}

/** Creates a chassis with a low centre of mass so it leans but rarely rolls over. */
export function createCarBody(
  R: Rapier,
  world: World,
  pos: Vec3,
  yaw: number,
  mass: number
): { body: Body; colliders: number[] } {
  const k = mass / 1400;
  const body = world.createRigidBody(
    R.RigidBodyDesc.dynamic()
      .setTranslation(pos.x, REST_Y, pos.z)
      .setRotation(quatFromYaw(yaw))
      .setAdditionalMassProperties(
        mass,
        { x: 0, y: COM_Y, z: 0 },
        { x: 2000 * k, y: 2300 * k, z: 800 * k },
        { x: 0, y: 0, z: 0, w: 1 }
      )
      .setLinearDamping(0.02)
      .setAngularDamping(0.5)
      .setCcdEnabled(true)
      .setCanSleep(false)
  );
  const events = R.ActiveEvents.CONTACT_FORCE_EVENTS;
  const g = groups(GROUP_VEHICLE, GROUP_STATIC | GROUP_VEHICLE | GROUP_PROP);
  const shell = world.createCollider(
    R.ColliderDesc.cuboid(CHASSIS_HALF.x, CHASSIS_HALF.y, CHASSIS_HALF.z)
      .setDensity(0)
      .setFriction(0.2)
      .setRestitution(0.15)
      .setCollisionGroups(g)
      .setActiveEvents(events)
      .setContactForceEventThreshold(200),
    body
  );
  // Low bumper skirt so cones, crates and scooters are actually struck.
  const bumper = world.createCollider(
    R.ColliderDesc.cuboid(CHASSIS_HALF.x + 0.04, 0.12, CHASSIS_HALF.z + 0.05)
      .setTranslation(0, -0.36, 0)
      .setDensity(0)
      .setFriction(0.1)
      .setCollisionGroups(g)
      .setActiveEvents(events)
      .setContactForceEventThreshold(200),
    body
  );
  return { body, colliders: [shell.handle, bumper.handle] };
}

export class RaycastCar {
  readonly telemetry: CarTelemetry = {
    contacts: [false, false, false, false],
    lengths: [SUSP_REST, SUSP_REST, SUSP_REST, SUSP_REST],
    forwardSpeed: 0,
    lateralSpeed: 0,
    rearSlip: 0,
    upY: 1
  };
  /** Rear lateral grip, restored gradually after the handbrake is released. */
  private rearGrip = 1;

  constructor(readonly body: Body, readonly mass: number) {}

  reset(): void {
    this.rearGrip = 1;
  }

  /** Call once per tick before world.step(). */
  apply(R: Rapier, world: World, c: CarControls, dt: number): CarTelemetry {
    const body = this.body;
    const t = this.telemetry;
    const pos = body.translation();
    const rot = body.rotation();
    const fwd = rotate(rot, { x: 0, y: 0, z: 1 });
    const left = rotate(rot, { x: 1, y: 0, z: 0 });
    const up = rotate(rot, { x: 0, y: 1, z: 0 });
    const com = body.worldCom();
    const lin = body.linvel();
    t.upY = up.y;
    t.forwardSpeed = lin.x * fwd.x + lin.z * fwd.z;
    t.lateralSpeed = lin.x * left.x + lin.z * left.z;

    const share = this.mass / 4;
    this.rearGrip = c.handbrake > 0.2
      ? lerp(this.rearGrip, lerp(1, 0.3, clamp(c.handbrake, 0, 1)), Math.min(1, dt * 14))
      : Math.min(1, this.rearGrip + dt * 1.6);

    let rearSlip = 0;
    const rayGroups = groups(GROUP_VEHICLE, GROUP_STATIC | GROUP_HUMP);
    const ray = new R.Ray({ x: 0, y: 0, z: 0 }, { x: -up.x, y: -up.y, z: -up.z });

    for (let i = 0; i < 4; i++) {
      const w = WHEELS[i];
      const off = rotate(rot, { x: w.x, y: HARD_Y, z: w.z });
      const hard = { x: pos.x + off.x, y: pos.y + off.y, z: pos.z + off.z };
      ray.origin = hard;
      const hit = up.y > 0.3
        ? world.castRayAndGetNormal(ray, SUSP_REST + WHEEL_RADIUS, true, undefined, rayGroups, undefined, body)
        : null;
      t.contacts[i] = !!hit;
      if (!hit) {
        t.lengths[i] = SUSP_REST;
        continue;
      }
      const dist = hit.timeOfImpact;
      t.lengths[i] = Math.max(0, dist - WHEEL_RADIUS);
      const n = hit.normal.y > 0.5 ? hit.normal : { x: 0, y: 1, z: 0 };
      const hv = body.velocityAtPoint(hard);
      const vUp = hv.x * n.x + hv.y * n.y + hv.z * n.z;
      const load = clamp(
        STIFFNESS * (SUSP_REST + WHEEL_RADIUS - dist) - DAMPING * vUp,
        0,
        this.mass * 9.81 * 1.4
      );
      body.applyImpulseAtPoint({ x: n.x * load * dt, y: n.y * load * dt, z: n.z * load * dt }, hard, true);

      // Tyre frame projected on the ground.
      const steer = w.front ? c.steer : 0;
      const cs = Math.cos(steer);
      const sn = Math.sin(steer);
      let fx = fwd.x * cs + left.x * sn;
      let fy = fwd.y * cs + left.y * sn;
      let fz = fwd.z * cs + left.z * sn;
      const dn = fx * n.x + fy * n.y + fz * n.z;
      fx -= n.x * dn;
      fy -= n.y * dn;
      fz -= n.z * dn;
      const fl = Math.hypot(fx, fy, fz) || 1;
      fx /= fl;
      fy /= fl;
      fz /= fl;
      const sx = n.y * fz - n.z * fy;
      const sy = n.z * fx - n.x * fz;
      const sz = n.x * fy - n.y * fx;

      const contact = { x: hard.x - up.x * dist, y: hard.y - up.y * dist, z: hard.z - up.z * dist };
      const cv = body.velocityAtPoint(contact);
      const vLong = cv.x * fx + cv.y * fy + cv.z * fz;
      const vLat = cv.x * sx + cv.y * sy + cv.z * sz;
      if (!w.front) rearSlip += Math.abs(vLat) * 0.5;

      const muLong = 1.25 * c.grip;
      const muLat = 1.4 * c.grip * (w.front ? 1 : this.rearGrip);

      // Slip-angle curve: linear to the peak, then a mild falloff that keeps drifts catchable.
      const alpha = Math.atan2(vLat, Math.max(Math.abs(vLong), 3));
      const a = Math.abs(alpha) / 0.11;
      const curve = a < 1 ? a : 1 - 0.14 * Math.min(1, (a - 1) / 4);
      let lat = -Math.sign(alpha) * curve * muLat * load;
      const latStop = (share * Math.abs(vLat) * 0.85) / dt;
      lat = clamp(lat, -latStop, latStop);

      // Engine: 4WD with a rear bias. Brakes: front bias like a short utility jeep.
      let long = c.drive * share * (w.front ? 0.8 : 1.2);
      if (!w.front && c.handbrake > 0.1) long = 0;
      const stopForce = (share * Math.abs(vLong)) / dt;
      let brake = c.brake * BRAKE_DECEL * c.grip * share * (w.front ? 1.3 : 0.7);
      if (!w.front) brake += c.handbrake * muLong * load * 0.55;
      else if (Math.abs(t.forwardSpeed) < 6) brake += c.handbrake * muLong * load * 0.6;
      brake = Math.min(brake, stopForce, muLong * load * 1.05);
      long -= Math.sign(vLong) * brake;

      // Friction circle: a tyre that is braking or driving hard has less side grip.
      const limit = muLong * load * 1.1;
      long = clamp(long, -limit, limit);
      const room = Math.sqrt(Math.max(0.3, 1 - (long / Math.max(limit, 1)) ** 2));
      lat *= room;

      // Apply above the contact patch: enough lever to lean, not enough to tip.
      const comY = com.y;
      const longAt = { x: contact.x, y: comY - (comY - contact.y) * 0.95, z: contact.z };
      const latAt = { x: contact.x, y: comY - (comY - contact.y) * 0.85, z: contact.z };
      body.applyImpulseAtPoint({ x: fx * long * dt, y: fy * long * dt, z: fz * long * dt }, longAt, true);
      body.applyImpulseAtPoint({ x: sx * lat * dt, y: sy * lat * dt, z: sz * lat * dt }, latAt, true);
    }

    // Aerodynamic and rolling drag.
    const speed = Math.hypot(lin.x, lin.z);
    if (speed > 0.05) {
      const drag = Math.min(speed, (0.3 + 0.0016 * speed * speed) * dt) * this.mass;
      body.applyImpulse({ x: (-lin.x / speed) * drag, y: 0, z: (-lin.z / speed) * drag }, true);
    }
    t.rearSlip = rearSlip;
    return t;
  }

  /**
   * Arcade stability: yaw follows the steering, drifts stay catchable,
   * and the body is nudged back upright before it can roll over.
   */
  stabilise(c: CarControls, steerInput: number, dt: number): void {
    const t = this.telemetry;
    const av = this.body.angvel();
    let yawRate = av.y;
    let ax = av.x;
    let az = av.z;
    const grounded = t.contacts.filter(Boolean).length;
    const v = t.forwardSpeed;
    const speed = Math.hypot(v, t.lateralSpeed);

    if (grounded >= 2) {
      const sliding = Math.abs(t.lateralSpeed) > 3;
      let target: number;
      let gain: number;
      if (c.handbrake > 0.3 && speed > 6) {
        target = steerInput * 1.9 * (v >= 0 ? 1 : -1);
        gain = 3.2;
      } else {
        const cap = (13 * c.grip) / Math.max(Math.abs(v), 4);
        target = clamp((v * Math.tan(c.steer)) / WHEELBASE, -cap, cap);
        gain = sliding ? 4 : 7;
      }
      yawRate += (target - yawRate) * Math.min(1, gain * dt);

      // Never let the slide angle run away into a full spin.
      const beta = Math.atan2(t.lateralSpeed, Math.abs(v));
      if (speed > 6 && Math.abs(beta) > 0.7) {
        yawRate += (beta - Math.sign(beta) * 0.7) * 9 * dt * (v >= 0 ? 1 : -1);
        if (Math.sign(yawRate) !== Math.sign(beta)) yawRate *= Math.max(0, 1 - dt * 6);
      }
    }

    const up = rotate(this.body.rotation(), { x: 0, y: 1, z: 0 });
    const tilt = Math.acos(clamp(up.y, -1, 1));
    if (tilt > 0.1 && tilt < 1.3) {
      // axis = up x worldUp
      const axisX = -up.z;
      const axisZ = up.x;
      const len = Math.hypot(axisX, axisZ) || 1;
      const push = (tilt - 0.1) * (grounded ? 22 : 9) * dt;
      ax += (axisX / len) * push;
      az += (axisZ / len) * push;
      ax *= Math.max(0, 1 - dt * 1.5);
      az *= Math.max(0, 1 - dt * 1.5);
    }
    this.body.setAngvel({ x: ax, y: yawRate, z: az }, true);
  }
}
