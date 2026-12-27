import { describe, expect, it, vi } from "vitest";
import { ChaseCues, ChaseDialogue, SCENARIO_LINES, SCENARIO_LIST } from "../src/presentation/chaseDialogue";
import type { PursuitState, SimulationSnapshot } from "../src/contracts";

const basePursuit = {
  active: true,
  startTick: 5,
  activeServices: ["police"] as PursuitState["activeServices"],
  stars: 1,
  unseenSec: 0,
  anyObserverSeesPlayer: true,
  lastResult: "none" as const
};

function makeSnap(overrides: Partial<SimulationSnapshot> = {}): SimulationSnapshot {
  return {
    playerLead: "kabir",
    playerOnFoot: false,
    playerTransform: { position: { x: 0, y: 0, z: 12 }, yaw: 0 },
    jeep: { position: { x: 0, y: 0, z: 12 }, yaw: 0 } as SimulationSnapshot["jeep"],
    actors: [],
    wildlife: [],
    pursuit: basePursuit as PursuitState,
    activeTimeSec: 1,
    paused: false,
    suspended: false,
    ...overrides
  } as SimulationSnapshot;
}

describe("Phase 18 · Situation-based Hindi chase dialogue", () => {
  it("triggers all 7 distinct scenarios with rotating non-repeating lines", () => {
    expect(SCENARIO_LIST).toHaveLength(7);
    const c = new ChaseCues();

    // 1. Police arrival
    expect(c.advance(basePursuit, 0)).toBe("police_arrival");
    expect(c.advance(basePursuit, 1)).toBeNull();

    // 1b. Fictional Old Studio rival chase (Vikram Rawat)
    expect(c.advance(basePursuit, 5, { playerPos: { x: 140, z: 24 } })).toBe("studio_rival");
    expect(c.advance(basePursuit, 6, { playerPos: { x: 142, z: 24 } })).toBeNull();

    // 2. Spotted again after losing sight >= 3s (after studio_rival cooldown clears)
    expect(c.advance({ ...basePursuit, unseenSec: 4, anyObserverSeesPlayer: false }, 14)).toBeNull();
    expect(c.advance(basePursuit, 15)).toBe("spotted_again");

    // 3. Entering forest zone
    expect(c.advance({ ...basePursuit, active: false, lastResult: "none" }, 25, { playerPos: { x: 135, z: -86 } })).toBe("entering_forest");
    // Stays silent while still inside forest
    expect(c.advance({ ...basePursuit, active: false, lastResult: "none" }, 38, { playerPos: { x: 120, z: -86 } })).toBeNull();

    // 4. Pedestrian accident (respectful call for help)
    expect(c.advance(basePursuit, 40, { injuredActorIds: ["ped.1"] })).toBe("pedestrian_accident");

    // 5. Deer injury (wildlife rescue)
    expect(c.advance(basePursuit, 41, { injuredDeerIds: ["wildlife.deer_1"] })).toBe("deer_injury");

    // 6. Escape
    expect(c.advance({ ...basePursuit, active: false, lastResult: "escaped" }, 60)).toBe("escape");

    // Rotation avoids immediate repeats on every scenario (4 distinct lines each = 24 total)
    for (const sc of SCENARIO_LIST) {
      expect(SCENARIO_LINES[sc.id].length).toBeGreaterThanOrEqual(4);
      const seen = new Set<string>();
      for (let i = 0; i < 4; i++) seen.add(c.pickLine(sc.id)[1]);
      expect(seen.size).toBe(4);
    }
  });

  it("prioritizes immediate accident and deer injuries over police siren and respects no-reward tone", () => {
    const c = new ChaseCues();
    // Simultaneous police arrival + pedestrian accident MUST play pedestrian_accident first!
    expect(c.advance(basePursuit, 0, { injuredActorIds: ["ped.1"] })).toBe("pedestrian_accident");
    // Does not double-trigger siren on next frame
    expect(c.advance(basePursuit, 0.5)).toBeNull();

    const c2 = new ChaseCues();
    expect(c2.advance(basePursuit, 0, { injuredDeerIds: ["wildlife.deer_1"] })).toBe("deer_injury");

    // Verify respectful help-focused text with zero reward/joke words & zero real-world criminal names
    const banned = /score|bonus|reward|points|haha|lol|funny|prize/i;
    for (const [hi, en] of [...SCENARIO_LINES.pedestrian_accident, ...SCENARIO_LINES.deer_injury]) {
      expect(en).not.toMatch(banned);
      expect(hi.length).toBeGreaterThan(5);
    }
    const realNames = /bishnoi|salman/i;
    for (const sc of SCENARIO_LIST) {
      for (const [hi, en] of SCENARIO_LINES[sc.id]) {
        expect(hi).not.toMatch(realNames);
        expect(en).not.toMatch(realNames);
      }
    }
  });

  it("plays separate per-scenario clips, stops on pause/cutscene, and resets cleanly on new chase", () => {
    const clips: { play: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn>; currentTime: number; volume: number; src: string }[] = [];
    vi.stubGlobal("Audio", class {
      play = vi.fn().mockResolvedValue(undefined);
      pause = vi.fn();
      currentTime = 0;
      volume = 1;
      src = "";
      constructor() { clips.push(this); }
    });
    vi.stubGlobal("URL", { createObjectURL: () => "blob:mock", revokeObjectURL: () => {} });

    const created: Record<string, Record<string, unknown>> = {};
    const makeEl = (key: string) => (created[key] ??= {});
    const fakeContainer = {
      innerHTML: "",
      querySelector: (sel: string) => makeEl(sel)
    };
    const masterToggle = { checked: true, onchange: null as null | (() => void) };
    const fakeRoot = {
      querySelector: (sel: string) => {
        if (sel === "#scenarioAudioList") return fakeContainer;
        if (sel === "#reactionMasterToggle") return masterToggle;
        return null;
      }
    };

    try {
      const d = new ChaseDialogue();
      d.bind(fakeRoot as unknown as HTMLElement);

      // Load a local clip into police_arrival ONLY
      const policeInput = created['.sc-file[data-id="police_arrival"]'] as { files: Blob[]; onchange: () => void };
      policeInput.files = [new Blob(["police-local"], { type: "audio/mpeg" })];
      policeInput.onchange();

      expect(d.getSlotSource("police_arrival")).toBe("user");
      expect(d.getSlotSource("deer_injury")).toBe("none");
      expect(d.getSlotSource("escape")).toBe("none");

      // Cutscene reset prevents talking
      expect(d.update(makeSnap({ activeTimeSec: 1 }), true, 0.6)).toBeNull();
      expect(clips[0].play).not.toHaveBeenCalled();

      // Normal trigger plays police_arrival clip AND shows bilingual subtitle
      const line = d.update(makeSnap({ activeTimeSec: 2 }), false, 0.6);
      expect(line?.scenario).toBe("police_arrival");
      expect(line?.hi.length).toBeGreaterThan(0);
      expect(line?.en.length).toBeGreaterThan(0);
      expect(clips[0].volume).toBe(0.6);
      expect(clips[0].play).toHaveBeenCalledTimes(1);

      // Pause stops audio cleanly
      clips[0].pause.mockClear();
      d.update(makeSnap({ activeTimeSec: 2.5, paused: true }), false, 0.6);
      expect(clips[0].pause).toHaveBeenCalledTimes(1);

      // New chase (different startTick) triggers again with a different subtitle line
      const line2 = d.update(
        makeSnap({ activeTimeSec: 18, pursuit: { ...basePursuit, startTick: 999 } as PursuitState }),
        false,
        0.6
      );
      expect(line2?.scenario).toBe("police_arrival");
      expect(line2?.en).not.toBe(line?.en);
      expect(clips[0].play).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
