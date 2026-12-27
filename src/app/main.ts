import type { CameraMode, SimulationSnapshot } from "../contracts";
import { FixedClock, createDefaultItemOwners, createInitialPursuitState, weatherToRainIntensity, type SimCoreState } from "../simulation";
import { stepActorsSystem, tryBoardJeep, tryExitJeep } from "../systems/actors";
import { stepJeepPhysics, stepTrafficSystem } from "../systems/vehicles";
import {
  NOORABAD_BUILDINGS,
  NOORABAD_PROTECTED_BAYS,
  NOORABAD_SPEED_HUMPS,
  createDefaultJeep,
  createInitialActors,
  createInitialTraffic,
  createInitialWildlife,
  stepWorldSystem
} from "../systems/world";
import { ProceduralAudio } from "../presentation/audio";
import { InputController } from "../presentation/input";
import { NoorabadRenderer } from "../presentation/renderer";
import "../presentation/styles.css";

const CAMERA_MODES: CameraMode[] = ["chase", "orbit", "occupants", "foot", "viewfinder"];

function createPhase1State(): SimCoreState {
  const jeep = createDefaultJeep();
  jeep.handbrake = 0;
  return {
    playerLead: "kabir",
    playerOnFoot: false,
    playerTransform: { position: { ...jeep.position }, yaw: jeep.yaw },
    playerVelocity: { x: 0, y: 0, z: 0 },
    playerCarrying: null,
    firearmEquipped: false,
    weather: "rain",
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
    facts: new Set<string>(),
    events: [],
    worldSeed: 1994,
    naazLettersLit: 4,
    projectorMaskWidth: 0.65,
    privateAudioUnlocked: false,
    cinemaScreenState: "blank"
  };
}

function buildSnapshot(state: SimCoreState, clock: FixedClock, cameraMode: CameraMode): SimulationSnapshot {
  return {
    tick: clock.getTick(),
    activeTimeSec: clock.getActiveTimeSec(),
    paused: clock.isPaused(),
    suspended: clock.isSuspended(),
    weather: state.weather,
    rainIntensity: weatherToRainIntensity(state.weather),
    timeLabel: state.timeLabel,
    routeChoice: state.routeChoice,
    activeCellId: state.activeCellId,
    loadedCells: state.loadedCells,
    playerLead: state.playerLead,
    playerOnFoot: state.playerOnFoot,
    playerTransform: state.playerTransform,
    playerVelocity: state.playerVelocity,
    playerCarrying: state.playerCarrying,
    firearmEquipped: state.firearmEquipped,
    firearmAllowed: false,
    firearmBlockedReason: null,
    aimingAtProtected: false,
    aimHitTarget: null,
    jeep: state.jeep,
    actors: state.actors,
    traffic: state.traffic,
    wildlife: state.wildlife,
    pursuit: state.pursuit,
    itemOwners: state.itemOwners,
    facts: Array.from(state.facts),
    lastEvents: state.events.splice(0, state.events.length),
    cameraMode,
    nearestInteractable: null,
    naazLettersLit: state.naazLettersLit,
    projectorMaskWidth: state.projectorMaskWidth,
    privateAudioUnlocked: state.privateAudioUnlocked,
    cinemaScreenState: state.cinemaScreenState
  };
}

