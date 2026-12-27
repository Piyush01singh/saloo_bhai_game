import { describe, expect, it } from "vitest";
import type { GameEvent } from "../src/contracts";
import { ArcadeRun, MAX_COMBO, type RunFrame } from "../src/arcade/run";
import { ArcadeSession, WAVE_BREAK_SEC, multiplierFor } from "../src/arcade/session";
import { dailyChallenge, dateKey, missionAt, PAINTS } from "../src/arcade/missions";
import { loadPrefs, loadProfile, saveProfile, type KeyValueStore } from "../src/arcade/profile";
import { pickSpawnPoint } from "../src/arcade/spawn";
import { nextHints } from "../src/arcade/hints";

function memory(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

function frame(over: Partial<RunFrame> = {}): RunFrame {
  return { dt: 0.1, speed: 10, x: 0, z: 0, onFoot: false, steerAngle: 0, handbrake: 0, events: [], ...over };
}

const near = (targetId: string): GameEvent => ({ type: "NearMiss", targetId, gapM: 0.4, tick: 1 });
const impact = (w: "building" | "traffic" | "police" | "prop", strength: number): GameEvent =>
  ({ type: "VehicleImpact", with: w, targetId: "x", strength, position: { x: 0, y: 0, z: 0 }, tick: 1 });
const hurt: GameEvent = { type: "Injury", victim: "adult.1", kind: "adult", source: "vehicle", tick: 1 };
const escaped: GameEvent = { type: "PursuitEnded", result: "escaped", tick: 1 };

describe("arcade scoring", () => {
  it("counts distance from the driven path and ignores teleports", () => {
    const run = new ArcadeRun();
    run.step(frame({ x: 0 }));
    run.step(frame({ x: 2 }));
    run.step(frame({ x: 200 }));
    run.step(frame({ x: 201 }));
    expect(run.state.distanceM).toBeCloseTo(3);
    expect(run.state.score).toBe(3);
  });

  it("builds a combo up to x8, pays at the current combo and lets it decay", () => {
    const run = new ArcadeRun();
    for (let i = 0; i < 12; i++) run.step(frame({ events: [near(`car.${i}`)] }));
    expect(run.state.combo).toBe(MAX_COMBO);
    expect(run.state.score).toBe(150 * (1 + 2 + 3 + 4 + 5 + 6 + 7 + 8 + 8 + 8 + 8 + 8));
    expect(run.state.nearMisses).toBe(12);
    for (let i = 0; i < 200; i++) run.step(frame());
    expect(run.state.combo).toBe(1);
  });

  it("does not pay twice for skimming the same car", () => {
    const run = new ArcadeRun();
    run.step(frame({ events: [near("a")] }));
    run.step(frame({ events: [near("a")] }));
    expect(run.state.nearMisses).toBe(1);
  });

  it("breaks the combo on a hard crash but not on a prop or a police ram", () => {
    const run = new ArcadeRun();
    run.step(frame({ events: [near("a"), near("b")] }));
    run.step(frame({ events: [impact("prop", 0.9), impact("police", 0.9), impact("building", 0.1)] }));
    expect(run.state.combo).toBe(3);
    expect(run.state.propsHit).toBe(1);
    run.step(frame({ events: [impact("building", 0.7)] }));
    expect(run.state.combo).toBe(1);
  });

  it("never rewards hitting a person or an animal", () => {
    const run = new ArcadeRun();
    run.step(frame({ events: [near("a"), near("b"), near("c"), near("d")] }));
    const before = run.state.score;
    run.step(frame({ events: [near("adult.1"), impact("traffic", 0.2), hurt] }));
    expect(run.state.score).toBeLessThan(before);
    expect(run.state.combo).toBe(1);
    expect(run.state.nearMisses).toBe(4);
    const broke = new ArcadeRun();
    broke.step(frame({ events: [{ ...hurt, kind: "deer" } as GameEvent] }));
    expect(broke.state.score).toBe(0);
  });

  it("derives a drift from the snapshot when the physics does not report drifts", () => {
    const run = new ArcadeRun();
    let x = 0;
    for (let i = 0; i < 12; i++) run.step(frame({ x: (x += 1), handbrake: 1, steerAngle: 0.3 }));
    for (let i = 0; i < 5; i++) run.step(frame({ x: (x += 1) }));
    expect(run.state.driftSec).toBeCloseTo(1.2);
    expect(run.state.combo).toBe(2);
  });

  it("trusts DriftEnded events once the physics reports drifting", () => {
    const run = new ArcadeRun();
    for (let i = 0; i < 12; i++) run.step(frame({ handbrake: 1, steerAngle: 0.3, drifting: true }));
    for (let i = 0; i < 5; i++) run.step(frame({ drifting: false }));
    expect(run.state.driftSec).toBe(0);
    run.step(frame({ drifting: false, events: [{ type: "DriftEnded", seconds: 2, meters: 20, tick: 1 }] }));
    expect(run.state.driftSec).toBe(2);
    expect(run.state.score).toBe(160);
  });

  it("does nothing to the clock or combo while paused", () => {
    const run = new ArcadeRun();
    run.step(frame({ events: [near("a")] }));
    for (let i = 0; i < 500; i++) run.step(frame({ dt: 0 }));
    expect(run.state.combo).toBe(2);
    expect(run.state.elapsedSec).toBeCloseTo(0.1);
  });

  it("raises the level with time", () => {
    const run = new ArcadeRun();
    for (let i = 0; i < 65; i++) run.step(frame({ dt: 1 }));
    expect(run.state.level).toBe(3);
  });
});

describe("arcade session", () => {
  const today = () => new Date(2026, 11, 28);

  it("pays an escape bonus and sends a harder wave after a short break", () => {
    const session = new ArcadeSession(memory(), today);
    session.startRun();
    const first = session.step(frame({ events: [escaped] }));
    expect(first.spawnWave).toBeUndefined();
    expect(session.run!.state.score).toBe(2000);
    let spawn: number | undefined;
    for (let t = 0; t <= WAVE_BREAK_SEC + 0.2 && spawn === undefined; t += 0.1) spawn = session.step(frame()).spawnWave;
    expect(spawn).toBe(2);
    expect(session.step(frame()).spawnWave).toBeUndefined();
  });

  it("banks a run once: best score, reels, missions and the multiplier", () => {
    const store = memory();
    const session = new ArcadeSession(store, today);
    session.startRun();
    session.step(frame({ events: [escaped] }));
    const result = session.finish("busted")!;
    expect(result.newRecord).toBe(false);
    expect(result.best).toBeGreaterThan(0);
    expect(result.best).toBe(result.score);
    expect(result.reelsEarned).toBeGreaterThan(0);
    expect(result.missions.filter((m) => m.done)).toHaveLength(1);
    expect(result.multiplier).toBe(1.1);
    expect(session.finish("busted")).toBeNull();

    const again = new ArcadeSession(store, today);
    expect(again.profile.bestScore).toBe(result.score);
    expect(again.profile.missionsDone).toBe(1);
    expect(again.profile.missions.map((m) => m.index).sort()).toEqual([0, 1, 3]);
    again.startRun();
    expect(again.run!.multiplier).toBe(1.1);
    again.step(frame({ events: [{ type: "PursuitEnded", result: "escaped", tick: 2 }] }));
    again.step(frame({ events: [{ type: "PursuitEnded", result: "escaped", tick: 3 }] }));
    expect(again.finish("quit")!.newRecord).toBe(true);
  });

  it("carries total mission progress between runs", () => {
    const session = new ArcadeSession(memory(), today);
    for (let n = 0; n < 2; n++) {
      session.startRun();
      for (let i = 0; i <= 100; i++) session.step(frame({ x: i * 5 }));
      session.finish("busted");
    }
    expect(session.missions()[0].progress).toBe(1000);
  });

  it("sells paint only when affordable and remembers it", () => {
    const store = memory();
    const session = new ArcadeSession(store, today);
    expect(session.choosePaint("marigold")).toBe(false);
    session.profile.reels = PAINTS[1].price + 5;
    expect(session.choosePaint("marigold")).toBe(true);
    expect(session.profile.reels).toBe(5);
    expect(loadProfile(store).paint).toBe("marigold");
    expect(session.choosePaint("naaz-red")).toBe(true);
    expect(session.profile.reels).toBe(5);
  });
});

describe("arcade data", () => {
  it("gives every date one stable daily challenge", () => {
    const key = dateKey(new Date(2026, 0, 5));
    expect(key).toBe("2026-01-05");
    expect(dailyChallenge(key)).toEqual(dailyChallenge(key));
    const metrics = new Set(Array.from({ length: 60 }, (_, i) => dailyChallenge(dateKey(new Date(2026, 0, i + 1))).metric));
    expect(metrics.size).toBeGreaterThan(2);
  });

  it("keeps the mission sequence going and combo goals reachable", () => {
    for (let i = 0; i < 200; i++) {
      const m = missionAt(i);
      expect(m.target).toBeGreaterThan(0);
      if (m.metric === "maxCombo") expect(m.target).toBeLessThanOrEqual(MAX_COMBO);
    }
    expect(multiplierFor(0)).toBe(1);
    expect(multiplierFor(999)).toBe(5);
  });

  it("survives broken, hostile or unavailable storage", () => {
    const broken: KeyValueStore = {
      getItem: () => { throw new Error("denied"); },
      setItem: () => { throw new Error("quota"); }
    };
    expect(loadProfile(broken).bestScore).toBe(0);
    expect(() => saveProfile(broken, loadProfile(broken))).not.toThrow();
    const store = memory();
    store.data.set("reelrun.arcade.v1", '{"bestScore":"<img>","reels":-4,"paint":"gold","missions":[1]}');
    store.data.set("reelrun.prefs.v1", "not json");
    const profile = loadProfile(store);
    expect([profile.bestScore, profile.reels, profile.paint, profile.missions.length]).toEqual([0, 0, "naaz-red", 3]);
    expect(loadPrefs(store).subtitles).toBe(true);
    expect(loadProfile(null).reels).toBe(0);
  });

  it("spawns the next police jeep on a road behind the player", () => {
    const roads = [{ a: { x: 0, z: 0 }, b: { x: 100, z: 0 } }];
    const p = pickSpawnPoint(roads, { x: 50, z: 0 }, Math.PI / 2);
    expect(p.z).toBe(0);
    expect(p.x).toBeLessThan(30);
    expect(pickSpawnPoint([], { x: 0, z: 0 }, 0).z).toBeCloseTo(-24);
  });
});

describe("first-run hints", () => {
  const none = { gas: false, steer: false, drift: false, nitro: false };

  it("teaches two controls at a time and drops each once used", () => {
    expect(nextHints(none, { drivingSec: 0, hasNitro: true, autoAccelerate: false })).toEqual(["gas", "steer"]);
    expect(nextHints({ ...none, gas: true, steer: true }, { drivingSec: 9, hasNitro: true, autoAccelerate: false }))
      .toEqual(["drift", "nitro"]);
    expect(nextHints({ gas: true, steer: true, drift: true, nitro: true }, { drivingSec: 9, hasNitro: true, autoAccelerate: false }))
      .toEqual([]);
  });

  it("does not teach gas when it is automatic, or nitro when the jeep has none", () => {
    expect(nextHints(none, { drivingSec: 9, hasNitro: false, autoAccelerate: true })).toEqual(["steer", "drift"]);
  });
});
