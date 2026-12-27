import type { Chapter } from "../../../src/contracts";

/**
 * Future installment fixture from PLAN.md Section 10: The Monsoon Postcard.
 * Unlocks after `naaz.taps` completes without modifying any shared system or Naaz chapter.
 */
export const POSTCARD_CHAPTER: Chapter = {
  id: "postcard.clock",
  arcId: "postcard",
  revision: 1,
  title: "Bonus · The Monsoon Postcard",
  titleHi: "बोनस · मानसून पोस्टकार्ड",
  lead: "meera",
  party: ["kabir"],
  start: "garage.postcard.start",
  bundle: "postcard.clock.v1",
  requiresCompleted: ["naaz.taps"],
  steps: [
    { id: "collect", action: "inspect", preset: "postcard.collect" },
    { id: "reach", action: "drive", preset: "postcard.reachDepot", checkpointAfter: true },
    { id: "compose", action: "frame", preset: "postcard.compose" },
    { id: "share", action: "scene", preset: "postcard.share" }
  ]
};
