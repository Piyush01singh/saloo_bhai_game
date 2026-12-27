import * as THREE from "three";
import type { AABB, GameEvent, JeepState } from "../../contracts";

const BASE_FOV = 58;

/**
 * Earliest fraction (0..1) along from->to that enters any solid box, padded by `pad`.
 * Returns 1 when the path is clear. A box whose padded skin already holds `from` is tested unpadded,
 * so a jeep parked against a wall still sees that wall.
 */
export function firstSolidHit(from: THREE.Vector3, to: THREE.Vector3, solids: readonly AABB[], pad = 0.35): number {
  let best = 1;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  for (const b of solids) {
    const inside =
      from.x > b.minX - pad && from.x < b.maxX + pad && from.y > b.minY - pad && from.y < b.maxY + pad && from.z > b.minZ - pad && from.z < b.maxZ + pad;
    const skin = inside ? 0.02 : pad;
    let t0 = 0;
    let t1 = best;
    const axes = [
      [from.x, dx, b.minX - skin, b.maxX + skin],
      [from.y, dy, b.minY - skin, b.maxY + skin],
      [from.z, dz, b.minZ - skin, b.maxZ + skin]
    ];
    let miss = false;
    for (const [o, d, lo, hi] of axes) {
      if (Math.abs(d) < 1e-7) {
        if (o < lo || o > hi) {
          miss = true;
          break;
        }
        continue;
      }
      let a = (lo - o) / d;
      let c = (hi - o) / d;
      if (a > c) [a, c] = [c, a];
      t0 = Math.max(t0, a);
      t1 = Math.min(t1, c);
      if (t0 > t1) {
        miss = true;
        break;
      }
    }
    // Ignore boxes we already start inside (the padded jeep brushing a wall).
    if (!miss && t0 > 1e-4) best = Math.min(best, t0);
  }
  return best;
}

/** Chase camera feel: lag, look-ahead, speed field of view and impact shake. */
export class CameraRig {
  private yaw: number | null = null;
  private trauma = 0;
  fov = BASE_FOV;
  /** 0..1 radial blur driven by speed. */
  blur = 0;

  reset(): void {
    this.yaw = null;
    this.trauma = 0;
    this.fov = BASE_FOV;
    this.blur = 0;
  }

  addEvents(events: readonly GameEvent[]): void {
    for (const e of events) {
      if (e.type === "VehicleImpact") this.trauma = Math.min(1, this.trauma + 0.25 + e.strength * 0.85);
    }
  }

  /** Writes the desired chase position and target for the jeep. */
  chase(jeep: JeepState, dt: number, orbitYaw: number, orbitPitch: number, wide: boolean, pos: THREE.Vector3, target: THREE.Vector3): void {
    if (this.yaw === null) this.yaw = jeep.yaw;
    const delta = Math.atan2(Math.sin(jeep.yaw - this.yaw), Math.cos(jeep.yaw - this.yaw));
    this.yaw += delta * (1 - Math.exp(-dt * 5.5));
    const pace = Math.min(1, Math.abs(jeep.speed) / 24);
    const camYaw = this.yaw + orbitYaw;
    const dist = (wide ? 7.8 : 6.3) + pace * 0.9;
    const leftX = Math.cos(jeep.yaw);
    const leftZ = -Math.sin(jeep.yaw);
    // Swing to the outside of a turn and look into it.
    const turn = jeep.steerAngle * pace;
    pos.set(
      jeep.position.x - Math.sin(camYaw) * dist - leftX * turn * 2.0,
      2.85 - pace * 0.3 + (orbitPitch - 0.28) * 4.5,
      jeep.position.z - Math.cos(camYaw) * dist - leftZ * turn * 2.0
    );
    target.set(
      jeep.position.x + Math.sin(jeep.yaw) * 4.5 + leftX * turn * 5.5,
      1.25,
      jeep.position.z + Math.cos(jeep.yaw) * 4.5 + leftZ * turn * 5.5
    );
  }

  /** Eases field of view and blur; chasing = false returns both to rest. */
  update(camera: THREE.PerspectiveCamera, jeep: JeepState, dt: number, chasing: boolean, reducedShake: boolean): void {
    const pace = chasing ? Math.min(1, Math.abs(jeep.speed) / 25) : 0;
    const nitro = chasing && jeep.nitroActive ? 1 : 0;
    const wantFov = BASE_FOV + Math.pow(pace, 1.3) * 13 + nitro * 3;
    const wantBlur = reducedShake ? 0 : Math.min(1, Math.max(0, pace - 0.45) * 1.4 + nitro * 0.45);
    const k = 1 - Math.exp(-dt * 4);
    this.fov += (wantFov - this.fov) * k;
    this.blur += (wantBlur - this.blur) * k;
    if (Math.abs(camera.fov - this.fov) > 0.05) {
      camera.fov = this.fov;
      camera.updateProjectionMatrix();
    }
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
  }

  /** Jolts the already-positioned camera. */
  shake(camera: THREE.PerspectiveCamera, jeep: JeepState, timeSec: number, reducedShake: boolean): void {
    if (reducedShake) return;
    const hit = this.trauma * this.trauma;
    const road = Math.min(0.025, Math.abs(jeep.suspensionVel) * 0.012);
    camera.position.x += Math.sin(timeSec * 41) * hit * 0.18;
    camera.position.y += Math.sin(timeSec * 53 + 1.7) * hit * 0.16 + Math.sin(timeSec * 28) * road;
    camera.rotateZ(Math.sin(timeSec * 33 + 0.6) * hit * 0.045);
  }
}
