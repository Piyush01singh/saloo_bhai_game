import { describe, expect, it } from "vitest";
import { ACTION_PRESETS, ALL_CHAPTERS, NAAZ_CHAPTERS, SCENES } from "../content";
import { MissionRunner } from "../src/missions";
import { createDefaultItemOwners, createInitialPursuitState, type SimCoreState } from "../src/simulation";
import { applyPresetEffects } from "../src/systems/interactions";
import {
  createDefaultJeep,
  createInitialActors,
  createInitialTraffic,
  createInitialWildlife
} from "../src/systems/world";

function makeSim(): SimCoreState {
  return {
    playerLead: "kabir",
    playerOnFoot: false,
    playerTransform: { position: { x: 0, y: 0, z: 12 }, yaw: 0 },
    playerVelocity: { x: 0, y: 0, z: 0 },
    playerCarrying: null,
    firearmEquipped: false,
    weather: "rain",
    timeLabel: "11:30 PM",
    routeChoice: "none",
    activeCellId: "naaz",
    loadedCells: ["naaz", "pharmacy"],
    jeep: createDefaultJeep(),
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

describe("Phase 4 · Full Naaz story arc (chapters 1–4)", () => {
  it("completes all 4 chapters cleanly as Kabir, Meera, and Raghu with correct final ownership", () => {
    const runner = new MissionRunner(ALL_CHAPTERS, ACTION_PRESETS);
    const sim = makeSim();

    const expectedLeads = ["kabir", "kabir", "meera", "raghu"];
    for (let c = 0; c < NAAZ_CHAPTERS.length; c++) {
      const ch = NAAZ_CHAPTERS[c];
      expect(ch.lead).toBe(expectedLeads[c]);
      expect(runner.isChapterUnlocked(ch.id)).toBe(true);
      runner.startChapter(ch.id);

      for (const step of ch.steps) {
        const rs = runner.getState();
        const preset = ACTION_PRESETS.find((p) => p.id === step.preset)!;
        applyPresetEffects(sim, preset);
        const res = runner.handleEvent(
          { type: "ActionDone", run: rs.run, step: step.id, attempt: rs.attempt },
          false
        );
        expect(res.advanced).toBe(true);
      }
      expect(runner.getState().completedChapters.has(ch.id)).toBe(true);
    }

    // Final ownership check: Six & B2 archived, key 17 returned/kept by Meera, clipping with Kabir
    expect(sim.itemOwners.reel_six).toBe("archive_case");
    expect(sim.itemOwners.reel_b2).toBe("archive_case");
    expect(sim.itemOwners.key_17).toBe("meera");
    expect(sim.itemOwners.clipping).toBe("kabir");
  });

  it("keeps Meera's private river audio strictly private (never played publicly)", () => {
    const confession = SCENES.find((s) => s.id === "scene.river_confession")!;
    expect(confession.privateAudioOnly).toBe(true);
    expect(confession.lines.every((l) => l.privateAudio)).toBe(true);

    const b2Reveal = SCENES.find((s) => s.id === "scene.b2_reveal")!;
    expect(b2Reveal.privateAudioOnly).toBeFalsy();
    expect(b2Reveal.lines.every((l) => !l.privateAudio)).toBe(true);
  });

  it("isolates chapter replay from campaign completion and unlocks", () => {
    const runner = new MissionRunner(ALL_CHAPTERS, ACTION_PRESETS);
    runner.setProgress(["naaz.forest", "naaz.dash"], ["naaz.forest", "naaz.dash", "naaz.wide"], ["plate_matched"]);

    const backup = {
      schemaVersion: 2,
      arcId: "naaz",
      chapterId: "naaz.wide",
      chapterRevision: 1,
      nextStepId: "ride",
      completedChapters: ["naaz.forest", "naaz.dash"],
      unlockedChapters: ["naaz.forest", "naaz.dash", "naaz.wide"],
      facts: ["plate_matched"],
      checkpointId: null,
      playerLead: "meera" as const,
      playerOnFoot: false,
      playerTransform: { position: { x: 0, y: 0, z: 0 }, yaw: 0 },
      jeepTransform: { position: { x: 0, y: 0, z: 0 }, yaw: 0 },
      jeepSeats: { driver: "meera" as const, front_passenger: "kabir" as const, rear_left: "raghu" as const },
      jeepFlags: { dashOpen: true, earthStrapTight: true, starterReady: true, plateInspected: true, dryCaseHasSix: false, dryCaseHasB2: false },
      itemOwners: createDefaultItemOwners(),
      weather: "rain" as const,
      timeLabel: "12:48 AM",
      worldSeed: 1994,
      routeChoice: "none" as const,
      savedAtIso: new Date().toISOString()
    };

    runner.startChapter("naaz.forest", undefined, { replay: true, campaignBackup: backup });
    for (const step of ALL_CHAPTERS[0].steps) {
      const rs = runner.getState();
      runner.handleEvent({ type: "ActionDone", run: rs.run, step: step.id, attempt: rs.attempt }, false);
    }
    const restored = runner.exitReplay();
    expect(restored?.chapterId).toBe("naaz.wide");
    expect(runner.isChapterUnlocked("naaz.wide")).toBe(true);
    expect(runner.getState().completedChapters.has("naaz.dash")).toBe(true);
  });
});
