import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GameApp } from "../src/app/gameApp";
import { hasSolidLineOfSight } from "../src/simulation";
import { FOOTPATH_WALKER_SPECS, NOORABAD_BUILDINGS, NOORABAD_PROTECTED_BAYS, NOORABAD_ROADS, NOORABAD_TRAFFIC_LANES } from "../src/systems/world";
import { advancePursuitClock, registerConfirmedIncident } from "../src/systems/response";
import { InputController } from "../src/presentation/input";

vi.mock("../src/presentation/renderer", () => ({
  NoorabadRenderer: class {
    mount() {} resetOrbit() {} render() {} setShot() {} dispose() {} applyQuality() {} setPhysicsBackend() {} ensureCastLoaded() {}
  }
}));

let frame: FrameRequestCallback;
let app: GameApp;
let time: number;

beforeEach(async () => {
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("document", new EventTarget());
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { frame = fn; return 1; });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  app = new GameApp(new EventTarget() as HTMLElement, {
    onSnapshot() {}, onSceneChange() {}, onToast() {}
  });
  await vi.waitFor(() => expect(app["loading"]).toBe(false));
  app.startLoop();
  time = performance.now();
});
afterEach(() => { app.dispose(); vi.unstubAllGlobals(); });

function tick() { frame(time += 18); }
function step(id: string) { expect(app.runner.getCurrentStep()?.id).toBe(id); }
function solve(id: string) {
  step(id);
  app.handleInteractAction();
  expect(app.getActiveMinigame()).not.toBeNull();
  app.completeCurrentStep();
}
function arrive(id: string) {
  step(id);
  if (app.state.playerOnFoot) app.handleInteractAction();
  expect(app.state.playerOnFoot).toBe(false);
  app.state.jeep.position = {...app.runner.getCurrentPreset()!.zoneCenter!};
  app.state.jeep.speed = 0;
  tick();
}
function getSix() {
  app.startChapter("naaz.forest");
  // Opening cutscene is skipped automatically so gameplay starts immediately on the plate step.
  expect(app.activeScene).toBeNull();
  step("plate");
  // Opening plate check resolves inline without a blocking modal and boards directly!
  app.handleInteractAction();
  expect(app.getActiveMinigame()).toBeNull();
  expect(app.state.jeep.plateInspected).toBe(true);
  expect(app.state.playerOnFoot).toBe(false);
  arrive("out");
  solve("six");
  step("strap");
  app.handleInteractAction();
  step("back");
}

