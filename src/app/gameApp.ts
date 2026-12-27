import type { ArcadeRunState, CameraMode, SettingsDTO, SimulationSnapshot } from "../contracts";
import {
  browserStore,
  loadLearned,
  loadProfile,
  loadSettings,
  saveLearned,
  saveProfile,
  saveSettings,
  type Learned,
  type Profile
} from "../arcade/profile";
import { ArcadeRun } from "../arcade/run";
import { AdaptiveQualityManager } from "../platform";
import { InputController, type MenuPress } from "../presentation/input";
import { ProceduralAudio } from "../presentation/audio";
import { NoorabadRenderer } from "../presentation/renderer";
import { FIXED_DT, FixedClock, weatherToRainIntensity, type SimCoreState } from "../simulation";
import { canBoardJeep, seatAllParty, stepActorsSystem, tryBoardJeep, tryExitJeep } from "../systems/actors";
import { stepResponseSystem } from "../systems/response";
import { RapierJeepAdapter, stepTrafficSystem } from "../systems/vehicles";
import {
  NOORABAD_BUILDINGS,
  NOORABAD_PROTECTED_BAYS,
  NOORABAD_SPEED_HUMPS,
  START_SPOT,
  createStreet,
  stepCoins,
  stepWorldSystem
} from "../systems/world";

export type Outcome = "police" | "gang" | "wrecked";

export interface RunResult {
  outcome: Outcome;
  score: number;
  best: number;
  newRecord: boolean;
  coins: number;
  distanceM: number;
}

export type Screen = "home" | "playing" | "paused" | "result";

export interface AppMeta {
  screen: Screen;
  /** Fades the pill in when the player can get in or out of the jeep. */
  doorAction: "in" | "out" | null;
  ready: boolean;
  renderTier: SettingsDTO["qualityTier"];
}

export interface GameAppCallbacks {
  onSnapshot: (snap: SimulationSnapshot, meta: AppMeta) => void;
  onMenuPad?: (press: MenuPress) => void;
}

/** On touch, braking while steering hard at speed throws the jeep into a drift. */
const TOUCH_DRIFT_SPEED = 9;

export class GameApp {
  readonly clock = new FixedClock();
  readonly audio = new ProceduralAudio();
  readonly renderer = new NoorabadRenderer();
  readonly qualityManager = new AdaptiveQualityManager("medium");
  readonly jeepPhysics = new RapierJeepAdapter();
  private readonly store = browserStore();
  readonly profile: Profile = loadProfile(this.store);
  settings: SettingsDTO = loadSettings(this.store);
  learned: Learned = loadLearned(this.store);
  input: InputController;
  state: SimCoreState = createStreet();
  cameraMode: CameraMode = "chase";
  inTitle = true;
  run: ArcadeRun | null = null;
  result: RunResult | null = null;
  /** True on touch screens; set by the UI layer. */
  touchMode = false;
  private runEnd: Outcome | null = null;
  private rafId: number | null = null;
  private lastMs = 0;
  private stages = { graphics: false, physics: false };
  private warmed = false;
  private listeners: (() => void)[] = [];

  constructor(viewport: HTMLElement, private callbacks: GameAppCallbacks) {
    this.placeAtStart();
    this.renderer.mount(viewport);
    this.syncQuality();
    this.audio.setLevels(this.settings);
    void Promise.resolve(this.renderer.prewarm?.()).finally(() => { this.stages.graphics = true; });
    this.input = new InputController(viewport);
    this.bindWindowEvents();
  }

  /** Fetches physics and characters behind the menu so PLAY is instant. */
  warmUp(): void {
    if (this.warmed) return;
    this.warmed = true;
    this.renderer.ensureCastLoaded();
    void this.jeepPhysics
      .init(this.state, NOORABAD_BUILDINGS, NOORABAD_PROTECTED_BAYS, NOORABAD_SPEED_HUMPS)
      .then((ok) => {
        if (ok) this.jeepPhysics.syncFromSim(this.state);
        this.renderer.setPhysicsBackend(this.jeepPhysics.backend);
      })
      .finally(() => { this.stages.physics = true; });
  }

  learn(controls: readonly string[]): void {
    const news = controls.filter((c): c is keyof Learned => c in this.learned && !this.learned[c as keyof Learned]);
    if (!news.length) return;
    this.learned = { ...this.learned, ...Object.fromEntries(news.map((c) => [c, true])) };
    saveLearned(this.store, this.learned);
  }

  private syncQuality(): void {
    this.qualityManager.reset(this.settings.qualityTier);
    const { tier, renderScale } = this.qualityManager.getState();
    this.renderer.applyQuality(tier, renderScale, this.settings.reducedShake);
  }

