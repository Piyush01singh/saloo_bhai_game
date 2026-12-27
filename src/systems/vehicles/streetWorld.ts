/** Owns every rigid body in the street; rebuilt from scratch for each new run. */
import type {
  BuildingCollider,
  PropState,
  ProtectedBay,
  PursuitUnitState,
  SpeedHump,
  TrafficVehicleState,
  Vec3
} from "../../contracts";
import type { SimCoreState } from "../../simulation";
import { clamp, weatherToRainIntensity, wrapAngle } from "../../simulation";
import { findPoliceSpawn, pursuitMemory, type PolicePlan } from "../response/policeDriver";
import { PROP_SPECS } from "../world/props";
import { nearestOnLane, sampleLane } from "../world/lanes";
import { projectToRoad } from "../world/roadGraph";
import { dragDecel, maxSteerAngle, surfaceGrip } from "./drivetrain";
import {
  createCarBody,
  groups,
  quatFromYaw,
  rotate,
  yawPitchRoll,
  RaycastCar,
  REST_Y,
  GROUP_HUMP,
  GROUP_PROP,
  GROUP_STATIC,
  GROUP_VEHICLE
} from "./raycastCar";
import { lastSimTick, setPhysicsDriven } from "./physicsRegistry";
import { ensureStreetProps, lanePath, respawnTraffic, setTrafficAim, trafficAim } from "./trafficSystem";

type Rapier = typeof import("@dimforge/rapier3d-compat");
type World = import("@dimforge/rapier3d-compat").World;
type Body = import("@dimforge/rapier3d-compat").RigidBody;
type EventQueue = import("@dimforge/rapier3d-compat").EventQueue;

const POLICE_MASS = 1500;
/** Moti Seth pays for armoured cars. */
const GANG_TOUGHNESS = 2.5;
const WRECK_DAMAGE = 45000;
/** No single blow can write off a police car. */
const MAX_DAMAGE_PER_STEP = 18000;
const WRECK_CLEAR_SEC = 9;
const TRAFFIC_CLEARANCE = 0.25;
const TRAFFIC_MASS: Record<TrafficVehicleState["kind"], number> = {
  scooter: 190, bicycle: 90, handcart: 160, rickshaw: 420, taxi: 1150, sedan: 1250,
  milk_van: 2600, truck: 4200, bus: 5200
};

type Tag =
  | { type: "static"; id: string }
  | { type: "ground" }
  | { type: "jeep" }
  | { type: "police"; unit: PursuitUnitState }
  | { type: "traffic"; tv: TrafficVehicleState }
  | { type: "prop"; prop: PropState };

export interface ImpactReport {
  with: "building" | "traffic" | "police" | "gang" | "prop";
  targetId: string;
  impulse: number;
  position: Vec3 | null;
}

interface PoliceRig {
  car: RaycastCar;
  colliders: number[];
  damage: number;
  flippedSec: number;
  wreckedSec: number;
  stallSec: number;
  reverseSec: number;
  trapSec: number;
  anchor: { x: number; z: number; sec: number };
  steer: number;
}

interface TrafficRig {
  body: Body;
  collider: number;
  restY: number;
  hitSec: number;
  rejoining: boolean;
  /** Last position published, to notice when something else moved the vehicle. */
  seen: Vec3;
}

export class StreetWorld {
  readonly world: World;
  readonly jeep: RaycastCar;
  private readonly queue: EventQueue;
  private readonly tags = new Map<number, Tag>();
  private police = new Map<PursuitUnitState, PoliceRig>();
  private traffic = new Map<TrafficVehicleState, TrafficRig>();
  private props: { prop: PropState; body: Body; home: Vec3 }[] = [];
  private propList: PropState[] | null = null;

