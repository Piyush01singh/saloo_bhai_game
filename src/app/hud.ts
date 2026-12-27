import type { SimulationSnapshot } from "../contracts";
import { nextHints, type HintId } from "../arcade/hints";
import { COMBO_HOLD_SEC } from "../arcade/run";
import { createRouteMap } from "../presentation/routeMap";
import type { AppMeta, GameApp } from "./gameApp";
import { formatNumber, reducedMotion } from "./html";

const icon = (path: string) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;

// 270 degrees of a radius-50 circle, opening downwards.
const ARC = "M24.6 95.4A50 50 0 1 1 95.4 95.4";
const ARC_LENGTH = 235.6;
const RING_LENGTH = 113.1;

export const HUD_TEMPLATE = `
  <div id="hud" class="hud-layer">
    <div class="hud-top">
      <div class="hud-left">
        <div class="hud-card objective-box" id="objCard">
          <div class="objective-chapter" id="objChapter"></div>
          <div class="objective-title" id="objTitle"></div>
          <div class="objective-sub" id="objSub"></div>
        </div>
        <div class="score-panel" id="scorePanel" hidden>
          <strong id="scoreNum">0</strong>
          <span><em id="multNum"></em> <span id="distNum"></span></span>
          <div class="combo" id="combo" hidden><b id="comboNum"></b><i id="comboBar"></i></div>
        </div>
      </div>
      <div class="pursuit-hud" id="pursuitCard" hidden>
        <div class="ring">
          <svg viewBox="0 0 44 44" aria-hidden="true"><circle class="track" cx="22" cy="22" r="18"/><circle id="ringFill" class="fill" cx="22" cy="22" r="18"/></svg>
          <b id="ringText"></b>
        </div>
        <div>
          <div class="pursuit-stars" id="stars"></div>
          <div class="pursuit-text" id="pursuitText"></div>
          <div class="arrest" id="arrest" hidden><i id="arrestBar"></i></div>
        </div>
      </div>
      <div class="hud-top-right">
        <button type="button" id="hornBtn" class="icon-btn" aria-label="Horn">HORN</button>
        <button type="button" id="camBtn" class="icon-btn" aria-label="Change camera">${icon('<path d="M3 8h4l2-3h6l2 3h4v11H3Z"/><circle cx="12" cy="13" r="3.5"/>')}</button>
        <button type="button" id="pauseBtn" class="icon-btn" aria-label="Pause">${icon('<path d="M9 5v14M15 5v14"/>')}</button>
      </div>
    </div>

    <div id="popups" aria-live="polite"></div>

    <div class="hud-bottom">
      <div id="hints" aria-live="polite"></div>
      <button type="button" id="actionBtn" class="prompt-pill" hidden>
        <span class="key-cap">E</span><span id="actionLabel">Interact</span>
      </button>
      <div class="hud-bottom-row">
        <div class="mini-map" id="miniMap"></div>
        <div id="onFootTools" hidden>
          <button type="button" class="btn" id="equip">Equip</button>
          <button type="button" class="btn" id="fire" hidden>Fire</button>
        </div>
        <div class="speedo" id="speedo">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <path class="rpm-track" d="${ARC}"/><path id="rpmArc" class="rpm-fill" d="${ARC}"/>
          </svg>
          <span id="speedNum">0</span><small>km/h</small>
          <div class="meter nitro" id="nitro" hidden><i id="nitroBar"></i><small>Nitro</small></div>
          <div class="meter damage" id="damage" hidden><i id="damageBar"></i><small>Damage</small></div>
        </div>
      </div>
      <div class="touch-controls">
        <div class="steer-pad" id="tSteer" aria-label="Steering: slide left or right"><span>◀</span><i></i><span>▶</span></div>
        <div class="touch-group">
          <button type="button" class="touch-btn t-use" id="tAction" aria-label="Board or interact">USE</button>
          <button type="button" class="touch-btn t-drift" id="tStop" aria-label="Drift (handbrake)">DRIFT</button>
          <button type="button" class="touch-btn t-nitro" id="tNitro" aria-label="Nitro">N₂O</button>
          <button type="button" class="touch-btn t-brake" id="tBrake" aria-label="Brake or reverse">BRK</button>
          <button type="button" class="touch-btn t-gas" id="tGas" aria-label="Accelerate">GAS</button>
        </div>
      </div>
    </div>
  </div>
  <div id="subtitleBox" class="subtitle-bar" role="status" hidden><b></b><span></span><small></small></div>`;