function bootstrap(): void {
  const app = document.getElementById("app")!;
  app.innerHTML = `
    <div id="viewport"></div>
    <div class="hud-layer">
      <div class="hud-top">
        <div class="hud-card objective-box">
          <div class="objective-chapter">Phase 1 · Prove the Street · 11:30 PM</div>
          <div class="objective-title">Naaz Cinema → Pharmacy Bend</div>
          <div class="objective-sub">Drive left past the shuttered pharmacy. E boards/exits jeep, C cycles camera.</div>
        </div>
        <div class="hud-top-right">
          <button id="camBtn" class="btn">Cam: Chase</button>
          <button id="modeBtn" class="btn">Exit Jeep (E)</button>
        </div>
      </div>
      <div class="hud-bottom">
        <div class="hud-bottom-row">
          <div class="hud-card speed-gauge">
            <span id="speedVal" class="speed-num">0</span>
            <span class="speed-unit">km/h · NB 04 2711</span>
          </div>
          <div class="touch-controls">
            <div class="touch-group">
              <button class="touch-btn" id="tLeft">◀</button>
              <button class="touch-btn" id="tRight">▶</button>
            </div>
            <div class="touch-group">
              <button class="touch-btn" id="tBrake">BRK</button>
              <button class="touch-btn" id="tGas">GAS</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  const viewport = document.getElementById("viewport")!;
  const renderer = new NoorabadRenderer();
  renderer.mount(viewport);

  const audio = new ProceduralAudio();
  const input = new InputController(viewport);
  const clock = new FixedClock();
  const state = createPhase1State();
  let cameraMode: CameraMode = "chase";

  const speedEl = document.getElementById("speedVal")!;
  const camBtn = document.getElementById("camBtn")!;
  const modeBtn = document.getElementById("modeBtn")!;

  camBtn.addEventListener("click", () => {
    audio.unlock();
    const idx = (CAMERA_MODES.indexOf(cameraMode) + 1) % CAMERA_MODES.length;
    cameraMode = CAMERA_MODES[idx];
    camBtn.textContent = `Cam: ${cameraMode}`;
  });
  modeBtn.addEventListener("click", () => {
    audio.unlock();
    input.triggerAction("interact");
  });

  // Touch bindings
  const bindHold = (id: string, key: "steer" | "throttle" | "brake", val: number) => {
    const el = document.getElementById(id)!;
    el.addEventListener("pointerdown", () => {
      audio.unlock();
      input.setTouchControl({ [key]: val });
    });
    const clear = () => input.setTouchControl({ [key]: 0 });
    el.addEventListener("pointerup", clear);
    el.addEventListener("pointercancel", clear);
    el.addEventListener("pointerleave", clear);
  };
  bindHold("tLeft", "steer", 1);
  bindHold("tRight", "steer", -1);
  bindHold("tGas", "throttle", 1);
  bindHold("tBrake", "brake", 1);

  window.addEventListener("resize", () => renderer.resize(window.innerWidth, window.innerHeight));
  document.addEventListener("visibilitychange", () => {
    const hidden = document.visibilityState === "hidden";
    clock.setSuspended(hidden);
    audio.setPaused(hidden);
  });

  let lastMs = performance.now();
  const frame = (nowMs: number) => {
    const dtReal = (nowMs - lastMs) / 1000;
    lastMs = nowMs;
    const steps = clock.advance(dtReal);

    for (let i = 0; i < steps; i++) {
      const inp = input.consume();
      if (inp.cameraCyclePressed) {
        const idx = (CAMERA_MODES.indexOf(cameraMode) + 1) % CAMERA_MODES.length;
        cameraMode = CAMERA_MODES[idx];
        camBtn.textContent = `Cam: ${cameraMode}`;
      }
      if (inp.lookDeltaX || inp.lookDeltaY) {
        renderer.addOrbitDelta(inp.lookDeltaX, inp.lookDeltaY);
      }
      if (inp.interactPressed) {
        audio.unlock();
        if (state.playerOnFoot) {
          tryBoardJeep(state);
        } else {
          tryExitJeep(state, NOORABAD_BUILDINGS, NOORABAD_PROTECTED_BAYS);
        }
        modeBtn.textContent = state.playerOnFoot ? "Board Jeep (E)" : "Exit Jeep (E)";
      }

      stepWorldSystem(state, 1 / 60);
      stepJeepPhysics(state, {
        dt: 1 / 60,
        input: inp,
        colliders: NOORABAD_BUILDINGS,
        bays: NOORABAD_PROTECTED_BAYS,
        speedHumps: NOORABAD_SPEED_HUMPS
      });
      stepActorsSystem(state, inp, 1 / 60, NOORABAD_BUILDINGS, NOORABAD_PROTECTED_BAYS);
      stepTrafficSystem(state, 1 / 60);
    }

    const snap = buildSnapshot(state, clock, cameraMode);
    renderer.render(snap, clock.getAlpha());
    audio.update(snap);
    speedEl.textContent = `${Math.round(Math.abs(snap.jeep.speed) * 3.6)}`;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

bootstrap();
