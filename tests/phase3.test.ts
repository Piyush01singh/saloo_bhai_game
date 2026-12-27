import { describe, expect, it } from "vitest";
import { createDefaultItemOwners, createEmptyInput, createInitialPursuitState, type SimCoreState } from "../src/simulation";
import {
  advancePursuitClock,
  canObserverSeePlayer,
  registerConfirmedIncident,
  stepResponseSystem
} from "../src/systems/response";
import {
  NOORABAD_BUILDINGS,
  NOORABAD_PROTECTED_BAYS,
  createDefaultJeep,
  createInitialActors,
  createInitialTraffic,
  createInitialWildlife
} from "../src/systems/world";

function makeState(): SimCoreState {
  const jeep = createDefaultJeep();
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

describe("Phase 3 · Consequences and pursuit", () => {
  it("deduplicates same victim, caps stars at 5, and dispatches both police and ranger even at cap", () => {
    const s = makeState();
    for (let i = 0; i < 6; i++) {
      registerConfirmedIncident(s, `adult.${i}`, "adult", "firearm", i + 1, { x: 0, y: 0, z: 0 });
    }
    expect(s.pursuit.stars).toBe(5);
    expect(s.pursuit.activeServices).toEqual(["police"]);

    // Repeat contact on same victim changes nothing
    registerConfirmedIncident(s, "adult.1", "adult", "vehicle", 10, { x: 0, y: 0, z: 0 });
    expect(s.pursuit.victimIds.length).toBe(6);

    // Shooting a deer at 5-star cap MUST STILL dispatch ranger service without extending deadline
    const prevDeadline = s.pursuit.deadlineSec;
    registerConfirmedIncident(s, "wildlife.deer_1", "deer", "firearm", 12, { x: 135, y: 0, z: -83 });
    expect(s.pursuit.stars).toBe(5);
    expect(s.pursuit.activeServices).toContain("police");
    expect(s.pursuit.activeServices).toContain("ranger");
    expect(s.pursuit.deadlineSec).toBe(prevDeadline);

    // Rescue crew is NEVER an observer
    const rescueUnits = s.pursuit.units.filter((u) => u.kind === "rescue");
    expect(rescueUnits.length).toBeGreaterThan(0);
    expect(rescueUnits.every((u) => !u.isObserver)).toBe(true);
  });

  it("checks exact 14.9 s unseen (still active) vs 15.0 s unseen (escaped) and detection reset example", () => {
    const s = makeState();
    registerConfirmedIncident(s, "ped.naaz_porter", "adult", "vehicle", 1, { x: -4, y: 0, z: 18 });

    // Elapsed 40s seen
    expect(advancePursuitClock(s, 40, 2400, { x: 0, y: 0, z: 12 }, [], true)).toBe("active");
    expect(s.pursuit.unseenSec).toBe(0);

    // Lose sight for 14.0s -> elapsed 54s, still active
    expect(advancePursuitClock(s, 14, 3240, { x: 0, y: 0, z: 12 }, [], false)).toBe("active");
    expect(s.pursuit.unseenSec).toBeCloseTo(14, 5);

    // Spotted by ranger at 54s -> clears 14s of progress!
    expect(advancePursuitClock(s, 1, 3300, { x: 0, y: 0, z: 12 }, [], true)).toBe("active");
    expect(s.pursuit.unseenSec).toBe(0);

    // Unseen 14.9s (elapsed 69.9s) -> STILL ACTIVE
    expect(advancePursuitClock(s, 14.9, 4194, { x: 0, y: 0, z: 12 }, [], false)).toBe("active");

    // 0.1s more = 15.0s unseen (elapsed 70s) -> ESCAPED!
    expect(advancePursuitClock(s, 0.1, 4200, { x: 0, y: 0, z: 12 }, [], false)).toBe("escaped");
    expect(s.pursuit.active).toBe(false);
  });

  it("fails on exact expiry tie (hiding from 165s to 180s = timeout, NOT escape)", () => {
    const s = makeState();
    registerConfirmedIncident(s, "ped.naaz_porter", "adult", "vehicle", 1, { x: -4, y: 0, z: 18 });
    expect(advancePursuitClock(s, 165, 9900, { x: 0, y: 0, z: 12 }, [], true)).toBe("active");
    expect(advancePursuitClock(s, 15, 10800, { x: 0, y: 0, z: 12 }, [], false)).toBe("timeout");
    expect(s.pursuit.lastResult).toBe("timeout");
  });

  it("respects solid building occlusion for observer line-of-sight", () => {
    const s = makeState();
    registerConfirmedIncident(s, "ped.naaz_porter", "adult", "vehicle", 1, { x: -4, y: 0, z: 18 });
    const unit = s.pursuit.units.find((u) => u.isObserver)!;
    // Place unit directly behind the solid Pharmacy building facing the road
    unit.position = { x: 20, y: 0, z: 50 };
    unit.yaw = Math.PI;
    expect(canObserverSeePlayer(unit, { x: 20, y: 0, z: 26 }, NOORABAD_BUILDINGS)).toBe(false);
  });

  it("blocks firing into protected children bays with zero injuries or pursuit", () => {
    const s = makeState();
    s.playerOnFoot = true;
    s.firearmEquipped = true;
    // Stand in the road looking directly into bay.pharmacy_story
    s.playerTransform = { position: { x: 17.85, y: 0, z: 26 }, yaw: 0 };
    const inp = createEmptyInput();
    inp.firearmFirePressed = true;

    const res = stepResponseSystem(s, inp, 1 / 60, 10, {
      inScene: false,
      inInterior: false,
      colliders: NOORABAD_BUILDINGS,
      bays: NOORABAD_PROTECTED_BAYS
    });

    expect(res.aimingAtProtected).toBe(true);
    expect(s.pursuit.active).toBe(false);
    expect(s.actors.find((a) => a.id === "child.pharmacy_1")!.injured).toBe(false);
    expect(s.events.some((e) => e.type === "ChildProtectionBlocked")).toBe(true);
  });
});
