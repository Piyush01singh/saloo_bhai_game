import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GameApp, type AppMeta } from "../src/app/gameApp";
import { AdaptiveQualityManager } from "../src/platform";
import { InputController } from "../src/presentation/input";
import { hasSolidLineOfSight } from "../src/simulation";
import { advancePursuitClock, GANG_COOLDOWN_SEC, GANG_LOST_SEC, registerConfirmedIncident, startPursuit } from "../src/systems/response";
import {
  FOOTPATH_WALKER_SPECS,
  NOORABAD_BUILDINGS,
  NOORABAD_PROTECTED_BAYS,
  NOORABAD_ROADS,
  NOORABAD_TRAFFIC_LANES
} from "../src/systems/world";

vi.mock("../src/presentation/renderer", () => ({
  NoorabadRenderer: class {
    workMs = null;
    mount() {} resize() {} resetOrbit() {} addOrbitDelta() {} render() {} dispose() {} applyQuality() {}
    setPhysicsBackend() {} ensureCastLoaded() {}
  }
}));

let frame: FrameRequestCallback;
let app: GameApp;
let meta: AppMeta;
let time: number;

beforeEach(async () => {
  // Rapier times its steps with window.performance; without it these tests would silently use the fallback physics.
  vi.stubGlobal("window", Object.assign(new EventTarget(), { performance }));
  vi.stubGlobal("document", new EventTarget());
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { frame = fn; return 1; });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  app = new GameApp(new EventTarget() as HTMLElement, { onSnapshot(_snap, m) { meta = m; } });
  app.warmUp();
  app.startLoop();
  time = performance.now();
  await vi.waitFor(() => { tick(); expect(meta.ready).toBe(true); }, { timeout: 5000 });
  expect(app.jeepPhysics.backend).toBe("rapier");
});
afterEach(() => { app.dispose(); vi.unstubAllGlobals(); });

function tick(n = 1) { for (let i = 0; i < n; i++) frame(time += 17); }
const key = (code: string) => ({ code, repeat: false, target: null, preventDefault() {} }) as unknown as KeyboardEvent;
const down = (code: string) => app.input["onKeyDown"](key(code));

function park(x: number, z: number, yaw = Math.PI / 2) {
  Object.assign(app.state.jeep.position, { x, y: 0, z });
  app.state.jeep.yaw = yaw;
  app.state.jeep.speed = 0;
  app.jeepPhysics.syncFromSim(app.state);
}

/** Clears the road so a test meets only what it puts there. */
function emptyStreet() {
  app.state.traffic.length = 0;
  app.state.actors = app.state.actors.filter((a) => a.role === "lead");
  app.jeepPhysics.syncFromSim(app.state);
}

/** Runs the player's jeep into someone standing in the road ahead. */
function runOver(kind: "adult" | "deer") {
  const { x, z } = app.state.jeep.position;
  const victim = kind === "deer"
    ? app.state.wildlife.find((w) => w.kind === "deer")!
    : app.state.actors.find((a) => a.id.startsWith("walker."))!;
  victim.position = { x, y: 0, z: z - 1.6 };
  app.state.jeep.speed = 9;
  app.jeepPhysics.syncFromSim(app.state);
  tick(3);
  return victim;
}

