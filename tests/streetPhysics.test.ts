import { afterEach, describe, expect, it } from "vitest";
import type { GameEvent, InputState } from "../src/contracts";
import {
  createDefaultItemOwners,
  createEmptyInput,
  createInitialPursuitState,
  hasSolidLineOfSight,
  type SimCoreState
} from "../src/simulation";
import { stepActorsSystem } from "../src/systems/actors";
import { startQuickPursuit, stepResponseSystem } from "../src/systems/response";
import { RapierJeepAdapter, stepJeepPhysics, stepTrafficSystem } from "../src/systems/vehicles";
import { boxGap } from "../src/systems/vehicles/obb";
import { lanePath, vehicleBox } from "../src/systems/vehicles/trafficSystem";
import {
  FOOTPATH_WALKER_SPECS,
  NOORABAD_BUILDINGS,
  NOORABAD_PROTECTED_BAYS,
  NOORABAD_ROADS,
  NOORABAD_SPEED_HUMPS,
  createDefaultJeep,
  createInitialActors,
  createInitialTraffic,
  createStreetProps,
  nearestOnLane
} from "../src/systems/world";

const DT = 1 / 60;

function makeState(options: { traffic?: boolean; weather?: SimCoreState["weather"] } = {}): SimCoreState {
  const jeep = createDefaultJeep();
  jeep.handbrake = 0;
  return {
    playerLead: "kabir",
    playerOnFoot: false,
    playerTransform: { position: { ...jeep.position }, yaw: jeep.yaw },
    playerVelocity: { x: 0, y: 0, z: 0 },
    playerCarrying: null,
    firearmEquipped: false,
    weather: options.weather ?? "clear",
    timeLabel: "11:30 PM",
    routeChoice: "none",
    activeCellId: "naaz",
    loadedCells: ["naaz"],
    jeep,
    actors: createInitialActors(),
    traffic: options.traffic ? createInitialTraffic() : [],
    wildlife: [],
    pursuit: createInitialPursuitState(),
    itemOwners: createDefaultItemOwners(),
    facts: new Set(["studio_rival_triggered"]),
    events: [],
    worldSeed: 1994,
    naazLettersLit: 4,
    projectorMaskWidth: 0.65,
    privateAudioUnlocked: false,
    cinemaScreenState: "blank"
  };
}

function place(s: SimCoreState, x: number, z: number, yaw: number, speed = 0) {
  s.jeep.position = { x, y: 0, z };
  s.jeep.yaw = yaw;
  s.jeep.speed = speed;
  s.playerTransform = { position: { x, y: 0, z }, yaw };
}

const adapters: RapierJeepAdapter[] = [];
afterEach(() => {
  while (adapters.length) adapters.pop()?.dispose();
});

/** A street with no buildings, for open-road handling measurements. */
async function rig(s: SimCoreState, city = true): Promise<RapierJeepAdapter> {
  const a = new RapierJeepAdapter();
  adapters.push(a);
  const ok = await a.init(s, city ? NOORABAD_BUILDINGS : [], city ? NOORABAD_PROTECTED_BAYS : [], city ? NOORABAD_SPEED_HUMPS : []);
  expect(ok).toBe(true);
  return a;
}

/** One tick in the same order GameApp uses. */
function tick(s: SimCoreState, a: RapierJeepAdapter, input: InputState, n: number, city = true) {
  const colliders = city ? NOORABAD_BUILDINGS : [];
  const bays = city ? NOORABAD_PROTECTED_BAYS : [];
  a.step(s, { dt: DT, input, colliders, bays, speedHumps: city ? NOORABAD_SPEED_HUMPS : [] });
  stepActorsSystem(s, input, DT, colliders, bays);
  stepTrafficSystem(s, DT);
  stepResponseSystem(s, input, DT, n, { inScene: false, inInterior: false, colliders, bays });
}

