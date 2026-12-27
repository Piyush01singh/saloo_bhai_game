export type HintId = "gas" | "steer" | "drift" | "nitro";

/** Which first-run control hints to show now: at most two, gone for good once the control has been used. */
export function nextHints(
  learned: Readonly<Record<HintId, boolean>>,
  now: { drivingSec: number; hasNitro: boolean; autoAccelerate: boolean }
): HintId[] {
  const due: HintId[] = [];
  if (!learned.gas && !now.autoAccelerate) due.push("gas");
  if (!learned.steer) due.push("steer");
  if (!learned.drift && now.drivingSec > 4) due.push("drift");
  if (!learned.nitro && now.hasNitro && now.drivingSec > 6) due.push("nitro");
  return due.slice(0, 2);
}
