import type {
  ActionPreset,
  ArcadeRunState,
  CameraMode,
  Lead,
  SaveDTO,
  SceneDef,
  SettingsDTO,
  SimulationSnapshot,
  StartPreset
} from "../contracts";
import { ACTION_PRESETS, ALL_CHAPTERS, ASSET_MANIFEST, SCENES, START_PRESETS, assertValidContent } from "../../content";
import { MissionRunner } from "../missions";
import { AdaptiveQualityManager, IndexedDbStorage, LeaseAssetCache } from "../platform";
import { ArcadeSession, type RunResult } from "../arcade/session";
import { browserStore, loadPrefs, savePrefs, FREE_PAINT, type UiPrefs } from "../arcade/profile";
import { PAINTS } from "../arcade/missions";
import { pickSpawnPoint } from "../arcade/spawn";
import { applyJeepPaint } from "./paint";
import {
  FIXED_DT,
  FixedClock,
  createDefaultItemOwners,
  createInitialPursuitState,
  weatherToRainIntensity,
  type SimCoreState
} from "../simulation";
import { canBoardJeep, syncSeatedActors, seatAllParty, stepActorsSystem, tryBoardJeep, tryExitJeep } from "../systems/actors";
import { applyPresetEffects, evaluateActionPreset } from "../systems/interactions";
import { startQuickPursuit, stepResponseSystem } from "../systems/response";
import { RapierJeepAdapter, stepTrafficSystem } from "../systems/vehicles";
import {
  NOORABAD_BUILDINGS,
  NOORABAD_PROTECTED_BAYS,
  NOORABAD_ROADS,
  NOORABAD_SPEED_HUMPS,
  createDefaultJeep,
  createInitialActors,
  createInitialTraffic,
  createInitialWildlife,
  stepWorldSystem
} from "../systems/world";
import { StoryVoice } from "../presentation/storyVoice";
import { ProceduralAudio } from "../presentation/audio";
import { InputController, type MenuPress } from "../presentation/input";
import { NoorabadRenderer } from "../presentation/renderer";

export const CAMERA_MODES: CameraMode[] = ["chase", "orbit", "occupants", "foot", "viewfinder"];

export interface GameAppCallbacks {
  onSnapshot: (snap: SimulationSnapshot, meta: AppMeta) => void;
  onSceneChange: (scene: SceneDef | null, elapsedSec: number) => void;
  onToast: (message: string) => void;
  /** A moment the voice cast should speak to: "run_start", "wave_up", "busted", "new_record". */
  onCue?: (cue: string) => void;
  onMenuPad?: (press: MenuPress) => void;
}

export interface AppMeta {
  canBoard: boolean;
  resumeChapter: string | null;
  loading: boolean;
  chapterTitle: string;
  chapterTitleHi: string;
  chapterId: string;
  stepId: string;
  stepIndex: number;
  totalSteps: number;
  preset: ActionPreset | null;
  evaluation: { ready: boolean; distance: number; missingReason?: string };
  completedChapters: string[];
  unlockedChapters: string[];
  isReplay: boolean;
  freeDrive: boolean;
  quickChase: boolean;
  inTitle: boolean;
  settings: SettingsDTO;
  renderTier: SettingsDTO["qualityTier"];
  /** Live Quick Chase run; null outside one. */
  arcade: ArcadeRunState | null;
  arcadeResult: RunResult | null;
  prefs: UiPrefs;
  warmUp: { done: number; total: number; label: string };
}

/** Methods the renderer may provide; each is optional so the app runs without them. */
type ShowroomRenderer = { renderMenu?(timeSec: number, dt: number): void };

export function createDefaultSettings(): SettingsDTO {
  return {
    schemaVersion: 1,
    subtitleLanguage: "both",
    subtitleSize: "medium",
    qualityTier: "medium",
    adaptiveQuality: true,
    reducedShake: false,
    motionBlur: true,
    holdToFrame: true,
    assistedInteractions: true,
    volumeMaster: 0.7,
    volumeAmbience: 0.6,
    volumeVoice: 0.85,
    keyBindings: {}
  };
}

function renderedStoryLine(scene: SceneDef | null, elapsed: number) {
  return scene?.lines.find(line => elapsed >= line.startSec && elapsed < line.startSec + line.durationSec);
}

