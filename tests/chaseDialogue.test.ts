import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChaseDialogue, SCENARIO_LIST } from "../src/presentation/chaseDialogue";
import { CUE_RULES, SPEAKER_NAMES, VOICE_SCRIPT, VoiceDirector, type ScenarioId, type VoiceCue } from "../src/presentation/voiceDirector";
import type { GameEvent, PursuitState, SimulationSnapshot } from "../src/contracts";

const basePursuit = {
  active: true,
  startTick: 5,
  activeServices: ["police"] as PursuitState["activeServices"],
  stars: 1,
  unseenSec: 0,
  anyObserverSeesPlayer: true,
  lastResult: "none" as const
};
const noPursuit = { ...basePursuit, active: false, activeServices: [] } as unknown as PursuitState;

function makeSnap(overrides: Partial<SimulationSnapshot> = {}): SimulationSnapshot {
  return {
    playerLead: "kabir",
    playerOnFoot: false,
    playerTransform: { position: { x: 0, y: 0, z: 12 }, yaw: 0 },
    jeep: { position: { x: 0, y: 0, z: 12 }, yaw: 0, speed: 12 } as SimulationSnapshot["jeep"],
    actors: [],
    wildlife: [],
    pursuit: basePursuit as PursuitState,
    activeTimeSec: 1,
    paused: false,
    suspended: false,
    ...overrides
  } as SimulationSnapshot;
}

const jeep = (o: object) => ({ position: { x: 0, y: 0, z: 12 }, yaw: 0, speed: 12, ...o }) as SimulationSnapshot["jeep"];
const impact = (withWhat: "building" | "traffic" | "police" | "prop", strength: number): GameEvent =>
  ({ type: "VehicleImpact", with: withWhat, targetId: "t", strength, position: { x: 0, y: 0, z: 0 }, tick: 1 });

/** Runs the director at 60 Hz. at() returns what is different from a quiet drive at that second. */
function run(seconds: number, at: (t: number) => Partial<SimulationSnapshot>, director = new VoiceDirector(() => 2)): VoiceCue[] {
  const cues: VoiceCue[] = [];
  for (let i = 0; i <= seconds * 60; i++) {
    const t = i / 60;
    const cue = director.advance(makeSnap({ pursuit: noPursuit, ...at(t), activeTimeSec: t }));
    if (cue) cues.push(cue);
  }
  return cues;
}
/** True on the single frame that contains second s. */
const frame = (t: number, s: number) => Math.abs(t - s) < 1 / 120;
const names = (cues: VoiceCue[]) => cues.map((c) => c.scenario);