describe("Campaign and browser controls", () => {
  it("plays each action through the app, saves completion and isolates replays", async () => {
    getSix();
    arrive("back");
    step("deliver");
    app.handleInteractAction();
    step("cut");
    app.completeActiveScene(true);
    await app["saveQueue"];
    expect((await app.storage.loadCampaign())?.unlockedChapters).toContain("naaz.dash");
    expect(app.state.jeep.dashOpen).toBe(false);
    app.startChapter("naaz.dash");
    solve("take_two");
    expect(app.state.jeep.dashOpen).toBe(true);
    arrive("to_garage");
    solve("align");
    step("handoff");
    app.handleInteractAction();
    app.startChapter("naaz.wide");
    app.completeActiveScene(true);
    expect(app.state.playerTransform.position.z).toBeLessThan(-90);
    solve("sightline");
    app.completeActiveScene(true);
    expect(app.state.playerTransform.position.x).toBeGreaterThan(140);
    solve("vault");
    solve("viewer");
    step("handoff_b2");
    app.handleInteractAction();
    app.startChapter("naaz.taps");
    solve("repair");
    arrive("return_naaz");
    solve("mask");
    solve("cue");
    step("screening");
    app.completeActiveScene(true);
    await app["saveQueue"];
    const finished = await app.storage.loadCampaign();
    expect(finished?.completedChapters).toHaveLength(4);
    expect(finished?.unlockedChapters).toContain("postcard.clock");
    app.startChapter("naaz.forest",{replay:true});
    app.completeActiveScene(true);
    step("plate");
    app.handleInteractAction();
    expect(app.getActiveMinigame()).toBeNull();
    app.showTitle();
    expect(await app.storage.loadCampaign()).toEqual(finished);
    expect([...app.runner.getState().facts]).toEqual(finished?.facts);
  });

  it("restores the saved next step, items, actor seats and a separate free-drive state", () => {
    getSix();
    arrive("back");
    step("deliver");
    app.restoreCheckpoint();
    step("back");
    expect(app.state.jeep.position.x).toBe(150);
    expect(app.state.itemOwners.reel_six).toBe("jeep_case");
    app.showTitle();
    app.startChapter("naaz.forest");
    step("back");
    app.startFreeDrive();
    app.state.jeep.position.x = 71;
    app.restoreCheckpoint();
    expect(app.state.jeep.position.x).toBe(0);
    expect(app.runner.getCurrentStep()).toBeNull();
    expect(app.state.actors.filter(a=>a.role==="lead" && a.inVehicle)).toHaveLength(3);
  });

  it("supports walking on touch and keyboard resume at zero simulation ticks", () => {
    const pad = new InputController(new EventTarget() as HTMLElement);
    pad.setTouchControl({throttle:1,steer:1});
    expect(pad.consume()).toMatchObject({moveForward:1,moveRight:-1,throttle:1,steer:1});
    pad.dispose();
    app.startFreeDrive();
    for (const expected of [true,false]) {
      app.input!.triggerAction("pause"); tick();
      expect(app.clock.isPaused()).toBe(expected);
    }
    app.handleInteractAction();
    expect(app.state.jeep.seats.driver).toBeNull();
  });

  it("keeps traffic and road centres outside solid buildings", () => {
    const segments = NOORABAD_TRAFFIC_LANES.flatMap(lane=>lane.points.slice(1).map((b,i)=>({id:lane.id,a:lane.points[i],b})));
    for(const {a,b,id} of [...segments,...NOORABAD_ROADS]) {
      expect(hasSolidLineOfSight({...a,y:1},{...b,y:1},NOORABAD_BUILDINGS),id).toBe(true);
    }
  });

  it("places bidirectional footpath walkers cleanly outside buildings and protected bays", () => {
    app.startFreeDrive();
    const walkers = app.state.actors.filter((a) => a.id.startsWith("walker."));
    expect(walkers.length).toBeGreaterThanOrEqual(12);
    expect(walkers.some((w) => w.position.x < 10 && Math.abs(w.position.z - 12) < 12)).toBe(true);

    const before = new Map(walkers.map((w) => [w.id, { x: w.position.x, z: w.position.z }]));
    const dirs = new Set(FOOTPATH_WALKER_SPECS.map((s) => s.dir));
    expect(dirs.has(1) && dirs.has(-1)).toBe(true);

    for (const w of walkers) {
      for (const b of NOORABAD_BUILDINGS) {
        const inside = w.position.x > b.bounds.minX && w.position.x < b.bounds.maxX &&
          w.position.z > b.bounds.minZ && w.position.z < b.bounds.maxZ;
        expect(inside, `${w.id} inside ${b.id}`).toBe(false);
      }
      for (const bay of NOORABAD_PROTECTED_BAYS) {
        const inside = w.position.x > bay.bounds.minX && w.position.x < bay.bounds.maxX &&
          w.position.z > bay.bounds.minZ && w.position.z < bay.bounds.maxZ;
        expect(inside, `${w.id} inside ${bay.id}`).toBe(false);
      }
    }

    for (let i = 0; i < 60; i++) tick();
    const moved = walkers.filter((w) => {
      const p = before.get(w.id)!;
      return Math.hypot(w.position.x - p.x, w.position.z - p.z) > 0.25;
    });
    expect(moved.length).toBeGreaterThanOrEqual(walkers.length - 3);
  });

  it("cannot detain through a wall, and both services lose sight together", () => {
    app.startFreeDrive();
    const s = app.state;
    const wall = NOORABAD_BUILDINGS.find(b=>b.id==="b.naaz_back")!;
    const player = {x:0,y:0,z:-11.9};
    registerConfirmedIncident(s,"adult.1","adult","vehicle",0,player);
    registerConfirmedIncident(s,"deer.1","deer","firearm",1,player);
    for (const unit of s.pursuit.units) unit.position = {x:0,y:0,z:-16.2};
    for(let n=1; n<=900; n++) advancePursuitClock(s,1/60,n,player,[wall]);
    expect(s.pursuit.lastResult).toBe("escaped");
  });

  it("starts Quick Chase immediately with one police jeep, street traffic and a clear road", () => {
    app.startQuickChase();
    expect(app.inTitle).toBe(false);
    expect(app.quickChase).toBe(true);
    expect(app.state.playerOnFoot).toBe(false);
    expect(app.state.traffic.length).toBeGreaterThanOrEqual(10);
    expect(app.state.pursuit.active).toBe(true);
    expect(app.state.pursuit.units.filter((u) => u.kind === "jeep")).toHaveLength(1);

    // Escalating to 5 stars brings three police jeeps, overlapping deer incident included.
    for (let i = 0; i < 6; i++) {
      registerConfirmedIncident(app.state, `adult.${i}`, "adult", "vehicle", i + 1, { x: 10, y: 0, z: 26 });
    }
    registerConfirmedIncident(app.state, "wildlife.deer_1", "deer", "firearm", 9, { x: 135, y: 0, z: -83 });
    expect(app.state.pursuit.stars).toBe(5);
    expect(app.state.pursuit.activeServices).toContain("police");
    expect(app.state.pursuit.activeServices).toContain("ranger");
    expect(app.state.pursuit.units.filter((u) => u.kind !== "rescue")).toHaveLength(3);

    // Verify an empty stretch of road has no phantom bumper slowdown
    app.state.jeep.position = { x: 18, y: 0, z: 23.7 };
    app.state.jeep.yaw = Math.PI / 2;
    app.state.jeep.speed = 8;
    tick();
    expect(app.state.jeep.speed).toBeGreaterThan(7.5);
  });

  it("boards directly with Enter/NumpadEnter, exits at rest, and drives smoothly with Arrow keys", () => {
    app.startChapter("naaz.forest");
    app.completeActiveScene(true);
    step("plate");
    expect(app.state.playerOnFoot).toBe(true);

    // Real Enter keydown near jeep resolves plate inline AND boards!
    const makeKey = (code: string) => ({ code, repeat: false, target: null, preventDefault() {} } as unknown as KeyboardEvent);
    app.input!["onKeyDown"](makeKey("Enter"));
    tick();
    expect(app.getActiveMinigame()).toBeNull();
    expect(app.state.playerOnFoot).toBe(false);
    expect(app.state.jeep.handbrake).toBe(0);
    step("out");

    // Drive forward + steer left with Arrow keys
    const startZ = app.state.jeep.position.z;
    const startYaw = app.state.jeep.yaw;
    app.input!["onKeyDown"](makeKey("ArrowUp"));
    app.input!["onKeyDown"](makeKey("ArrowLeft"));
    for (let i = 0; i < 40; i++) tick();
    expect(app.state.jeep.position.z).toBeGreaterThan(startZ + 0.5);
    expect(app.state.jeep.yaw).toBeGreaterThan(startYaw);

    // Stop jeep, release arrows, exit with NumpadEnter
    app.input!["clearHeld"]();
    app.state.jeep.speed = 0;
    app.input!["onKeyDown"](makeKey("NumpadEnter"));
    tick();
    expect(app.state.playerOnFoot).toBe(true);
  });
});

