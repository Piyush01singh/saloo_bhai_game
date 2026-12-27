/**
 * One Rapier world for the whole street: buildings, humps, the player jeep,
 * traffic, police and knockable props. Bundled WASM, fully offline; falls back
 * to the deterministic stepJeepPhysics() if it cannot start.
 */
import type { BuildingCollider, GameEvent, InputState, ProtectedBay, SpeedHump, Vec3 } from "../../contracts";
import type { SimCoreState } from "../../simulation";
import { clamp, weatherToRainIntensity, wrapAngle } from "../../simulation";
import { syncSeatedActors } from "../actors";
import { planGangMove } from "../response/gang";
import { planPoliceMove } from "../response/policeDriver";
import { quatFromYaw, yawPitchRoll, REST_Y, WHEEL_RADIUS, SUSP_REST } from "./raycastCar";
import { StreetWorld, type ImpactReport } from "./streetWorld";
import {
  MAX_REVERSE_SPEED,
  maxSteerAngle,
  refillNitro,
  stepEngine,
  stepEngineRpm,
  stepNitro,
  surfaceGrip,
  topSpeed
} from "./drivetrain";
import { boxGap, type Box2 } from "./obb";
import { lastSimTick } from "./physicsRegistry";
import { stepJeepPhysics, type VehicleStepParams } from "./vehicleSystem";

type RapierModule = typeof import("@dimforge/rapier3d-compat");

export interface JeepPhysicsAdapter {
  readonly backend: "rapier" | "fallback";
  readonly ready: boolean;
  syncFromSim(state: SimCoreState): void;
  step(state: SimCoreState, params: VehicleStepParams): void;
  dispose(): void;
}

const WORLD_BOUNDS = { minX: -42, maxX: 192, minZ: -122, maxZ: 62 };
const IMPACT_COOLDOWN_SEC = 0.4;
/** A prop being bulldozed along is one hit, not a drum roll. */
const PROP_COOLDOWN_SEC = 1.2;
/** Below these contact impulses (N·s) a touch is just a scrape. */
const MIN_IMPULSE_SOLID = 2500;
const MIN_IMPULSE_PROP = 6;
const HEAL_PER_SEC = 0.025;
/** Share of the jeep's health one full-force hit takes. */
const HIT_DAMAGE = { building: 0.14, traffic: 0.14, police: 0.12, gang: 0.15, prop: 0 };

export class RapierJeepAdapter implements JeepPhysicsAdapter {
  private rapier: RapierModule | null = null;
  private street: StreetWorld | null = null;
  private bound: SimCoreState | null = null;
  private worldKey = "";
  private layout: [readonly BuildingCollider[], readonly ProtectedBay[], readonly SpeedHump[]] = [[], [], []];
  private disposed = false;
  private _ready = false;

  private last = { x: 0, z: 0, yaw: 0, speed: 0 };
  private clockSec = 0;
  private sinceHitSec = 0;
  private stuckSec = 0;
  private drift = { active: false, seconds: 0, meters: 0, quietSec: 0 };
  private impactAt = new Map<string, number>();
  private passes = new Map<string, { gap: number; touched: boolean; fast: boolean }>();

  get ready(): boolean {
    return this._ready;
  }

