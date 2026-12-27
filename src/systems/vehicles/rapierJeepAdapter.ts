import type { BuildingCollider, ProtectedBay, SpeedHump } from "../../contracts";
import type { SimCoreState } from "../../simulation";
import { clamp, lerp, weatherToRainIntensity, wrapAngle } from "../../simulation";
import { syncSeatedActors } from "../actors";
import {
  MAX_FORWARD_SPEED,
  MAX_REVERSE_SPEED,
  MAX_STEER_ANGLE,
  stepJeepPhysics,
  type VehicleStepParams
} from "./vehicleSystem";

type RapierModule = typeof import("@dimforge/rapier3d-compat");

export interface JeepPhysicsAdapter {
  readonly backend: "rapier" | "fallback";
  readonly ready: boolean;
  syncFromSim(state: SimCoreState): void;
  step(state: SimCoreState, params: VehicleStepParams): void;
  dispose(): void;
}

const WORLD_BOUNDS = { minX: -42, maxX: 192, minZ: -122, maxZ: 62 };
const CHASSIS_HALF = { x: 0.86, y: 0.32, z: 1.88 };
const WHEEL_RADIUS = 0.38;
const SUSP_REST = 0.36;
const CHASSIS_REST_Y = CHASSIS_HALF.y + WHEEL_RADIUS + SUSP_REST * 0.55; // ~0.90 m