  constructor(
    private readonly R: Rapier,
    state: SimCoreState,
    private readonly colliders: readonly BuildingCollider[],
    private readonly bays: readonly ProtectedBay[],
    humps: readonly SpeedHump[]
  ) {
    this.world = new R.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = 1 / 60;
    this.queue = new R.EventQueue(true);
    this.buildStatic(humps);

    const rig = createCarBody(R, this.world, state.jeep.position, state.jeep.yaw, 1400);
    this.jeep = new RaycastCar(rig.body, 1400);
    for (const h of rig.colliders) this.tags.set(h, { type: "jeep" });

    ensureStreetProps(state);
    this.syncProps(state);
    this.settleProps();
  }

  /** One step lets Rapier register the ground contacts; after it the props can truly sleep. */
  private settleProps(): void {
    this.world.step();
    for (const { prop, body } of this.props) {
      body.setTranslation(prop.position, false);
      body.setRotation(prop.rotation, false);
      body.setLinvel({ x: 0, y: 0, z: 0 }, false);
      body.setAngvel({ x: 0, y: 0, z: 0 }, false);
      body.sleep();
    }
  }

  private fixedBox(tag: Tag, x: number, y: number, z: number, hx: number, hy: number, hz: number, friction: number): void {
    const R = this.R;
    const col = this.world.createCollider(
      R.ColliderDesc.cuboid(hx, hy, hz)
        .setTranslation(x, y, z)
        .setFriction(friction)
        .setRestitution(0.1)
        .setCollisionGroups(groups(GROUP_STATIC, GROUP_VEHICLE | GROUP_PROP))
    );
    this.tags.set(col.handle, tag);
  }

  private buildStatic(humps: readonly SpeedHump[]): void {
    const R = this.R;
    // Ground slab, top exactly at y = 0.
    this.fixedBox({ type: "ground" }, 75, -0.5, -30, 180, 0.5, 160, 0.9);
    this.fixedBox({ type: "static", id: "wall.west" }, -43, 2, -30, 1, 3, 100, 0.15);
    this.fixedBox({ type: "static", id: "wall.east" }, 193, 2, -30, 1, 3, 100, 0.15);
    this.fixedBox({ type: "static", id: "wall.north" }, 75, 2, -123, 125, 3, 1, 0.15);
    this.fixedBox({ type: "static", id: "wall.south" }, 75, 2, 63, 125, 3, 1, 0.15);

    for (const c of this.colliders) {
      const b = c.bounds;
      const hy = Math.max(2, (b.maxY - b.minY) / 2);
      this.fixedBox({ type: "static", id: c.id }, (b.minX + b.maxX) / 2, hy, (b.minZ + b.maxZ) / 2,
        (b.maxX - b.minX) / 2, hy, (b.maxZ - b.minZ) / 2, 0.15);
    }
    // Protected bays are very tall so that nothing, not even a flung cone, gets in.
    for (const bay of this.bays) {
      if (!bay.hasRail && !bay.hasChildren) continue;
      const b = bay.bounds;
      this.fixedBox({ type: "static", id: bay.id }, (b.minX + b.maxX) / 2, 15, (b.minZ + b.maxZ) / 2,
        (b.maxX - b.minX) / 2, 15, (b.maxZ - b.minZ) / 2, 0.25);
    }
    // Speed humps: a rounded crown the wheel rays ride over.
    for (const hump of humps) {
      const pts: number[] = [];
      const halfZ = hump.length * 0.5;
      for (let i = 0; i <= 8; i++) {
        const z = -halfZ + (i / 8) * hump.length;
        const y = Math.cos((z / halfZ) * (Math.PI / 2)) * hump.height * 0.75;
        for (const x of [-hump.width / 2, hump.width / 2]) pts.push(x, y, z, x, -0.05, z);
      }
      const desc = R.ColliderDesc.convexHull(new Float32Array(pts));
      if (!desc) continue;
      this.world.createCollider(
        desc
          .setTranslation(hump.position.x, 0, hump.position.z)
          .setRotation(quatFromYaw(hump.yaw))
          .setCollisionGroups(groups(GROUP_HUMP, GROUP_VEHICLE | GROUP_PROP))
      );
    }
  }

