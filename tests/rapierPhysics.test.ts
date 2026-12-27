import { afterEach, describe, expect, it } from "vitest";
import { createDefaultItemOwners, createEmptyInput, createInitialPursuitState, type SimCoreState } from "../src/simulation";
import { RapierJeepAdapter, createFallbackJeepAdapter } from "../src/systems/vehicles";
import {
  NOORABAD_BUILDINGS,
  NOORABAD_PROTECTED_BAYS,
  NOORABAD_SPEED_HUMPS,
  createDefaultJeep,
  createInitialActors,
  createInitialWildlife
} from "../src/systems/world";
import { startQuickPursuit, stepResponseSystem } from "../src/systems/response";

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
    traffic: [],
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

const adapters: RapierJeepAdapter[] = [];
afterEach(() => {
  while (adapters.length) adapters.pop()?.dispose();
});

async function makeRapier(state: SimCoreState): Promise<RapierJeepAdapter> {
  const a = new RapierJeepAdapter();
  adapters.push(a);
  const ok = await a.init(state, NOORABAD_BUILDINGS, NOORABAD_PROTECTED_BAYS, NOORABAD_SPEED_HUMPS);
  expect(ok).toBe(true);
  expect(a.backend).toBe("rapier");
  return a;
}

describe("Phase 21 · Rapier3D vehicle adapter & handling validation", () => {
  it("initializes 4-wheel raycast suspension cleanly and falls back safely when uninitialized", async () => {
    const fb = createFallbackJeepAdapter();
    expect(fb.backend).toBe("fallback");
    const sFb = makeState("clear");
    const inp = createEmptyInput();
    inp.throttle = 1;
    for (let i = 0; i < 30; i++) fb.step(sFb, { dt: 1 / 60, input: inp, colliders: [], bays: [], speedHumps: [] });
    expect(sFb.jeep.speed).toBeGreaterThan(1.5);

    const s = makeState("clear");
    s.jeep.position = { x: 20, y: 0, z: 26 };
    s.jeep.yaw = Math.PI / 2;
    const rapier = await makeRapier(s);
    for (let i = 0; i < 25; i++) {
      rapier.step(s, { dt: 1 / 60, input: createEmptyInput(), colliders: NOORABAD_BUILDINGS, bays: NOORABAD_PROTECTED_BAYS, speedHumps: NOORABAD_SPEED_HUMPS });
    }
    const wheels = rapier.getWheelContacts();
    expect(wheels).toHaveLength(4);
    expect(wheels.every((w) => w.inContact)).toBe(true);
    expect(Math.abs(s.jeep.speed)).toBeLessThan(0.15);
  });

  it("produces measurably longer braking distances on wet roads than dry roads", async () => {
    const dry = makeState("clear");
    const wet = makeState("rain");
    dry.jeep.position = { x: -10, y: 0, z: 26 };
    dry.jeep.yaw = Math.PI / 2;
    dry.jeep.speed = 12;
    wet.jeep.position = { x: -10, y: 0, z: 26 };
    wet.jeep.yaw = Math.PI / 2;
    wet.jeep.speed = 12;

    const aDry = await makeRapier(dry);
    const aWet = await makeRapier(wet);
    const dryStart = dry.jeep.position.x;
    const wetStart = wet.jeep.position.x;

    const brakeInp = createEmptyInput();
    brakeInp.brake = 1;
    let dryStop = 0;
    let wetStop = 0;
    let dryDone = false;
    let wetDone = false;
    for (let i = 0; i < 300; i++) {
      if (!dryDone) {
        aDry.step(dry, { dt: 1 / 60, input: brakeInp, colliders: [], bays: [], speedHumps: [] });
        if (dry.jeep.speed <= 0.1) { dryStop = dry.jeep.position.x - dryStart; dryDone = true; }
      }
      if (!wetDone) {
        aWet.step(wet, { dt: 1 / 60, input: brakeInp, colliders: [], bays: [], speedHumps: [] });
        if (wet.jeep.speed <= 0.1) { wetStop = wet.jeep.position.x - wetStart; wetDone = true; }
      }
      if (dryDone && wetDone) break;
    }
    expect(dryDone).toBe(true);
    expect(wetDone).toBe(true);
    expect(dryStop).toBeGreaterThan(2);
    expect(wetStop).toBeGreaterThan(dryStop * 1.2);
  });

  it("handles forward acceleration, steering turn, reverse, parked lock, and clean reset sync", async () => {
    const s = makeState("clear");
    s.jeep.position = { x: 0, y: 0, z: 26 };
    s.jeep.yaw = Math.PI / 2;
    const a = await makeRapier(s);

    const drive = createEmptyInput();
    drive.throttle = 1;
    drive.steer = 0.65;
    for (let i = 0; i < 90; i++) {
      a.step(s, { dt: 1 / 60, input: drive, colliders: NOORABAD_BUILDINGS, bays: NOORABAD_PROTECTED_BAYS, speedHumps: NOORABAD_SPEED_HUMPS });
    }
    expect(s.jeep.speed).toBeGreaterThan(3);
    expect(Math.abs(s.jeep.yaw - Math.PI / 2)).toBeGreaterThan(0.1);

    // Stop & reverse
    const rev = createEmptyInput();
    rev.brake = 1;
    for (let i = 0; i < 180; i++) {
      a.step(s, { dt: 1 / 60, input: rev, colliders: [], bays: [], speedHumps: [] });
    }
    expect(s.jeep.speed).toBeLessThan(-0.5);

    // Clean reset sync + parked lock while player is on foot
    s.jeep.position = { x: 20, y: 0, z: 26 };
    s.jeep.yaw = Math.PI / 2;
    s.jeep.speed = 0;
    s.playerOnFoot = true;
    a.syncFromSim(s);
    for (let i = 0; i < 40; i++) {
      a.step(s, { dt: 1 / 60, input: drive, colliders: NOORABAD_BUILDINGS, bays: NOORABAD_PROTECTED_BAYS, speedHumps: NOORABAD_SPEED_HUMPS });
    }
    expect(Math.hypot(s.jeep.position.x - 20, s.jeep.position.z - 26)).toBeLessThan(0.2);
  });

  it("physically blocks the jeep outside protected child bays and handles speed humps without NaN", async () => {
    const s = makeState("rain");
    s.jeep.position = { x: 16, y: 0, z: 27.5 };
    s.jeep.yaw = 0; // facing +Z directly into bay.pharmacy_story (minZ = 31.2)
    s.jeep.speed = 7;
    const a = await makeRapier(s);
    const gas = createEmptyInput();
    gas.throttle = 1;
    for (let i = 0; i < 90; i++) {
      a.step(s, { dt: 1 / 60, input: gas, colliders: NOORABAD_BUILDINGS, bays: NOORABAD_PROTECTED_BAYS, speedHumps: NOORABAD_SPEED_HUMPS });
    }
    expect(s.jeep.position.z).toBeLessThan(NOORABAD_PROTECTED_BAYS[0].bounds.minZ + 0.05);
    expect(s.events.some((e) => e.type === "ChildProtectionBlocked")).toBe(true);
    expect(s.actors.find((act) => act.id === "child.pharmacy_1")!.injured).toBe(false);

    // Cross speed hump at x=24, z=26
    s.jeep.position = { x: 18, y: 0, z: 26 };
    s.jeep.yaw = Math.PI / 2;
    s.jeep.speed = 9;
    a.syncFromSim(s);
    for (let i = 0; i < 80; i++) {
      a.step(s, { dt: 1 / 60, input: gas, colliders: NOORABAD_BUILDINGS, bays: NOORABAD_PROTECTED_BAYS, speedHumps: NOORABAD_SPEED_HUMPS });
    }
    expect(Number.isFinite(s.jeep.position.x)).toBe(true);
    expect(Number.isFinite(s.jeep.suspensionY)).toBe(true);
    expect(Math.abs(s.jeep.pitch)).toBeLessThan(0.25);
  });

  it("keeps single police jeep separated without overlap and gives clear non-graphic adult collision response", () => {
    const s = makeState("rain");
    s.jeep.position = { x: 20, y: 0, z: 26 };
    s.jeep.yaw = Math.PI / 2;
    s.jeep.speed = 10;
    startQuickPursuit(s, 1, { x: 18, y: 0, z: 26 });

    stepResponseSystem(s, createEmptyInput(), 1 / 60, 2, {
      inScene: false,
      inInterior: false,
      colliders: NOORABAD_BUILDINGS,
      bays: NOORABAD_PROTECTED_BAYS
    });
    const police = s.pursuit.units.find((u) => u.id === "police.jeep_1")!;
    expect(police).toBeDefined();
    expect(Math.hypot(police.position.x - s.jeep.position.x, police.position.z - s.jeep.position.z)).toBeGreaterThanOrEqual(4.0);
    expect(s.pursuit.units.filter((u) => u.kind === "jeep")).toHaveLength(1);

    // Adult collision applies realistic knockback trajectory, slows jeep, and protects children
    const adult = s.actors.find((a) => a.id.startsWith("walker.") && !a.protected)!;
    adult.position = { x: 20.6, y: 0, z: 26.2 };
    adult.injured = false;
    const speedBefore = s.jeep.speed;
    stepResponseSystem(s, createEmptyInput(), 1 / 60, 3, {
      inScene: false,
      inInterior: false,
      colliders: NOORABAD_BUILDINGS,
      bays: NOORABAD_PROTECTED_BAYS
    });
    expect(adult.injured).toBe(true);
    expect(adult.impactVel).toBeDefined();
    expect(s.jeep.speed).toBeLessThan(speedBefore);
    const adultStartX = adult.position.x;
    for (let t = 4; t < 95; t++) {
      stepResponseSystem(s, createEmptyInput(), 1 / 60, t, {
        inScene: false,
        inInterior: false,
        colliders: NOORABAD_BUILDINGS,
        bays: NOORABAD_PROTECTED_BAYS
      });
    }
    expect(adult.position.x).toBeGreaterThan(adultStartX + 0.5);
    expect(adult.position.y).toBe(0);
    expect(s.actors.filter((a) => a.ageGroup === "child").every((c) => !c.injured)).toBe(true);
  });

  it("applies deer collision physics, dispatches rescue and police chase, and triggers Old Studio rival pursuit", () => {
    const s = makeState("rain");
    const deer = s.wildlife.find((w) => w.id === "wildlife.deer_1")!;
    deer.position = { x: 135, y: 0, z: -86 };
    s.jeep.position = { x: 133.4, y: 0, z: -86 };
    s.jeep.yaw = Math.PI / 2;
    s.jeep.speed = 11;
    const beforeSpd = s.jeep.speed;

    stepResponseSystem(s, createEmptyInput(), 1 / 60, 10, {
      inScene: false,
      inInterior: false,
      colliders: NOORABAD_BUILDINGS,
      bays: NOORABAD_PROTECTED_BAYS
    });
    expect(deer.injured).toBe(true);
    expect(deer.rescueDispatched).toBe(true);
    expect(deer.impactVel).toBeDefined();
    expect(s.jeep.speed).toBeLessThan(beforeSpd);
    expect(s.pursuit.active).toBe(true);
    expect(s.pursuit.activeServices).toContain("ranger");
    expect(s.pursuit.units.filter((u) => u.kind === "jeep")).toHaveLength(1);

    const deerStartX = deer.position.x;
    for (let t = 11; t < 110; t++) {
      stepResponseSystem(s, createEmptyInput(), 1 / 60, t, {
        inScene: false,
        inInterior: false,
        colliders: NOORABAD_BUILDINGS,
        bays: NOORABAD_PROTECTED_BAYS
      });
    }
    expect(deer.position.x).toBeGreaterThan(deerStartX + 1.0);
    expect(deer.position.y).toBe(0);

    // Passing Old Studio triggers fictional rival chase while keeping 2-vehicle cap
    const st2 = makeState("rain");
    st2.jeep.position = { x: 138, y: 0, z: 24 };
    st2.jeep.yaw = Math.PI / 2;
    st2.jeep.speed = 8;
    stepResponseSystem(st2, createEmptyInput(), 1 / 60, 1, {
      inScene: false,
      inInterior: false,
      colliders: NOORABAD_BUILDINGS,
      bays: NOORABAD_PROTECTED_BAYS
    });
    expect(st2.facts.has("studio_rival_triggered")).toBe(true);
    expect(st2.pursuit.active).toBe(true);
    expect(st2.pursuit.units.filter((u) => u.kind === "jeep")).toHaveLength(1);
  });
});