export interface VoiceLine {
  speaker: string;
  speakerHi: string;
  hi: string;
  en: string;
}

const KEY_HINTS: Record<HintId, [string[], string]> = {
  gas: [["↑", "W"], "Gas"],
  steer: [["←", "→"], "Steer"],
  drift: [["Space"], "Drift"],
  nitro: [["Shift"], "Nitro"]
};

const TOUCH_HINTS: Record<HintId, [string, string, string]> = {
  gas: ["👍", "Hold GAS", "tGas"],
  steer: ["↔", "Slide to steer", "tSteer"],
  drift: ["👍", "Hold DRIFT", "tStop"],
  nitro: ["👍", "Tap N₂O", "tNitro"]
};

export function createHud(root: HTMLElement, app: GameApp) {
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!;
  const hud = $("hud");
  const updateMap = createRouteMap($("miniMap"));
  const subtitle = $("subtitleBox");
  const popups = $("popups");
  const hints = $("hints");
  const rpmArc = root.querySelector<SVGPathElement>("#rpmArc")!;
  const ringFill = root.querySelector<SVGCircleElement>("#ringFill")!;
  rpmArc.style.strokeDasharray = `${ARC_LENGTH}`;
  ringFill.style.strokeDasharray = `${RING_LENGTH}`;

  // Only touch the DOM when a value changes.
  const seen = new Map<string, string>();
  const changed = (key: string, value: string) => {
    if (seen.get(key) === value) return false;
    seen.set(key, value);
    return true;
  };
  const text = (id: string, value: string) => { if (changed(`t:${id}`, value)) $(id).textContent = value; };
  const show = (id: string, on: boolean) => { if (changed(`h:${id}`, String(on))) $(id).hidden = !on; };
  const scale = (id: string, value: number) => {
    const v = Math.max(0, Math.min(1, value)).toFixed(3);
    if (changed(`s:${id}`, v)) $(id).style.transform = `scaleX(${v})`;
  };

  const shownPopups = new Map<number, HTMLElement>();
  let drivingSec = 0;
  let lastTime = 0;
  let lastSpeed = 0;

  const rumble = (strength: number) => {
    if (!app.prefs.vibration) return;
    const ms = Math.round(25 + strength * 90);
    try {
      navigator.vibrate?.(ms);
      for (const pad of navigator.getGamepads?.() ?? []) {
        void pad?.vibrationActuator?.playEffect("dual-rumble", { duration: ms, strongMagnitude: strength, weakMagnitude: strength });
      }
    } catch {
      // Unsupported or blocked until the player has interacted.
    }
  };

  const feedback = (snap: SimulationSnapshot) => {
    let hit = 0;
    for (const e of snap.lastEvents) if (e.type === "VehicleImpact") hit = Math.max(hit, e.strength);
    // Without impact events, a sudden loss of speed is the crash.
    if (!hit && Math.abs(lastSpeed) - Math.abs(snap.jeep.speed) > 3) hit = 0.6;
    lastSpeed = snap.jeep.speed;
    if (hit > 0.15) rumble(Math.min(1, hit));
  };

  const updatePopups = (meta: AppMeta) => {
    const list = meta.arcade?.popups ?? [];
    const live = new Set(list.map((p) => p.id));
    for (const [id, el] of shownPopups) {
      if (live.has(id)) continue;
      el.remove();
      shownPopups.delete(id);
    }
    for (const p of list) {
      if (shownPopups.has(p.id)) continue;
      const el = document.createElement("div");
      el.className = p.points < 0 ? "popup bad" : p.points ? "popup" : "popup note";
      el.append(p.label);
      if (p.points) {
        const points = document.createElement("b");
        points.textContent = `${p.points > 0 ? "+" : "−"}${formatNumber(Math.abs(p.points))}`;
        el.append(points);
      }
      popups.append(el);
      shownPopups.set(p.id, el);
    }
  };

  const updateHints = (snap: SimulationSnapshot, playing: boolean, dt: number) => {
    const used = app.input?.takeUsed() ?? [];
    const driving = playing && !snap.playerOnFoot && !snap.paused;
    if (driving) drivingSec += dt;
    if (driving && used.some((c) => !app.prefs.learned[c])) {
      const learned = { ...app.prefs.learned };
      for (const c of used) learned[c] = true;
      app.updatePrefs({ learned });
    }
    const due = driving
      ? nextHints(app.prefs.learned, {
          drivingSec,
          hasNitro: snap.jeep.nitro !== undefined,
          autoAccelerate: app.input?.autoAccelerate ?? false
        })
      : [];
    const key = `${app.touchMode}|${due.join()}`;
    if (!changed("hints", key)) return;
    for (const el of root.querySelectorAll(".hint-glow")) el.classList.remove("hint-glow");
    hints.replaceChildren(...due.map((id) => {
      const chip = document.createElement("div");
      chip.className = "hint";
      const [caps, label] = app.touchMode ? [[TOUCH_HINTS[id][0]], TOUCH_HINTS[id][1]] : KEY_HINTS[id];
      for (const cap of caps) {
        const kbd = document.createElement("kbd");
        kbd.textContent = cap;
        chip.append(kbd);
      }
      chip.append(label);
      if (app.touchMode) root.querySelector(`#${TOUCH_HINTS[id][2]}`)?.classList.add("hint-glow");
      return chip;
    }));
  };

  const updatePursuit = (snap: SimulationSnapshot, meta: AppMeta) => {
    const p = snap.pursuit;
    const between = !p.active && meta.quickChase && Boolean(meta.arcade);
    show("pursuitCard", p.active || between);
    if (!p.active) {
      if (!between) return;
      text("stars", "");
      text("ringText", "✓");
      text("pursuitText", "CLEAR · next wave coming");
      show("arrest", false);
      if (changed("ring", "1")) ringFill.style.strokeDashoffset = "0";
      if (changed("state", "clear")) $("pursuitCard").dataset.state = "clear";
      return;
    }
    const hold = Math.max(0, ...p.units.map((u) => u.arrestProgress));
    const hiding = !p.anyObserverSeesPlayer && p.unseenSec > 0;
    const state = hold > 0 ? "arrest" : hiding ? "hiding" : "spotted";
    if (changed("state", state)) $("pursuitCard").dataset.state = state;
    const progress = Math.min(1, p.unseenSec / p.escapeThresholdSec);
    const offset = (RING_LENGTH * (1 - progress)).toFixed(1);
    if (changed("ring", offset)) ringFill.style.strokeDashoffset = offset;
    text("stars", "★".repeat(p.stars) + "☆".repeat(Math.max(0, 5 - p.stars)));
    const left = Math.max(0, Math.ceil(p.deadlineSec - p.elapsedSec));
    text("ringText", hiding ? String(Math.ceil(p.escapeThresholdSec - p.unseenSec)) : "!");
    const wildlife = p.activeServices.includes("ranger") ? " · rescue called" : "";
    text("pursuitText", (state === "arrest" ? "MOVE! They are grabbing you" : hiding ? "HIDING · stay out of sight" : "SPOTTED · break their view") +
      ` · ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}${wildlife}`);
    show("arrest", hold > 0);
    if (hold > 0) scale("arrestBar", hold);
  };

  return {
    update(snap: SimulationSnapshot, meta: AppMeta, scene: boolean): void {
      const dt = Math.max(0, Math.min(0.1, snap.activeTimeSec - lastTime));
      lastTime = snap.activeTimeSec;
      if (changed("hud", String(meta.inTitle))) hud.style.display = meta.inTitle ? "none" : "flex";
      if (meta.inTitle) drivingSec = 0;
      const playing = !meta.inTitle && !scene && !meta.arcadeResult;
      updateHints(snap, playing, dt);
      if (meta.inTitle) {
        updatePopups(meta);
        return;
      }
      if (playing && !snap.paused) feedback(snap);

      if (changed("watching", String(scene))) hud.classList.toggle("watching", scene);
      if (changed("over", String(Boolean(meta.arcadeResult)))) hud.classList.toggle("over", Boolean(meta.arcadeResult));
      if (changed("foot", String(snap.playerOnFoot))) hud.classList.toggle("on-foot", snap.playerOnFoot);

      const run = meta.arcade;
      show("scorePanel", Boolean(meta.quickChase && run));
      show("objCard", !meta.quickChase);
      if (run) {
        text("scoreNum", formatNumber(run.score));
        text("multNum", `×${(app.arcade.run?.multiplier ?? 1).toFixed(1)}`);
        text("distNum", `${formatNumber(run.distanceM)} m · level ${run.level}`);
        show("combo", run.combo > 1);
        text("comboNum", `COMBO ×${run.combo}`);
        scale("comboBar", run.comboTimerSec / COMBO_HOLD_SEC);
      }
      updatePopups(meta);

      if (!meta.quickChase) {
        text("objChapter", `${meta.chapterTitle} · ${snap.timeLabel}`);
        let title = meta.freeDrive ? "Explore Noorabad" : "Naaz Cinema";
        let sub = meta.freeDrive ? "" : "Keep left · follow the gold ring";
        if (meta.preset && !meta.freeDrive) {
          const plate = meta.preset.id === "jeep.comparePlate";
          const far = !meta.evaluation.missingReason && meta.evaluation.distance > 2
            ? ` · ${Math.round(meta.evaluation.distance)} m` : "";
          title = plate ? "Check Plate & Board Jeep" : meta.preset.label;
          sub = (plate ? "Press E near NB 04 2711 to board" : meta.evaluation.missingReason ?? meta.preset.prompt) + far;
        }
        text("objTitle", title);
        text("objSub", sub);
      }

      updatePursuit(snap, meta);
      if (!scene) updateMap(snap, meta.freeDrive ? null : meta.preset);

      const jeep = snap.jeep;
      show("speedo", !snap.playerOnFoot);
      text("speedNum", String(Math.round(Math.abs(jeep.speed) * 3.6)));
      const rpm = Math.max(0, Math.min(1, (jeep.engineRpm - 800) / 6500));
      const offset = (ARC_LENGTH * (1 - rpm)).toFixed(0);
      if (changed("rpm", offset)) rpmArc.style.strokeDashoffset = offset;
      if (changed("redline", String(rpm > 0.82))) $("speedo").classList.toggle("redline", rpm > 0.82);
      show("nitro", jeep.nitro !== undefined);
      show("tNitro", jeep.nitro !== undefined && !snap.playerOnFoot);
      if (jeep.nitro !== undefined) {
        scale("nitroBar", jeep.nitro);
        if (changed("boost", String(Boolean(jeep.nitroActive)))) $("speedo").classList.toggle("boost", Boolean(jeep.nitroActive));
      }
      show("damage", (jeep.damage ?? 0) > 0.02);
      scale("damageBar", jeep.damage ?? 0);
      show("onFootTools", snap.playerOnFoot && !scene);
      text("tGas", snap.playerOnFoot ? "▲" : "GAS");
      text("tBrake", snap.playerOnFoot ? "▼" : "BRK");
      show("tStop", !snap.playerOnFoot);

      let action = "";
      let touchAction = "USE";
      if (!scene && meta.preset?.id === "jeep.comparePlate" && !meta.freeDrive && (meta.evaluation.ready || meta.canBoard)) {
        action = "Check Plate & Board Jeep";
        touchAction = "BOARD";
      } else if (!scene && !meta.freeDrive && meta.preset && meta.preset.action !== "drive" && meta.preset.action !== "scene" && meta.evaluation.ready) {
        action = meta.preset.label;
        touchAction = "DO";
      } else if (!scene && meta.canBoard) {
        action = "Board Jeep";
        touchAction = "BOARD";
      } else if (!scene && !meta.quickChase && !snap.playerOnFoot && Math.abs(jeep.speed) <= 1.2) {
        action = "Exit Jeep";
        touchAction = "EXIT";
      }
      show("actionBtn", Boolean(action));
      text("actionLabel", action);
      text("tAction", touchAction);
      show("tAction", Boolean(action));
    },

    subtitle(line: VoiceLine | null | undefined, meta: AppMeta): void {
      const on = Boolean(line) && meta.prefs.subtitles && !meta.inTitle;
      const lang = meta.settings.subtitleLanguage;
      const key = on ? `${lang}|${meta.settings.subtitleSize}|${line!.speaker}|${line!.hi}` : "";
      if (!changed("subtitle", key)) return;
      subtitle.hidden = !on;
      if (!on || !line) return;
      subtitle.className = `subtitle-bar subtitle-size-${meta.settings.subtitleSize}`;
      const [speaker, main, second] = subtitle.children as unknown as HTMLElement[];
      speaker.textContent = lang === "hi" ? line.speakerHi : line.speaker;
      main.textContent = lang === "en" ? line.en : line.hi;
      second.textContent = lang === "both" ? line.en : "";
    },

    blur(snap: SimulationSnapshot, meta: AppMeta, scene: boolean, el: HTMLElement): void {
      const speed = Math.abs(snap.jeep.speed) * 3.6;
      const allowed = !reducedMotion() && !meta.settings.reducedShake && meta.settings.motionBlur !== false &&
        !meta.inTitle && !scene && !snap.playerOnFoot && !snap.paused && meta.renderTier !== "low";
      const value = (allowed && speed > 16 ? Math.min(0.9, (speed - 16) / 42) : 0).toFixed(2);
      if (changed("blur", value)) el.style.opacity = value;
    }
  };
}

