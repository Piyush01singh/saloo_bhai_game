export type HintId = "gas" | "steer" | "nitro";

/** Which first-run control hints to show now: at most two, gone for good once the control has been used. */
export function nextHints(
  learned: Readonly<Record<HintId, boolean>>,
  now: { drivingSec: number }
): HintId[] {
  const due: HintId[] = [];
  if (!learned.gas) due.push("gas");
  if (!learned.steer) due.push("steer");
  if (!learned.nitro && now.drivingSec > 6) due.push("nitro");
  return due.slice(0, 2);
}