export class GameApp {
  readonly runner: MissionRunner;
  readonly clock = new FixedClock();
  readonly audio = new ProceduralAudio();
  private storyVoice = new StoryVoice();
  readonly renderer = new NoorabadRenderer();
  readonly storage = new IndexedDbStorage();
  readonly assetCache = new LeaseAssetCache();
  readonly qualityManager = new AdaptiveQualityManager("medium");
  readonly jeepPhysics = new RapierJeepAdapter();
  private activeBundleLease: { release(): void } | null = null;
  input: InputController | null = null;
  state: SimCoreState;
  settings: SettingsDTO = createDefaultSettings();
  cameraMode: CameraMode = "chase";
  inTitle = true;
  menuSound = false;
  freeDrive = false;
  quickChase = false;
  activeScene: SceneDef | null = null;
  sceneElapsedSec = 0;
  private rafId: number | null = null;
  private lastMs = 0;
  private loading = true;
  private campaign: SaveDTO | null = null;
  private saveQueue = Promise.resolve();
  private safeCheckpoint: SaveDTO | null = null;
  private activeMinigame: string | null = null;
  private lastNearestToast = "";
  private lastFirearmCheck = {
    allowed: false,
    blockedReason: null as string | null,
    aimingAtProtected: false,
    aimHitTarget: null as { id: string; kind: "adult" | "deer" | "none"; position: { x: number; y: number; z: number } } | null
  };
  private listeners: (() => void)[] = [];
  readonly arcade = new ArcadeSession();
  prefs: UiPrefs = loadPrefs(browserStore());
  arcadeResult: RunResult | null = null;
  /** True on touch screens; set by the UI layer. */
  touchMode = false;
  private runEnd: "caught" | "timeout" | null = null;
  private recordCue: ReturnType<typeof setTimeout> | undefined;
  private stages = { save: false, graphics: false, physics: false };
  /** Resolves once saved progress is loaded. */
  readonly ready: Promise<void>;

  get physicsBackend(): "rapier" | "fallback" {
    return this.jeepPhysics.backend;
  }

  private gameplaySystemsStarted = false;
  private rapierInitPromise: Promise<boolean> | null = null;

  private ensureGameplaySystems(): void {
    if (this.gameplaySystemsStarted) return;
    this.gameplaySystemsStarted = true;
    // Defer heavy GLB cast streaming & Rapier WASM until gameplay actually starts (zero pre-Play bloat!)
    this.renderer.ensureCastLoaded();
    this.rapierInitPromise = this.jeepPhysics
      .init(this.state, NOORABAD_BUILDINGS, NOORABAD_PROTECTED_BAYS, NOORABAD_SPEED_HUMPS)
      .then((ok) => {
        if (ok) this.jeepPhysics.syncFromSim(this.state);
        this.renderer.setPhysicsBackend(this.jeepPhysics.backend);
        return ok;
      });
    void this.rapierInitPromise;
  }

  constructor(viewport: HTMLElement, private callbacks: GameAppCallbacks) {
    assertValidContent();
    this.runner = new MissionRunner(ALL_CHAPTERS, ACTION_PRESETS);
    this.state = this.buildSimFromStart(START_PRESETS[0], "kabir", ["meera", "raghu"]);
    this.renderer.mount(viewport);
    this.syncQuality();
    void Promise.resolve(this.renderer.prewarm?.()).finally(() => { this.stages.graphics = true; });
    this.input = new InputController(viewport);
    this.bindWindowEvents();
    this.applyPaint();
    this.ready = this.hydrateFromStorage().finally(() => {
      this.loading = false;
      this.stages.save = true;
    });
  }

  /** Fetches physics and characters behind the menu so the first Play is instant. */
  warmUp(): void {
    this.ensureGameplaySystems();
    void Promise.resolve(this.rapierInitPromise).finally(() => { this.stages.physics = true; });
  }

  private warmUpState(): AppMeta["warmUp"] {
    const steps = [
      [this.stages.save, "Opening your save"],
      [this.stages.graphics, "Lighting the streets"],
      [this.stages.physics, "Tuning the engine"]
    ] as const;
    return {
      done: steps.filter(([ok]) => ok).length,
      total: steps.length,
      label: steps.find(([ok]) => !ok)?.[1] ?? "Ready"
    };
  }

  updatePrefs(partial: Partial<UiPrefs>): void {
    this.prefs = { ...this.prefs, ...partial };
    savePrefs(browserStore(), this.prefs);
  }

  applyPaint(): void {
    const paint = PAINTS.find((p) => p.id === this.arcade.profile.paint);
    applyJeepPaint(this.renderer, !paint || paint.id === FREE_PAINT ? null : paint.hex);
  }

  choosePaint(id: string): boolean {
    const ok = this.arcade.choosePaint(id);
    if (ok) this.applyPaint();
    return ok;
  }

  private async hydrateFromStorage(): Promise<void> {
    const savedSettings = await this.storage.loadSettings();
    if (savedSettings) {
      this.settings = { ...this.settings, ...savedSettings };
      this.audio.setLevels(this.settings);
      this.syncQuality();
    }
    const savedCampaign = await this.storage.loadCampaign();
    if (savedCampaign && savedCampaign.schemaVersion <= 2) {
      this.campaign = savedCampaign;
      this.runner.setProgress(savedCampaign.completedChapters, savedCampaign.unlockedChapters, savedCampaign.facts);
    }
    if (this.storage.isSessionOnly()) {
      this.callbacks.onToast("Storage unavailable — progress is session-only.");
    }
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
    else if (partial.reducedShake !== undefined) {
      const { tier, renderScale } = this.qualityManager.getState();
      this.renderer.applyQuality(tier, renderScale, this.settings.reducedShake);
    }
    this.storage.saveSettings(this.settings).catch(() => undefined);
  }