const gas = (extra: Partial<InputState> = {}): InputState => ({ ...createEmptyInput(), throttle: 1, ...extra });
const of = <T extends GameEvent["type"]>(events: GameEvent[], type: T) =>
  events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);

/** Runs a straight flat-out sprint on an endless open road and returns the best speed. */
async function topSpeed(weather: SimCoreState["weather"], input: InputState, seconds: number) {
  const s = makeState({ weather });
  place(s, -38, -100, Math.PI / 2);
  const a = await rig(s, false);
  s.props = [];
  let best = 0;
  let t60 = 0;
  for (let n = 0; n < seconds * 60; n++) {
    if (input.nitro) s.jeep.nitro = 1;
    // Loop the straight so the sprint never meets the world wall.
    if (s.jeep.position.x > 150) place(s, -38, -100, Math.PI / 2, s.jeep.speed);
    a.step(s, { dt: DT, input, colliders: [], bays: [], speedHumps: [] });
    best = Math.max(best, s.jeep.speed);
    if (!t60 && s.jeep.speed >= 16.7) t60 = n / 60;
  }
  return { best, t60, rpm: s.jeep.engineRpm, state: s };
}

describe("Jeep handling", () => {
  it("reaches about 95 km/h dry, less in rain, and about 120 on nitro", async () => {
    const dry = await topSpeed("clear", gas(), 14);
    const wet = await topSpeed("rain", gas(), 14);
    const nitro = await topSpeed("clear", gas({ nitro: 1 }), 14);
    console.log(`top km/h dry ${(dry.best * 3.6).toFixed(1)} wet ${(wet.best * 3.6).toFixed(1)} nitro ${(nitro.best * 3.6).toFixed(1)}; 0-60 km/h ${dry.t60.toFixed(2)} s`);
    expect(dry.best * 3.6).toBeGreaterThan(91);
    expect(dry.best * 3.6).toBeLessThan(99);
    expect(wet.best).toBeLessThan(dry.best - 1);
    expect(wet.best * 3.6).toBeGreaterThan(82);
    expect(nitro.best * 3.6).toBeGreaterThan(114);
    expect(nitro.best * 3.6).toBeLessThan(124);
    expect(dry.t60).toBeGreaterThan(1.5);
    expect(dry.t60).toBeLessThan(4);
    expect(dry.rpm).toBeGreaterThan(3000);
  });

  it("drains the nitro tank in about three seconds and refills it by driving", async () => {
    const s = makeState();
    place(s, -38, -100, Math.PI / 2, 10);
    const a = await rig(s, false);
    let burn = 0;
    while (burn < 600) {
      a.step(s, { dt: DT, input: gas({ nitro: 1 }), colliders: [], bays: [], speedHumps: [] });
      burn++;
      if ((s.jeep.nitro ?? 1) <= 0) break;
    }
    expect(burn / 60).toBeGreaterThan(2.7);
    expect(burn / 60).toBeLessThan(3.3);
    for (let n = 0; n < 180; n++) a.step(s, { dt: DT, input: gas(), colliders: [], bays: [], speedHumps: [] });
    expect(s.jeep.nitro).toBeGreaterThan(0.08);
  });

  it("brakes from 80 km/h over a longer distance in the wet", async () => {
    const stop = async (weather: SimCoreState["weather"]) => {
      const s = makeState({ weather });
      place(s, -30, -100, Math.PI / 2, 22.2);
      const a = await rig(s, false);
      const brake = { ...createEmptyInput(), brake: 1 };
      let dive = 0;
      for (let n = 0; n < 600 && s.jeep.speed > 0.3; n++) {
        a.step(s, { dt: DT, input: brake, colliders: [], bays: [], speedHumps: [] });
        dive = Math.max(dive, s.jeep.pitch);
      }
      return { meters: s.jeep.position.x + 30, dive, lateral: Math.abs(s.jeep.position.z + 100) };
    };
    const dry = await stop("clear");
    const wet = await stop("rain");
    console.log(`80 km/h stop: dry ${dry.meters.toFixed(1)} m, wet ${wet.meters.toFixed(1)} m, nose dive ${(dry.dive * 57.3).toFixed(1)} deg`);
    expect(dry.meters).toBeGreaterThan(18);
    expect(dry.meters).toBeLessThan(36);
    expect(wet.meters).toBeGreaterThan(dry.meters * 1.2);
    expect(dry.dive).toBeGreaterThan(0.012); // weight transfers to the front
    expect(dry.lateral).toBeLessThan(0.5);
  });

  it("stays stable with full lock at speed and leans out of the corner", async () => {
    const s = makeState();
    place(s, 40, -30, 0, 25);
    const a = await rig(s, false);
    s.props = [];
    let roll = 0;
    let yawRate = 0;
    for (let n = 0; n < 150; n++) {
      a.step(s, { dt: DT, input: gas({ steer: 1 }), colliders: [], bays: [], speedHumps: [] });
      roll = Math.max(roll, Math.abs(s.jeep.roll));
      yawRate = Math.max(yawRate, Math.abs(s.jeep.angularVel));
    }
    expect(s.jeep.speed).toBeGreaterThan(17);
    expect(yawRate).toBeLessThan(0.8);
    expect(roll).toBeGreaterThan(0.015);
    expect(roll).toBeLessThan(0.16);
  });

  it("drifts on the handbrake and recovers when it is released", async () => {
    const s = makeState();
    place(s, -30, -60, Math.PI / 2, 19);
    const a = await rig(s, false);
    let maxSlip = 0;
    let driftTicks = 0;
    for (let n = 0; n < 55; n++) {
      a.step(s, { dt: DT, input: gas({ steer: 1, handbrake: 1 }), colliders: [], bays: [], speedHumps: [] });
      maxSlip = Math.max(maxSlip, s.jeep.slip ?? 0);
      if (s.jeep.drifting) driftTicks++;
    }
    expect(driftTicks).toBeGreaterThan(25);
    expect(maxSlip).toBeGreaterThan(3.5);
    for (let n = 0; n < 100; n++) a.step(s, { dt: DT, input: gas(), colliders: [], bays: [], speedHumps: [] });
    expect(s.jeep.drifting).toBe(false);
    expect(s.jeep.slip).toBeLessThan(1);
    expect(Math.abs(s.jeep.angularVel)).toBeLessThan(0.2);
    expect(s.jeep.speed).toBeGreaterThan(8); // still driving forward, not spun out
    const drift = of(s.events, "DriftEnded");
    expect(drift).toHaveLength(1);
    expect(drift[0].seconds).toBeGreaterThan(0.5);
    expect(drift[0].meters).toBeGreaterThan(5);
  });

  it("puts itself upright again after two seconds on its roof", async () => {
    const s = makeState();
    place(s, 20, -100, 0);
    const a = await rig(s, false);
    const body = a["street"]!.jeep.body;
    body.setRotation({ x: 0, y: 0, z: 1, w: 0 }, true);
    body.setTranslation({ x: 20, y: 1.2, z: -100 }, true);
    for (let n = 0; n < 260; n++) a.step(s, { dt: DT, input: createEmptyInput(), colliders: [], bays: [], speedHumps: [] });
    expect(a["street"]!.jeep.telemetry.upY).toBeGreaterThan(0.97);
    expect(s.jeep.wheelContact).toEqual([true, true, true, true]);
  });

  it("keeps the fallback model at the same top speed", () => {
    const s = makeState();
    place(s, 0, -115, 0);
    for (let n = 0; n < 900; n++) {
      s.jeep.position.z = -100;
      stepJeepPhysics(s, { dt: DT, input: gas(), colliders: [], bays: [], speedHumps: [] });
    }
    expect(s.jeep.speed * 3.6).toBeGreaterThan(91);
    expect(s.jeep.speed * 3.6).toBeLessThan(99);
  });
});

