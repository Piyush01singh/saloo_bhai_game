import type { SimCoreState } from "../../simulation";

/** Deer and peacocks wander to and fro across the forest road. */
export function stepWorldSystem(state: SimCoreState, dt: number): void {
  for (const w of state.wildlife) {
    if (w.injured) continue;
    w.phase += dt * (w.kind === "peacock" ? 1.8 : 1.1);
    if (w.crossing) {
      const targetZ = w.kind === "deer" ? (w.targetOffset < 0 ? -91.5 : -80.5) : -86 + w.targetOffset * 5.2;
      const diff = targetZ - w.position.z;
      if (Math.abs(diff) < 0.2) {
        w.targetOffset *= -1;
      } else {
        const speed = w.kind === "peacock" ? 0.65 : 0.9;
        const step = Math.sign(diff) * Math.min(Math.abs(diff), speed * dt);
        w.position.z += step;
        w.yaw = step > 0 ? 0 : Math.PI;
      }
    }
  }
}
