import type { SceneDef, SimulationSnapshot } from "../contracts";
import { ALL_CHAPTERS } from "../../content";
import { GameApp, type AppMeta } from "./gameApp";
import { renderMinigameOverlay } from "../presentation/minigames";
import "../presentation/styles.css";

import { createRouteMap } from "../presentation/routeMap";
import { ChaseDialogue } from "../presentation/chaseDialogue";
import { StoryVoice } from "../presentation/storyVoice";
import { renderTitle } from "../presentation/title";

function bootstrap(): void {
  const root = document.getElementById("app")!;
  root.innerHTML = `
    <div id="viewport"></div>
    <div id="motionBlur" aria-hidden="true"></div>
    <div id="screening" hidden><img src="./bridge.webp" alt="Uncropped B2 print"></div>
    <div id="hud" class="hud-layer">
      <div class="hud-top">
        <div class="hud-card objective-box" id="objCard">
          <div class="objective-chapter" id="objChapter">Reel Run · 11:30 PM</div>
          <div class="objective-title" id="objTitle">Aakhri Show</div>
          <div class="objective-sub" id="objSub"></div>
        </div>
        <div class="hud-top-right">
          <div class="hud-card pursuit-hud" id="pursuitCard" style="display:none"></div>
          <div class="hud-card mini-map" id="miniMap"></div>
          <button id="pauseBtn" class="btn">Esc</button>
        </div>
      </div>

      <div class="hud-bottom">
        <div id="subtitleBox" class="subtitle-bar" style="display:none"></div>
        <div id="controlsHint" class="controls-hint"></div>
        <div class="hud-bottom-row">
          <div class="hud-card speed-gauge">
            <span id="speedNum" class="speed-num">0</span>
            <span id="speedMeta" class="speed-unit">km/h · NB 04 2711</span>
          </div>
          <button id="actionBtn" class="prompt-pill interactive" style="display:none">
            <span class="key-cap" id="actionKey">Enter / E</span><span id="actionLabel">Interact</span>
          </button>
          <div style="display:flex; gap:6px">
            <button id="camBtn" class="btn">Cam</button>
            <button id="hornBtn" class="btn">Horn</button>
          </div>
        </div>
        <div id="onFootTools" hidden>
          <button class="btn" id="equip">Equip</button>
          <button class="btn" id="fire" hidden>Fire</button>
        </div>
        <div class="touch-controls">
          <div class="touch-group">
            <button class="touch-btn" id="tLeft" aria-label="Steer left">◀</button>
            <button class="touch-btn" id="tRight" aria-label="Steer right">▶</button>
          </div>
          <div class="touch-group">
            <button class="touch-btn touch-action" id="tAction" aria-label="Board or interact">USE</button>
            <button class="touch-btn" id="tStop" aria-label="Handbrake">P</button>
            <button class="touch-btn" id="tBrake" aria-label="Brake or reverse">BRK</button>
            <button class="touch-btn" id="tGas" aria-label="Accelerate">GAS</button>
          </div>
        </div>
      </div>
    </div>
    <button class="btn" id="retryAudio" hidden>Enable sound</button>
    <div id="toast" class="toast-banner" style="display:none"></div>
    <div id="modalRoot"></div>
  `;

  const viewport = document.getElementById("viewport")!;
  const motionBlurEl = document.getElementById("motionBlur")!;
  const prefersReducedMotion = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const objChapter = document.getElementById("objChapter")!;
  const objTitle = document.getElementById("objTitle")!;
  const objSub = document.getElementById("objSub")!;
  const miniMap = document.getElementById("miniMap")!;
  const updateMap = createRouteMap(miniMap);
  const hud = document.getElementById("hud")!;
  const screening = document.getElementById("screening")!;
  const footTools = document.getElementById("onFootTools")!;
  const equip = document.getElementById("equip") as HTMLButtonElement;
  const fire = document.getElementById("fire") as HTMLButtonElement;
  const gas = document.getElementById("tGas")!;
  const brake = document.getElementById("tBrake")!;
  const tAction = document.getElementById("tAction")!;
  const controlsHint = document.getElementById("controlsHint")!;
  const pursuitCard = document.getElementById("pursuitCard")!;
  const subtitleBox = document.getElementById("subtitleBox")!;
  const speedNum = document.getElementById("speedNum")!;
  const actionBtn = document.getElementById("actionBtn")!;
  const actionKey = document.getElementById("actionKey")!;
  const actionLabel = document.getElementById("actionLabel")!;
  const toastEl = document.getElementById("toast")!;
  const modalRoot = document.getElementById("modalRoot")!;
  const camBtn = document.getElementById("camBtn")!;

  let toastTimer: number | null = null;
  let currentScene: SceneDef | null = null;
  let currentSceneElapsed = 0;
  let lastModalSignature = "";

  // Dirty-checked cache to eliminate per-frame DOM churn (Phase B)
  const cache = {
    hudDisplay: "",
    screeningHidden: true,
    footHidden: true,
    equipDisabled: false,
    equipText: "",
    fireHidden: true,
    fireDisabled: false,
    aiming: false,
    watching: false,
    gasText: "",
    brakeText: "",
    tActionText: "",
    objChapter: "",
    objTitle: "",
    objSub: "",
    pursuitVisible: false,
    pursuitHtml: "",
    speedText: "",
    camText: "",
    blurOpacity: "",
    actionDisplay: "",
    actionKey: "",
    actionText: "",
    hintText: "",
    subDisplay: "",
    subClass: "",
    subHtml: ""
  };

  const showToast = (msg: string) => {
    toastEl.textContent = msg;
    toastEl.style.display = "block";
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.style.display = "none";
    }, 3400);
  };

  const dialogue = new ChaseDialogue();
  const dialogueVoice = new StoryVoice();
  let lastCueScenario = "";
  const retryAudio = document.getElementById("retryAudio")!;
  const app = new GameApp(viewport, {
    onSceneChange(scene, elapsed) {
      currentScene = scene;
      currentSceneElapsed = elapsed;
    },
    onToast: showToast,
    onSnapshot(snap, meta) {
      const hideRetry = meta.inTitle || snap.paused || snap.suspended || app.audio.running || meta.settings.volumeMaster === 0;
      if (retryAudio.hidden !== hideRetry) retryAudio.hidden = hideRetry;
      const hudDisp = meta.inTitle ? "none" : "flex";
      if (hudDisp !== cache.hudDisplay) { cache.hudDisplay = hudDisp; hud.style.display = hudDisp; }

      const scrHidden = currentScene?.cameraPreset !== "b2_screening_full" ||
        currentSceneElapsed < 4 || currentSceneElapsed >= 14 || meta.inTitle;
      if (scrHidden !== cache.screeningHidden) { cache.screeningHidden = scrHidden; screening.hidden = scrHidden; }

      const fHidden = !snap.playerOnFoot || Boolean(currentScene) || meta.inTitle;
      if (fHidden !== cache.footHidden) { cache.footHidden = fHidden; footTools.hidden = fHidden; }

      const eqDis = !snap.firearmAllowed;
      if (eqDis !== cache.equipDisabled) { cache.equipDisabled = eqDis; equip.disabled = eqDis; }
      const eqTxt = snap.firearmEquipped ? "Stow" : snap.firearmAllowed ? "Equip" : "Protected";
      if (eqTxt !== cache.equipText) { cache.equipText = eqTxt; equip.textContent = eqTxt; }

      const fiHid = !snap.firearmEquipped;
      if (fiHid !== cache.fireHidden) { cache.fireHidden = fiHid; fire.hidden = fiHid; }
      const fiDis = snap.aimingAtProtected || !snap.aimHitTarget;
      if (fiDis !== cache.fireDisabled) { cache.fireDisabled = fiDis; fire.disabled = fiDis; }

      const isAiming = snap.firearmEquipped && !fHidden;
      if (isAiming !== cache.aiming) { cache.aiming = isAiming; root.classList.toggle("aiming", isAiming); }
      const isWatching = Boolean(currentScene);
      if (isWatching !== cache.watching) { cache.watching = isWatching; hud.classList.toggle("watching", isWatching); }

      const gTxt = snap.playerOnFoot ? "▲" : "GAS";
      if (gTxt !== cache.gasText) { cache.gasText = gTxt; gas.textContent = gTxt; }
      const bTxt = snap.playerOnFoot ? "▼" : "BRK";
      if (bTxt !== cache.brakeText) { cache.brakeText = bTxt; brake.textContent = bTxt; }

      const chapTxt = `${meta.chapterTitle} · ${snap.timeLabel}`;
      if (chapTxt !== cache.objChapter) { cache.objChapter = chapTxt; objChapter.textContent = chapTxt; }

      let titleTxt = meta.quickChase ? "Evade the Police Jeep" : meta.freeDrive ? "Explore Noorabad" : "Naaz Cinema";
      let subTxt = meta.quickChase
        ? "1 marked police jeep pursuing · Break sight for 15s"
        : "Keep left · Pharmacy Bend · Sadar Bazaar · River Bridge";
      if (meta.preset && !meta.freeDrive) {
        titleTxt = meta.preset.id === "jeep.comparePlate"
          ? "Check Plate & Board Jeep"
          : meta.preset.label;
        const distTxt = !meta.evaluation.missingReason && meta.evaluation.distance > 2
          ? ` · ${Math.round(meta.evaluation.distance)} m`
          : "";
        subTxt = meta.preset.id === "jeep.comparePlate"
          ? `Press Enter / E near NB 04 2711 to confirm & board${distTxt}`
          : `${meta.evaluation.missingReason ?? meta.preset.prompt}${distTxt}`;
      }
      if (titleTxt !== cache.objTitle) { cache.objTitle = titleTxt; objTitle.textContent = titleTxt; }
      if (subTxt !== cache.objSub) { cache.objSub = subTxt; objSub.textContent = subTxt; }

      if (!meta.inTitle && !currentScene) {
        updateMap(snap, meta.freeDrive ? null : meta.preset);
      }

      if (snap.pursuit.active) {
        if (!cache.pursuitVisible) { cache.pursuitVisible = true; pursuitCard.style.display = "flex"; }
        const rem = Math.max(0, Math.ceil(snap.pursuit.deadlineSec - snap.pursuit.elapsedSec));
        const stars = "★".repeat(snap.pursuit.stars) + "☆".repeat(Math.max(0, 5 - snap.pursuit.stars));
        const badges = snap.pursuit.activeServices
          .map((s) => `<span class="badge badge-${s}">${s}</span>`)
          .join(" ");
        const unseenTxt = snap.pursuit.anyObserverSeesPlayer
          ? "SPOTTED"
          : `UNSEEN ${snap.pursuit.unseenSec.toFixed(1)}s / 15s`;
        const hold = Math.max(0, ...snap.pursuit.units.map((u) => u.arrestProgress));
        const html = `<div>${hold > 0 ? `<div>Move away · Detention ${Math.floor(hold * 100)}%</div>` : ""}<div class="pursuit-stars">${stars}</div><div style="font-size:0.72rem; margin-top:2px;">${badges} <span>${rem}s</span> · <span>${unseenTxt}</span></div></div>`;
        if (html !== cache.pursuitHtml) { cache.pursuitHtml = html; pursuitCard.innerHTML = html; }
      } else if (cache.pursuitVisible) {
        cache.pursuitVisible = false;
        cache.pursuitHtml = "";
        pursuitCard.style.display = "none";
      }

      const spdKmh = Math.round(Math.abs(snap.jeep.speed) * 3.6);
      const spdTxt = `${spdKmh}`;
      if (spdTxt !== cache.speedText) { cache.speedText = spdTxt; speedNum.textContent = spdTxt; }
      const blurAllowed = !prefersReducedMotion && !meta.settings.reducedShake && meta.settings.motionBlur !== false && !meta.inTitle && !currentScene && !snap.playerOnFoot && !snap.paused && meta.renderTier !== "low";
      const blurAmt = blurAllowed && spdKmh > 16 ? Math.min(0.9, (spdKmh - 16) / 42) : 0;
      const blurStr = blurAmt.toFixed(2);
      if (blurStr !== cache.blurOpacity) { cache.blurOpacity = blurStr; motionBlurEl.style.opacity = blurStr; }
      const cTxt = `Cam: ${snap.cameraMode}`;
      if (cTxt !== cache.camText) { cache.camText = cTxt; camBtn.textContent = cTxt; }

      let actDisp = "none";
      let actKey = "Enter / E";
      let actLbl = "";
      let tActTxt = "USE";
      if (!meta.inTitle && !currentScene) {
        if (!meta.freeDrive && meta.preset && meta.preset.id === "jeep.comparePlate" && (meta.evaluation.ready || meta.canBoard)) {
          actDisp = "flex";
          actLbl = "Check Plate & Board Jeep";
          tActTxt = "BOARD";
        } else if (!meta.freeDrive && meta.preset && meta.preset.action !== "drive" && meta.preset.action !== "scene" && meta.evaluation.ready) {
          actDisp = "flex";
          actLbl = meta.preset.label;
          tActTxt = "DO";
        } else if (meta.canBoard) {
          actDisp = "flex";
          actLbl = "Board Jeep";
          tActTxt = "BOARD";
        } else if (!snap.playerOnFoot && Math.abs(snap.jeep.speed) <= 1.2) {
          actDisp = "flex";
          actLbl = "Exit Jeep";
          tActTxt = "EXIT";
        }
      }
      if (actDisp !== cache.actionDisplay) { cache.actionDisplay = actDisp; actionBtn.style.display = actDisp; }
      if (actKey !== cache.actionKey) { cache.actionKey = actKey; actionKey.textContent = actKey; }
      if (actLbl !== cache.actionText) { cache.actionText = actLbl; actionLabel.textContent = actLbl; }
      if (tActTxt !== cache.tActionText) { cache.tActionText = tActTxt; tAction.textContent = tActTxt; }

      const hTxt = meta.inTitle || currentScene
        ? ""
        : snap.playerOnFoot
        ? "Arrows / WASD walk · Shift jog · Enter / E near jeep to board"
        : "↑↓ / WS drive & reverse · ←→ / AD steer · Space handbrake · Enter / E exit";
      if (hTxt !== cache.hintText) { cache.hintText = hTxt; controlsHint.textContent = hTxt; }

      // Keep event-driven chase dialogue & audio triggers running with on-screen subtitles removed.
      // When no custom audio clip is uploaded for a scenario, play via local installed TTS voice only.
      const activeMg = app.getActiveMinigame();
      const reaction = dialogue.update(
        snap,
        Boolean(meta.inTitle || meta.loading || currentScene || activeMg),
        meta.settings.volumeVoice * meta.settings.volumeMaster
      );
      if (reaction) {
        if (reaction.scenario !== lastCueScenario) {
          lastCueScenario = reaction.scenario;
          const useTts = !dialogue.hasActiveClip();
          const spokeTts = useTts
            ? dialogueVoice.update(
                { id: reaction.scenario, startSec: 0, durationSec: 4.5, speaker: reaction.speaker, speakerHi: reaction.speakerHi, hi: reaction.hi, en: reaction.en, privateAudio: false },
                meta.settings
              )
            : false;
          (window as unknown as Record<string, unknown>).__REEL_RUN_LAST_CUE__ = {
            scenario: reaction.scenario,
            speaker: reaction.speaker,
            hi: reaction.hi,
            en: reaction.en,
            hasLocalClip: dialogue.hasActiveClip(),
            spokenViaTts: spokeTts
          };
        }
      } else {
        lastCueScenario = "";
        dialogueVoice.stop();
      }
      if (cache.subDisplay !== "none") {
        cache.subDisplay = "none";
        cache.subHtml = "";
        subtitleBox.innerHTML = "";
        subtitleBox.style.display = "none";
      }

      // Modals (title / pause / scene skip / minigames)
      const sig = `${meta.loading}|${meta.resumeChapter}|${meta.completedChapters.join(",")}|${meta.inTitle}|${snap.paused}|${currentScene?.id ?? ""}|${activeMg ?? ""}|${meta.unlockedChapters.join(",")}`;
      if (sig !== lastModalSignature) {
        lastModalSignature = sig;
        renderOverlay(app, meta, snap, currentScene, activeMg, modalRoot);
        if (snap.paused && !meta.inTitle) dialogue.bind(modalRoot);
      }
    }
  });

  // Blur buttons on click so Enter/Space never accidentally re-triggers a HUD button!
  const clickBlur = (el: HTMLElement, fn: () => void) => {
    el.addEventListener("click", () => {
      el.blur();
      fn();
    });
  };
  clickBlur(retryAudio, () => {
    app.audio.unlock();
    app.audio.playLatch();
  });
  clickBlur(equip, () => app.input?.triggerAction("firearmToggle"));
  clickBlur(fire, () => app.input?.triggerAction("firearmFire"));
  clickBlur(actionBtn, () => app.handleInteractAction());
  clickBlur(camBtn, () => app.cycleCamera());
  clickBlur(document.getElementById("pauseBtn")!, () => app.togglePause());
  clickBlur(document.getElementById("hornBtn")!, () => {
    app.audio.unlock();
    app.audio.playHorn(true);
  });

  // Touch controls
  const bindHold = (id: string, key: "steer" | "throttle" | "brake" | "handbrake", val: number) => {
    const el = document.getElementById(id)!;
    el.addEventListener("pointerdown", (event) => {
      el.setPointerCapture(event.pointerId);
      app.audio.unlock();
      app.input?.setTouchControl({ [key]: val });
    });
    const clear = () => app.input?.setTouchControl({ [key]: 0 });
    el.addEventListener("pointerup", clear);
    el.addEventListener("pointercancel", clear);
    el.addEventListener("lostpointercapture", clear);
  };
  bindHold("tLeft", "steer", 1);
  bindHold("tRight", "steer", -1);
  bindHold("tGas", "throttle", 1);
  bindHold("tBrake", "brake", 1);
  bindHold("tStop", "handbrake", 1);
  tAction.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    app.audio.unlock();
    app.handleInteractAction();
  });

  app.startLoop();
}

