import { describe, expect, it, vi } from "vitest";
import { ChaseCues, ChaseDialogue } from "../src/presentation/chaseDialogue";
import type { PursuitState, SimulationSnapshot } from "../src/contracts";

const chase = {
  active: true, startTick: 5, activeServices: ["police"] as PursuitState["activeServices"],
  stars: 1, unseenSec: 0, anyObserverSeesPlayer: true, lastResult: "none" as const
};

describe("Kabir's chase reactions", () => {
  it("plays the siren cue once when police join, even in a ranger chase", () => {
    const c = new ChaseCues();
    expect(c.advance({ ...chase, activeServices: ["ranger"] }, 0)).toBeNull();
    expect(c.advance({ ...chase, activeServices: ["ranger", "police"] }, 1)).toBe("siren");
    expect(c.advance(chase, 1)).toBeNull();
    expect(c.advance(chase, 40)).toBeNull();
    expect(c.advance({ ...chase, active: false, lastResult: "caught" }, 42)).toBeNull();
    expect(c.advance(chase, 50)).toBe("siren");
  });

  it("paces backup and rediscovery, then clears on escape", () => {
    const c = new ChaseCues();
    const p = { ...chase, stars: 2 };
    expect(c.advance(chase, 0)).toBe("siren");
    expect(c.advance(p, 4)).toBeNull();
    expect(c.advance(p, 11)).toBe("backup");
    expect(c.advance(p, 24)).toBeNull();
    expect(c.advance({ ...p, unseenSec: 4, anyObserverSeesPlayer: false }, 29)).toBeNull();
    expect(c.advance(p, 30)).toBe("spotted");
    const clear = { ...chase, active: false, lastResult: "escaped" as const };
    expect(c.advance(clear, 55)).toBe("clear");
    expect(c.advance(clear, 56)).toBeNull();
  });
});

it("plays the selected local clip once, stops at pause and never talks over a cutscene", () => {
  const clip = { play: vi.fn().mockResolvedValue(undefined), pause: vi.fn(), currentTime: 0, volume: 1 };
  vi.stubGlobal("Audio", class { constructor() { return clip; } });
  const fields = {
    "#reactionFile": { files: [new Blob(["local"], { type: "audio/mpeg" })], onchange: () => {} },
    "#reactionToggle": {}, "#reactionStatus": {}, "#reactionPreview": {}
  };
  try {
    const d = new ChaseDialogue();
    d.bind({ querySelector: (id: keyof typeof fields) => fields[id] } as unknown as HTMLElement);
    fields["#reactionFile"].onchange();
    const frame = { playerLead: "kabir", pursuit: chase, activeTimeSec: 1 } as SimulationSnapshot;
    expect(d.update(frame, true, 0.5)).toBeNull();
    expect(clip.play).not.toHaveBeenCalled();
    expect(d.update(frame, false, 0.5)).toBeNull();
    d.update(frame, false, 0.5);
    expect(clip.volume).toBe(0.5);
    expect(clip.play).toHaveBeenCalledTimes(1);
    clip.pause.mockClear();
    d.update({ ...frame, paused: true }, false, 0.5);
    expect(clip.pause).toHaveBeenCalledOnce();
    d.update(frame, false, 0.5);
    expect(clip.play).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
  }
});