  updateSettings(partial: Partial<SettingsDTO>): void {
    this.settings = { ...this.settings, ...partial };
    this.audio.setLevels(this.settings);
    if (partial.qualityTier || partial.adaptiveQuality !== undefined) this.syncQuality();
    saveSettings(this.store, this.settings);
  }

  private bindWindowEvents(): void {
    const onResize = () => this.renderer.resize(window.innerWidth, window.innerHeight);
    const onVis = () => {
      const hidden = document.visibilityState === "hidden";
      this.clock.setSuspended(hidden);
      this.audio.setPaused(hidden || this.clock.isPaused() || this.inTitle);
    };
    const retrySound = () => {
      if (!this.inTitle && !this.clock.isPaused() && !document.hidden) this.audio.unlock();
    };
    for (const event of ["pointerdown", "keydown", "touchend"]) {
      window.addEventListener(event, retrySound, true);
      this.listeners.push(() => window.removeEventListener(event, retrySound, true));
    }
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVis);
    this.listeners.push(() => window.removeEventListener("resize", onResize));
    this.listeners.push(() => document.removeEventListener("visibilitychange", onVis));
  }

  private placeAtStart(): void {
    const { x, z, yaw } = START_SPOT;
    this.state = createStreet();
    this.state.jeep.position = { x, y: 0, z };
    this.state.jeep.yaw = yaw;
    seatAllParty(this.state, "kabir", ["meera", "raghu"]);
  }

  /** Starts a peaceful drive. Nobody chases the player until they give someone a reason to. */
  play(): void {
    this.warmUp();
    this.audio.unlock();
    this.placeAtStart();
    this.jeepPhysics.syncFromSim(this.state);
    this.inTitle = false;
    this.result = null;
    this.runEnd = null;
    this.cameraMode = "chase";
    this.renderer.resetOrbit();
    this.clock.setPaused(false);
    this.audio.setPaused(false);
    this.audio.playEngineStart();
    // The key or button that started the drive must not also act inside it.
    this.input.clearHeld();
    this.run = new ArcadeRun();
    this.run.popup("GRAB THE COINS!");
  }

  showTitle(): void {
    this.bank();
    this.run = null;
    this.result = null;
    this.runEnd = null;
    this.inTitle = true;
    this.clock.setPaused(false);
    this.audio.setPaused(true);
  }

  /** Saves coins and the best score of the current drive, once. */
  private bank(): boolean {
    if (!this.run || this.result) return false;
    const { score, coins } = this.run.state;
    const newRecord = score > this.profile.bestScore;
    this.profile.bestScore = Math.max(this.profile.bestScore, score);
    this.profile.coins += coins;
    saveProfile(this.store, this.profile);
    return newRecord;
  }

  /** Leaves the current drive for a new one without losing what it earned. */
  restart(): void {
    this.bank();
    this.play();
  }

  private finishRun(outcome: Outcome): void {
    this.runEnd = null;
    if (!this.run) return;
    const hadBest = this.profile.bestScore > 0;
    const newRecord = this.bank() && hadBest;
    const { score, coins, distanceM } = this.run.state;
    this.result = { outcome, score, coins, distanceM, best: this.profile.bestScore, newRecord };
    this.input.clearHeld();
    this.clock.setPaused(true);
    this.audio.setPaused(true, true);
  }

  startLoop(): void {
    this.lastMs = performance.now();
    let renderedLastFrame = false;
    const tick = (nowMs: number) => {
      const dtReal = (nowMs - this.lastMs) / 1000;
      this.lastMs = nowMs;
      if (this.settings.adaptiveQuality && renderedLastFrame && !this.clock.isSuspended()) {
        const change = this.qualityManager.recordFrame(dtReal * 1000, this.renderer.workMs);
        if (change) this.renderer.applyQuality(change.tier, change.renderScale, this.settings.reducedShake);
      }
      const pad = this.input.poll();
      if (pad.confirm || pad.back) this.callbacks.onMenuPad?.(pad);
      // Escape must also work when the fixed clock produces zero ticks.
      if (this.input.takePause() && !this.inTitle) this.togglePause();
      if (this.clock.isPaused() || this.inTitle) this.input.consume();
      const steps = this.inTitle ? 0 : this.clock.advance(dtReal);
      for (let i = 0; i < steps && !this.runEnd; i++) this.stepSimulation(FIXED_DT);

      const snap = this.createSnapshot();
      if (this.run && !this.result && !this.inTitle) {
        const at = snap.playerOnFoot ? snap.playerTransform.position : snap.jeep.position;
        this.run.step({
          dt: steps * FIXED_DT,
          x: at.x,
          z: at.z,
          onFoot: snap.playerOnFoot,
          stars: snap.pursuit.active ? snap.pursuit.stars : 0,
          gang: snap.gang.active,
          events: snap.lastEvents
        });
      }
      if (this.inTitle) {
        this.renderer.renderMenu?.(nowMs / 1000, Math.max(0, Math.min(dtReal, 0.1)));
      }
      renderedLastFrame = !this.inTitle && !snap.paused && !snap.suspended;
      if (renderedLastFrame) this.renderer.render(snap, this.clock.getAlpha());
      this.audio.update(snap, this.inTitle);
      if (this.runEnd) this.finishRun(this.runEnd);
      this.callbacks.onSnapshot(snap, this.buildMeta());
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stepSimulation(dt: number): void {
    const inp = this.input.consume();
    if (inp.cameraCyclePressed) this.cycleCamera();
    if (inp.lookDeltaX || inp.lookDeltaY) this.renderer.addOrbitDelta(inp.lookDeltaX, inp.lookDeltaY);
    if (inp.interactPressed) this.useDoor();
    if (inp.hornPressed && !this.state.playerOnFoot) this.audio.playHorn(true);
    if (this.touchMode && inp.brake > 0 && Math.abs(inp.steer) > 0.55 && this.state.jeep.speed > TOUCH_DRIFT_SPEED) {
      inp.handbrake = 1;
      inp.brake = 0;
    }

    const state = this.state;
    const world = { colliders: NOORABAD_BUILDINGS, bays: NOORABAD_PROTECTED_BAYS };
    stepWorldSystem(state, dt);
    this.jeepPhysics.step(state, { dt, input: inp, ...world, speedHumps: NOORABAD_SPEED_HUMPS });
    stepActorsSystem(state, inp, dt, world.colliders, world.bays);
    stepTrafficSystem(state, dt);
    stepCoins(state, dt, this.clock.getTick());
    stepResponseSystem(state, dt, this.clock.getTick(), world);

    for (const e of state.events) {
      if (e.type === "PursuitEnded" && e.result === "caught") this.runEnd = "police";
      else if (e.type === "GangEnded" && e.result === "caught") this.runEnd = "gang";
    }
    if ((state.jeep.damage ?? 0) >= 1) this.runEnd ??= "wrecked";
  }

  /** Gets in or out of the jeep. */
  useDoor(): void {
    if (this.inTitle || this.clock.isPaused()) return;
    const done = this.state.playerOnFoot
      ? tryBoardJeep(this.state)
      : tryExitJeep(this.state, NOORABAD_BUILDINGS, NOORABAD_PROTECTED_BAYS);
    if (!done) return;
    this.jeepPhysics.syncFromSim(this.state);
    this.cameraMode = this.state.playerOnFoot ? "foot" : "chase";
    this.audio.playLatch();
  }

  cycleCamera(): void {
    if (this.state.playerOnFoot) return;
    this.cameraMode = this.cameraMode === "chase" ? "orbit" : "chase";
    this.renderer.resetOrbit();
  }

  togglePause(): void {
    if (this.result || this.inTitle) return;
    const next = !this.clock.isPaused();
    this.input.clearHeld();
    this.clock.setPaused(next);
    this.audio.setPaused(next);
  }

  private createSnapshot(): SimulationSnapshot {
    const s = this.state;
    return {
      tick: this.clock.getTick(),
      activeTimeSec: this.clock.getActiveTimeSec(),
      paused: this.clock.isPaused(),
      suspended: this.clock.isSuspended(),
      weather: s.weather,
      rainIntensity: weatherToRainIntensity(s.weather),
      playerLead: s.playerLead,
      playerOnFoot: s.playerOnFoot,
      playerTransform: s.playerTransform,
      playerVelocity: s.playerVelocity,
      jeep: s.jeep,
      actors: s.actors,
      traffic: s.traffic,
      wildlife: s.wildlife,
      props: s.props,
      coins: s.coins,
      arcade: this.run?.state as ArcadeRunState | undefined ?? null,
      pursuit: s.pursuit,
      gang: s.gang,
      lastEvents: s.events.splice(0, s.events.length),
      cameraMode: this.cameraMode
    };
  }

  private buildMeta(): AppMeta {
    const s = this.state;
    return {
      screen: this.inTitle ? "home" : this.result ? "result" : this.clock.isPaused() ? "paused" : "playing",
      doorAction: canBoardJeep(s) ? "in"
        : !s.playerOnFoot && Math.abs(s.jeep.speed) <= 1.2 && !s.pursuit.active && !s.gang.active ? "out" : null,
      ready: this.stages.graphics && this.stages.physics,
      renderTier: this.qualityManager.currentTier
    };
  }

  dispose(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.listeners.forEach((off) => off());
    this.input.dispose();
    this.jeepPhysics.dispose();
    this.audio.dispose();
    this.renderer.dispose();
  }
}