/** Wires HUD buttons and the thumb controls. */
export function bindHudControls(root: HTMLElement, app: GameApp): void {
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!;
  const press = (id: string, fn: () => void) => {
    const el = $(id);
    // Blur so Enter or Space never re-triggers a HUD button.
    el.addEventListener("click", () => {
      el.blur();
      fn();
    });
  };
  press("equip", () => app.input?.triggerAction("firearmToggle"));
  press("fire", () => app.input?.triggerAction("firearmFire"));
  press("actionBtn", () => app.handleInteractAction());
  press("camBtn", () => app.cycleCamera());
  press("pauseBtn", () => app.togglePause());
  press("hornBtn", () => {
    app.audio.unlock();
    app.audio.playHorn(true);
  });

  const hold = (id: string, key: "throttle" | "brake" | "handbrake" | "nitro") => {
    const el = $(id);
    el.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      el.setPointerCapture(event.pointerId);
      el.classList.add("down");
      app.audio.unlock();
      app.input?.setTouchControl({ [key]: 1 });
    });
    const release = () => {
      el.classList.remove("down");
      app.input?.setTouchControl({ [key]: 0 });
    };
    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);
    el.addEventListener("lostpointercapture", release);
  };
  hold("tGas", "throttle");
  hold("tBrake", "brake");
  hold("tStop", "handbrake");
  hold("tNitro", "nitro");
  $("tAction").addEventListener("pointerdown", (event) => {
    event.preventDefault();
    app.audio.unlock();
    app.handleInteractAction();
  });

  const pad = $("tSteer");
  const knob = pad.querySelector("i")!;
  let pointer: number | null = null;
  const steer = (x: number) => {
    const box = pad.getBoundingClientRect();
    const raw = Math.max(-1, Math.min(1, (box.left + box.width / 2 - x) / (box.width * 0.36)));
    const value = Math.abs(raw) < 0.08 ? 0 : raw;
    knob.style.translate = `${-value * box.width * 0.36}px 0`;
    app.input?.setTouchControl({ steer: value });
  };
  pad.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    pointer = event.pointerId;
    pad.setPointerCapture(pointer);
    app.audio.unlock();
    steer(event.clientX);
  });
  pad.addEventListener("pointermove", (event) => {
    if (event.pointerId === pointer) steer(event.clientX);
  });
  const centre = () => {
    pointer = null;
    knob.style.translate = "0 0";
    app.input?.setTouchControl({ steer: 0 });
  };
  pad.addEventListener("pointerup", centre);
  pad.addEventListener("pointercancel", centre);
  pad.addEventListener("lostpointercapture", centre);
}