describe("Street props and impacts", () => {
  it("places 40-70 props off the carriageway, clear of walkers, buildings and bays", () => {
    const props = createStreetProps();
    expect(props.length).toBeGreaterThanOrEqual(40);
    expect(props.length).toBeLessThanOrEqual(70);
    for (const p of props) {
      const { x, z } = p.position;
      const hx = p.size.x / 2;
      const hz = p.size.z / 2;
      for (const r of NOORABAD_ROADS) {
        const alongX = Math.abs(r.a.z - r.b.z) < 0.01;
        const lo = alongX ? Math.min(r.a.x, r.b.x) : Math.min(r.a.z, r.b.z);
        const hi = alongX ? Math.max(r.a.x, r.b.x) : Math.max(r.a.z, r.b.z);
        const along = alongX ? x : z;
        const across = Math.abs(alongX ? z - r.a.z : x - r.a.x) - (alongX ? hz : hx);
        if (along > lo && along < hi) expect(across, `${p.id} on ${r.id}`).toBeGreaterThanOrEqual(r.width / 2 - 0.01);
      }
      for (const c of [...NOORABAD_BUILDINGS, ...NOORABAD_PROTECTED_BAYS]) {
        const b = c.bounds;
        const margin = "childIds" in c ? 1.5 : 0;
        const overlap = x + hx > b.minX - margin && x - hx < b.maxX + margin && z + hz > b.minZ - margin && z - hz < b.maxZ + margin;
        expect(overlap, `${p.id} inside ${c.id}`).toBe(false);
      }
      for (const w of FOOTPATH_WALKER_SPECS) {
        const along = w.axis === "x" ? x : z;
        const across = Math.abs(w.axis === "x" ? z - w.fixedCoord : x - w.fixedCoord);
        if (along > w.min - 0.5 && along < w.max + 0.5) expect(across, `${p.id} on ${w.id}`).toBeGreaterThan(0.45);
      }
    }
  });

  it("leaves props asleep until struck, then knocks them over and reports the impulse", async () => {
    const s = makeState();
    place(s, 92, 31.6, Math.PI / 2, 16);
    const a = await rig(s);
    for (let n = 0; n < 5; n++) a.step(s, { dt: DT, input: createEmptyInput(), colliders: NOORABAD_BUILDINGS, bays: NOORABAD_PROTECTED_BAYS, speedHumps: NOORABAD_SPEED_HUMPS });
    expect(s.props!.every((p) => !p.knocked)).toBe(true);
    const before = s.props!.map((p) => ({ ...p.position }));
    for (let n = 0; n < 90; n++) a.step(s, { dt: DT, input: gas(), colliders: NOORABAD_BUILDINGS, bays: NOORABAD_PROTECTED_BAYS, speedHumps: NOORABAD_SPEED_HUMPS });
    const knocked = s.props!.filter((p) => p.knocked);
    expect(knocked.length).toBeGreaterThanOrEqual(2);
    const hits = of(s.events, "VehicleImpact").filter((e) => e.with === "prop");
    expect(hits.length).toBeGreaterThanOrEqual(2);
    expect(hits.every((h) => h.strength > 0 && h.strength <= 1)).toBe(true);
    expect(new Set(hits.map((h) => h.targetId)).size).toBe(hits.length); // rate limited
    // Far away props never moved.
    s.props!.forEach((p, i) => {
      if (p.position.x < 60) {
        expect(Math.hypot(p.position.x - before[i].x, p.position.y - before[i].y, p.position.z - before[i].z)).toBeLessThan(0.01);
      }
    });
    expect(s.jeep.damage).toBe(0);
  });

  it("scales building impacts with speed and ignores a gentle scrape", async () => {
    const crash = async (speed: number) => {
      const s = makeState();
      place(s, 45, 10, -Math.PI / 2, speed); // into the depot lane block's side wall
      s.jeep.position.x = 57;
      const a = await rig(s);
      for (let n = 0; n < 240; n++) a.step(s, { dt: DT, input: createEmptyInput(), colliders: NOORABAD_BUILDINGS, bays: NOORABAD_PROTECTED_BAYS, speedHumps: NOORABAD_SPEED_HUMPS });
      expect(s.jeep.position.x).toBeGreaterThan(51); // solid
      return { hits: of(s.events, "VehicleImpact"), damage: s.jeep.damage ?? 0 };
    };
    const hard = await crash(20);
    expect(hard.hits.length).toBeGreaterThanOrEqual(1);
    expect(hard.hits[0].with).toBe("building");
    expect(hard.hits[0].strength).toBeGreaterThan(0.4);
    expect(hard.damage).toBeGreaterThan(0.05);
    const gentle = await crash(1.2);
    expect(gentle.hits).toHaveLength(0);
  });

  it("reports one near miss per pass and none for a collision", async () => {
    const pass = async (offset: number) => {
      const s = makeState({ traffic: true });
      const taxi = s.traffic.find((t) => t.kind === "taxi")!;
      taxi.maxSpeed = 0;
      s.traffic = [taxi];
      s.actors = [];
      const at = { x: taxi.position.x, z: taxi.position.z, yaw: taxi.yaw };
      const f = { x: Math.sin(at.yaw), z: Math.cos(at.yaw) };
      place(s, at.x - f.x * 16 + f.z * offset, at.z - f.z * 16 - f.x * offset, at.yaw, 16);
      const a = await rig(s, false);
      s.props = [];
      s.jeep.nitro = 0.2;
      for (let n = 0; n < 130; n++) a.step(s, { dt: DT, input: gas(), colliders: [], bays: [], speedHumps: [] });
      return s;
    };
    // Jeep half width 0.9 + taxi 0.825: 2.4 m between centres leaves about 0.7 m.
    const close = await pass(2.4);
    const misses = of(close.events, "NearMiss");
    expect(misses).toHaveLength(1);
    expect(misses[0].gapM).toBeGreaterThan(0.2);
    expect(misses[0].gapM).toBeLessThan(1.2);
    expect(close.jeep.nitro).toBeGreaterThan(0.3);
    const crash = await pass(0.8);
    expect(of(crash.events, "NearMiss")).toHaveLength(0);
    expect(of(crash.events, "VehicleImpact").some((e) => e.with === "traffic")).toBe(true);
    expect(crash.traffic[0].hit).toBe(true);
  });
});