  get backend(): "rapier" | "fallback" {
    return this._ready && this.street ? "rapier" : "fallback";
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
      this.layout = [colliders, bays, speedHumps];
      this.rebuild(state);
      this._ready = true;
      return true;
    } catch (error) {
      console.warn("Rapier could not start, using fallback physics", error);
      this.dispose();
      return false;
    }
  }

  private rebuild(state: SimCoreState): void {
    this.street?.dispose();
    this.street = null;
    const [colliders, bays, humps] = this.layout;
    this.worldKey = `${colliders.length}|${bays.length}|${humps.length}`;
    this.street = new StreetWorld(this.rapier!, state, colliders, bays, humps);
    this.bound = state;
    this.impactAt.clear();
    this.passes.clear();
    this.drift = { active: false, seconds: 0, meters: 0, quietSec: 0 };
    this.stuckSec = 0;
    this.placeJeep(state);
  }

  /** Puts the jeep body exactly where the simulation says it is. */
  private placeJeep(state: SimCoreState): void {
    const street = this.street!;
    const j = state.jeep;
    const body = street.jeep.body;
    body.setTranslation({ x: j.position.x, y: REST_Y, z: j.position.z }, true);
    body.setRotation(quatFromYaw(j.yaw), true);
    body.setLinvel({ x: Math.sin(j.yaw) * j.speed, y: 0, z: Math.cos(j.yaw) * j.speed }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    street.jeep.reset();
    j.rotation = quatFromYaw(j.yaw);
    j.slip = 0;
    j.drifting = false;
    this.remember(state);
    street.clearTrafficAround(state, j.position, 9);
  }

  private remember(state: SimCoreState): void {
    const j = state.jeep;
    this.last = { x: j.position.x, z: j.position.z, yaw: j.yaw, speed: j.speed };
  }

  syncFromSim(state: SimCoreState): void {
    if (!this.ready || !this.street) return;
    if (state !== this.bound) this.rebuild(state);
    else this.placeJeep(state);
  }

  step(state: SimCoreState, params: VehicleStepParams): void {
    if (!this.ready || !this.street || !this.rapier) {
      stepJeepPhysics(state, params);
      return;
    }
    const { colliders, bays, speedHumps } = params;
    const key = `${colliders.length}|${bays.length}|${speedHumps.length}`;
    try {
      if (key !== this.worldKey) {
        this.layout = [colliders, bays, speedHumps];
        this.rebuild(state);
      } else if (state !== this.bound) {
        this.rebuild(state);
      }
      this.simulate(state, params);
    } catch (error) {
      // Safety net: if the WASM ever traps, drop to the deterministic model.
      console.warn("Rapier step failed, using fallback physics", error);
      this.dispose();
      stepJeepPhysics(state, params);
    }
  }

  private simulate(state: SimCoreState, params: VehicleStepParams): void {
    const { dt, input, bays } = params;
    const street = this.street!;
    const jeep = state.jeep;
    this.clockSec += dt;

    // Honour anything other systems did to the jeep since the last tick.
    if (
      Math.abs(jeep.position.x - this.last.x) > 0.03 ||
      Math.abs(jeep.position.z - this.last.z) > 0.03 ||
      Math.abs(wrapAngle(jeep.yaw - this.last.yaw)) > 0.005
    ) {
      this.placeJeep(state);
    } else if (Math.abs(jeep.speed - this.last.speed) > 0.05) {
      const change = jeep.speed - this.last.speed;
      const v = street.jeep.body.linvel();
      street.jeep.body.setLinvel(
        { x: v.x + Math.sin(jeep.yaw) * change, y: v.y, z: v.z + Math.cos(jeep.yaw) * change },
        true
      );
    }

    this.driveJeep(state, input, dt);
    this.drivePursuers(state, params);
    street.driveTraffic(state, dt);

    const impacts = street.step(dt);
    this.readJeep(state, dt, bays);
    street.readBack(state, dt);
    this.reportImpacts(state, impacts);
    this.reportNearMisses(state);
    this.reportDrift(state, dt);
    this.remember(state);
    syncSeatedActors(state);
  }

  private driveJeep(state: SimCoreState, input: InputState, dt: number): void {
    const street = this.street!;
    const car = street.jeep;
    const jeep = state.jeep;
    const rain = weatherToRainIntensity(state.weather);
    const grip = surfaceGrip(rain);
    const driving = !state.playerOnFoot && jeep.starterReady;
    const wantNitro = driving && (input.nitro ?? 0) > 0.5;

    const lin = car.body.linvel();
    const rot = car.body.rotation();
    const yaw = yawPitchRoll(rot).yaw;
    const speed = lin.x * Math.sin(yaw) + lin.z * Math.cos(yaw);

    const nitro = stepNitro(jeep, wantNitro && speed > -0.5, speed, jeep.drifting === true, dt);
    const targetThrottle = driving ? clamp(nitro ? 1 : input.throttle, 0, 1) : 0;
    const targetBrake = driving ? clamp(input.brake, 0, 1) : 0;
    const targetHandbrake = driving ? clamp(input.handbrake, 0, 1) : 1;
    jeep.throttle += (targetThrottle - jeep.throttle) * Math.min(1, dt * 10);
    jeep.brake += (targetBrake - jeep.brake) * Math.min(1, dt * 12);
    jeep.handbrake += (targetHandbrake - jeep.handbrake) * Math.min(1, dt * (targetHandbrake < jeep.handbrake ? 28 : 14));

    // Speed-sensitive steering with quick self-centring.
    if (driving && Math.abs(input.steer) > 0.02) {
      const desired = clamp(input.steer, -1, 1) * maxSteerAngle(speed, grip);
      jeep.steerAngle += (desired - jeep.steerAngle) * Math.min(1, dt * 8);
    } else {
      jeep.steerAngle -= jeep.steerAngle * Math.min(1, dt * (6 + Math.abs(speed) * 0.3));
    }

    let drive = 0;
    let brake = 0;
    jeep.braking = false;
    jeep.reversing = false;

    const power = stepEngine(jeep, speed, rain, nitro, dt);
    if (jeep.throttle > 0.02) {
      if (speed < -0.5) {
        brake = jeep.throttle;
        jeep.braking = true;
      } else {
        drive = power * jeep.throttle;
      }
    }
    if (!jeep.reversing && speed > topSpeed(rain, nitro) + 0.4) drive = -2;

    if (jeep.brake > 0.02) {
      if (speed > 0.5) {
        brake = Math.max(brake, jeep.brake);
        drive = Math.min(drive, 0);
        jeep.braking = true;
      } else if (speed > -MAX_REVERSE_SPEED) {
        drive = -5.5 * grip * jeep.brake;
        jeep.reversing = true;
      }
    }
    if (jeep.handbrake > 0.05) jeep.braking = jeep.braking || Math.abs(speed) > 0.15;
    if (Math.abs(speed) < 0.5 && jeep.throttle < 0.05 && jeep.brake < 0.05) brake = 0.3;

    // A parked or idle jeep holds rock steady instead of creeping on its springs.
    const idle = jeep.throttle < 0.05 && jeep.brake < 0.05;
    const crawl = Math.hypot(lin.x, lin.z);
    if ((!driving && crawl < 0.4) || (idle && crawl < 0.2)) {
      car.body.setLinvel({ x: 0, y: Math.min(0, lin.y), z: 0 }, true);
      car.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }

    const controls = { drive, brake, handbrake: jeep.handbrake, steer: jeep.steerAngle, grip };
    car.apply(this.rapier!, street.world, controls, dt);
    car.stabilise(controls, driving ? clamp(input.steer, -1, 1) : 0, dt);
  }

  private drivePursuers(state: SimCoreState, params: VehicleStepParams): void {
    const playerPos = state.playerOnFoot ? state.playerTransform.position : state.jeep.position;
    this.street!.drivePursuers(state, params.dt, (unit) =>
      (unit.service === "gang" ? planGangMove : planPoliceMove)(state, unit, playerPos, params.colliders, params.bays));
  }

  private readJeep(state: SimCoreState, dt: number, bays: readonly ProtectedBay[]): void {
    const car = this.street!.jeep;
    const body = car.body;
    const jeep = state.jeep;
    let pose = this.street!.pose(body, REST_Y);
    const broken = !Number.isFinite(pose.position.x + pose.position.y + pose.position.z);
    const lin = body.linvel();
    const up = car.telemetry.upY;
    const stranded = up < 0.45 || (!car.telemetry.contacts.some(Boolean) && Math.hypot(lin.x, lin.y, lin.z) < 1.5);
    this.stuckSec = stranded ? this.stuckSec + dt : 0;

    // Upright reset after two seconds on its roof or side.
    if (broken || this.stuckSec > 2 || pose.position.y < -3) {
      const x = clamp(broken ? this.last.x : pose.position.x, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX);
      const z = clamp(broken ? this.last.z : pose.position.z, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ);
      const yaw = broken ? this.last.yaw : yawPitchRoll(body.rotation()).yaw;
      body.setTranslation({ x, y: REST_Y + 0.1, z }, true);
      body.setRotation(quatFromYaw(yaw), true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      this.stuckSec = 0;
      pose = this.street!.pose(body, REST_Y);
    }

    const rot = body.rotation();
    const euler = yawPitchRoll(rot);
    const v = body.linvel();
    let speed = v.x * Math.sin(euler.yaw) + v.z * Math.cos(euler.yaw);
    if (Math.abs(speed) < 0.04 && jeep.throttle < 0.05 && jeep.brake < 0.05) speed = 0;

    const heave = clamp(pose.position.y, -0.12, 3);
    jeep.position.x = clamp(pose.position.x, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX);
    jeep.position.z = clamp(pose.position.z, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ);
    jeep.position.y = heave;
    jeep.suspensionVel = (heave - jeep.suspensionY) / Math.max(dt, 1e-4);
    jeep.suspensionY = heave;
    jeep.rotation = { x: rot.x, y: rot.y, z: rot.z, w: rot.w };
    jeep.yaw = euler.yaw;
    jeep.pitch = euler.pitch;
    jeep.roll = euler.roll;
    jeep.speed = speed;
    jeep.angularVel = body.angvel().y;
    jeep.wheelContact = [...car.telemetry.contacts];
    // Dents knock themselves out while nobody is hitting the jeep.
    this.sinceHitSec += dt;
    jeep.damage = Math.max(0, (jeep.damage ?? 0) - (this.sinceHitSec > 5 ? HEAL_PER_SEC * dt : 0));
    stepEngineRpm(jeep, speed, dt);
    jeep.wheelSpin += (speed / WHEEL_RADIUS) * dt;

    // Protected bay guard rail event (margin covers the jeep half length).
    for (const bay of bays) {
      if (!bay.hasChildren || !bay.childIds[0]) continue;
      const p = jeep.position;
      if (
        p.x >= bay.bounds.minX - 2.2 && p.x <= bay.bounds.maxX + 2.2 &&
        p.z >= bay.bounds.minZ - 2.2 && p.z <= bay.bounds.maxZ + 2.2
      ) {
        state.events.push({ type: "ChildProtectionBlocked", entityId: bay.childIds[0], reason: "vehicle" });
      }
    }
  }

  private reportImpacts(state: SimCoreState, impacts: ImpactReport[]): void {
    const jeep = state.jeep;
    for (const hit of impacts) {
      const min = hit.with === "prop" ? MIN_IMPULSE_PROP : MIN_IMPULSE_SOLID;
      const pass = this.passes.get(hit.targetId);
      if (pass) pass.touched = true;
      if (hit.impulse < min) continue;
      const key = `${hit.with}:${hit.targetId}`;
      const cooldown = hit.with === "prop" ? PROP_COOLDOWN_SEC : IMPACT_COOLDOWN_SEC;
      if (this.clockSec - (this.impactAt.get(key) ?? -9) < cooldown) continue;
      this.impactAt.set(key, this.clockSec);
      const strength = clamp(hit.impulse / (hit.with === "prop" ? 900 : 22000), 0.02, 1);
      const position: Vec3 = hit.position ?? {
        x: jeep.position.x + Math.sin(jeep.yaw) * 1.9 * Math.sign(jeep.speed || 1),
        y: 0.7,
        z: jeep.position.z + Math.cos(jeep.yaw) * 1.9 * Math.sign(jeep.speed || 1)
      };
      if (hit.with !== "prop" && hit.impulse > 4000) {
        jeep.damage = clamp((jeep.damage ?? 0) + strength * HIT_DAMAGE[hit.with], 0, 1);
        this.sinceHitSec = 0;
      }
      const event: GameEvent = {
        type: "VehicleImpact",
        with: hit.with,
        targetId: hit.targetId,
        strength,
        position,
        tick: lastSimTick(state)
      };
      state.events.push(event);
    }
  }

  private reportNearMisses(state: SimCoreState): void {
    const jeep = state.jeep;
    if (state.playerOnFoot) {
      this.passes.clear();
      return;
    }
    const me: Box2 = { x: jeep.position.x, z: jeep.position.z, yaw: jeep.yaw, halfW: 0.9, halfL: 1.9 };
    const vx = Math.sin(jeep.yaw) * jeep.speed;
    const vz = Math.cos(jeep.yaw) * jeep.speed;
    const check = (id: string, box: Box2, ovx: number, ovz: number) => {
      const far = Math.hypot(box.x - me.x, box.z - me.z) > 12;
      const gap = far ? 9 : boxGap(me, box);
      let pass = this.passes.get(id);
      if (gap < 1.2) {
        const fast = Math.abs(jeep.speed) > 8 && Math.hypot(vx - ovx, vz - ovz) > 4;
        if (!pass) {
          pass = { gap, touched: gap <= 0.05, fast };
          this.passes.set(id, pass);
        }
        pass.gap = Math.min(pass.gap, gap);
        pass.touched ||= gap <= 0.05;
        pass.fast ||= fast;
      } else if (pass && gap > 2.6) {
        this.passes.delete(id);
        if (!pass.touched && pass.fast) {
          state.events.push({ type: "NearMiss", targetId: id, gapM: pass.gap, tick: lastSimTick(state) });
          refillNitro(jeep, 0.15);
        }
      }
    };
    for (const t of state.traffic) {
      check(t.id, { x: t.position.x, z: t.position.z, yaw: t.yaw, halfW: t.width / 2, halfL: t.length / 2 },
        Math.sin(t.yaw) * t.speed, Math.cos(t.yaw) * t.speed);
    }
    for (const u of [...state.pursuit.units, ...state.gang.units]) {
      if (u.kind !== "jeep") continue;
      check(u.id, { x: u.position.x, z: u.position.z, yaw: u.yaw, halfW: 0.9, halfL: 1.9 },
        Math.sin(u.yaw) * u.speed, Math.cos(u.yaw) * u.speed);
    }
  }

  private reportDrift(state: SimCoreState, dt: number): void {
    const car = this.street!.jeep;
    const jeep = state.jeep;
    const t = car.telemetry;
    const speed = Math.hypot(t.forwardSpeed, t.lateralSpeed);
    const beta = Math.abs(Math.atan2(t.lateralSpeed, Math.abs(t.forwardSpeed)));
    const sliding = !state.playerOnFoot && speed > 6 &&
      t.contacts.filter(Boolean).length >= 2 && (beta > 0.2 || t.rearSlip > 3.2);
    jeep.slip = t.rearSlip;
    jeep.drifting = sliding;
    const d = this.drift;
    if (sliding) {
      d.active = true;
      d.quietSec = 0;
      d.seconds += dt;
      d.meters += speed * dt;
    } else if (d.active) {
      d.quietSec += dt;
      if (d.quietSec > 0.3) {
        if (d.seconds >= 0.5) {
          state.events.push({ type: "DriftEnded", seconds: d.seconds, meters: d.meters, tick: lastSimTick(state) });
        }
        this.drift = { active: false, seconds: 0, meters: 0, quietSec: 0 };
      }
    }
  }

  getWheelContacts(): { inContact: boolean; suspensionLength: number }[] {
    const t = this.street?.jeep.telemetry;
    if (!t) return [];
    return t.contacts.map((inContact, i) => ({ inContact, suspensionLength: t.lengths[i] ?? SUSP_REST }));
  }

  /** Body and collider counts, for leak checks. */
  debugStats(): { bodies: number; colliders: number } {
    return {
      bodies: this.street?.world.bodies.len() ?? 0,
      colliders: this.street?.world.colliders.len() ?? 0
    };
  }

  dispose(): void {
    this.disposed = true;
    this._ready = false;
    this.street?.dispose();
    this.street = null;
    this.bound = null;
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