describe("Voice director", () => {
  it.each<[ScenarioId, (t: number) => Partial<SimulationSnapshot>]>([
    ["police_arrival", (t) => ({ pursuit: t >= 5 ? (basePursuit as PursuitState) : noPursuit })],
    ["near_miss", (t) => ({ lastEvents: frame(t, 5) ? [{ type: "NearMiss", targetId: "x", gapM: 0.6, tick: 1 }] : [] })],
    ["big_crash", (t) => ({ lastEvents: frame(t, 5) ? [impact("building", 0.8)] : [] })],
    ["traffic_hit", (t) => ({ lastEvents: frame(t, 5) ? [impact("traffic", 0.5)] : [] })],
    ["police_ram", (t) => ({ lastEvents: frame(t, 5) ? [impact("police", 0.5)] : [] })],
    ["prop_smash", (t) => ({ lastEvents: frame(t, 5) ? [impact("prop", 0.3)] : [] })],
    ["police_wrecked", (t) => ({ lastEvents: frame(t, 5) ? [{ type: "PoliceWrecked", unitId: "p", tick: 1 }] : [] })],
    ["nitro", (t) => ({ jeep: jeep({ nitroActive: t >= 5 }) })],
    ["low_health", (t) => ({ jeep: jeep({ damage: t >= 5 ? 0.8 : 0 }) })],
    ["entering_forest", (t) => ({ jeep: jeep({ position: { x: 90, y: 0, z: t >= 5 ? -86 : -56 } }) })],
    ["studio_rival", (t) => ({ jeep: jeep({ position: { x: t >= 5 ? 140 : 100, y: 0, z: 24 } }) })],
    ["pedestrian_accident", (t) => ({ actors: [{ id: "a", injured: t >= 5, protected: false }] as SimulationSnapshot["actors"] })],
    ["deer_injury", (t) => ({ wildlife: [{ id: "d", kind: "deer", injured: t >= 5 }] as SimulationSnapshot["wildlife"] })]
  ])("says %s within 0.1 s of the event and nothing else", (cue, at) => {
    const cues = run(8, at);
    expect(new Set(names(cues))).toEqual(new Set([cue]));
    expect(cues[0].playAtSec).toBeGreaterThanOrEqual(4.98);
    expect(cues[0].playAtSec).toBeLessThan(5.1);
  });

  it("speaks during a real drift, not for a tap of the handbrake", () => {
    expect(run(4, (t) => ({ jeep: jeep({ drifting: t > 1 && t < 1.4 }) }))).toEqual([]);
    const cues = run(4, (t) => ({ jeep: jeep({ drifting: t > 1 && t < 3 }) }));
    expect(names(cues)[0]).toBe("drift");
    expect(cues[0].playAtSec).toBeLessThan(3);
  });

  it("follows a chase in order: arrival, hiding, spotted again, escape", () => {
    const cues = run(40, (t) => {
      const unseen = t >= 10 && t < 17 ? t - 10 : t >= 24 ? t - 24 : 0;
      if (t >= 39) return { pursuit: { ...noPursuit, lastResult: "escaped" } as PursuitState };
      return { pursuit: { ...basePursuit, unseenSec: unseen, anyObserverSeesPlayer: unseen === 0 } as PursuitState };
    }, new VoiceDirector(() => 1.2));
    const order = names(cues).filter((n, i, all) => n !== "rival_taunt" && n !== all[i - 1]);
    expect(order.slice(0, 3)).toEqual(["police_arrival", "hiding", "spotted_again"]);
    expect(order.at(-1)).toBe("escape");
  });

  it("drops a line that would come too late instead of saying it at the wrong time", () => {
    // The near miss happens while the arrival exchange is still being spoken.
    const cues = run(12, (t) => ({
      pursuit: basePursuit as PursuitState,
      lastEvents: frame(t, 0.5) ? [{ type: "NearMiss", targetId: "x", gapM: 0.5, tick: 1 }] : []
    }), new VoiceDirector(() => 4));
    expect(names(cues)).not.toContain("near_miss");
    for (const c of cues) expect(c.line.id.endsWith("_1") || c.playAtSec - c.eventAtSec <= CUE_RULES[c.scenario].stale).toBe(true);
  });

  it("lets an injury interrupt jokes, and never lets jokes interrupt an injury", () => {
    const hurt = [{ id: "a", injured: true, protected: false }] as SimulationSnapshot["actors"];
    const cues = run(3, (t) => ({
      jeep: jeep({ nitroActive: t >= 0.5 }),
      actors: t >= 1 ? hurt : [],
      lastEvents: frame(t, 1.5) ? [impact("building", 1), impact("prop", 1)] : []
    }));
    expect(names(cues)).toEqual(["nitro", "pedestrian_accident"]);
    expect(cues[1].playAtSec).toBeLessThan(1.1);
  });

  it("plays the reply right after its line and never overlaps two lines", () => {
    const director = new VoiceDirector(() => 2);
    const cues = run(170, (t) => ({
      pursuit: { ...basePursuit, startTick: 5 + Math.floor(t / 20) } as PursuitState,
      lastEvents: Math.round(t * 60) % 300 === 0 ? [impact("prop", 1), impact("traffic", 1)] : []
    }), director);
    expect(cues.length).toBeGreaterThan(10);
    for (let i = 1; i < cues.length; i++) {
      const gap = cues[i].playAtSec - cues[i - 1].playAtSec;
      const interrupts = CUE_RULES[cues[i].scenario].priority >= CUE_RULES[cues[i - 1].scenario].priority + 20;
      if (!interrupts) expect(gap).toBeGreaterThanOrEqual(1.98);
      if (cues[i].line.id.endsWith("_1")) {
        expect(cues[i].line.id.slice(0, -1)).toBe(cues[i - 1].line.id.slice(0, -1));
        expect(gap).toBeLessThan(2.4);
      }
    }
  });

  it("does not repeat an exchange until the others have been used", () => {
    const director = new VoiceDirector(() => 1);
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      director.reset();
      seen.push(director.advance(makeSnap({ activeTimeSec: 1 }))!.line.id);
    }
    expect(new Set(seen).size).toBe(4);
  });

  it("keeps the script original, bilingual and respectful about injuries", () => {
    const all = Object.values(VOICE_SCRIPT).flat(2);
    expect(new Set(all.map((l) => l.id)).size).toBe(all.length);
    for (const l of all) {
      expect(SPEAKER_NAMES[l.speaker]).toBeDefined();
      expect(l.hi).toMatch(/[\u0900-\u097F]/);
      expect(l.en).toMatch(/[a-z]/i);
      expect(`${l.hi} ${l.en}`).not.toMatch(/bishnoi|lawrence|salman|बिश्नोई|लॉरेंस|सलमान/i);
    }
    for (const l of [...VOICE_SCRIPT.pedestrian_accident, ...VOICE_SCRIPT.deer_injury].flat()) {
      expect(["rawat", "police"]).not.toContain(l.speaker);
      expect(l.en).not.toMatch(/score|bonus|reward|points|haha|lol|funny|prize/i);
    }
    for (const sc of SCENARIO_LIST) expect(VOICE_SCRIPT[sc.id].length).toBeGreaterThanOrEqual(3);
  });
});

describe("Chase dialogue playback", () => {
  beforeEach(() => { vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, headers: { get: () => null } }))); });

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
      expect(clips[0].play).toHaveBeenCalledTimes(2);

      // One clip replaces the whole exchange, so the scripted reply must not start it again.
      for (let t = 18; t < 27; t += 0.1) {
        d.update(makeSnap({ activeTimeSec: t, pursuit: { ...basePursuit, startTick: 999 } as PursuitState }), false, 0.6);
      }
      expect(clips[0].play).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("speaks again after a retry although game time starts over", () => {
    vi.useFakeTimers();
    try {
      const d = new ChaseDialogue();
      const said: string[] = [];
      const play = (from: number, to: number, startTick: number) => {
        for (let t = from; t < to; t += 0.1) {
          d.update(makeSnap({ activeTimeSec: t, pursuit: { ...basePursuit, startTick } as PursuitState }), false, 0.6);
          vi.advanceTimersByTime(100);
          if (d.lastCue && said.at(-1) !== `${d.lastCue.scenario}`) said.push(d.lastCue.scenario);
        }
      };
      d.say("run_start");
      play(0, 12, 5);
      d.say("busted");
      expect(d.lastCue?.scenario).toBe("busted");
      said.length = 0;
      d.say("run_start");
      expect(d.lastCue?.scenario).toBe("run_start");
      play(0, 12, 900);
      expect(said.slice(0, 2)).toEqual(["run_start", "police_arrival"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("announces a new wave instead of repeating the arrival line", () => {
    const director = new VoiceDirector(() => 2);
    director.request("wave_up", 0);
    expect(director.advance(makeSnap({ activeTimeSec: 0 }))?.scenario).toBe("wave_up");
  });
});