  /** Ground-level origin and orientation of a body, as the renderer expects it. */
  pose(body: Body, restY: number): { position: Vec3; yaw: number } {
    const t = body.translation();
    const off = rotate(body.rotation(), { x: 0, y: restY, z: 0 });
    return {
      position: { x: t.x - off.x, y: t.y - off.y, z: t.z - off.z },
      yaw: yawPitchRoll(body.rotation()).yaw
    };
  }

  // ---------------------------------------------------------------- props

  private syncProps(state: SimCoreState): void {
    const list = state.props!;
    if (list === this.propList) return;
    this.propList = list;
    for (const p of this.props) {
      this.world.removeRigidBody(p.body);
    }
    for (const [h, tag] of this.tags) if (tag.type === "prop") this.tags.delete(h);
    const R = this.R;
    this.props = list.map((prop) => {
      const s = prop.size;
      const body = this.world.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setTranslation(prop.position.x, prop.position.y, prop.position.z)
          .setRotation(prop.rotation)
          .setLinearDamping(0.15)
          .setAngularDamping(0.4)
      );
      const shape = prop.kind === "barrel" || prop.kind === "bin"
        ? R.ColliderDesc.cylinder(s.y / 2, s.x / 2)
        : R.ColliderDesc.cuboid(s.x / 2, s.y / 2, s.z / 2);
      const col = this.world.createCollider(
        shape
          .setMass(PROP_SPECS[prop.kind].mass)
          .setFriction(0.6)
          .setRestitution(0.25)
          .setCollisionGroups(groups(GROUP_PROP, GROUP_STATIC | GROUP_HUMP | GROUP_VEHICLE | GROUP_PROP)),
        body
      );
      this.tags.set(col.handle, { type: "prop", prop });
      return { prop, body, home: { ...prop.position } };
    });
  }

  // ---------------------------------------------------------------- police

  private createPolice(unit: PursuitUnitState): PoliceRig {
    const made = createCarBody(this.R, this.world, unit.position, unit.yaw, POLICE_MASS);
    made.body.setLinvel({ x: Math.sin(unit.yaw) * unit.speed, y: 0, z: Math.cos(unit.yaw) * unit.speed }, true);
    for (const h of made.colliders) this.tags.set(h, { type: "police", unit });
    setPhysicsDriven(unit, true);
    return {
      car: new RaycastCar(made.body, POLICE_MASS),
      colliders: made.colliders,
      damage: 0,
      flippedSec: 0,
      wreckedSec: 0,
      stallSec: 0,
      reverseSec: 0,
      trapSec: 0,
      anchor: { x: unit.position.x, z: unit.position.z, sec: 0 },
      steer: 0
    };
  }

  private removePolice(unit: PursuitUnitState, rig: PoliceRig): void {
    this.world.removeRigidBody(rig.car.body);
    for (const h of rig.colliders) this.tags.delete(h);
    setPhysicsDriven(unit, false);
    this.police.delete(unit);
  }

  /** Drives every pursuing car, police and gang alike. */
  drivePursuers(state: SimCoreState, dt: number, plan: (unit: PursuitUnitState) => PolicePlan): void {
    const units = [...state.pursuit.units, ...state.gang.units].filter((u) => u.kind === "jeep" && u.active);
    for (const [unit, rig] of this.police) if (!units.includes(unit)) this.removePolice(unit, rig);
    const grip = Math.min(1, surfaceGrip(weatherToRainIntensity(state.weather)) * 1.12);

    for (const unit of units) {
      let rig = this.police.get(unit);
      if (!rig) {
        rig = this.createPolice(unit);
        this.police.set(unit, rig);
      }
      const car = rig.car;
      const v = car.telemetry.forwardSpeed;
      let drive = 0;
      let brake = 0;
      let handbrake = 0;
      let steerInput = 0;

      if (unit.wrecked) {
        brake = 0.5;
      } else {
        const move = plan(unit);
        const pos = car.body.translation();
        const yaw = yawPitchRoll(car.body.rotation()).yaw;
        let error = wrapAngle(Math.atan2(move.aim.x - pos.x, move.aim.z - pos.z) - yaw);

        // Swerve round civilians directly ahead.
        for (const t of state.traffic) {
          const dx = t.position.x - pos.x;
          const dz = t.position.z - pos.z;
          const lon = dx * Math.sin(yaw) + dz * Math.cos(yaw);
          const lat = dx * Math.cos(yaw) - dz * Math.sin(yaw);
          if (lon > 2 && lon < 4 + Math.abs(v) * 0.6 && Math.abs(lat) < 2) error -= (lat >= 0 ? 1 : -1) * 0.3;
        }

        const lock = maxSteerAngle(v, grip);
        let steer = clamp(error * 1.3, -lock, lock);
        const target = move.speed * clamp(1 - Math.abs(error) * 0.5, 0.3, 1);

        // Stuck: back off, turn the other way, and as a last resort come round again.
        rig.stallSec = move.speed > 2 && Math.abs(v) < 1 ? rig.stallSec + dt : 0;
        if (rig.stallSec > 1) {
          rig.stallSec = 0;
          rig.reverseSec = 1.1;
        }
        rig.anchor.sec += dt;
        if (Math.hypot(pos.x - rig.anchor.x, pos.z - rig.anchor.z) > 5 || move.speed < 2) {
          rig.anchor = { x: pos.x, z: pos.z, sec: 0 };
          rig.trapSec = 0;
        } else {
          rig.trapSec = rig.anchor.sec;
        }

        if (rig.reverseSec > 0) {
          rig.reverseSec -= dt;
          drive = -5;
          steer = -Math.sign(error || 1) * maxSteerAngle(0, grip) * 0.8;
        } else if (move.speed < 0.1) {
          brake = 1;
          if (Math.abs(v) < 2) handbrake = 1;
        } else if (v < target) {
          drive = clamp((target - v) * 2, 0, unit.service === "gang" ? 7.5 : 6 + state.pursuit.stars * 0.4) + dragDecel(v);
        } else {
          brake = clamp((v - target) / 7, 0, 1);
        }
        rig.steer += (steer - rig.steer) * Math.min(1, dt * 7);
        steerInput = clamp(rig.steer / lock, -1, 1);
        unit.sweepAngle = move.speed < 0.1 && !move.seesPlayer
          ? Math.sin(state.pursuit.elapsedSec * (0.9 + state.pursuit.stars * 0.16)) * 0.45
          : 0;

        const jeepPos = state.jeep.position;
        const distPlayer = Math.hypot(pos.x - jeepPos.x, pos.z - jeepPos.z);
        if ((rig.trapSec > 6 && distPlayer > 30) || pos.y < -3) {
          const spawn = pos.y < -3
            ? projectToRoad(pos).point
            : findPoliceSpawn(jeepPos, [], this.colliders);
          car.body.setTranslation({ x: spawn.x, y: REST_Y, z: spawn.z }, true);
          car.body.setRotation(quatFromYaw(Math.atan2(jeepPos.x - spawn.x, jeepPos.z - spawn.z)), true);
          car.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
          car.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
          rig.anchor = { x: spawn.x, z: spawn.z, sec: 0 };
          rig.trapSec = 0;
        }
      }

      const controls = { drive, brake, handbrake, steer: rig.steer, grip };
      car.apply(this.R, this.world, controls, dt);
      if (!unit.wrecked) car.stabilise(controls, steerInput, dt);
    }
  }

  private wreckPolice(state: SimCoreState, unit: PursuitUnitState): void {
    unit.wrecked = true;
    unit.isObserver = false;
    unit.canSeePlayer = false;
    unit.arrestProgress = 0;
    unit.sweepAngle = 0;
    state.events.push({ type: unit.service === "gang" ? "GangWrecked" : "PoliceWrecked", unitId: unit.id, tick: lastSimTick(state) });
  }

  // ---------------------------------------------------------------- traffic

  private createTraffic(tv: TrafficVehicleState): TrafficRig {
    const R = this.R;
    const hh = (tv.height - TRAFFIC_CLEARANCE) / 2;
    const restY = TRAFFIC_CLEARANCE + hh;
    const body = this.world.createRigidBody(
      R.RigidBodyDesc.dynamic()
        .setTranslation(tv.position.x, restY, tv.position.z)
        .setRotation(quatFromYaw(tv.yaw))
        .setGravityScale(0)
        .enabledRotations(false, true, false)
        .setCanSleep(false)
    );
    const col = this.world.createCollider(
      R.ColliderDesc.cuboid(tv.width / 2, hh, tv.length / 2)
        .setMass(TRAFFIC_MASS[tv.kind])
        .setFriction(0.5)
        .setRestitution(0.15)
        .setCollisionGroups(groups(GROUP_VEHICLE, GROUP_STATIC | GROUP_VEHICLE | GROUP_PROP))
        .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
        .setContactForceEventThreshold(2000),
      body
    );
    this.tags.set(col.handle, { type: "traffic", tv });
    setPhysicsDriven(tv, true);
    return { body, collider: col.handle, restY, hitSec: 0, rejoining: false, seen: tv.position };
  }

  private release(tv: TrafficVehicleState, rig: TrafficRig): void {
    if (tv.hit) return;
    tv.hit = true;
    rig.hitSec = 0;
    rig.rejoining = false;
    rig.body.setEnabledRotations(true, true, true, true);
    rig.body.setGravityScale(1, true);
    rig.body.setLinearDamping(0.6);
    rig.body.setAngularDamping(1.1);
  }

  private restore(tv: TrafficVehicleState, rig: TrafficRig, x: number, z: number, yaw: number): void {
    tv.hit = false;
    rig.body.setEnabledRotations(false, true, false, true);
    rig.body.setGravityScale(0, true);
    rig.body.setLinearDamping(0);
    rig.body.setAngularDamping(0);
    rig.body.setTranslation({ x, y: rig.restY, z }, true);
    rig.body.setRotation(quatFromYaw(yaw), true);
    rig.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    rig.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  /** Moves any traffic out from under a teleported jeep. */
  clearTrafficAround(state: SimCoreState, pos: Vec3, radius: number): void {
    for (const tv of state.traffic) {
      if (Math.hypot(tv.position.x - pos.x, tv.position.z - pos.z) > radius + tv.length / 2) continue;
      respawnTraffic(state, tv); // the next drive step moves the body
    }
  }

  driveTraffic(state: SimCoreState, dt: number): void {
    for (const [tv, rig] of this.traffic) {
      if (state.traffic.includes(tv)) continue;
      this.world.removeRigidBody(rig.body);
      this.tags.delete(rig.collider);
      setPhysicsDriven(tv, false);
      this.traffic.delete(tv);
    }
    for (const tv of state.traffic) {
      let rig = this.traffic.get(tv);
      if (!rig) {
        rig = this.createTraffic(tv);
        this.traffic.set(tv, rig);
      }
      const body = rig.body;
      if (tv.position !== rig.seen) {
        // Respawned by the AI or placed by a script: bring the body along.
        this.restore(tv, rig, tv.position.x, tv.position.z, tv.yaw);
        rig.seen = tv.position;
        setTrafficAim(tv, { x: tv.position.x, z: tv.position.z, yaw: tv.yaw });
        continue;
      }
      const pos = body.translation();

      if (tv.hit) {
        rig.hitSec += dt;
        const v = body.linvel();
        const up = rotate(body.rotation(), { x: 0, y: 1, z: 0 }).y;
        const away = Math.hypot(pos.x - state.jeep.position.x, pos.z - state.jeep.position.z);
        const path = lanePath(tv.laneId);
        if (!path) continue;
        const near = nearestOnLane(path, pos.x, pos.z);
        if (rig.hitSec > 2.5 && Math.hypot(v.x, v.y, v.z) < 0.7 && up > 0.85 && near.offset < 7) {
          const yaw = yawPitchRoll(body.rotation()).yaw;
          this.restore(tv, rig, pos.x, pos.z, yaw);
          tv.progress = near.distance / path.length;
          tv.speed = 0;
          setTrafficAim(tv, sampleLane(path, near.distance));
          rig.rejoining = true;
        } else if ((rig.hitSec > 6 && away > 40) || pos.y < -4) {
          respawnTraffic(state, tv);
        }
        continue;
      }

      const aim = trafficAim(tv);
      const ex = aim.x - pos.x;
      const ez = aim.z - pos.z;
      const error = Math.hypot(ex, ez);
      if (rig.rejoining && error < 0.6) rig.rejoining = false;
      if (!rig.rejoining && error > 3.5) {
        this.release(tv, rig);
        continue;
      }
      let vx = Math.sin(aim.yaw) * tv.speed + ex * 5;
      let vz = Math.cos(aim.yaw) * tv.speed + ez * 5;
      const cap = rig.rejoining ? 2.5 : tv.maxSpeed + 3;
      const mag = Math.hypot(vx, vz);
      if (mag > cap) {
        vx *= cap / mag;
        vz *= cap / mag;
      }
      body.setLinvel({ x: vx, y: (rig.restY - pos.y) * 8, z: vz }, true);
      const turn = wrapAngle(aim.yaw - yawPitchRoll(body.rotation()).yaw);
      body.setAngvel({ x: 0, y: clamp(turn * 10, -4, 4), z: 0 }, true);
    }
  }

  // ---------------------------------------------------------------- step

  step(dt: number): ImpactReport[] {
    this.world.timestep = dt;
    this.world.step(this.queue);
    const jeepHits = new Map<string, ImpactReport>();
    const trafficHit: TrafficVehicleState[] = [];
    const policeHits: { unit: PursuitUnitState; impulse: number; byPlayer: boolean }[] = [];

    this.queue.drainContactForceEvents((event) => {
      const h1 = event.collider1();
      const h2 = event.collider2();
      const a = this.tags.get(h1);
      const b = this.tags.get(h2);
      if (!a || !b) return;
      const impulse = event.totalForceMagnitude() * dt;
      for (const [me, other] of [[a, b], [b, a]] as const) {
        if (me.type === "traffic") {
          const threshold = other.type === "jeep" || other.type === "police" ? 250 : 1800;
          if (other.type !== "prop" && other.type !== "ground" && impulse > threshold) trafficHit.push(me.tv);
        } else if (me.type === "police" && other.type !== "ground" && other.type !== "prop") {
          policeHits.push({ unit: me.unit, impulse, byPlayer: other.type === "jeep" });
        } else if (me.type === "jeep") {
          let report: ImpactReport | null = null;
          if (other.type === "static") report = { with: "building", targetId: other.id, impulse, position: null };
          else if (other.type === "traffic") report = this.dynamicReport("traffic", other.tv.id, impulse, other.tv.position);
          else if (other.type === "police") report = this.dynamicReport(other.unit.service === "gang" ? "gang" : "police", other.unit.id, impulse, other.unit.position);
          else if (other.type === "prop") report = this.dynamicReport("prop", other.prop.id, impulse, other.prop.position);
          if (report) {
            const prior = jeepHits.get(report.targetId);
            if (prior) prior.impulse += impulse;
            else jeepHits.set(report.targetId, report);
          }
        }
      }
    });

    for (const tv of trafficHit) {
      const rig = this.traffic.get(tv);
      if (rig) this.release(tv, rig);
    }
    const dealt = new Map<PursuitUnitState, number>();
    for (const hit of policeHits) {
      let amount = 0;
      if (hit.byPlayer) {
        if (hit.impulse > 2000) amount = hit.impulse;
      } else if (hit.impulse > 5000) {
        amount = hit.impulse * 0.25;
      }
      dealt.set(hit.unit, (dealt.get(hit.unit) ?? 0) + amount);
    }
    for (const [unit, amount] of dealt) {
      const rig = this.police.get(unit);
      if (rig) rig.damage += Math.min(amount, MAX_DAMAGE_PER_STEP);
    }
    return [...jeepHits.values()];
  }

  private dynamicReport(kind: ImpactReport["with"], id: string, impulse: number, at: Vec3): ImpactReport {
    const t = this.jeep.body.translation();
    return {
      with: kind,
      targetId: id,
      impulse,
      position: { x: (t.x + at.x) / 2, y: 0.7, z: (t.z + at.z) / 2 }
    };
  }

  /** Publishes body poses back into the simulation state. */
  readBack(state: SimCoreState, dt: number): void {
    this.syncProps(state);
    for (const { prop, body, home } of this.props) {
      if (body.isSleeping()) continue;
      const t = body.translation();
      const r = body.rotation();
      prop.position = { x: t.x, y: t.y, z: t.z };
      prop.rotation = { x: r.x, y: r.y, z: r.z, w: r.w };
      if (!prop.knocked && (Math.hypot(t.x - home.x, t.z - home.z) > 0.25 || Math.abs(rotate(r, { x: 0, y: 1, z: 0 }).y) < 0.9)) {
        prop.knocked = true;
      }
    }

    for (const [tv, rig] of this.traffic) {
      const pose = this.pose(rig.body, rig.restY);
      const r = rig.body.rotation();
      // A replaced position object means the AI moved it after this step's drive.
      if (tv.position !== rig.seen) continue;
      tv.position = pose.position;
      rig.seen = tv.position;
      tv.yaw = pose.yaw;
      tv.rotation = { x: r.x, y: r.y, z: r.z, w: r.w };
      if (tv.hit) {
        const v = rig.body.linvel();
        tv.speed = Math.hypot(v.x, v.z);
      }
    }

    for (const [unit, rig] of this.police) {
      const body = rig.car.body;
      const pose = this.pose(body, REST_Y);
      const r = body.rotation();
      const v = body.linvel();
      unit.position = pose.position;
      unit.yaw = pose.yaw;
      unit.speed = v.x * Math.sin(pose.yaw) + v.z * Math.cos(pose.yaw);
      unit.rotation = { x: r.x, y: r.y, z: r.z, w: r.w };
      if (!unit.wrecked) {
        rig.flippedSec = rotate(r, { x: 0, y: 1, z: 0 }).y < 0.4 ? rig.flippedSec + dt : 0;
        if (rig.damage >= WRECK_DAMAGE * (unit.service === "gang" ? GANG_TOUGHNESS : 1) || rig.flippedSec > 2.5) this.wreckPolice(state, unit);
      } else {
        rig.wreckedSec += dt;
        if (rig.wreckedSec > WRECK_CLEAR_SEC) {
          pursuitMemory(state.pursuit).retired.add(unit.id);
          state.pursuit.units = state.pursuit.units.filter((u) => u !== unit);
          state.gang.units = state.gang.units.filter((u) => u !== unit);
          this.removePolice(unit, rig);
        }
      }
    }
  }

  dispose(): void {
    for (const unit of this.police.keys()) setPhysicsDriven(unit, false);
    for (const tv of this.traffic.keys()) {
      setPhysicsDriven(tv, false);
      tv.hit = false;
    }
    this.police.clear();
    this.traffic.clear();
    this.props = [];
    this.tags.clear();
    this.queue.free();
    this.world.free();
  }
}


