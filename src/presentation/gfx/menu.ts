import * as THREE from "three";
import type { ActorState, TrafficVehicleState } from "../../contracts";
import { buildTrafficMesh } from "./traffic";
import { VehicleFxPool } from "./vehicleKit";

/** Where the hero jeep waits on the home page: a wet stretch below lit shopfronts. */
export const MENU_SPOT = { x: 34, z: 24.4, yaw: -Math.PI / 2 };

const passers: { kind: TrafficVehicleState["kind"]; color: string; accent: string; l: number; w: number; h: number; z: number; speed: number; offset: number }[] = [
  { kind: "taxi", color: "#111113", accent: "#f4bb0a", l: 4.1, w: 1.7, h: 1.5, z: 28.2, speed: 9, offset: 0 },
  { kind: "rickshaw", color: "#111113", accent: "#f2b708", l: 2.8, w: 1.35, h: 1.75, z: 28.6, speed: 6.5, offset: 37 },
  { kind: "sedan", color: "#6b1f26", accent: "#d9d9d9", l: 4.3, w: 1.75, h: 1.45, z: 28.0, speed: 11, offset: 66 }
];

export class MenuStage {
  readonly group = new THREE.Group();
  private vehicles: THREE.Group[] = [];
  private fx = new VehicleFxPool(3);
  private actor: ActorState;

  constructor() {
    this.group.name = "menu_stage";
    this.group.visible = false;
    this.group.add(this.fx.group);
    passers.forEach((p, i) => {
      const mesh = buildTrafficMesh({
        id: `menu.${i}`, kind: p.kind, laneId: "menu", progress: 0, speed: p.speed, maxSpeed: p.speed,
        position: { x: 0, y: 0, z: p.z }, yaw: Math.PI / 2, indicator: "none", waiting: false, stopTimer: 0,
        color: p.color, accentColor: p.accent, length: p.l, width: p.w, height: p.h
      });
      mesh.rotation.y = Math.PI / 2;
      this.vehicles.push(mesh);
      this.group.add(mesh);
    });
    this.actor = {
      id: "lead.kabir", role: "lead", name: "Kabir", nameHi: "कबीर", protected: false,
      position: { x: 0, y: 0, z: 0 }, yaw: MENU_SPOT.yaw, velocity: { x: 0, y: 0, z: 0 }, pose: "sit",
      breathPhase: 0.4, breathRate: 0.3, height: 1.78, build: "average", skinTone: "#a8734f",
      garmentColor: "#33405a", garmentSecondary: "#22262e", garmentType: "shirt_trousers", gender: "man",
      ageGroup: "adult", inVehicle: true, seat: "driver", injured: false, gazeYaw: 0, gazePitch: 0, expression: "focused"
    };
  }

  /** The seated driver, facing wherever the jeep does, glancing toward the camera now and then. */
  driver(seatWorld: THREE.Vector3, timeSec: number): ActorState {
    const glance = Math.max(0, Math.sin(timeSec * 0.31 - 1.2));
    return { ...this.actor, position: { x: seatWorld.x, y: seatWorld.y, z: seatWorld.z }, gazeYaw: -0.55 * glance * glance };
  }

  update(timeSec: number): void {
    this.fx.begin();
    passers.forEach((p, i) => {
      const x = MENU_SPOT.x + 62 - ((timeSec * p.speed + p.offset) % 112);
      // These drive toward -X, matching the hero jeep's heading.
      this.vehicles[i].position.set(x, 0, p.z);
      this.vehicles[i].rotation.y = -Math.PI / 2;
      this.fx.add(this.vehicles[i]);
    });
    this.fx.end();
  }

  /** Slow dolly around the front quarter of the jeep. */
  camera(timeSec: number, pos: THREE.Vector3, target: THREE.Vector3): void {
    const swing = Math.sin(timeSec * 0.11) * 0.3;
    const angle = MENU_SPOT.yaw + 0.62 + swing;
    const radius = 6.1 + Math.sin(timeSec * 0.073 + 2) * 0.55;
    pos.set(MENU_SPOT.x + Math.sin(angle) * radius, 1.45 + Math.sin(timeSec * 0.09) * 0.22, MENU_SPOT.z + Math.cos(angle) * radius);
    target.set(MENU_SPOT.x, 1.0, MENU_SPOT.z);
  }
}