describe("Living traffic", () => {
  it("spawns 10-14 mixed vehicles on their lanes without overlapping anything", () => {
    const s = makeState({ traffic: true });
    expect(s.traffic.length).toBeGreaterThanOrEqual(10);
    expect(s.traffic.length).toBeLessThanOrEqual(14);
    for (const kind of ["rickshaw", "taxi", "sedan", "scooter", "bus", "milk_van", "truck"]) {
      expect(s.traffic.some((t) => t.kind === kind), kind).toBe(true);
    }
    for (const t of s.traffic) {
      expect(nearestOnLane(lanePath(t.laneId)!, t.position.x, t.position.z).offset).toBeLessThan(0.1);
      expect(Math.hypot(t.position.x, t.position.z - 12)).toBeGreaterThan(10);
      for (const o of s.traffic) if (o !== t) expect(boxGap(vehicleBox(t), vehicleBox(o)), `${t.id}/${o.id}`).toBeGreaterThan(1);
    }
  });

  it("holds its lanes for 60 simulated seconds without any vehicle interpenetrating", async () => {
    const s = makeState({ traffic: true });
    place(s, -38, 55, 0);
    s.playerOnFoot = true;
    s.playerTransform.position = { x: -38, y: 0, z: 55 };
    const a = await rig(s);
    const moved = new Map(s.traffic.map((t) => [t.id, 0]));
    let worstOffset = 0;
    let overlaps = 0;
    let hits = 0;
    for (let n = 0; n < 3600; n++) {
      const before = s.traffic.map((t) => ({ ...t.position }));
      tick(s, a, createEmptyInput(), n);
      s.traffic.forEach((t, i) => {
        const step = Math.hypot(t.position.x - before[i].x, t.position.z - before[i].z);
        if (step < 1) moved.set(t.id, moved.get(t.id)! + step);
        if (t.hit) hits++;
        worstOffset = Math.max(worstOffset, nearestOnLane(lanePath(t.laneId)!, t.position.x, t.position.z).offset);
        for (let j = i + 1; j < s.traffic.length; j++) {
          if (boxGap(vehicleBox(t), vehicleBox(s.traffic[j])) <= 0) overlaps++;
        }
      });
    }
    const distances = [...moved.values()];
    console.log(`traffic 60 s: worst lane offset ${worstOffset.toFixed(2)} m, overlap ticks ${overlaps}, hit ticks ${hits}, metres ${distances.map((d) => Math.round(d)).join(",")}`);
    expect(overlaps).toBe(0);
    expect(hits).toBe(0);
    expect(worstOffset).toBeLessThan(1.2);
    expect(Math.min(...distances)).toBeGreaterThan(60);
  }, 30_000);

  it("brakes and waits for a jeep stopped in its lane, then moves on", async () => {
    const s = makeState({ traffic: true });
    const car = s.traffic.find((t) => t.laneId === "lane.forest_loop" && t.kind === "sedan")!;
    s.traffic = [car];
    car.progress = 40 / lanePath(car.laneId)!.length;
    car.position = { x: 41.9, y: 0, z: -58 };
    car.yaw = Math.PI / 2;
    place(s, 66, -58, Math.PI / 2);
    s.actors = [];
    const a = await rig(s, false);
    for (let n = 0; n < 420; n++) tick(s, a, createEmptyInput(), n, false);
    expect(car.waiting).toBe(true);
    expect(car.speed).toBeLessThan(0.2);
    expect(boxGap(vehicleBox(car), { x: 66, z: -58, yaw: Math.PI / 2, halfW: 0.9, halfL: 1.9 })).toBeGreaterThan(0.5);
    place(s, 66, -100, Math.PI / 2);
    for (let n = 0; n < 180; n++) tick(s, a, createEmptyInput(), n, false);
    expect(car.speed).toBeGreaterThan(4);
  });
});

