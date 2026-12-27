import { describe, expect, it } from "vitest";
import { FixedClock, createDefaultItemOwners, createEmptyInput, createInitialPursuitState, type SimCoreState } from "../src/simulation";
import { clampAgainstProtectedBays, guardDamageAllowed, isProtectedEntity, stepActorsSystem, tryBoardJeep, tryExitJeep } from "../src/systems/actors";
import { stepJeepPhysics, stepTrafficSystem } from "../src/systems/vehicles";
import {
  NOORABAD_BUILDINGS,
  NOORABAD_PROTECTED_BAYS,
  NOORABAD_SPEED_HUMPS,
  createDefaultJeep,
  createInitialActors,
  createInitialTraffic,
  createInitialWildlife
} from "../src/systems/world";

function makeState(weather: SimCoreState["weather"] = "clear"): SimCoreState {
  const jeep = createDefaultJeep();
  jeep.handbrake = 0;
  return {
    playerLead: "kabir",
    playerOnFoot: false,
    playerTransform: { position: { ...jeep.position }, yaw: jeep.yaw },
    playerVelocity: { x: 0, y: 0, z: 0 },
    playerCarrying: null,
    firearmEquipped: false,
    weather,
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

describe("Phase 1 · Prove the street", () => {
  it("fixed clock pauses and suspends cleanly without accumulating time", () => {
    const clock = new FixedClock();
    expect(clock.advance(1 / 30)).toBe(2);
    clock.setPaused(true);
    expect(clock.advance(0.5)).toBe(0);
    const tPaused = clock.getActiveTimeSec();
    clock.setPaused(false);
    clock.setSuspended(true);
    expect(clock.advance(0.5)).toBe(0);
    expect(clock.getActiveTimeSec()).toBe(tPaused);
  });

  it("enforces child protection rules before damage and intercepts movement at sheltered bay rails", () => {
    const state = makeState("rain");
    const child = state.actors.find((a) => a.id === "child.pharmacy_1")!;
    expect(isProtectedEntity(child)).toBe(true);
    expect(guardDamageAllowed(state, child, "vehicle")).toBe(false);
    expect(guardDamageAllowed(state, child, "firearm")).toBe(false);
    expect(state.events.every((e) => e.type === "ChildProtectionBlocked")).toBe(true);

    // Try pushing a jeep directly into the protected bay
    state.jeep.position = { x: 16, y: 0, z: 30.8 };
    state.jeep.speed = 10;
    const clamped = clampAgainstProtectedBays(state.jeep.position, 1.35, NOORABAD_PROTECTED_BAYS);
    expect(clamped.z).toBeLessThan(NOORABAD_PROTECTED_BAYS[0].bounds.minZ);
  });

  it("rain lengthens jeep braking distance compared to clear road", () => {
    const dry = makeState("clear");
    const wet = makeState("rain");
    dry.jeep.speed = 12;
    wet.jeep.speed = 12;
    const dryStartZ = dry.jeep.position.z;
    const wetStartZ = wet.jeep.position.z;

    for (let i = 0; i < 180; i++) {
      const inp = createEmptyInput();
      inp.brake = 1;
      stepJeepPhysics(dry, { dt: 1 / 60, input: inp, colliders: [], bays: [], speedHumps: [] });
      stepJeepPhysics(wet, { dt: 1 / 60, input: inp, colliders: [], bays: [], speedHumps: [] });
    }
    const dryDist = dry.jeep.position.z - dryStartZ;
    const wetDist = wet.jeep.position.z - wetStartZ;
    expect(wetDist).toBeGreaterThan(dryDist * 1.25);
  });

  it("supports exiting and re-boarding the stopped jeep cleanly with seat preservation", () => {
    const state = makeState("rain");
    expect(tryExitJeep(state, NOORABAD_BUILDINGS, NOORABAD_PROTECTED_BAYS)).toBe(true);
    expect(state.playerOnFoot).toBe(true);
    const inp = createEmptyInput();
    inp.moveForward = 0.2;
    stepActorsSystem(state, inp, 1 / 60, NOORABAD_BUILDINGS, NOORABAD_PROTECTED_BAYS);
    expect(tryBoardJeep(state)).toBe(true);
    expect(state.playerOnFoot).toBe(false);
    expect(state.jeep.seats.driver).toBe("kabir");
    expect(state.jeep.seats.front_passenger).toBe("meera");
    expect(state.jeep.seats.rear_left).toBe("raghu");
  });

  it("keeps realistic pharmacy sleepers in both protected bays with distinct poses and breathing", () => {
    const state = makeState("rain");
    const bay1Sleepers = state.actors.filter((a) => a.bayId === "bay.pharmacy_story" && a.pose === "sleep");
    const bay2Sleepers = state.actors.filter((a) => a.bayId === "bay.pharmacy_east" && a.pose === "sleep");
    expect(bay1Sleepers.length).toBe(3);
    expect(bay2Sleepers.length).toBe(3);
    const poses = new Set([...bay1Sleepers, ...bay2Sleepers].map((a) => a.sleepPose));
    expect(poses.size).toBeGreaterThanOrEqual(5);
    const childIds = [...bay1Sleepers, ...bay2Sleepers].filter((a) => a.ageGroup === "child");
    expect(childIds.length).toBe(2);
    expect(childIds.every((c) => c.protected)).toBe(true);
  });

  it("steps left-hand traffic and suspension over speed humps without NaN", () => {
    const state = makeState("rain");
    state.jeep.position = { x: 24, y: 0, z: 26 };
    state.jeep.speed = 6;
    for (let i = 0; i < 60; i++) {
      stepJeepPhysics(state, { dt: 1 / 60, input: createEmptyInput(), colliders: NOORABAD_BUILDINGS, bays: NOORABAD_PROTECTED_BAYS, speedHumps: NOORABAD_SPEED_HUMPS });
      stepTrafficSystem(state, 1 / 60);
    }
    expect(Number.isFinite(state.jeep.suspensionY)).toBe(true);
    // Phase 16: zero civilian/parked traffic vehicles in all modes
    expect(state.traffic.length).toBe(0);
  });
});
