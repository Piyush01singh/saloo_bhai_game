import type { SceneDef, SimulationSnapshot } from "../contracts";
import { ALL_CHAPTERS } from "../../content";
import { GameApp, type AppMeta } from "./gameApp";
import { renderMinigameOverlay } from "../presentation/minigames";
import "../presentation/styles.css";

function renderRouteMap(snap: SimulationSnapshot): string {
  // Compact district SVG showing both Market (Sadar Bazaar) & Forest Bridge branches + connecting lane
  const mapX = (wx: number) => 12 + ((wx + 12) / 176) * 96;
  const mapY = (wz: number) => 78 - ((wz + 100) / 140) * 66;
  const px = mapX(snap.playerOnFoot ? snap.playerTransform.position.x : snap.jeep.position.x);
  const py = mapY(snap.playerOnFoot ? snap.playerTransform.position.z : snap.jeep.position.z);
  return `
    <svg viewBox="0 0 120 90">
      <rect x="0" y="0" width="120" height="90" rx="6" fill="#0d1720"/>
      <!-- Naaz -> Pharmacy -> Studio -->
      <polyline points="${mapX(0)},${mapY(0)} ${mapX(0)},${mapY(26)} ${mapX(150)},${mapY(26)} ${mapX(150)},${mapY(-56)}" fill="none" stroke="#607d8b" stroke-width="2.5"/>
      <!-- Market Route (Sadar Bazaar) -->
      <polyline points="${mapX(150)},${mapY(-56)} ${mapX(0)},${mapY(-56)} ${mapX(0)},${mapY(0)}" fill="none" stroke="#eab44c" stroke-width="2" stroke-dasharray="3,2"/>
      <!-- Forest Bridge Route -->
      <polyline points="${mapX(150)},${mapY(-56)} ${mapX(150)},${mapY(-86)} ${mapX(0)},${mapY(-86)} ${mapX(0)},${mapY(-56)}" fill="none" stroke="#5cc98f" stroke-width="2"/>
      <!-- Connecting lane -->
      <line x1="${mapX(128)}" y1="${mapY(-56)}" x2="${mapX(128)}" y2="${mapY(-86)}" stroke="#9ab0bd" stroke-width="1.5"/>
      <!-- Depot <-> Garage -->
      <line x1="${mapX(62)}" y1="${mapY(26)}" x2="${mapX(62)}" y2="${mapY(-56)}" stroke="#607d8b" stroke-width="1.8"/>
      <!-- Landmarks -->
      <circle cx="${mapX(0)}" cy="${mapY(0)}" r="3.2" fill="#ff4838"/>
      <circle cx="${mapX(150)}" cy="${mapY(24)}" r="2.6" fill="#d9c095"/>
      <circle cx="${mapX(50)}" cy="${mapY(-28)}" r="2.5" fill="#4f8bc9"/>
      <!-- Player Jeep -->
      <circle cx="${px}" cy="${py}" r="3.6" fill="#ffffff" stroke="#ff4838" stroke-width="1.5"/>
    </svg>
  `;
}