describe("Police pursuit", () => {
  it("drives round the block to reach the player and never through a wall", async () => {
    const s = makeState();
    // Player stopped on the bazaar road; police start on the pharmacy road behind the cinema corner block.
    place(s, 30, -56, -Math.PI / 2);
    const a = await rig(s);
    startQuickPursuit(s, 0, { x: 30, y: 0, z: 26 });
    const unit = s.pursuit.units[0];
    unit.yaw = -Math.PI / 2;
    expect(hasSolidLineOfSight({ ...unit.position, y: 1 }, { x: 30, y: 1, z: -56 }, NOORABAD_BUILDINGS)).toBe(false);
    s.pursuit.deadlineSec = 999;
    s.pursuit.escapeThresholdSec = 999;
    s.pursuit.arrestHoldSec = 999;
    let reached = -1;
    for (let n = 0; n < 1500; n++) {
      tick(s, a, createEmptyInput(), n);
      expect(NOORABAD_BUILDINGS.some((b) =>
        unit.position.x > b.bounds.minX && unit.position.x < b.bounds.maxX &&
        unit.position.z > b.bounds.minZ && unit.position.z < b.bounds.maxZ)).toBe(false);
      if (Math.hypot(unit.position.x - 30, unit.position.z + 56) < 8) {
        reached = n / 60;
        break;
      }
    }
    console.log(`police round the block in ${reached.toFixed(1)} s`);
    expect(reached).toBeGreaterThan(0);
    expect(reached).toBeLessThan(20);
    expect(unit.wrecked).toBeFalsy();
  });

  it("gives a stationary beginner at least eight seconds, then arrests", async () => {
    const s = makeState();
    place(s, 34, 26, Math.PI / 2);
    const a = await rig(s);
    startQuickPursuit(s, 0, { x: 16, y: 0, z: 25.2 });
    let progressAt = -1;
    let caughtAt = -1;
    let ramImpulse = 0;
    for (let n = 0; n < 1200 && caughtAt < 0; n++) {
      tick(s, a, createEmptyInput(), n);
      if (progressAt < 0 && s.pursuit.units.some((u) => u.arrestProgress > 0)) progressAt = n / 60;
      if (of(s.events, "PursuitEnded").length) caughtAt = n / 60;
      for (const e of of(s.events, "VehicleImpact")) ramImpulse = Math.max(ramImpulse, e.strength);
    }
    console.log(`stationary player: arrest progress from ${progressAt.toFixed(1)} s, caught at ${caughtAt.toFixed(1)} s`);
    expect(progressAt).toBeGreaterThanOrEqual(5.9);
    expect(caughtAt).toBeGreaterThanOrEqual(8);
    expect(caughtAt).toBeLessThan(16);
    expect(ramImpulse).toBeLessThan(0.2);
  });

  it("scales the number of cars with the stars", async () => {
    const s = makeState();
    place(s, 60, -56, -Math.PI / 2);
    const a = await rig(s);
    startQuickPursuit(s, 0, { x: 90, y: 0, z: -56 });
    const count = () => s.pursuit.units.filter((u) => u.kind === "jeep" && !u.wrecked).length;
    const counts: number[] = [];
    for (const stars of [1, 2, 3, 4, 5]) {
      s.pursuit.stars = stars;
      tick(s, a, createEmptyInput(), stars);
      counts.push(count());
    }
    expect(counts).toEqual([1, 1, 2, 3, 3]);
  });

  it("is wrecked by repeated hard rams and is later cleared away", async () => {
    const s = makeState();
    place(s, -20, -100, Math.PI / 2);
    const a = await rig(s, false);
    s.props = [];
    startQuickPursuit(s, 0, { x: 10, y: 0, z: -100 });
    const unit = s.pursuit.units[0];
    s.pursuit.escapeThresholdSec = 999;
    let rams = 0;
    for (; rams < 8 && !unit.wrecked; rams++) {
      place(s, unit.position.x - 14, unit.position.z, Math.PI / 2, 24);
      for (let n = 0; n < 60; n++) tick(s, a, gas(), n, false);
    }
    console.log(`police wrecked after ${rams} rams`);
    expect(unit.wrecked).toBe(true);
    expect(rams).toBeGreaterThanOrEqual(2);
    expect(of(s.events, "PoliceWrecked").map((e) => e.unitId)).toEqual([unit.id]);
    expect(of(s.events, "VehicleImpact").some((e) => e.with === "police" && e.strength > 0.3)).toBe(true);
    place(s, -38, 40, 0);
    for (let n = 0; n < 700; n++) tick(s, a, createEmptyInput(), n, false);
    expect(s.pursuit.units.filter((u) => u.kind === "jeep")).toHaveLength(0);
  });
});