describe("a drive", () => {
  it("starts calm: nobody is chasing and nobody turns up while the player behaves", () => {
    app.play();
    expect(app.state.playerOnFoot).toBe(false);
    for (let i = 0; i < 60 * 20; i++) {
      tick();
      expect(app.state.pursuit.active || app.state.gang.active).toBe(false);
    }
    expect(app.state.pursuit.units).toHaveLength(0);
    expect(meta.screen).toBe("playing");
  });

  it.each(["adult", "deer"] as const)("brings one police car when the player runs over a(n) %s", (kind) => {
    app.play();
    tick(2);
    expect(runOver(kind).injured).toBe(true);
    expect(app.state.pursuit.active).toBe(true);
    expect(app.state.pursuit.stars).toBe(1);
    expect(app.state.pursuit.units.filter((u) => u.kind === "jeep")).toHaveLength(1);
    expect(app.run!.state.multiplier).toBe(2);
  });

  it("sends the police to a player who just waits at the scene, and they make the arrest", () => {
    app.play();
    emptyStreet();
    startPursuit(app.state, 0);
    tick(60 * 45);
    expect(app.result?.outcome).toBe("police");
    expect(meta.screen).toBe("result");
    expect(app.clock.isPaused()).toBe(true);
    app.togglePause();
    expect(app.clock.isPaused()).toBe(true);

    app.play();
    tick();
    expect(app.result).toBeNull();
    expect(meta.screen).toBe("playing");
    expect(app.state.pursuit.active).toBe(false);
    expect(app.run!.state.score).toBeLessThan(5);
  });

  it("returns to calm driving after an escape, with the bonus and no result card", () => {
    app.play();
    startPursuit(app.state, 0, { x: -200, y: 0, z: -200 });
    const unit = app.state.pursuit.units[0];
    unit.isObserver = false;
    unit.sightRange = 0;
    app.state.pursuit.unseenSec = app.state.pursuit.escapeThresholdSec - 0.001;
    tick(3);
    expect(app.run!.state.escapes).toBe(1);
    expect(app.state.pursuit.active).toBe(false);
    tick(120);
    expect(app.result).toBeNull();
    expect(app.state.pursuit.active).toBe(false);
  });

  it("collects coins once, on wheels or on foot, and puts them back later", () => {
    app.play();
    emptyStreet();
    const coin = app.state.coins![0];
    park(coin.x, coin.z);
    tick(3);
    const { coins } = app.run!.state;
    expect(coins).toBeGreaterThan(0);
    tick(30);
    expect(app.run!.state.coins).toBe(coins);
    expect(coin.awaySec).toBeGreaterThan(0);
    coin.awaySec = 0.01;
    app.useDoor();
    app.state.playerTransform.position = { x: coin.x, y: 0, z: coin.z };
    tick(3);
    expect(app.run!.state.coins).toBeGreaterThan(coins);
  });

  it("keeps the best score and the coins between drives", () => {
    app.play();
    tick(2);
    app.run!.state.score = 900;
    app.run!.state.coins = 12;
    app.showTitle();
    tick();
    expect(meta.screen).toBe("home");
    expect(app.profile).toEqual({ bestScore: 900, coins: 12 });
    app.play();
    app.showTitle();
    expect(app.profile).toEqual({ bestScore: 900, coins: 12 });
  });

  it("ends when the jeep is wrecked, and dents mend while nothing is hit", () => {
    app.play();
    emptyStreet();
    app.state.jeep.damage = 0.5;
    tick(60 * 10);
    expect(app.state.jeep.damage).toBeLessThan(0.45);
    app.state.jeep.damage = 1;
    tick(1);
    app.state.jeep.damage = 1.02;
    tick(2);
    expect(app.result?.outcome).toBe("wrecked");
  });
});

describe("Moti Seth's gang", () => {
  function pass() {
    app.play();
    emptyStreet();
    park(135, 24);
    app.state.jeep.speed = 8;
    app.jeepPhysics.syncFromSim(app.state);
    tick(4);
  }

  it("chases a car that passes the studio, without calling the police", () => {
    pass();
    expect(app.state.gang.active).toBe(true);
    expect(app.state.gang.units.every((u) => u.service === "gang")).toBe(true);
    expect(app.state.pursuit.active).toBe(false);
    expect(app.run!.state.multiplier).toBe(2);
  });

  it("drives up to and catches a player who stops", () => {
    pass();
    for (let i = 0; i < 60 * 45 && !app.result; i++) tick();
    expect(["gang", "wrecked"]).toContain(app.result?.outcome);
  });

  it("gives up when left behind, pays, and stays quiet for a while", () => {
    pass();
    park(0, -100);
    for (const u of app.state.gang.units) Object.assign(u.position, { x: 150, y: 0, z: 26 });
    app.jeepPhysics.syncFromSim(app.state);
    app.state.gang.lostSec = GANG_LOST_SEC - 0.05;
    tick(6);
    expect(app.state.gang.active).toBe(false);
    expect(app.state.gang.cooldownSec).toBeGreaterThan(GANG_COOLDOWN_SEC - 2);
    expect(app.run!.state.escapes).toBe(1);
    park(135, 24);
    app.state.jeep.speed = 8;
    tick(10);
    expect(app.state.gang.active).toBe(false);
  });
});

describe("controls", () => {
  it("walks with the same thumb controls and pauses at zero simulation ticks", () => {
    const pad = new InputController(new EventTarget() as HTMLElement);
    pad.setTouchControl({ throttle: 1, steer: 1 });
    expect(pad.consume()).toMatchObject({ moveForward: 1, moveRight: -1, throttle: 1, steer: 1 });
    pad.dispose();
    app.play();
    for (const expected of [true, false]) {
      down("Escape");
      tick();
      expect(app.clock.isPaused()).toBe(expected);
    }
  });

  it("drives with the arrow keys and gets out and in with Enter", () => {
    app.play();
    emptyStreet();
    const { z } = app.state.jeep.position;
    const { yaw } = app.state.jeep;
    down("ArrowUp");
    down("ArrowLeft");
    tick(45);
    expect(app.state.jeep.position.z).toBeLessThan(z - 0.5);
    expect(app.state.jeep.yaw).not.toBeCloseTo(yaw, 2);
    app.input.clearHeld();
    park(34, 26);
    down("NumpadEnter");
    tick(2);
    expect(app.state.playerOnFoot).toBe(true);
    expect(app.state.jeep.seats.driver).toBeNull();
    down("Enter");
    tick(2);
    expect(app.state.playerOnFoot).toBe(false);
    expect(app.state.jeep.handbrake).toBe(0);
  });

  it("ignores menu frames and respects manual quality after stalls", () => {
    for (let i = 0; i < 100; i++) frame(time += 15);
    expect(app.qualityManager.currentTier).toBe("medium");
    app.play();
    for (let i = 0; i < 12; i++) frame(time += 140);
    expect(app.qualityManager.currentTier).toBe("low");
    app.updateSettings({ volume: 0.3 });
    expect(app.qualityManager.currentTier).toBe("low");
    app.updateSettings({ qualityTier: "high", adaptiveQuality: false });
    for (let i = 0; i < 40; i++) frame(time += 140);
    expect(app.qualityManager.currentTier).toBe("high");
  });
});

