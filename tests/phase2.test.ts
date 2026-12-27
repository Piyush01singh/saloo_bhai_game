import { describe, expect, it } from "vitest";
import { ACTION_PRESETS, ALL_CHAPTERS, CONTENT_REGISTRY, assertValidContent } from "../content";
import { MissionRunner } from "../src/missions";
import { createDefaultItemOwners, createInitialPursuitState, type SimCoreState } from "../src/simulation";
import { applyPresetEffects, evaluateActionPreset } from "../src/systems/interactions";
import {
  createDefaultJeep,
  createInitialActors,
  createInitialTraffic,
  createInitialWildlife,
  getLoadedCellsForPosition
} from "../src/systems/world";

function makeSim(): SimCoreState {
  const jeep = createDefaultJeep();
  return {
    playerLead: "kabir",
    playerOnFoot: false,
    playerTransform: { position: { ...jeep.position }, yaw: jeep.yaw },
    playerVelocity: { x: 0, y: 0, z: 0 },
    playerCarrying: null,
    firearmEquipped: false,
    weather: "rain",
    timeLabel: "11:30 PM",
    routeChoice: "none",
    activeCellId: "naaz",
    loadedCells: ["naaz", "pharmacy"],
    jeep,
    actors: createInitialActors(),
    traffic: createInitialTraffic(),
    wildlife: createInitialWildlife(),
    pursuit: createInitialPursuitState(),
    itemOwners: createDefaultItemOwners(),
    facts: new Set(),
    events: [],
    worldSeed: 1994,
    naazLettersLit: 4,
    projectorMaskWidth: 0.65,
    privateAudioUnlocked: false,
    cinemaScreenState: "blank"
  };
}

describe("Phase 2 · Complete chapter 1 (naaz.forest)", () => {
  it("validates the entire content registry with zero broken IDs, scenes, or presets", () => {
    expect(() => assertValidContent()).not.toThrow();
    expect(CONTENT_REGISTRY.chapters.length).toBeGreaterThanOrEqual(4);
  });

  it("completes naaz.forest end-to-end and unlocks naaz.dash exactly once", () => {
    const runner = new MissionRunner(ALL_CHAPTERS, ACTION_PRESETS);
    const startCmd = runner.startChapter("naaz.forest");
    expect(startCmd?.type).toBe("BeginAction");

    let unlockedCount = 0;
    let finishCommands = 0;

    // Step through all 8 steps using exact run/attempt guards
    for (let i = 0; i < 8; i++) {
      const rs = runner.getState();
      const step = runner.getCurrentStep()!;
      const res = runner.handleEvent(
        { type: "ActionDone", run: rs.run, step: step.id, attempt: rs.attempt, route: "forest" },
        false
      );
      expect(res.advanced).toBe(true);
      if (res.unlocked === "naaz.dash") unlockedCount += 1;
      for (const c of runner.drainCommands()) {
        if (c.type === "FinishChapter") finishCommands += 1;
      }
    }

    expect(unlockedCount).toBe(1);
    expect(finishCommands).toBe(1);
    expect(runner.isChapterUnlocked("naaz.dash")).toBe(true);

    // Late/duplicate completion event from old run must do nothing
    const dup = runner.handleEvent({ type: "ActionDone", run: 1, step: "cut", attempt: 8 }, false);
    expect(dup.advanced).toBe(false);
  });

  it("blocks progression during pursuit and ignores stale attempt events", () => {
    const runner = new MissionRunner(ALL_CHAPTERS, ACTION_PRESETS);
    runner.startChapter("naaz.forest");
    const rs = runner.getState();

    // Wrong attempt ignored
    expect(runner.handleEvent({ type: "ActionDone", run: rs.run, step: "blank", attempt: 99 }, false).advanced).toBe(false);

    // Active pursuit blocks completion
    expect(runner.handleEvent({ type: "ActionDone", run: rs.run, step: "blank", attempt: rs.attempt }, true).advanced).toBe(false);
  });

  it("accepts either market or forest route at the exact same Naaz arrival bay once Six is aboard", () => {
    const sim = makeSim();
    const backPreset = ACTION_PRESETS.find((p) => p.id === "party.toNaazWithSix")!;
    applyPresetEffects(sim, ACTION_PRESETS.find((p) => p.id === "jeep.secureSixAndBoard")!);
    expect(sim.itemOwners.reel_six).toBe("jeep_case");

    sim.jeep.position = { x: 0, y: 0, z: 8 };
    sim.jeep.speed = 0;
    expect(evaluateActionPreset(sim, backPreset).ready).toBe(true);

    // Pursuit blocks arrival handoff even if parked inside Naaz bay
    sim.pursuit.active = true;
    expect(evaluateActionPreset(sim, backPreset).ready).toBe(false);
  });

  it("prefetches both branches at the studio fork during streaming", () => {
    const loaded = getLoadedCellsForPosition({ x: 148, y: 0, z: -10 }, { x: 0, y: 0, z: -8 });
    expect(loaded).toContain("bazaar");
    expect(loaded).toContain("river_forest");
    expect(loaded).toContain("naaz");
  });
});
