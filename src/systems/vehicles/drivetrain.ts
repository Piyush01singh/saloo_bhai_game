/** Shared handling numbers so the Rapier car and the fallback model agree. */
import type { JeepState } from "../../contracts";
import { clamp, lerp } from "../../simulation";

export const MAX_FORWARD_SPEED = 26.4; // 95 km/h dry
export const NITRO_MAX_SPEED = 33.4; // 120 km/h dry
export const MAX_REVERSE_SPEED = 7;
export const MAX_STEER_ANGLE = 0.58; // ~33 deg
export const WHEELBASE = 2.45;
export const NITRO_DRAIN_SEC = 3;
export const BRAKE_DECEL = 11.5;

const GEARS = [
  { top: 7, accel: 9.6 },
  { top: 12.5, accel: 8.4 },
  { top: 17.5, accel: 7.2 },
  { top: 22, accel: 6.2 },
  { top: 34, accel: 5.0 }
] as const;

export function surfaceGrip(rain: number): number {
  return lerp(1, 0.6, clamp(rain, 0, 1));
}

export function topSpeed(rain: number, nitro = false): number {
  return (nitro ? NITRO_MAX_SPEED : MAX_FORWARD_SPEED) * lerp(1, 0.92, clamp(rain, 0, 1));
}

/** Rolling resistance plus aerodynamic drag, as a positive deceleration. */
export function dragDecel(speed: number): number {
  return 0.3 + 0.0016 * speed * speed;
}

/** Full keyboard lock at parking speed, about the grip limit at speed. */
export function maxSteerAngle(speed: number, grip: number): number {
  const v2 = Math.max(1, speed * speed);
  return clamp(Math.atan((WHEELBASE * 11 * grip) / v2) + 0.03, 0.045, MAX_STEER_ANGLE);
}

const gearbox = new WeakMap<JeepState, { gear: number; shiftSec: number }>();

export function currentGear(jeep: JeepState): number {
  return (gearbox.get(jeep)?.gear ?? 0) + 1;
}

/**
 * Forward engine acceleration for this tick including drag compensation,
 * so the governed top speed is actually reached.
 */
export function stepEngine(jeep: JeepState, speed: number, rain: number, nitro: boolean, dt: number): number {
  let box = gearbox.get(jeep);
  if (!box) {
    box = { gear: 0, shiftSec: 0 };
    gearbox.set(jeep, box);
  }
  const v = Math.max(0, speed);
  if (box.gear < GEARS.length - 1 && v > GEARS[box.gear].top) {
    box.gear += 1;
    box.shiftSec = 0.09;
  } else if (box.gear > 0 && v < GEARS[box.gear - 1].top - 1.6) {
    box.gear -= 1;
    box.shiftSec = 0.05;
  }
  box.shiftSec = Math.max(0, box.shiftSec - dt);

  const vmax = topSpeed(rain, nitro);
  const headroom = clamp((vmax - v) / 2.5, 0, 1);
  const holding = clamp((vmax + 0.3 - v) / 0.3, 0, 1);
  const gearAccel = GEARS[box.gear].accel * (box.shiftSec > 0 ? 0.35 : 1) * (1 - 0.15 * rain);
  return dragDecel(v) * holding + (gearAccel + (nitro ? 6 : 0)) * headroom;
}

export function stepEngineRpm(jeep: JeepState, speed: number, dt: number): void {
  const v = Math.abs(speed);
  const gear = gearbox.get(jeep)?.gear ?? 0;
  const low = gear === 0 ? 0 : GEARS[gear - 1].top * 0.55;
  const band = clamp((v - low) / (GEARS[gear].top - low), 0, 1.05);
  const target = !jeep.starterReady
    ? 0
    : v < 0.6
      ? 850 + jeep.throttle * 1400
      : 1300 + band * 3600 + jeep.throttle * 400;
  jeep.engineRpm = lerp(jeep.engineRpm, target, Math.min(1, dt * 9));
}

/** Drains in about 3 s of use; refills by driving fast or drifting. */
export function stepNitro(jeep: JeepState, wanted: boolean, speed: number, drifting: boolean, dt: number): boolean {
  let tank = jeep.nitro ?? 1;
  const active = wanted && tank > (jeep.nitroActive ? 0 : 0.08);
  if (active) {
    tank -= dt / NITRO_DRAIN_SEC;
  } else {
    if (Math.abs(speed) > 8) tank += dt * 0.045;
    if (drifting) tank += dt * 0.14;
  }
  jeep.nitro = clamp(tank, 0, 1);
  jeep.nitroActive = active && jeep.nitro > 0;
  return jeep.nitroActive;
}

export function refillNitro(jeep: JeepState, amount: number): void {
  jeep.nitro = clamp((jeep.nitro ?? 1) + amount, 0, 1);
}