describe("the city", () => {
  it("keeps traffic and road centres outside solid buildings", () => {
    const segments = NOORABAD_TRAFFIC_LANES.flatMap((lane) => lane.points.slice(1).map((b, i) => ({ id: lane.id, a: lane.points[i], b })));
    for (const { a, b, id } of [...segments, ...NOORABAD_ROADS]) {
      expect(hasSolidLineOfSight({ ...a, y: 1 }, { ...b, y: 1 }, NOORABAD_BUILDINGS), id).toBe(true);
    }
  });

  it("keeps every coin on open road", () => {
    app.play();
    for (const c of app.state.coins!) {
      const inside = [...NOORABAD_BUILDINGS, ...NOORABAD_PROTECTED_BAYS].filter(({ bounds: b }) =>
        c.x > b.minX - 1 && c.x < b.maxX + 1 && c.z > b.minZ - 1 && c.z < b.maxZ + 1);
      expect(inside.map((b) => b.id), `${c.x},${c.z}`).toEqual([]);
    }
  });

  it("places walkers in both directions, outside buildings and protected bays, and keeps them moving", () => {
    app.play();
    const walkers = app.state.actors.filter((a) => a.id.startsWith("walker."));
    expect(walkers.length).toBeGreaterThanOrEqual(12);
    const dirs = new Set(FOOTPATH_WALKER_SPECS.map((s) => s.dir));
    expect(dirs.has(1) && dirs.has(-1)).toBe(true);
    const before = new Map(walkers.map((w) => [w.id, { ...w.position }]));
    for (const w of walkers) {
      for (const { id, bounds: b } of [...NOORABAD_BUILDINGS, ...NOORABAD_PROTECTED_BAYS]) {
        const inside = w.position.x > b.minX && w.position.x < b.maxX && w.position.z > b.minZ && w.position.z < b.maxZ;
        expect(inside, `${w.id} inside ${id}`).toBe(false);
      }
    }
    tick(60);
    const moved = walkers.filter((w) => {
      const p = before.get(w.id)!;
      return Math.hypot(w.position.x - p.x, w.position.z - p.z) > 0.25;
    });
    expect(moved.length).toBeGreaterThanOrEqual(walkers.length - 3);
  });

  it("puts victims back on their feet only after a while and out of sight", () => {
    app.play();
    emptyStreet();
    const deer = app.state.wildlife.find((w) => w.kind === "deer")!;
    deer.injured = true;
    deer.position = { x: 5, y: 0, z: -40 };
    tick(60 * 30);
    expect(deer.injured).toBe(true);
    deer.position = { x: 135, y: 0, z: -86 };
    tick(2);
    expect(deer.injured).toBe(false);
  });

  it("cannot arrest through a wall, and loses sight there", () => {
    app.play();
    const s = app.state;
    const wall = NOORABAD_BUILDINGS.find((b) => b.id === "b.naaz_back")!;
    const player = { x: 0, y: 0, z: -11.9 };
    registerConfirmedIncident(s, "adult.1", "adult", 0, player);
    registerConfirmedIncident(s, "deer.1", "deer", 1, player);
    for (const unit of s.pursuit.units) unit.position = { x: 0, y: 0, z: -16.2 };
    for (let n = 1; n <= 900; n++) advancePursuitClock(s, 1 / 60, n, player, [wall]);
    expect(s.pursuit.lastResult).toBe("escaped");
  });
});

describe("adaptive quality", () => {
  it("rises when frames are fast, drops on sustained stalls and resets", () => {
    const mgr = new AdaptiveQualityManager("medium");
    for (let i = 0; i < 65; i++) mgr.recordFrame(16);
    expect(mgr.currentTier).toBe("high");
    mgr.recordFrame(800);
    expect(mgr.currentTier).toBe("high");
    for (let i = 0; i < 8; i++) mgr.recordFrame(130);
    expect(mgr.currentTier).toBe("low");
    mgr.reset("medium");
    expect(mgr.getState().renderScale).toBe(0.9);
  });

  it("keeps quality when the display is capped but the frame itself is cheap", () => {
    const mgr = new AdaptiveQualityManager("medium");
    for (let i = 0; i < 200; i++) mgr.recordFrame(100, 4);
    expect(mgr.currentTier).toBe("high");
    for (let i = 0; i < 8; i++) mgr.recordFrame(100, 90);
    expect(mgr.currentTier).toBe("low");
  });

  it("steps down under slow frames", () => {
    const mgr = new AdaptiveQualityManager("high");
    let changed = null;
    for (let i = 0; i < 60; i++) changed = mgr.recordFrame(48) ?? changed;
    expect(changed?.tier).toBe("medium");
    expect(changed?.renderScale).toBeLessThan(1);
  });
});