function quatFromYaw(yaw: number): { x: number; y: number; z: number; w: number } {
  const half = yaw * 0.5;
  return { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
}

function yawPitchRollFromQuat(q: { x: number; y: number; z: number; w: number }): {
  yaw: number;
  pitch: number;
  roll: number;
} {
  // Forward axis (+Z rotated by q)
  const fx = 2 * (q.x * q.z + q.w * q.y);
  const fy = 2 * (q.y * q.z - q.w * q.x);
  const fz = 1 - 2 * (q.x * q.x + q.y * q.y);
  const yaw = Math.atan2(fx, fz);
  const pitch = Math.asin(clamp(-fy, -1, 1));
  // Right axis (+X rotated by q)
  const ry = 2 * (q.x * q.y + q.w * q.z);
  const roll = Math.asin(clamp(ry, -1, 1));
  return { yaw: wrapAngle(yaw), pitch, roll };
}

/**
 * Fixed-step Rapier3D DynamicRayCastVehicleController adapter for the player jeep.
 * Runs fully offline using bundled @dimforge/rapier3d-compat WASM.
 * Automatically falls back to deterministic stepJeepPhysics() if init fails or before ready.
 */
export class RapierJeepAdapter implements JeepPhysicsAdapter {
  private rapier: RapierModule | null = null;
  private world: import("@dimforge/rapier3d-compat").World | null = null;
  private chassis: import("@dimforge/rapier3d-compat").RigidBody | null = null;
  private controller: import("@dimforge/rapier3d-compat").DynamicRayCastVehicleController | null = null;
  private staticWorldKey = "";
  private bayColliders = new Map<number, ProtectedBay>();
  private barrierBody: import("@dimforge/rapier3d-compat").RigidBody | null = null;
  private disposed = false;
  private _ready = false;

  get ready(): boolean {
    return this._ready;
  }

  get backend(): "rapier" | "fallback" {
    return this._ready && this.world && this.chassis && this.controller ? "rapier" : "fallback";
  }

  async init(
    state: SimCoreState,
    colliders: readonly BuildingCollider[],
    bays: readonly ProtectedBay[],
    speedHumps: readonly SpeedHump[]
  ): Promise<boolean> {
    if (this._ready || this.disposed) return this._ready;
    try {
      const RAPIER = await import("@dimforge/rapier3d-compat");
      await RAPIER.init();
      if (this.disposed) return false;

      this.rapier = RAPIER;
      const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
      world.timestep = 1 / 60;
      this.world = world;

      this.buildStaticWorld(colliders, bays, speedHumps);
      this.buildJeepRig(state);
      this._ready = true;
      this.syncFromSim(state);
      return true;
    } catch {
      this.dispose();
      return false;
    }
  }

  private buildStaticWorld(
    colliders: readonly BuildingCollider[],
    bays: readonly ProtectedBay[],
    speedHumps: readonly SpeedHump[]
  ): void {
    const R = this.rapier!;
    const W = this.world!;

    // Ground slab (top exactly at y = 0)
    const groundBody = W.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(75, -0.5, -30));
    W.createCollider(R.ColliderDesc.cuboid(180, 0.5, 160).setFriction(1.0), groundBody);

    // World perimeter guard walls
    const walls: [number, number, number, number][] = [
      [WORLD_BOUNDS.minX - 1, -30, 1, 100],
      [WORLD_BOUNDS.maxX + 1, -30, 1, 100],
      [75, WORLD_BOUNDS.minZ - 1, 125, 1],
      [75, WORLD_BOUNDS.maxZ + 1, 125, 1]
    ];
    for (const [x, z, hx, hz] of walls) {
      const b = W.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(x, 2, z));
      W.createCollider(R.ColliderDesc.cuboid(hx, 3, hz).setFriction(0.15).setRestitution(0.05), b);
    }

    // Solid building walls
    for (const c of colliders) {
      const hx = (c.bounds.maxX - c.bounds.minX) * 0.5;
      const hy = Math.max(2, (c.bounds.maxY - c.bounds.minY) * 0.5);
      const hz = (c.bounds.maxZ - c.bounds.minZ) * 0.5;
      const cx = (c.bounds.minX + c.bounds.maxX) * 0.5;
      const cz = (c.bounds.minZ + c.bounds.maxZ) * 0.5;
      const body = W.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(cx, hy, cz));
      W.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setFriction(0.15).setRestitution(0.08), body);
    }

    // Protected bays (continuous iron rails/bollards physically intercept the jeep!)
    this.bayColliders.clear();
    for (const bay of bays) {
      if (!bay.hasRail && !bay.hasChildren) continue;
      const hx = (bay.bounds.maxX - bay.bounds.minX) * 0.5;
      const hz = (bay.bounds.maxZ - bay.bounds.minZ) * 0.5;
      const cx = (bay.bounds.minX + bay.bounds.maxX) * 0.5;
      const cz = (bay.bounds.minZ + bay.bounds.maxZ) * 0.5;
      const body = W.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(cx, 1.5, cz));
      const col = W.createCollider(R.ColliderDesc.cuboid(hx, 1.5, hz).setFriction(0.25).setRestitution(0.05), body);
      this.bayColliders.set(col.handle, bay);
    }

    // Indian speed humps as low, smooth angled speed-bump crowns for real wheel raycast compression!
    for (const hump of speedHumps) {
      const hBody = W.createRigidBody(
        R.RigidBodyDesc.fixed()
          .setTranslation(hump.position.x, hump.height * 0.25, hump.position.z)
          .setRotation(quatFromYaw(hump.yaw))
      );
      W.createCollider(
        R.ColliderDesc.cuboid(hump.width * 0.5, hump.height * 0.5, hump.length * 0.32).setFriction(0.95),
        hBody
      );
    }

    this.staticWorldKey = `${colliders.length}|${bays.length}|${speedHumps.length}`;
  }

  private buildJeepRig(state: SimCoreState): void {
    const R = this.rapier!;
    const W = this.world!;

    const bodyDesc = R.RigidBodyDesc.dynamic()
      .setTranslation(state.jeep.position.x, CHASSIS_REST_Y, state.jeep.position.z)
      .setRotation(quatFromYaw(state.jeep.yaw))
      .setLinearDamping(0.28)
      .setAngularDamping(2.6)
      .setCanSleep(false);
    const chassis = W.createRigidBody(bodyDesc);
    W.createCollider(
      R.ColliderDesc.cuboid(CHASSIS_HALF.x, CHASSIS_HALF.y, CHASSIS_HALF.z)
        .setDensity(520) // ~1,300 kg classic open-top jeep
        .setFriction(0.2)
        .setRestitution(0.04),
      chassis
    );

    const controller = W.createVehicleController(chassis);
    controller.indexUpAxis = 1;
    controller.setIndexForwardAxis = 2;

    // 4 wheels: front-left (+X,+Z), front-right (-X,+Z), rear-left (+X,-Z), rear-right (-X,-Z)
    const wheelPositions: { x: number; y: number; z: number; front: boolean }[] = [
      { x: 0.86, y: -CHASSIS_HALF.y + 0.08, z: 1.25, front: true },
      { x: -0.86, y: -CHASSIS_HALF.y + 0.08, z: 1.25, front: true },
      { x: 0.86, y: -CHASSIS_HALF.y + 0.08, z: -1.2, front: false },
      { x: -0.86, y: -CHASSIS_HALF.y + 0.08, z: -1.2, front: false }
    ];
    for (let i = 0; i < wheelPositions.length; i++) {
      const wp = wheelPositions[i];
      controller.addWheel(
        { x: wp.x, y: wp.y, z: wp.z },
        { x: 0, y: -1, z: 0 },
        { x: -1, y: 0, z: 0 },
        SUSP_REST,
        WHEEL_RADIUS
      );
      controller.setWheelSuspensionStiffness(i, wp.front ? 38 : 33);
      controller.setWheelSuspensionCompression(i, 4.8);
      controller.setWheelSuspensionRelaxation(i, 5.8);
      controller.setWheelMaxSuspensionForce(i, 24000);
      controller.setWheelMaxSuspensionTravel(i, 0.24);
      controller.setWheelSideFrictionStiffness(i, 1.42);
      controller.setWheelFrictionSlip(i, wp.front ? 2.9 : 2.75);
    }

    this.chassis = chassis;
    this.controller = controller;
  }

  syncFromSim(state: SimCoreState): void {
    if (!this.ready || !this.chassis || !this.controller) return;
    const j = state.jeep;
    const q = quatFromYaw(j.yaw);
    this.chassis.setTranslation({ x: j.position.x, y: CHASSIS_REST_Y + clamp(j.suspensionY, -0.05, 0.15), z: j.position.z }, true);
    this.chassis.setRotation(q, true);
    const fx = Math.sin(j.yaw);
    const fz = Math.cos(j.yaw);
    this.chassis.setLinvel({ x: fx * j.speed, y: 0, z: fz * j.speed }, true);
    this.chassis.setAngvel({ x: 0, y: 0, z: 0 }, true);
    for (let i = 0; i < 4; i++) {
      this.controller.setWheelEngineForce(i, 0);
      this.controller.setWheelBrake(i, 0);
      this.controller.setWheelSteering(i, 0);
    }
  }

  step(state: SimCoreState, params: VehicleStepParams): void {
    // Graceful fallback if Rapier hasn't initialized or was disabled
    if (!this.ready || !this.world || !this.chassis || !this.controller || !this.rapier) {
      stepJeepPhysics(state, params);
      return;
    }

    const { dt, input, colliders, bays, speedHumps } = params;
    const key = `${colliders.length}|${bays.length}|${speedHumps.length}`;
    if (key !== this.staticWorldKey) {
      // Rebuild static world once if custom test colliders differ from default Noorabad
      if (this.controller) this.world.removeVehicleController(this.controller);
      this.world.free();
      this.world = new this.rapier.World({ x: 0, y: -9.81, z: 0 });
      this.world.timestep = dt;
      this.buildStaticWorld(colliders, bays, speedHumps);
      this.buildJeepRig(state);
      this.syncFromSim(state);
    }

    const jeep = state.jeep;
    const rain = weatherToRainIntensity(state.weather);
    const surfaceGrip = lerp(1.0, 0.58, rain);
    const driving = !state.playerOnFoot && jeep.starterReady;

    const targetThrottle = driving ? clamp(input.throttle, 0, 1) : 0;
    const targetBrake = driving ? clamp(input.brake, 0, 1) : 0;
    const targetHandbrake = driving ? clamp(input.handbrake, 0, 1) : 1;

    jeep.throttle = lerp(jeep.throttle, targetThrottle, Math.min(1, dt * 10));
    jeep.brake = lerp(jeep.brake, targetBrake, Math.min(1, dt * 12));
    jeep.handbrake = lerp(jeep.handbrake, targetHandbrake, Math.min(1, dt * (targetHandbrake < jeep.handbrake ? 28 : 14)));

    // Measure current signed forward speed along chassis +Z
    const lin = this.chassis.linvel();
    const rot = this.chassis.rotation();
    const euler = yawPitchRollFromQuat(rot);
    const fx = Math.sin(euler.yaw);
    const fz = Math.cos(euler.yaw);
    const forwardSpeed = lin.x * fx + lin.z * fz;

    // Progressive speed-sensitive steering with self-centering return
    if (driving && Math.abs(input.steer) > 0.02) {
      const speedFactor = clamp(1 - Math.abs(forwardSpeed) / 30, 0.42, 1);
      const desired = clamp(input.steer, -1, 1) * MAX_STEER_ANGLE * speedFactor;
      jeep.steerAngle = lerp(jeep.steerAngle, desired, Math.min(1, dt * 7.4));
    } else {
      const returnRate = 5.4 + Math.abs(forwardSpeed) * 0.48;
      jeep.steerAngle = lerp(jeep.steerAngle, 0, Math.min(1, dt * returnRate));
    }

    // Engine / brake / reverse / handbrake forces scaled by wet grip
    let engineForce = 0;
    let frontBrake = 0;
    let rearBrake = 0;
    jeep.braking = false;
    jeep.reversing = false;

    const maxDriveForce = 7600 * surfaceGrip;
    const maxBrakeForce = 122 * surfaceGrip; // noticeable longer stops on wet roads

    if (jeep.throttle > 0.02) {
      if (forwardSpeed < -0.3) {
        frontBrake = maxBrakeForce * jeep.throttle * 1.22;
        rearBrake = maxBrakeForce * jeep.throttle * 0.62;
        jeep.braking = true;
      } else if (forwardSpeed < MAX_FORWARD_SPEED) {
        const taper = clamp(1 - forwardSpeed / (MAX_FORWARD_SPEED + 2.5), 0.14, 1);
        engineForce = maxDriveForce * jeep.throttle * taper;
      }
    }

    if (jeep.brake > 0.02) {
      if (forwardSpeed > 0.35) {
        // ~70/30 front-biased hydraulic brake balance matching short-wheelbase utility jeep
        frontBrake = Math.max(frontBrake, maxBrakeForce * jeep.brake * 1.22);
        rearBrake = Math.max(rearBrake, maxBrakeForce * jeep.brake * 0.58);
        jeep.braking = true;
      } else if (forwardSpeed > -MAX_REVERSE_SPEED) {
        engineForce = -4350 * surfaceGrip * jeep.brake;
        jeep.reversing = true;
      }
    }

    if (jeep.handbrake > 0.05) {
      rearBrake = Math.max(rearBrake, 145 * surfaceGrip * jeep.handbrake);
      frontBrake = Math.max(frontBrake, 55 * surfaceGrip * jeep.handbrake);
      jeep.braking = jeep.braking || Math.abs(forwardSpeed) > 0.15;
    }

    // Parked jeep holds rock-steady without creeping
    if (!driving && Math.abs(forwardSpeed) < 0.25) {
      this.chassis.setLinvel({ x: 0, y: Math.min(0, lin.y), z: 0 }, true);
      this.chassis.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }

    // Update wheel grip, wet lateral traction, rear handbrake slip, steering, drive & braking
    const gripSlip = 2.9 * surfaceGrip;
    const baseSideStiff = lerp(1.42, 0.94, rain);
    const hbActive = jeep.handbrake > 0.15;
    for (let i = 0; i < 4; i++) {
      const isFront = i < 2;
      const rearHbFactor = !isFront && hbActive ? 0.62 : 1.0;
      const sideFactor = !isFront && hbActive ? 0.58 : 1.0;
      this.controller.setWheelFrictionSlip(i, (isFront ? gripSlip : gripSlip * 0.94) * rearHbFactor);
      this.controller.setWheelSideFrictionStiffness(i, baseSideStiff * sideFactor);
      this.controller.setWheelSteering(i, isFront ? jeep.steerAngle : 0);
      this.controller.setWheelEngineForce(i, isFront ? engineForce * 0.35 : engineForce * 0.65);
      this.controller.setWheelBrake(i, isFront ? frontBrake : rearBrake);
    }

    // Optional active barrier collider cleanup
    const hasBarrier = state.pursuit.units.some((u) => u.active && u.kind === "barrier");
    if (!hasBarrier && this.barrierBody) {
      this.world.removeRigidBody(this.barrierBody);
      this.barrierBody = null;
    }

    const prevSpeed = forwardSpeed;
    const prevSuspY = jeep.suspensionY;

    try {
      this.world.timestep = dt;
      this.controller.updateVehicle(dt);
      this.world.step();
    } catch {
      // Safety net: if Rapier WASM ever traps, disable cleanly and fall back to deterministic physics
      this.dispose();
      stepJeepPhysics(state, params);
      return;
    }

    // Read back body transform & velocities
    const pos = this.chassis.translation();
    const rotAfter = this.chassis.rotation();
    const linAfter = this.chassis.linvel();
    const angAfter = this.chassis.angvel();

    // Guard against NaN / flipped chassis / tunneling
    if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y) || !Number.isFinite(pos.z) || Math.abs(euler.pitch) > 0.7 || Math.abs(euler.roll) > 0.7) {
      this.chassis.setTranslation(
        { x: clamp(jeep.position.x, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX), y: CHASSIS_REST_Y, z: clamp(jeep.position.z, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ) },
        true
      );
      this.chassis.setRotation(quatFromYaw(jeep.yaw), true);
      this.chassis.setLinvel({ x: 0, y: 0, z: 0 }, true);
      this.chassis.setAngvel({ x: 0, y: 0, z: 0 }, true);
      syncSeatedActors(state);
      return;
    }

    const eAfter = yawPitchRollFromQuat(rotAfter);
    const fxAfter = Math.sin(eAfter.yaw);
    const fzAfter = Math.cos(eAfter.yaw);
    let signedSpeed = linAfter.x * fxAfter + linAfter.z * fzAfter;
    signedSpeed = clamp(signedSpeed, -MAX_REVERSE_SPEED, MAX_FORWARD_SPEED);
    if (Math.abs(signedSpeed) < 0.04 && jeep.throttle < 0.05 && jeep.brake < 0.05) {
      signedSpeed = 0;
    }

    // Clamp upright stability so the jeep never tips over during sharp curbs/humps
    if (Math.abs(eAfter.pitch) > 0.22 || Math.abs(eAfter.roll) > 0.2) {
      this.chassis.setRotation(quatFromYaw(eAfter.yaw), true);
      this.chassis.setAngvel({ x: 0, y: angAfter.y, z: 0 }, true);
    }

    // Protected bay guard rail event parity (margin covers jeep half-length 1.88 m)
    for (const bay of bays) {
      if (!bay.hasChildren || !bay.childIds[0]) continue;
      if (
        pos.x >= bay.bounds.minX - 2.2 &&
        pos.x <= bay.bounds.maxX + 2.2 &&
        pos.z >= bay.bounds.minZ - 2.2 &&
        pos.z <= bay.bounds.maxZ + 2.2
      ) {
        state.events.push({
          type: "ChildProtectionBlocked",
          entityId: bay.childIds[0],
          reason: "vehicle"
        });
      }
    }

    const longAccel = (signedSpeed - prevSpeed) / Math.max(dt, 1e-4);
    const wheelSuspY = clamp(pos.y - CHASSIS_REST_Y, -0.08, 0.24);
    const targetPitch = clamp(eAfter.pitch * 0.45 - longAccel * 0.012, -0.095, 0.095);
    const targetRoll = clamp(eAfter.roll * 0.4 + angAfter.y * signedSpeed * 0.012, -0.08, 0.08);

    jeep.position.x = clamp(pos.x, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX);
    jeep.position.z = clamp(pos.z, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ);
    jeep.position.y = wheelSuspY;
    jeep.suspensionY = lerp(prevSuspY, wheelSuspY, Math.min(1, dt * 16));
    jeep.suspensionVel = (jeep.suspensionY - prevSuspY) / Math.max(dt, 1e-4);
    jeep.yaw = eAfter.yaw;
    jeep.pitch = lerp(jeep.pitch, targetPitch, Math.min(1, dt * 10));
    jeep.roll = lerp(jeep.roll, targetRoll, Math.min(1, dt * 10));
    jeep.speed = signedSpeed;
    jeep.angularVel = angAfter.y;

    jeep.engineRpm = lerp(
      jeep.engineRpm,
      jeep.starterReady ? 820 + Math.abs(jeep.speed) * 240 + jeep.throttle * 650 : 0,
      Math.min(1, dt * 7)
    );
    jeep.wheelSpin += (jeep.speed / WHEEL_RADIUS) * dt;

    syncSeatedActors(state);
  }

  getWheelContacts(): { inContact: boolean; suspensionLength: number }[] {
    if (!this.controller) return [];
    const out: { inContact: boolean; suspensionLength: number }[] = [];
    for (let i = 0; i < 4; i++) {
      out.push({
        inContact: this.controller.wheelIsInContact(i),
        suspensionLength: this.controller.wheelSuspensionLength(i) ?? SUSP_REST
      });
    }
    return out;
  }

  dispose(): void {
    this.disposed = true;
    this._ready = false;
    try {
      if (this.world && this.controller) {
        this.world.removeVehicleController(this.controller);
      }
      this.world?.free();
    } catch {
      // ignore double free
    }
    this.world = null;
    this.chassis = null;
    this.controller = null;
    this.barrierBody = null;
  }
}

export function createFallbackJeepAdapter(): JeepPhysicsAdapter {
  return {
    backend: "fallback",
    ready: true,
    syncFromSim() {},
    step(state, params) {
      stepJeepPhysics(state, params);
    },
    dispose() {}
  };
}