function bootstrap(): void {
  const root = document.getElementById("app")!;
  root.innerHTML = `
    <div id="viewport"></div>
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
        <div class="hud-bottom-row">
          <div class="hud-card speed-gauge">
            <span id="speedNum" class="speed-num">0</span>
            <span id="speedMeta" class="speed-unit">km/h · NB 04 2711</span>
          </div>
          <button id="actionBtn" class="prompt-pill interactive" style="display:none">
            <span class="key-cap">E</span><span id="actionLabel">Interact</span>
          </button>
          <div style="display:flex; gap:6px">
            <button id="camBtn" class="btn">Cam</button>
            <button id="hornBtn" class="btn">Horn</button>
          </div>
        </div>
        <div class="touch-controls">
          <div class="touch-group">
            <button class="touch-btn" id="tLeft">◀</button>
            <button class="touch-btn" id="tRight">▶</button>
          </div>
          <div class="touch-group">
            <button class="touch-btn" id="tAction">E</button>
            <button class="touch-btn" id="tBrake">BRK</button>
            <button class="touch-btn" id="tGas">GAS</button>
          </div>
        </div>
      </div>
    </div>
    <div id="toast" class="toast-banner" style="display:none"></div>
    <div id="modalRoot"></div>
  `;

  const viewport = document.getElementById("viewport")!;
  const objChapter = document.getElementById("objChapter")!;
  const objTitle = document.getElementById("objTitle")!;
  const objSub = document.getElementById("objSub")!;
  const miniMap = document.getElementById("miniMap")!;
  const pursuitCard = document.getElementById("pursuitCard")!;
  const subtitleBox = document.getElementById("subtitleBox")!;
  const speedNum = document.getElementById("speedNum")!;
  const actionBtn = document.getElementById("actionBtn")!;
  const actionLabel = document.getElementById("actionLabel")!;
  const toastEl = document.getElementById("toast")!;
  const modalRoot = document.getElementById("modalRoot")!;
  const camBtn = document.getElementById("camBtn")!;

  let toastTimer: number | null = null;
  let currentScene: SceneDef | null = null;
  let currentSceneElapsed = 0;
  let lastModalSignature = "";

  const showToast = (msg: string) => {
    toastEl.textContent = msg;
    toastEl.style.display = "block";
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.style.display = "none";
    }, 3200);
  };

  const app = new GameApp(viewport, {
    onSceneChange(scene, elapsed) {
      currentScene = scene;
      currentSceneElapsed = elapsed;
    },
    onToast: showToast,
    onSnapshot(snap, meta) {
      objChapter.textContent = `${meta.chapterTitle} · ${snap.timeLabel}`;
      if (meta.preset && !meta.freeDrive) {
        objTitle.textContent = meta.preset.label;
        const distTxt = meta.evaluation.distance > 2 ? ` · ${Math.round(meta.evaluation.distance)} m` : "";
        objSub.textContent = `${meta.evaluation.missingReason ?? meta.preset.prompt}${distTxt}`;
      } else {
        objTitle.textContent = meta.freeDrive ? "Explore Noorabad" : "Naaz Cinema";
        objSub.textContent = "Left-hand traffic · Pharmacy Bend · Sadar Bazaar · River Bridge";
      }

      miniMap.innerHTML = renderRouteMap(snap);
      if (snap.pursuit.active) {
        const rem = Math.max(0, Math.ceil(snap.pursuit.deadlineSec - snap.pursuit.elapsedSec));
        const stars = "★".repeat(snap.pursuit.stars) + "☆".repeat(Math.max(0, 5 - snap.pursuit.stars));
        const badges = snap.pursuit.activeServices
          .map((s) => `<span class="badge badge-${s}">${s}</span>`)
          .join(" ");
        const unseenTxt = snap.pursuit.anyObserverSeesPlayer
          ? "SPOTTED"
          : `UNSEEN ${snap.pursuit.unseenSec.toFixed(1)}s / 15s`;
        pursuitCard.style.display = "flex";
        pursuitCard.innerHTML = `
          <div>
            <div class="pursuit-stars">${stars}</div>
            <div style="font-size:0.72rem; margin-top:2px;">${badges} <span>${rem}s</span> · <span>${unseenTxt}</span></div>
          </div>
        `;
      } else {
        pursuitCard.style.display = "none";
      }
      speedNum.textContent = `${Math.round(Math.abs(snap.jeep.speed) * 3.6)}`;
      camBtn.textContent = `Cam: ${snap.cameraMode}`;

      if (!meta.inTitle && meta.preset && meta.preset.action !== "drive" && meta.preset.action !== "scene" && meta.evaluation.ready) {
        actionBtn.style.display = "flex";
        actionLabel.textContent = meta.preset.label;
      } else if (!meta.inTitle && snap.playerOnFoot) {
        actionBtn.style.display = "flex";
        actionLabel.textContent = "Board Jeep";
      } else if (!meta.inTitle && Math.abs(snap.jeep.speed) < 0.8) {
        actionBtn.style.display = "flex";
        actionLabel.textContent = "Exit Jeep";
      } else {
        actionBtn.style.display = "none";
      }

      // Subtitle rendering
      if (currentScene) {
        const line = currentScene.lines.find(
          (l) => currentSceneElapsed >= l.startSec && currentSceneElapsed <= l.startSec + l.durationSec + 0.5
        );
        if (line) {
          subtitleBox.style.display = "block";
          subtitleBox.className = `subtitle-bar subtitle-size-${meta.settings.subtitleSize}`;
          const showHi = meta.settings.subtitleLanguage === "hi" || meta.settings.subtitleLanguage === "both";
          const showEn = meta.settings.subtitleLanguage === "en" || meta.settings.subtitleLanguage === "both";
          subtitleBox.innerHTML = `
            <div class="subtitle-speaker">${line.speakerHi} · ${line.speaker}${line.privateAudio ? " (Private Audio)" : ""}</div>
            ${showHi ? `<div class="subtitle-hi">${line.hi}</div>` : ""}
            ${showEn ? `<div class="subtitle-en">${line.en}</div>` : ""}
          `;
        }
      } else {
        subtitleBox.style.display = "none";
      }

      // Modals (title / pause / scene skip / Phase 2 minigames)
      const activeMg = app.getActiveMinigame();
      const sig = `${meta.inTitle}|${snap.paused}|${currentScene?.id ?? ""}|${activeMg ?? ""}|${meta.unlockedChapters.join(",")}`;
      if (sig !== lastModalSignature) {
        lastModalSignature = sig;
        renderOverlay(app, meta, snap, currentScene, activeMg, modalRoot);
      }
    }
  });

  actionBtn.addEventListener("click", () => app.handleInteractAction());
  camBtn.addEventListener("click", () => app.cycleCamera());
  document.getElementById("pauseBtn")!.addEventListener("click", () => app.togglePause());
  document.getElementById("hornBtn")!.addEventListener("click", () => {
    app.audio.unlock();
    app.audio.playHorn(true);
  });

  // Touch controls
  const bindHold = (id: string, key: "steer" | "throttle" | "brake", val: number) => {
    const el = document.getElementById(id)!;
    el.addEventListener("pointerdown", () => {
      app.audio.unlock();
      app.input?.setTouchControl({ [key]: val });
    });
    const clear = () => app.input?.setTouchControl({ [key]: 0 });
    el.addEventListener("pointerup", clear);
    el.addEventListener("pointercancel", clear);
    el.addEventListener("pointerleave", clear);
  };
  bindHold("tLeft", "steer", 1);
  bindHold("tRight", "steer", -1);
  bindHold("tGas", "throttle", 1);
  bindHold("tBrake", "brake", 1);
  document.getElementById("tAction")!.addEventListener("click", () => app.handleInteractAction());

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
    root.innerHTML = `
      <div class="overlay-backdrop">
        <div class="modal-card">
          <div class="title-kicker">Noorabad · 11:30 PM · Arc 1</div>
          <div class="title-hero">Reel Run — Aakhri Show</div>
          <div class="title-hindi">रील रन — आख़िरी शो</div>
          <p style="font-size:0.86rem; color:#c8d3da; line-height:1.45">
            The last screening at Naaz Cinema goes blank on a shot of a forest bridge.
            The red open-top jeep in the picture has Kabir's number plate: <strong>NB 04 2711</strong>.
          </p>
          <div class="chapter-list">
            ${ALL_CHAPTERS.map((ch) => {
              const unlocked = meta.unlockedChapters.includes(ch.id);
              const done = meta.completedChapters.includes(ch.id);
              return `
                <button class="chapter-chip ${unlocked ? "" : "locked"}" data-ch="${ch.id}" ${unlocked ? "" : "disabled"}>
                  <div style="font-size:0.7rem; color:${done ? "#4ad48f" : "#eab44c"}">${done ? "Completed" : unlocked ? "Ready" : "Locked"}</div>
                  <div style="font-weight:700; font-size:0.86rem">${ch.title}</div>
                  <div style="font-size:0.75rem; color:#b0bcc4">${ch.titleHi}</div>
                </button>
              `;
            }).join("")}
          </div>
          <div class="modal-actions">
            <button id="playCh1" class="btn btn-primary">Play Chapter 1</button>
            <button id="freeDriveBtn" class="btn">Free Drive Noorabad</button>
          </div>
        </div>
      </div>
    `;
    root.querySelector("#playCh1")?.addEventListener("click", () => app.startChapter("naaz.forest"));
    root.querySelector("#freeDriveBtn")?.addEventListener("click", () => app.startFreeDrive());
    root.querySelectorAll("[data-ch]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = (btn as HTMLElement).dataset.ch!;
        const isCompleted = meta.completedChapters.includes(id);
        app.startChapter(id, { replay: isCompleted });
      });
    });
    return;
  }

  if (snap.paused) {
    root.innerHTML = `
      <div class="overlay-backdrop">
        <div class="modal-card">
          <div class="title-kicker">Paused &amp; Settings</div>
          <div style="font-size:1.25rem; font-weight:700">${meta.chapterTitle}</div>
          <div class="settings-grid">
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
              <span>Quality Tier</span>
              <select id="setQual">
                <option value="high" ${meta.settings.qualityTier === "high" ? "selected" : ""}>High</option>
                <option value="medium" ${meta.settings.qualityTier === "medium" ? "selected" : ""}>Medium</option>
                <option value="low" ${meta.settings.qualityTier === "low" ? "selected" : ""}>Low</option>
              </select>
            </div>
            <div class="settings-row">
              <span>Reduced Camera Shake</span>
              <input type="checkbox" id="setShake" ${meta.settings.reducedShake ? "checked" : ""}>
            </div>
          </div>
          <div class="modal-actions">
            <button id="resumeBtn" class="btn btn-primary">Resume</button>
            <button id="cpBtn" class="btn">Restore Checkpoint</button>
            <button id="titleBtn" class="btn">Main Menu</button>
          </div>
        </div>
      </div>
    `;
    root.querySelector("#setLang")?.addEventListener("change", (e) => app.updateSettings({ subtitleLanguage: (e.target as HTMLSelectElement).value as "both" | "hi" | "en" }));
    root.querySelector("#setSize")?.addEventListener("change", (e) => app.updateSettings({ subtitleSize: (e.target as HTMLSelectElement).value as "small" | "medium" | "large" }));
    root.querySelector("#setQual")?.addEventListener("change", (e) => app.updateSettings({ qualityTier: (e.target as HTMLSelectElement).value as "high" | "medium" | "low" }));
    root.querySelector("#setShake")?.addEventListener("change", (e) => app.updateSettings({ reducedShake: (e.target as HTMLInputElement).checked }));
    root.querySelector("#resumeBtn")?.addEventListener("click", () => app.togglePause());
    root.querySelector("#cpBtn")?.addEventListener("click", () => {
      app.restoreCheckpoint();
      app.togglePause();
    });
    root.querySelector("#titleBtn")?.addEventListener("click", () => {
      app.inTitle = true;
      app.togglePause();
    });
    return;
  }

  if (scene) {
    root.innerHTML = `
      <div style="position:fixed; right:16px; bottom:110px; z-index:20;">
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