  private bindWindowEvents(): void {
    const onResize = () => this.renderer.resize(window.innerWidth, window.innerHeight);
    const onVis = () => {
      const hidden = document.visibilityState === "hidden";
      this.clock.setSuspended(hidden);
      if (hidden) this.storyVoice.stop();
      this.audio.setPaused(hidden || this.clock.isPaused() || (this.inTitle && !this.menuSound));
    };
    const retrySound = () => {
      if ((!this.inTitle || this.menuSound) && !this.clock.isPaused() && !document.hidden) this.audio.unlock();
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

  getActiveMinigame(): string | null {
    return this.activeMinigame;
  }

  setActiveMinigame(id: string | null): void {
    this.activeMinigame = id;
  }

  buildSimFromStart(start: StartPreset, lead: Lead, party: readonly Lead[]): SimCoreState {
    const jeep = createDefaultJeep();
    jeep.position = { ...start.jeepTransform.position };
    jeep.yaw = start.jeepTransform.yaw;
    jeep.seats = { ...start.seats };
    jeep.handbrake = start.playerOnFoot ? 1 : 0;
    if (start.jeepFlags) {
      Object.assign(jeep, start.jeepFlags);
    }

    const actors = createInitialActors();
    // Place lead & companions
    const sim: SimCoreState = {
      playerLead: lead,
      playerOnFoot: start.playerOnFoot,
      playerTransform: {
        position: { ...start.playerTransform.position },
        yaw: start.playerTransform.yaw
      },
      playerVelocity: { x: 0, y: 0, z: 0 },
      playerCarrying: null,
      firearmEquipped: false,
      weather: start.weather,
      timeLabel: start.timeLabel,
      routeChoice: "none",
      activeCellId: start.cellId,
      loadedCells: [start.cellId, "naaz", "pharmacy"],
      jeep,
      actors,
      traffic: createInitialTraffic(),
      wildlife: createInitialWildlife(),
      pursuit: createInitialPursuitState(),
      itemOwners: { ...createDefaultItemOwners(), ...start.itemOwners },
      facts: new Set(start.facts ?? []),
      events: [],
      worldSeed: 1994,
      naazLettersLit: 4,
      projectorMaskWidth: 0.65,
      privateAudioUnlocked: false,
      cinemaScreenState: "blank"
    };

    if (!start.playerOnFoot) {
      seatAllParty(sim, lead, party);
    } else {
      sim.jeep.seats.driver = null;
      syncSeatedActors(sim);
      const leadActor = sim.actors.find((a) => a.id === `lead.${lead}`);
      if (leadActor) {
        leadActor.inVehicle = false;
        leadActor.seat = undefined;
        leadActor.position = { ...start.playerTransform.position };
        leadActor.yaw = start.playerTransform.yaw;
        leadActor.pose = "stand";
      }
    }
    return sim;
  }

  startLoop(): void {
    this.lastMs = performance.now();
    let renderedLastFrame = false;
    const tick = (nowMs: number) => {
      const dtReal = (nowMs - this.lastMs) / 1000;
      this.lastMs = nowMs;
      if (this.settings.adaptiveQuality && renderedLastFrame && !this.clock.isSuspended()) {
        const change = this.qualityManager.recordFrame(dtReal * 1000, this.renderer.workMs);
        if (change) {
          this.renderer.applyQuality(change.tier, change.renderScale, this.settings.reducedShake);
        }
      }
      const pad = this.input?.poll();
      if (pad && (pad.confirm || pad.back)) this.callbacks.onMenuPad?.(pad);
      if (this.input) {
        this.input.autoAccelerate = this.quickChase && this.touchMode && this.prefs.autoAccelerate &&
          !this.state.playerOnFoot;
      }
      // Escape must also work when the fixed clock produces zero ticks.
      if (this.input?.takePause() && !this.inTitle) this.togglePause();
      if (this.clock.isPaused() || this.activeMinigame || this.inTitle) this.input?.consume();
      const steps = this.activeMinigame || this.inTitle ? 0 : this.clock.advance(dtReal);

      for (let i = 0; i < steps && !this.runEnd; i++) {
        this.stepSimulation(1 / 60);
      }

      const snap = this.createSnapshot();
      if (this.inTitle) {
        (this.renderer as ShowroomRenderer).renderMenu?.(nowMs / 1000, Math.max(0, Math.min(dtReal, 0.1)));
      } else if (this.quickChase && !this.arcadeResult) {
        this.stepArcade(snap, steps);
      }
      const line = renderedStoryLine(this.activeScene, this.sceneElapsedSec);
      this.storyVoice.update(snap.suspended || snap.paused ? undefined : line, this.settings);
      this.renderer.setShot(this.activeScene, this.sceneElapsedSec, line?.speaker);
      renderedLastFrame = !this.inTitle && !snap.paused && !snap.suspended && !this.activeMinigame;
      if (renderedLastFrame) this.renderer.render(snap, this.clock.getAlpha());
      this.audio.update(snap, this.inTitle);
      if (this.runEnd) this.finishRun();
      this.callbacks.onSnapshot(snap, this.buildMeta());
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stepArcade(snap: SimulationSnapshot, steps: number): void {
    const jeep = snap.jeep;
    const at = snap.playerOnFoot ? snap.playerTransform.position : jeep.position;
    const command = this.arcade.step({
      dt: steps * FIXED_DT,
      speed: jeep.speed,
      x: at.x,
      z: at.z,
      onFoot: snap.playerOnFoot,
      steerAngle: jeep.steerAngle,
      handbrake: jeep.handbrake,
      slip: jeep.slip,
      drifting: jeep.drifting,
      events: snap.lastEvents
    });
    snap.arcade = this.arcade.state;
    const pursuit = this.state.pursuit;
    if (command.spawnWave && !pursuit.active) {
      startQuickPursuit(this.state, this.clock.getTick(), pickSpawnPoint(NOORABAD_ROADS, at, jeep.yaw));
      this.state.pursuit.stars = command.spawnWave;
      this.callbacks.onCue?.("wave_up");
    } else if (pursuit.active) {
      pursuit.stars = Math.max(pursuit.stars, command.minStars);
    }
  }

  private finishRun(): void {
    const end = this.runEnd;
    this.runEnd = null;
    const result = this.arcade.finish(end === "timeout" ? "survived" : "busted");
    if (!result) return;
    this.arcadeResult = result;
    this.input?.clearHeld();
    this.clock.setPaused(true);
    this.audio.setPaused(true, true);
    if (result.outcome === "busted") this.callbacks.onCue?.("busted");
    if (result.newRecord) {
      // Let the arrest line finish before celebrating.
      this.recordCue = setTimeout(() => this.callbacks.onCue?.("new_record"), result.outcome === "busted" ? 5000 : 600);
    }
  }

  private stepSimulation(dt: number): void {
    const inp = this.input?.consume();
    if (!inp) return;

    if (this.inTitle || this.activeMinigame || this.clock.isPaused()) return;

    if (inp.cameraCyclePressed) {
      this.cycleCamera();
    }
    if (inp.lookDeltaX || inp.lookDeltaY) {
      this.renderer.addOrbitDelta(inp.lookDeltaX, inp.lookDeltaY);
    }

    // Scene playback progression
    if (this.activeScene) {
      this.sceneElapsedSec += dt;
      if (this.activeScene.cameraPreset === "film_match_cut") {
        for (const beat of [2.15,2.55,5.35,5.75]) {
          if (this.sceneElapsedSec >= beat && this.sceneElapsedSec - dt < beat) this.audio.playTap();
        }
      }
      if (this.activeScene.cameraPreset === "b2_screening_full" && this.sceneElapsedSec >= 14) {
        this.state.naazLettersLit = Math.max(0,Math.ceil(17.5-this.sceneElapsedSec));
      }
      this.callbacks.onSceneChange(this.activeScene, this.sceneElapsedSec);
      if (this.sceneElapsedSec >= this.activeScene.durationSec) {
        this.completeActiveScene(false);
      }
      stepWorldSystem(this.state, dt);
      return;
    }

    if (inp.interactPressed) {
      this.audio.unlock();
      this.handleInteractAction();
      if (this.activeMinigame || this.activeScene || this.inTitle) return;
    }

    stepWorldSystem(this.state, dt);
    this.jeepPhysics.step(this.state, {
      dt,
      input: inp,
      colliders: NOORABAD_BUILDINGS,
      bays: NOORABAD_PROTECTED_BAYS,
      speedHumps: NOORABAD_SPEED_HUMPS
    });
    stepActorsSystem(this.state, inp, dt, NOORABAD_BUILDINGS, NOORABAD_PROTECTED_BAYS);
    stepTrafficSystem(this.state, dt);

    const prevPursuitActive = this.state.pursuit.active;
    this.lastFirearmCheck = stepResponseSystem(this.state, inp, dt, this.clock.getTick(), {
      inScene: Boolean(this.activeScene),
      inInterior: false,
      colliders: NOORABAD_BUILDINGS,
      bays: NOORABAD_PROTECTED_BAYS
    });

    if (prevPursuitActive && !this.state.pursuit.active) {
      const result = this.state.pursuit.lastResult;
      if (this.quickChase) {
        // Escapes are scored from the event; an arrest or timeout ends the run with a result card.
        if (result === "caught" || result === "timeout") this.runEnd = result;
      } else if (result === "escaped") {
        this.callbacks.onToast("Escaped! Pursuit cleared.");
      } else if (result === "caught" || result === "timeout") {
        this.runner.handleEvent(
          { type: "PursuitEnded", result, tick: this.clock.getTick() },
          false
        );
        this.restoreCheckpoint();
        this.callbacks.onToast(result === "caught" ? "Detained! Restored checkpoint." : "Time expired! Restored checkpoint.");
      }
    }

    // Auto-complete drive step once player arrives stopped with party + required items (blocked during pursuit!)
    const preset = this.runner.getCurrentPreset();
    if (preset && preset.action === "drive" && !this.freeDrive) {
      const ev = evaluateActionPreset(this.state, preset);
      if (ev.ready) {
        this.completeCurrentStep();
      }
    }
  }

  handleInteractAction(): void {
    if (this.inTitle || this.activeScene || this.activeMinigame || this.clock.isPaused()) return;
    const preset = this.runner.getCurrentPreset();
    // Check if player can board directly at opening plate step without a blocking dialog
    if (preset && !this.freeDrive && preset.action !== "drive" && preset.action !== "scene") {
      const ev = evaluateActionPreset(this.state, preset);
      if (ev.ready) {
        // Opening plate check resolves inline without a blocking modal and boards directly!
        if (preset.id === "jeep.comparePlate") {
          this.state.jeep.plateInspected = true;
          this.audio.playLatch();
          this.completeCurrentStep();
          if (this.state.playerOnFoot && canBoardJeep(this.state) && tryBoardJeep(this.state)) {
            this.jeepPhysics.syncFromSim(this.state);
            this.cameraMode = "chase";
            this.callbacks.onToast("Plate NB 04 2711 matched · Boarded! Drive with Arrows or WASD");
          } else {
            this.callbacks.onToast("Plate NB 04 2711 matched · Walk to jeep & press Enter to board");
          }
          return;
        }
        if (preset.minigame) {
          this.input?.clearHeld();
          this.activeMinigame = preset.minigame;
          return;
        }
        this.completeCurrentStep();
        return;
      }
    }

    // Default contextual jeep board / exit (Enter, NumpadEnter, E)
    if (this.state.playerOnFoot) {
      if (tryBoardJeep(this.state)) {
        this.jeepPhysics.syncFromSim(this.state);
        this.cameraMode = "chase";
        this.audio.playLatch();
        this.callbacks.onToast("Boarded NB 04 2711 · Arrows / WASD drive · Enter / E exit");
      } else if (preset && preset.zoneCenter && preset.action === "inspect") {
        this.callbacks.onToast(evaluateActionPreset(this.state, preset).missingReason ?? "Walk closer");
      } else {
        this.callbacks.onToast("Walk closer to the red jeep to board");
      }
    } else {
      if (tryExitJeep(this.state, NOORABAD_BUILDINGS, NOORABAD_PROTECTED_BAYS)) {
        this.jeepPhysics.syncFromSim(this.state);
        this.cameraMode = "foot";
        this.audio.playLatch();
        this.callbacks.onToast("On foot · Enter / E near jeep to board");
      } else {
        this.callbacks.onToast(Math.abs(this.state.jeep.speed) > 1.2
          ? "Stop the jeep first to exit (Space = handbrake)" : "Doors blocked · park in a more open spot");
      }
    }
  }

  startChapter(chapterId: string, options?: { replay?: boolean }): void {
    this.audio.unlock();
    const ch = this.runner.getChapter(chapterId);
    if (!ch || this.loading || !this.runner.isChapterUnlocked(chapterId)) return;
    this.ensureGameplaySystems();
    this.leaveRun();
    const resume = !options?.replay && this.campaign?.chapterId === chapterId &&
      !this.campaign.completedChapters.includes(chapterId) &&
      this.campaign.chapterRevision === ch.revision &&
      ch.steps.some(step => step.id === this.campaign?.nextStepId)
      ? this.campaign : null;
    const start = START_PRESETS.find((s) => s.id === ch.start) ?? START_PRESETS[0];

    this.state = this.buildSimFromStart(start, ch.lead, ch.party);
    this.jeepPhysics.syncFromSim(this.state);
    this.freeDrive = false;
    this.quickChase = false;
    this.inTitle = false;
    this.activeMinigame = null;
    this.clock.setPaused(false);
    this.audio.setPaused(false);
    this.cameraMode = ch.lead === "meera" && ch.id === "naaz.wide" ? "viewfinder" : start.playerOnFoot ? "foot" : "chase";

    // Acquire versioned asset bundle lease & release previous lease cleanly
    const bundleEntry = ASSET_MANIFEST.find((a) => a.id === ch.bundle);
    const oldLease = this.activeBundleLease;
    if (bundleEntry) {
      this.assetCache.acquire(bundleEntry).then((lease) => {
        this.activeBundleLease = lease;
        oldLease?.release();
        this.assetCache.evictUnreferenced();
      });
    } else {
      oldLease?.release();
      this.activeBundleLease = null;
    }

    this.runner.startChapter(chapterId, resume?.nextStepId, {
      replay: options?.replay,
      campaignBackup: options?.replay ? this.campaign : null
    });
    if (resume) {
      this.safeCheckpoint = resume;
      this.restoreCheckpoint();
      return;
    }
    this.saveCheckpoint();
    this.beginCurrentStepEffects();
    this.audio.playProjectorStart();
    this.callbacks.onToast(`${ch.title} started`);
  }

  private leaveRun(): void {
    clearTimeout(this.recordCue);
    this.arcade.finish("quit");
    this.arcadeResult = null;
    this.runEnd = null;
    if (this.runner.getState().isReplay) this.runner.exitReplay();
    this.runner.unloadChapter();
    this.activeScene = null;
    this.callbacks.onSceneChange(null, 0);
    this.activeMinigame = null;
    this.safeCheckpoint = null;
    this.quickChase = false;
    this.renderer.resetOrbit();
  }

  showTitle(): void {
    this.leaveRun();
    this.inTitle = true;
    this.menuSound = false;
    this.clock.setPaused(false);
    this.audio.setPaused(true);
  }

  startFreeDrive(): void {
    this.leaveRun();
    this.ensureGameplaySystems();
    this.audio.unlock();
    this.freeDrive = true;
    this.quickChase = false;
    this.inTitle = false;
    this.activeScene = null;
    this.activeMinigame = null;
    this.clock.setPaused(false);
    this.audio.setPaused(false);
    this.state = this.buildSimFromStart(START_PRESETS[0], "kabir", ["meera", "raghu"]);
    seatAllParty(this.state, "kabir", ["meera", "raghu"]);
    this.state.playerOnFoot = false;
    this.state.jeep.handbrake = 0;
    this.jeepPhysics.syncFromSim(this.state);
    this.cameraMode = "chase";
    this.safeCheckpoint = this.captureSaveSnapshot();
    this.callbacks.onToast("Free Drive · Explore Noorabad");
  }

  startQuickChase(): void {
    this.leaveRun();
    this.ensureGameplaySystems();
    this.audio.unlock();
    this.freeDrive = true;
    this.quickChase = true;
    this.inTitle = false;
    this.activeScene = null;
    this.activeMinigame = null;
    this.clock.setPaused(false);
    this.audio.setPaused(false);
    this.state = this.buildSimFromStart(START_PRESETS[0], "kabir", ["meera", "raghu"]);
    // Start seated in red jeep NB 04 2711 on Pharmacy Bend clear of the speed hump, facing east
    this.state.jeep.position = { x: 34, y: 0, z: 26 };
    this.state.jeep.yaw = Math.PI / 2;
    this.state.jeep.speed = 6.0;
    this.state.jeep.handbrake = 0;
    this.state.playerOnFoot = false;
    seatAllParty(this.state, "kabir", ["meera", "raghu"]);
    this.jeepPhysics.syncFromSim(this.state);
    // Spawn strictly ONE marked police jeep pursuing from behind along the same road
    startQuickPursuit(this.state, this.clock.getTick(), { x: 16, y: 0, z: 25.2 });
    this.cameraMode = "chase";
    this.safeCheckpoint = this.captureSaveSnapshot();
    // The key or button that started the run must not also act inside it.
    this.input?.clearHeld();
    this.arcade.startRun();
    this.callbacks.onCue?.("run_start");
  }

  private beginCurrentStepEffects(): void {
    const preset = this.runner.getCurrentPreset();
    if (!preset) return;
    if (preset.action === "scene" && preset.sceneId) {
      const scene = SCENES.find((s) => s.id === preset.sceneId) ?? null;
      if (scene) {
        if (scene.cameraPreset === "cinema_screen_blank") {
          // Skip the opening scene so clicking Start drops the player straight into gameplay.
          this.state.cinemaScreenState = "blank";
          this.activeScene = scene;
          this.completeActiveScene(true);
          return;
        }
        this.activeScene = scene;
        this.sceneElapsedSec = 0;
        if (scene.cameraPreset === "film_match_cut") {
          this.state.cinemaScreenState = "film_dev_insert";
        } else if (scene.cameraPreset === "b2_screening_full") {
          this.state.cinemaScreenState = "b2_full";
          this.audio.playProjectorStart();
        }
        this.callbacks.onSceneChange(scene, 0);
      }
    }
  }

  completeActiveScene(skipped: boolean): void {
    if (!this.activeScene) return;
    const ended = this.activeScene;
    this.activeScene = null;
    this.sceneElapsedSec = 0;
    this.input?.clearHeld();
    this.callbacks.onSceneChange(null, 0);

    if (ended.cameraPreset === "balcony_reveal" || ended.cameraPreset === "river_confession") {
      const atStudio = ended.cameraPreset === "river_confession";
      this.state.jeep.position = atStudio ? { x: 150, y: 0, z: 24 } : { x: 93, y: 0, z: -98 };
      this.state.jeep.yaw = atStudio ? Math.PI / 2 : 0;
      syncSeatedActors(this.state);
      tryExitJeep(this.state,NOORABAD_BUILDINGS,NOORABAD_PROTECTED_BAYS);
      this.jeepPhysics.syncFromSim(this.state);
      this.state.playerTransform = atStudio
        ? {position:{x:152,y:0,z:24}, yaw:Math.PI/2}
        : {position:{x:93,y:0,z:-100}, yaw:0};
      this.cameraMode = atStudio ? "foot" : "viewfinder";
    }
    if (ended.id === "scene.match_cut") {
      this.state.cinemaScreenState = "credits";
      this.state.jeep.mirrorTilted = true;
      // Chapter 1 rule: real dash panel remains CLOSED!
      this.state.jeep.dashOpen = false;
    } else if (ended.id === "scene.river_confession") {
      this.state.privateAudioUnlocked = true;
    } else if (ended.id === "scene.b2_reveal") {
      this.state.naazLettersLit = 0;
      this.state.cinemaScreenState = "dark";
    }

    this.state.events.push({ type: "SceneEnded", sceneId: ended.id, skipped });
    this.completeCurrentStep();
  }

  completeCurrentStep(): void {
    if (this.inTitle || this.freeDrive || this.state.pursuit.active || this.clock.isPaused()) return;
    const runnerState = this.runner.getState();
    const step = this.runner.getCurrentStep();
    const preset = this.runner.getCurrentPreset();
    if (!step || !preset) return;

    applyPresetEffects(this.state, preset);

    // Chapter-specific physical state sync
    if (step.id === "plate") {
      this.state.jeep.plateInspected = true;
    }
    if (step.id === "strap") {
      this.state.jeep.dryCaseHasSix = true;
      seatAllParty(this.state, "kabir", ["meera", "raghu"]);
    }
    if (step.id === "take_two") {
      this.state.jeep.mirrorTilted = false;
      this.state.jeep.mirrorNotchPressed = true;
      this.state.jeep.dashOpen = true;
      this.audio.playLatch();
    }
    if (step.id === "repair") {
      this.state.jeep.earthStrapTight = true;
      this.state.jeep.starterReady = true;
      this.state.jeep.bonnetOpen = false;
      this.audio.playEngineStart();
    }
    if (step.id === "mask") {
      this.state.projectorMaskWidth = 1.0;
    }

    this.activeMinigame = null;
    const res = this.runner.handleEvent(
      {
        type: "ActionDone",
        run: runnerState.run,
        step: step.id,
        attempt: runnerState.attempt,
        route: this.state.routeChoice === "none" ? undefined : this.state.routeChoice
      },
      this.state.pursuit.active
    );

    if (res.advanced) {
      if (step.checkpointAfter) {
        this.saveCheckpoint();
        this.callbacks.onToast("Checkpoint saved");
      }
      if (res.unlocked) {
        this.callbacks.onToast(`Unlocked: ${res.unlocked}`);
      }
      if (res.finished) {
        if (!runnerState.isReplay) this.saveCheckpoint();
        this.callbacks.onToast(`${runnerState.chapter?.title ?? "Chapter"} Complete!`);
        this.showTitle();
        return;
      }
      this.beginCurrentStepEffects();
    } else if (this.state.pursuit.active) {
      this.callbacks.onToast("Clear the active pursuit first!");
    }
  }

  captureSaveSnapshot(): SaveDTO {
    const rs = this.runner.getState();
    return {
      schemaVersion: 2,
      arcId: rs.chapter?.arcId ?? "naaz",
      chapterId: rs.chapter?.id ?? "naaz.forest",
      chapterRevision: rs.chapter?.revision ?? 1,
      nextStepId: this.runner.getSafeNextStepId() || "blank",
      completedChapters: Array.from(rs.completedChapters),
      unlockedChapters: Array.from(rs.unlockedChapters),
      facts: Array.from(rs.facts),
      checkpointId: rs.lastCheckpointStepIndex !== null ? this.runner.getSafeNextStepId() : null,
      playerLead: this.state.playerLead,
      playerOnFoot: this.state.playerOnFoot,
      playerTransform: { position: { ...this.state.playerTransform.position }, yaw: this.state.playerTransform.yaw },
      jeepTransform: { position: { ...this.state.jeep.position }, yaw: this.state.jeep.yaw },
      jeepSeats: { ...this.state.jeep.seats },
      jeepFlags: {
        dashOpen: this.state.jeep.dashOpen,
        earthStrapTight: this.state.jeep.earthStrapTight,
        starterReady: this.state.jeep.starterReady,
        plateInspected: this.state.jeep.plateInspected,
        dryCaseHasSix: this.state.jeep.dryCaseHasSix,
        dryCaseHasB2: this.state.jeep.dryCaseHasB2
      },
      itemOwners: { ...this.state.itemOwners },
      weather: this.state.weather,
      timeLabel: this.state.timeLabel,
      worldSeed: this.state.worldSeed,
      routeChoice: this.state.routeChoice,
      savedAtIso: new Date().toISOString()
    };
  }

  saveCheckpoint(): void {
    this.safeCheckpoint = this.captureSaveSnapshot();
    if (!this.runner.getState().isReplay) {
      const snapshot = this.safeCheckpoint;
      this.campaign = snapshot;
      this.saveQueue = this.saveQueue.then(() => this.storage.saveCampaign(snapshot))
        .catch(() => this.callbacks.onToast("Save failed. Progress is available this session."));
    }
  }

  restoreCheckpoint(): void {
    if (this.quickChase) {
      this.startQuickChase();
      return;
    }
    const cp = this.safeCheckpoint;
    if (!cp) return;
    const run = this.runner.getState();
    const start = START_PRESETS.find(s => s.id === run.chapter?.start) ?? START_PRESETS[0];
    if (!this.freeDrive) {
      this.runner.unloadChapter();
      this.runner.startChapter(cp.chapterId, cp.nextStepId, {
        replay: run.isReplay, campaignBackup: run.campaignBackup
      });
      this.runner.setProgress(cp.completedChapters, cp.unlockedChapters, cp.facts);
    }
    this.activeMinigame = null;
    this.activeScene = null;
    this.callbacks.onSceneChange(null, 0);
    this.state = this.buildSimFromStart({
      ...start, playerOnFoot: cp.playerOnFoot, playerTransform: cp.playerTransform,
      jeepTransform: cp.jeepTransform, seats: cp.jeepSeats, jeepFlags: { ...start.jeepFlags, ...cp.jeepFlags },
      weather: cp.weather, timeLabel: cp.timeLabel, itemOwners: cp.itemOwners, facts: cp.facts
    }, cp.playerLead, this.runner.getState().chapter?.party ?? ["meera", "raghu"]);
    this.state.routeChoice = cp.routeChoice;
    this.state.worldSeed = cp.worldSeed;
    this.state.privateAudioUnlocked = this.state.facts.has("private_audio_recorded");
    this.jeepPhysics.syncFromSim(this.state);
    this.cameraMode = cp.playerOnFoot ? "foot" : "chase";
    this.renderer.resetOrbit();
    if (!this.freeDrive) this.beginCurrentStepEffects();
    this.callbacks.onToast("Restored last safe checkpoint");
  }

  cycleCamera(): void {
    const allowed: CameraMode[] = this.state.playerOnFoot
      ? ["foot", "viewfinder", "orbit"]
      : ["chase", "orbit", "occupants"];
    const cur = allowed.indexOf(this.cameraMode);
    this.cameraMode = allowed[(cur + 1) % allowed.length];
    this.renderer.resetOrbit();
  }

  togglePause(): void {
    if (this.arcadeResult) return;
    const next = !this.clock.isPaused();
    this.input?.clearHeld();
    this.clock.setPaused(next);
    this.audio.setPaused(next);
  }

  private createSnapshot(): SimulationSnapshot {
    const preset = this.runner.getCurrentPreset();
    const nearestInteractable =
      preset && !this.freeDrive && preset.action !== "scene"
        ? {
            id: preset.id,
            label: preset.label,
            labelHi: preset.labelHi,
            distance: evaluateActionPreset(this.state, preset).distance
          }
        : null;

    if (nearestInteractable && nearestInteractable.distance < 8 && preset?.id !== this.lastNearestToast) {
      this.lastNearestToast = preset?.id ?? "";
    }

    return {
      tick: this.clock.getTick(),
      activeTimeSec: this.clock.getActiveTimeSec(),
      paused: this.clock.isPaused(),
      suspended: this.clock.isSuspended(),
      weather: this.state.weather,
      rainIntensity: weatherToRainIntensity(this.state.weather),
      timeLabel: this.state.timeLabel,
      routeChoice: this.state.routeChoice,
      activeCellId: this.state.activeCellId,
      loadedCells: this.state.loadedCells,
      playerLead: this.state.playerLead,
      playerOnFoot: this.state.playerOnFoot,
      playerTransform: this.state.playerTransform,
      playerVelocity: this.state.playerVelocity,
      playerCarrying: this.state.playerCarrying,
      firearmEquipped: this.state.firearmEquipped,
      firearmAllowed: this.lastFirearmCheck.allowed,
      firearmBlockedReason: this.lastFirearmCheck.blockedReason,
      aimingAtProtected: this.lastFirearmCheck.aimingAtProtected,
      aimHitTarget: this.lastFirearmCheck.aimHitTarget,
      jeep: this.state.jeep,
      actors: this.state.actors,
      traffic: this.state.traffic,
      wildlife: this.state.wildlife,
      props: this.state.props,
      pursuit: this.state.pursuit,
      itemOwners: this.state.itemOwners,
      facts: Array.from(this.state.facts),
      lastEvents: this.state.events.splice(0, this.state.events.length),
      cameraMode: this.cameraMode,
      nearestInteractable,
      naazLettersLit: this.state.naazLettersLit,
      projectorMaskWidth: this.state.projectorMaskWidth,
      privateAudioUnlocked: this.state.privateAudioUnlocked,
      cinemaScreenState: this.state.cinemaScreenState
    };
  }

  private buildMeta(): AppMeta {
    const rs = this.runner.getState();
    const preset = this.runner.getCurrentPreset();
    const evaluation = preset
      ? evaluateActionPreset(this.state, preset)
      : { ready: false, distance: 0 };

    return {
      canBoard: canBoardJeep(this.state),
      loading: this.loading,
      resumeChapter: this.campaign?.checkpointId && !rs.completedChapters.has(this.campaign.chapterId)
        ? this.campaign.chapterId : null,
      chapterTitle: this.quickChase
        ? "Quick Chase · Noorabad"
        : this.freeDrive
        ? "Free Drive · Noorabad"
        : rs.chapter?.title ?? "Reel Run — Aakhri Show",
      chapterTitleHi: this.quickChase
        ? "क्विक चेज़ · नूराबाद"
        : this.freeDrive
        ? "मुक्त ड्राइव · नूराबाद"
        : rs.chapter?.titleHi ?? "आख़िरी शो",
      chapterId: rs.chapter?.id ?? "",
      stepId: this.runner.getCurrentStep()?.id ?? "",
      stepIndex: rs.stepIndex,
      totalSteps: rs.chapter?.steps.length ?? 0,
      preset,
      evaluation,
      completedChapters: Array.from(rs.completedChapters),
      unlockedChapters: Array.from(rs.unlockedChapters),
      isReplay: rs.isReplay,
      freeDrive: this.freeDrive,
      quickChase: this.quickChase,
      inTitle: this.inTitle,
      settings: this.settings,
      renderTier: this.qualityManager.currentTier,
      arcade: this.quickChase ? this.arcade.state : null,
      arcadeResult: this.arcadeResult,
      prefs: this.prefs,
      warmUp: this.warmUpState()
    };
  }

  dispose(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.activeBundleLease?.release();
    this.activeBundleLease = null;
    this.assetCache.evictUnreferenced();
    this.listeners.forEach((fn) => fn());
    this.input?.dispose();
    this.storyVoice.stop();
    this.jeepPhysics.dispose();
    this.audio.dispose();
    this.renderer.dispose();
  }
}