describe("People and protected bays", () => {
  it("lets adult pedestrians jump clear of the jeep", async () => {
    const s = makeState();
    const walker = s.actors.find((a) => a.id === "walker.bazaar_1")!;
    s.actors = [walker];
    walker.position = { x: 60, y: 0.14, z: -61.8 };
    place(s, 30, -61.8, Math.PI / 2, 14);
    const a = await rig(s, false);
    s.props = [];
    for (let n = 0; n < 200; n++) tick(s, a, gas(), n, false);
    expect(s.jeep.position.x).toBeGreaterThan(70);
    expect(walker.injured).toBe(false);
    for (let n = 0; n < 240; n++) tick(s, a, { ...createEmptyInput(), brake: s.jeep.speed > 1 ? 1 : 0 }, n, false);
    expect(Math.abs(walker.position.z + 61.8)).toBeLessThan(0.2); // back on the footpath
  });

  it("cannot put traffic, police, props or the jeep into a children's bay", async () => {
    const s = makeState({ traffic: true });
    place(s, 16, 24, 0, 24);
    const a = await rig(s);
    startQuickPursuit(s, 0, { x: 4, y: 0, z: 24 });
    for (let n = 0; n < 300; n++) tick(s, a, gas(), n);
    const bodies = [s.jeep.position, ...s.pursuit.units.map((u) => u.position), ...s.traffic.map((t) => t.position), ...s.props!.map((p) => p.position)];
    for (const bay of NOORABAD_PROTECTED_BAYS) {
      for (const p of bodies) {
        expect(p.x > bay.bounds.minX && p.x < bay.bounds.maxX && p.z > bay.bounds.minZ && p.z < bay.bounds.maxZ).toBe(false);
      }
    }
    expect(s.actors.filter((c) => c.protected).every((c) => !c.injured)).toBe(true);
  });
});