function renderOverlay(
  app: GameApp,
  meta: AppMeta,
  snap: SimulationSnapshot,
  scene: SceneDef | null,
  activeMg: string | null,
  root: HTMLElement
): void {
  if (meta.inTitle) {
    renderTitle(root, app, meta, ALL_CHAPTERS);
    return;
  }

  if (snap.paused) {
    const volumes = [
      ["volumeMaster", "Master volume"],
      ["volumeAmbience", "Rain and road"],
      ["volumeVoice", "Dialogue"]
    ] as const;
    root.innerHTML = `
      <div class="overlay-backdrop">
        <div class="modal-card">
          <div class="title-kicker">Paused &amp; Settings</div>
          <div style="font-size:1.25rem; font-weight:700">${meta.chapterTitle}</div>
          <div class="settings-grid">
            ${volumes.map(([id, label]) => `<label class="settings-row">${label}
              <input type="range" min="0" max="100" id="${id}" value="${Math.round(meta.settings[id] * 100)}">
            </label>`).join("")}
            <label class="settings-row">Read story dialogue aloud
              <input type="checkbox" id="storyVoice" ${meta.settings.storyVoice !== false ? "checked" : ""}>
            </label>
            <small>Uses installed Hindi or English voices when available. Private scenes stay subtitled.</small>
            <div class="settings-row">
              <span>Subtitles</span>
              <select id="setLang">
                <option value="both" ${meta.settings.subtitleLanguage === "both" ? "selected" : ""}>Hindi + English</option>
                <option value="hi" ${meta.settings.subtitleLanguage === "hi" ? "selected" : ""}>Hindi Only</option>
                <option value="en" ${meta.settings.subtitleLanguage === "en" ? "selected" : ""}>English Only</option>
              </select>
            </div>
            <div class="settings-row">
              <span>Subtitle Size</span>
              <select id="setSize">
                <option value="small" ${meta.settings.subtitleSize === "small" ? "selected" : ""}>Small</option>
                <option value="medium" ${meta.settings.subtitleSize === "medium" ? "selected" : ""}>Medium</option>
                <option value="large" ${meta.settings.subtitleSize === "large" ? "selected" : ""}>Large</option>
              </select>
            </div>
            <div class="settings-row">
              <label for="setQual">Graphics quality</label>
              <select id="setQual">
                <option value="auto" ${meta.settings.adaptiveQuality ? "selected" : ""}>Auto · ${meta.renderTier}</option>
                <option value="high" ${!meta.settings.adaptiveQuality && meta.settings.qualityTier === "high" ? "selected" : ""}>High</option>
                <option value="medium" ${!meta.settings.adaptiveQuality && meta.settings.qualityTier === "medium" ? "selected" : ""}>Medium</option>
                <option value="low" ${!meta.settings.adaptiveQuality && meta.settings.qualityTier === "low" ? "selected" : ""}>Low</option>
              </select>
            </div>
            <div class="settings-row">
              <span>Reduced Camera Shake</span>
              <input type="checkbox" id="setShake" ${meta.settings.reducedShake ? "checked" : ""}>
            </div>
            <div class="settings-row">
              <span>Speed Peripheral Blur</span>
              <input type="checkbox" id="setBlur" ${meta.settings.motionBlur !== false ? "checked" : ""}>
            </div>
            <details class="reaction-settings">
              <summary>Chase &amp; scenario audio (6 slots)</summary>
              <label class="settings-row">Enable local voice clips<input id="reactionMasterToggle" type="checkbox" checked></label>
              <div id="scenarioAudioList" class="scenario-audio-list"></div>
              <small>Separate local clips saved on this device · 2 MB max · first 8 seconds · fictional Kabir only</small>
            </details>
          </div>
          <div class="modal-actions">
            <button id="resumeBtn" class="btn btn-primary">Resume</button>
            <button id="cpBtn" class="btn">Restore Checkpoint</button>
            <button id="titleBtn" class="btn">Main Menu</button>
          </div>
          <div style="font-size:0.68rem; color:#9aa8b2; border-top:1px solid rgba(255,255,255,0.1); padding-top:8px;">
            Tribute photo: <a href="https://commons.wikimedia.org/wiki/File:Salman_Khan.jpg" target="_blank" rel="noopener" style="color:#eab44c">Bollywood Hungama</a> (CC BY 3.0) · Cast: <a href="https://grab3d.com/models/characters/" target="_blank" rel="noopener" style="color:#eab44c">Grab3D</a> (CC0) · Fallback: <a href="https://vinish.dev/free-3d-models/casual-people" target="_blank" rel="noopener" style="color:#eab44c">Vinish</a> (CC BY 4.0)
          </div>
        </div>
      </div>
    `;
    for (const [id] of volumes) {
      const slider = root.querySelector<HTMLInputElement>("#" + id)!;
      const onChange = () => app.updateSettings({ [id]: slider.valueAsNumber / 100 });
      slider.oninput = onChange;
      slider.onchange = onChange;
    }
    root.querySelector("#storyVoice")?.addEventListener("change", e =>
      app.updateSettings({ storyVoice: (e.target as HTMLInputElement).checked }));
    root.querySelector("#setLang")?.addEventListener("change", (e) => app.updateSettings({ subtitleLanguage: (e.target as HTMLSelectElement).value as "both" | "hi" | "en" }));
    root.querySelector("#setSize")?.addEventListener("change", (e) => app.updateSettings({ subtitleSize: (e.target as HTMLSelectElement).value as "small" | "medium" | "large" }));
    root.querySelector("#setQual")?.addEventListener("change", (e) => {
      const tier = (e.target as HTMLSelectElement).value;
      if (tier === "auto") app.updateSettings({ adaptiveQuality: true, qualityTier: "medium" });
      else if (tier === "low" || tier === "medium" || tier === "high") {
        app.updateSettings({ adaptiveQuality: false, qualityTier: tier });
      }
    });
    root.querySelector("#setShake")?.addEventListener("change", (e) => app.updateSettings({ reducedShake: (e.target as HTMLInputElement).checked }));
    root.querySelector("#setBlur")?.addEventListener("change", (e) => app.updateSettings({ motionBlur: (e.target as HTMLInputElement).checked }));
    root.querySelector("#resumeBtn")?.addEventListener("click", () => app.togglePause());
    root.querySelector("#cpBtn")?.addEventListener("click", () => {
      app.togglePause();
      app.restoreCheckpoint();
    });
    root.querySelector("#titleBtn")?.addEventListener("click", () => {
      app.showTitle();
    });
    return;
  }

  if (scene) {
    root.innerHTML = `
      <div class="scene-controls">
        <button id="skipSceneBtn" class="btn btn-gold">Skip Scene ▸</button>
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
