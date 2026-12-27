import { describe, expect, it } from "vitest";
import {
  advancePursuitClock,
  canObserverSeePlayer,
  getPoliceStatsForStars,
  registerConfirmedIncident,
  startPursuit
} from "../src/systems/response";
import {
  NOORABAD_BUILDINGS,
  createStreet,
} from "../src/systems/world";

const makeState = () => createStreet({ weather: "clear" });

describe("Phase 3 · Consequences and pursuit", () => {
  it("deduplicates same victim, caps stars at 5, and dispatches both police and ranger even at cap", () => {
    const s = makeState();
    for (let i = 0; i < 6; i++) {
      registerConfirmedIncident(s, `adult.${i}`, "adult", i + 1, { x: 0, y: 0, z: 0 });
    }
    expect(s.pursuit.stars).toBe(5);
    expect(s.pursuit.activeServices).toEqual(["police"]);

    // Repeat contact on same victim changes nothing
    registerConfirmedIncident(s, "adult.1", "adult", 10, { x: 0, y: 0, z: 0 });
    expect(s.pursuit.victimIds.length).toBe(6);

    // Hitting a deer at 5-star cap MUST STILL dispatch ranger service without extending deadline
    const prevDeadline = s.pursuit.deadlineSec;
    registerConfirmedIncident(s, "wildlife.deer_1", "deer", 12, { x: 135, y: 0, z: -83 });
    expect(s.pursuit.stars).toBe(5);
    expect(s.pursuit.activeServices).toContain("police");
    expect(s.pursuit.activeServices).toContain("ranger");
    expect(s.pursuit.deadlineSec).toBe(prevDeadline);

    // Rescue crew is NEVER an observer (and non-vehicle on-foot responder!)
    const rescueUnits = s.pursuit.units.filter((u) => u.kind === "rescue");
    expect(rescueUnits.length).toBeGreaterThan(0);
    expect(rescueUnits.every((u) => !u.isObserver && u.speed === 0)).toBe(true);

    // Police cars scale with stars: three at the 5-star cap, even with overlapping police + ranger services
    const vehicleUnits = s.pursuit.units.filter((u) => u.kind === "jeep" || u.kind === "patrol" || u.kind === "checkpoint");
    expect(vehicleUnits.length).toBe(3);
    expect(vehicleUnits.map((u) => u.id)).toEqual(["police.jeep_1", "police.jeep_2", "police.jeep_3"]);

    // Star escalation increases speed and sight range without spawning extra vehicles
    const star1 = getPoliceStatsForStars(1);
    const star5 = getPoliceStatsForStars(5);
    expect(star5.maxSpeed).toBeGreaterThan(star1.maxSpeed);
    expect(star5.sightRange).toBeGreaterThan(star1.sightRange);
    expect(star5.sightHalfAngleRad).toBeGreaterThan(star1.sightHalfAngleRad);
  });

  it("a chase starts with zero victims and strictly one pursuing police jeep", () => {
    const s = makeState();
    startPursuit(s, 5, { x: 4, y: 0, z: 26 });
    expect(s.pursuit.active).toBe(true);
    expect(s.pursuit.victimIds).toEqual([]);
    expect(s.pursuit.activeServices).toEqual(["police"]);
    expect(s.pursuit.units).toHaveLength(1);
    expect(s.pursuit.units[0].id).toBe("police.jeep_1");
  });

  it("checks exact 14.9 s unseen (still active) vs 15.0 s unseen (escaped) and detection reset example", () => {
    const s = makeState();
    registerConfirmedIncident(s, "ped.naaz_porter", "adult", 1, { x: -4, y: 0, z: 18 });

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
    registerConfirmedIncident(s, "ped.naaz_porter", "adult", 1, { x: -4, y: 0, z: 18 });
    expect(advancePursuitClock(s, 165, 9900, { x: 0, y: 0, z: 12 }, [], true)).toBe("active");
    expect(advancePursuitClock(s, 15, 10800, { x: 0, y: 0, z: 12 }, [], false)).toBe("timeout");
    expect(s.pursuit.lastResult).toBe("timeout");
  });

  it("respects solid building occlusion for observer line-of-sight", () => {
    const s = makeState();
    registerConfirmedIncident(s, "ped.naaz_porter", "adult", 1, { x: -4, y: 0, z: 18 });
    const unit = s.pursuit.units.find((u) => u.isObserver)!;
    // Place unit directly behind the solid Pharmacy building facing the road
    unit.position = { x: 20, y: 0, z: 50 };
    unit.yaw = Math.PI;
    expect(canObserverSeePlayer(unit, { x: 20, y: 0, z: 26 }, NOORABAD_BUILDINGS)).toBe(false);
  });
});