describe("Lifecycle and budget", () => {
  it("does not accumulate bodies across 20 restarts and frees them on dispose", async () => {
    const first = makeState({ traffic: true });
    const a = await rig(first);
    const counts: string[] = [];
    let previous = first;
    for (let run = 0; run < 20; run++) {
      const s = makeState({ traffic: true });
      place(s, 34, 26, Math.PI / 2, 6);
      a.syncFromSim(s);
      startQuickPursuit(s, 0, { x: 16, y: 0, z: 25.2 });
      for (let n = 0; n < 5; n++) tick(s, a, gas(), n);
      counts.push(JSON.stringify(a.debugStats()));
      previous = s;
    }
    expect(new Set(counts).size).toBe(1);
    a.dispose();
    expect(a.debugStats()).toEqual({ bodies: 0, colliders: 0 });
    // Vehicles from a disposed world go back to being moved by the AI itself.
    const car = previous.traffic[0];
    const x = car.position.x;
    const z = car.position.z;
    for (let n = 0; n < 240; n++) stepTrafficSystem(previous, DT);
    expect(Math.hypot(car.position.x - x, car.position.z - z)).toBeGreaterThan(1);
  });

  it("averages under 2.5 ms per physics step with the whole street awake", async () => {
    const s = makeState({ traffic: true });
    place(s, 34, 26, Math.PI / 2, 6);
    const a = await rig(s);
    startQuickPursuit(s, 0, { x: 16, y: 0, z: 25.2 });
    s.pursuit.stars = 5;
    s.pursuit.deadlineSec = 999;
    s.pursuit.arrestHoldSec = 999;
    s.pursuit.escapeThresholdSec = 999;
    let total = 0;
    let all = 0;
    const steps = 1200;
    for (let n = 0; n < steps; n++) {
      const input = gas({ steer: Math.sin(n / 70) * 0.6 });
      const t0 = performance.now();
      a.step(s, { dt: DT, input, colliders: NOORABAD_BUILDINGS, bays: NOORABAD_PROTECTED_BAYS, speedHumps: NOORABAD_SPEED_HUMPS });
      const t1 = performance.now();
      stepActorsSystem(s, input, DT, NOORABAD_BUILDINGS, NOORABAD_PROTECTED_BAYS);
      stepTrafficSystem(s, DT);
      stepResponseSystem(s, input, DT, n, { inScene: false, inInterior: false, colliders: NOORABAD_BUILDINGS, bays: NOORABAD_PROTECTED_BAYS });
      total += t1 - t0;
      all += performance.now() - t0;
      s.events.length = 0;
    }
    console.log(`physics step avg ${(total / steps).toFixed(3)} ms; all sim systems ${(all / steps).toFixed(3)} ms; ${JSON.stringify(a.debugStats())}`);
    expect(total / steps).toBeLessThan(2.5);
  });
});
