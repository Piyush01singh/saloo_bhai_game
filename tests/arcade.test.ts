import { describe, expect, it } from "vitest";
import type { GameEvent } from "../src/contracts";
import { nextHints } from "../src/arcade/hints";
import { loadLearned, loadProfile, loadSettings, saveProfile, saveSettings, type KeyValueStore } from "../src/arcade/profile";
import { ArcadeRun, POINTS, type RunFrame } from "../src/arcade/run";

function memory(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

const frame = (over: Partial<RunFrame> = {}): RunFrame =>
  ({ dt: 0.1, x: 0, z: 0, onFoot: false, stars: 0, gang: false, events: [], ...over });

const coin: GameEvent = { type: "Coin", tick: 1 };
const near = (targetId: string): GameEvent => ({ type: "NearMiss", targetId, gapM: 0.4, tick: 1 });
const hurt = (kind: "adult" | "deer"): GameEvent => ({ type: "Injury", victim: "x", kind, tick: 1 });

describe("scoring", () => {
  it("counts distance from the driven path, ignoring teleports and walking", () => {
    const run = new ArcadeRun();
    for (const x of [0, 2, 200, 201]) run.step(frame({ x }));
    run.step(frame({ x: 204, onFoot: true }));
    expect(run.state.distanceM).toBeCloseTo(3);
    expect(run.state.score).toBe(3);
  });

  it("pays more while being chased, by police stars and by the gang", () => {
    const run = new ArcadeRun();
    run.step(frame({ events: [coin] }));
    expect(run.state.score).toBe(POINTS.coin);
    run.step(frame({ stars: 2, gang: true }));
    expect(run.state.multiplier).toBe(4);
    run.step(frame({ stars: 2, gang: true, events: [coin] }));
    expect(run.state.score).toBe(POINTS.coin * 5);
    expect(run.state.coins).toBe(2);
  });

  it("pays an escape at what the chase was worth, then drops back to calm", () => {
    const run = new ArcadeRun();
    run.step(frame({ stars: 3 }));
    run.step(frame({ events: [{ type: "PursuitEnded", result: "escaped", tick: 2 }] }));
    expect(run.state.score).toBe(POINTS.escapePerStar * 3 * 4);
    expect(run.state.escapes).toBe(1);
    expect(run.state.multiplier).toBe(1);
  });

  it("never pays for hitting someone or for being caught", () => {
    const run = new ArcadeRun();
    run.step(frame({ events: [hurt("adult"), hurt("deer")] }));
    run.step(frame({ stars: 1, events: [{ type: "PursuitEnded", result: "caught", tick: 2 }, { type: "GangEnded", result: "caught", tick: 2 }] }));
    expect(run.state.score).toBe(0);
    expect(run.state.popups.every((p) => p.points === 0)).toBe(true);
  });

  it("pays a near miss once per car and shows at most two messages", () => {
    const run = new ArcadeRun();
    run.step(frame({ events: [near("a")] }));
    run.step(frame({ events: [near("a")] }));
    expect(run.state.score).toBe(POINTS.nearMiss);
    run.step(frame({ events: [near("b"), near("c"), near("d")] }));
    expect(run.state.popups).toHaveLength(2);
    for (let i = 0; i < 25; i++) run.step(frame());
    expect(run.state.popups).toHaveLength(0);
  });

  it("stands still while paused", () => {
    const run = new ArcadeRun();
    for (let i = 0; i < 500; i++) run.step(frame({ dt: 0 }));
    expect(run.state.elapsedSec).toBe(0);
    expect(run.state.score).toBe(0);
  });
});

describe("saved progress", () => {
  it("round-trips the profile and settings", () => {
    const store = memory();
    saveProfile(store, { bestScore: 1200, coins: 34 });
    saveSettings(store, { ...loadSettings(null), volume: 0.2, qualityTier: "high", adaptiveQuality: false });
    expect(loadProfile(store)).toEqual({ bestScore: 1200, coins: 34 });
    expect(loadSettings(store)).toMatchObject({ volume: 0.2, qualityTier: "high", adaptiveQuality: false });
  });

  it("survives broken, hostile or unavailable storage", () => {
    const broken: KeyValueStore = {
      getItem: () => { throw new Error("denied"); },
      setItem: () => { throw new Error("quota"); }
    };
    expect(loadProfile(broken)).toEqual({ bestScore: 0, coins: 0 });
    expect(() => saveProfile(broken, loadProfile(broken))).not.toThrow();
    const store = memory();
    store.data.set("reelrun.city.v1", '{"bestScore":"<img>","coins":-4}');
    store.data.set("reelrun.settings.v1", '{"volume":9,"qualityTier":"ultra"}');
    store.data.set("reelrun.learned.v1", "not json");
    expect(loadProfile(store)).toEqual({ bestScore: 0, coins: 0 });
    expect(loadSettings(store)).toMatchObject({ volume: 0.7, qualityTier: "medium" });
    expect(loadLearned(store)).toEqual({ gas: false, steer: false, nitro: false });
  });
});

it("teaches at most two controls at a time and drops each once used", () => {
  const none = { gas: false, steer: false, nitro: false };
  expect(nextHints(none, { drivingSec: 0 })).toEqual(["gas", "steer"]);
  expect(nextHints({ ...none, gas: true, steer: true }, { drivingSec: 2 })).toEqual([]);
  expect(nextHints({ ...none, gas: true, steer: true }, { drivingSec: 9 })).toEqual(["nitro"]);
  expect(nextHints({ gas: true, steer: true, nitro: true }, { drivingSec: 9 })).toEqual([]);
});
