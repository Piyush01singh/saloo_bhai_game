/**
 * Lets the AI systems know which vehicles currently have a rigid body, so they
 * only plan for those and integrate the rest themselves (fallback / tests).
 */
const driven = new WeakSet<object>();
const ticks = new WeakMap<object, number>();

export function setPhysicsDriven(vehicle: object, value: boolean): void {
  if (value) driven.add(vehicle);
  else driven.delete(vehicle);
}

export function isPhysicsDriven(vehicle: object): boolean {
  return driven.has(vehicle);
}

export function noteSimTick(state: object, tick: number): void {
  ticks.set(state, tick);
}

export function lastSimTick(state: object): number {
  return ticks.get(state) ?? 0;
}
