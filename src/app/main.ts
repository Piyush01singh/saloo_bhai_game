import type { SceneDef, SimulationSnapshot } from "../contracts";
import { ALL_CHAPTERS } from "../../content";
import { GameApp, type AppMeta } from "./gameApp";
import { bindHudControls, createHud, HUD_TEMPLATE } from "./hud";
import { renderPauseMenu } from "./pauseMenu";
import { closeResultCard, renderResultCard } from "./resultCard";
import { renderMinigameOverlay } from "../presentation/minigames";
import "../presentation/styles.css";

import { ChaseDialogue } from "../presentation/chaseDialogue";
import { renderTitle, updateTitle } from "../presentation/title";

function bootstrap(): void {
  const root = document.getElementById("app")!;
  root.innerHTML = `
    <div id="viewport"></div>
    <div id="motionBlur" aria-hidden="true"></div>
    <div id="screening" hidden><img src="./bridge.webp" alt="Uncropped B2 print"></div>
    ${HUD_TEMPLATE}
    <button type="button" class="btn" id="retryAudio" hidden>Enable sound</button>
    <div id="toast" class="toast-banner" role="status" hidden></div>
    <div id="modalRoot"></div>
  `;

  const viewport = document.getElementById("viewport")!;
  const motionBlurEl = document.getElementById("motionBlur")!;
  const screening = document.getElementById("screening")!;
  const toastEl = document.getElementById("toast")!;
  const modalRoot = document.getElementById("modalRoot")!;
  const retryAudio = document.getElementById("retryAudio")!;

  let toastTimer: number | undefined;
  let currentScene: SceneDef | null = null;
  let currentSceneElapsed = 0;
  let lastModalSignature = "";

  const showToast = (message: string) => {
    toastEl.textContent = message;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => { toastEl.hidden = true; }, 3400);
  };

  const dialogue = new ChaseDialogue();
  let hud: ReturnType<typeof createHud> | null = null;

  const app = new GameApp(viewport, {
    onSceneChange(scene, elapsed) {
      currentScene = scene;
      currentSceneElapsed = elapsed;
    },
    onToast: showToast,
    onCue: (cue) => { dialogue.say(cue); },
    onMenuPad(press) {
      const target = modalRoot.querySelector<HTMLElement>(press.confirm ? "[data-pad-primary]" : "[data-pad-back]");
      if (target && !target.closest("[inert], [hidden]")) target.click();
    },
    onSnapshot(snap, meta) {
      const hideRetry = meta.inTitle || snap.paused || snap.suspended || app.audio.running || meta.settings.volumeMaster === 0;
      if (retryAudio.hidden !== hideRetry) retryAudio.hidden = hideRetry;

      const hideScreening = currentScene?.cameraPreset !== "b2_screening_full" ||
        currentSceneElapsed < 4 || currentSceneElapsed >= 14 || meta.inTitle;
      if (screening.hidden !== hideScreening) screening.hidden = hideScreening;

      const watching = Boolean(currentScene) && !meta.inTitle;
      const aiming = snap.firearmEquipped && snap.playerOnFoot && !watching && !meta.inTitle;
      root.classList.toggle("aiming", aiming);
      const equip = document.getElementById("equip") as HTMLButtonElement;
      const fire = document.getElementById("fire") as HTMLButtonElement;
      const equipText = snap.firearmEquipped ? "Stow" : snap.firearmAllowed ? "Equip" : "Protected";
      if (equip.textContent !== equipText) equip.textContent = equipText;
      equip.disabled = !snap.firearmAllowed;
      fire.hidden = !snap.firearmEquipped;
      fire.disabled = snap.aimingAtProtected || !snap.aimHitTarget;

      hud!.update(snap, meta, watching);
      hud!.blur(snap, meta, watching, motionBlurEl);

      // Voice lines: chase cues, then the line of the story scene that is playing.
      const activeMg = app.getActiveMinigame();
      const reaction = dialogue.update(
        snap,
        Boolean(meta.inTitle || meta.loading || currentScene || activeMg),
        meta.settings.volumeVoice * meta.settings.volumeMaster
      );
      if (dialogue.lastCue) {
        (window as unknown as Record<string, unknown>).__REEL_RUN_LAST_CUE__ = dialogue.lastCue;
      }
      const sceneLine = currentScene?.lines.find(
        (line) => currentSceneElapsed >= line.startSec && currentSceneElapsed < line.startSec + line.durationSec);
      hud!.subtitle(sceneLine ?? reaction, meta);

      // Modals (title / result / pause / scene skip / minigames)
      const sig = `${meta.arcadeResult?.id ?? ""}|${meta.quickChase}|${meta.loading}|${meta.resumeChapter}|${meta.completedChapters.join(",")}|${meta.inTitle}|${snap.paused}|${currentScene?.id ?? ""}|${activeMg ?? ""}|${meta.unlockedChapters.join(",")}`;
      if (sig !== lastModalSignature) {
        lastModalSignature = sig;
        renderOverlay(app, meta, snap, currentScene, activeMg, modalRoot);
        if (snap.paused && !meta.inTitle && !meta.arcadeResult) dialogue.bind(modalRoot);
      }
      if (meta.inTitle) updateTitle(modalRoot, meta);
    }
  });

  hud = createHud(root, app);
  // Lets playtest scripts stage a situation. Vite drops this from production builds.
  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__REEL_RUN_APP__ = app;
  bindHudControls(root, app);
  retryAudio.addEventListener("click", () => {
    retryAudio.blur();
    app.audio.unlock();
    app.audio.playLatch();
  });

  // Thumb controls appear on touch screens, and on the first touch of a hybrid laptop.
  const useTouch = () => {
    app.touchMode = true;
    root.classList.add("touch");
  };
  if (window.matchMedia("(pointer: coarse)").matches || window.innerWidth <= 540) useTouch();
  window.addEventListener("pointerdown", (event) => { if (event.pointerType === "touch") useTouch(); }, true);

  app.startLoop();
  // The menu is on screen before physics and characters are fetched.
  requestAnimationFrame(() => setTimeout(() => app.warmUp(), 0));
}

function renderOverlay(
  app: GameApp,
  meta: AppMeta,
  snap: SimulationSnapshot,
  scene: SceneDef | null,
  activeMg: string | null,
  root: HTMLElement
): void {
  if (meta.arcadeResult) {
    renderResultCard(root, app, meta.arcadeResult);
    return;
  }
  closeResultCard();

  if (meta.inTitle) {
    renderTitle(root, app, meta, ALL_CHAPTERS);
    return;
  }

  if (snap.paused) {
    renderPauseMenu(root, app, meta);
    return;
  }

  if (scene) {
    root.innerHTML = `
      <div class="scene-controls">
        <button type="button" id="skipSceneBtn" class="btn btn-gold" data-pad-primary>Skip Scene ▸</button>
      </div>
    `;
    root.querySelector("#skipSceneBtn")?.addEventListener("click", () => app.completeActiveScene(true));
    return;
  }

  if (activeMg && renderMinigameOverlay(app, activeMg, root)) {
    return;
  }

  root.innerHTML = "";
}

bootstrap();