it("ignores menu frames and respects manual quality after gameplay stalls", () => {
  for (let i = 0; i < 100; i++) frame(time += 15);
  expect(app.qualityManager.currentTier).toBe("medium");
  app.startChapter("naaz.forest");
  app.completeActiveScene(true);
  for (let i = 0; i < 12; i++) frame(time += 140);
  expect(app.qualityManager.currentTier).toBe("low");
  app.updateSettings({ subtitleSize: "large" });
  expect(app.qualityManager.currentTier).toBe("low");
  app.updateSettings({ qualityTier: "high", adaptiveQuality: false });
  for (let i = 0; i < 40; i++) frame(time += 140);
  expect(app.qualityManager.currentTier).toBe("high");
});

it("ends a Quick Chase arrest with a result and retries into a fresh run, without a silent restore", () => {
  app.startQuickChase();
  const arrest = () => {
    const police = app.state.pursuit.units.find((u) => u.kind === "jeep")!;
    app.state.pursuit.elapsedSec = 20; // past the opening seconds, when nobody can be arrested
    app.state.jeep.speed = 0;
    police.position = { x: app.state.jeep.position.x - 3, y: 0, z: app.state.jeep.position.z };
    police.arrestProgress = 0.999;
    for (let i = 0; i < 20 && !app.arcadeResult; i++) frame(time += 18);
  };
  app.state.jeep.position = { x: 40, y: 0, z: 26 };
  app["jeepPhysics"].syncFromSim(app.state);
  arrest();
  expect(app.arcadeResult?.outcome).toBe("busted");
  expect(app.clock.isPaused()).toBe(true);
  expect(app.state.pursuit.lastResult).toBe("caught");
  app.togglePause();
  expect(app.clock.isPaused()).toBe(true);

  app.startQuickChase();
  expect(app.arcadeResult).toBeNull();
  expect(app.clock.isPaused()).toBe(false);
  expect(app.state.pursuit.active).toBe(true);
  expect(app.arcade.run?.state.score).toBe(0);
});

it("sends the next wave after an escape and reports a timeout as getting away", () => {
  app.startQuickChase();
  app.state.pursuit.unseenSec = 14.999;
  const police = app.state.pursuit.units.find((u) => u.kind === "jeep")!;
  police.position = { x: -200, y: 0, z: -200 };
  police.sightRange = 0;
  police.isObserver = false;
  for (let i = 0; i < 3; i++) frame(time += 18);
  expect(app.arcade.run?.escapes).toBe(1);
  expect(app.arcadeResult).toBeNull();
  for (let i = 0; i < 260 && !app.state.pursuit.active; i++) frame(time += 18);
  expect(app.state.pursuit.active).toBe(true);
  expect(app.state.pursuit.stars).toBe(2);

  app.state.pursuit.elapsedSec = app.state.pursuit.deadlineSec;
  for (let i = 0; i < 3 && !app.arcadeResult; i++) frame(time += 18);
  expect(app.arcadeResult?.outcome).toBe("survived");
  expect(app.arcadeResult?.escapes).toBe(1);
});
