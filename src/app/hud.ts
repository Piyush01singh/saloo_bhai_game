import type { SimulationSnapshot } from "../contracts";
import { nextHints, type HintId } from "../arcade/hints";
import { createRouteMap } from "../presentation/routeMap";
import { GANG_LOST_SEC } from "../systems/response";
import type { AppMeta, GameApp } from "./gameApp";
import { formatNumber, reducedMotion } from "./html";
import { COIN, ICON } from "./icons";

export const HUD_TEMPLATE = `
  <div id="hud" class="hud" hidden>
    <div class="hud-left">
      <button type="button" id="pauseBtn" class="round" aria-label="Pause">${ICON.pause}</button>
      <div class="mini-map" id="miniMap"></div>
    </div>
    <div class="score-box">
      <div class="score-line"><em id="mult" hidden></em><strong id="score">0</strong></div>
      <div class="coin-line">${COIN}<b id="coins">0</b></div>
    </div>
    <div id="chase" class="chase" role="status" hidden>
      <span id="chaseWho"></span><b id="chaseText"></b><i><u id="chaseBar"></u></i>
    </div>
    <div id="popups" aria-live="polite"></div>
    <div id="hints" aria-live="polite"></div>
    <button type="button" id="door" class="door" hidden><kbd>E</kbd><span id="doorText"></span></button>
    <div class="gauges" id="gauges">
      <div class="speed"><b id="speed">0</b><small>km/h</small></div>
      <div class="bar nitro"><i id="nitroBar"></i><small>Nitro</small></div>
      <div class="bar health" id="health" hidden><i id="healthBar"></i><small>Jeep</small></div>
    </div>
    <div class="touch-controls">
      <div class="steer-pad" id="tSteer" aria-label="Steering: slide left or right"><span>◀</span><i></i><span>▶</span></div>
      <div class="touch-group">
        <button type="button" class="touch-btn t-nitro" id="tNitro" aria-label="Nitro">NITRO</button>
        <button type="button" class="touch-btn t-brake" id="tBrake" aria-label="Brake, reverse or drift">BRAKE</button>
        <button type="button" class="touch-btn t-gas" id="tGas" aria-label="Accelerate">GAS</button>
      </div>
    </div>
  </div>`;

const KEY_HINTS: Record<HintId, [string[], string]> = {
  gas: [["W", "↑"], "Go"],
  steer: [["←", "→"], "Steer"],
  nitro: [["Shift"], "Nitro"]
};

const TOUCH_HINTS: Record<HintId, [string, string]> = {
  gas: ["Hold GAS", "tGas"],
  steer: ["Slide to steer", "tSteer"],
  nitro: ["Tap NITRO", "tNitro"]
};

export function createHud(root: HTMLElement, app: GameApp) {
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!;
  const updateMap = createRouteMap($("miniMap"));
  const popups = $("popups");
  const hints = $("hints");
  const blurEl = $("motionBlur");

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

  const rumble = (strength: number) => {
    const ms = Math.round(25 + strength * 90);
    try {
      if (app.touchMode) navigator.vibrate?.(ms);
      for (const pad of navigator.getGamepads?.() ?? []) {
        void pad?.vibrationActuator?.playEffect("dual-rumble", { duration: ms, strongMagnitude: strength, weakMagnitude: strength });
      }
    } catch {
      // Unsupported or blocked until the player has interacted.
    }
  };

  const updatePopups = (snap: SimulationSnapshot) => {
    const list = snap.arcade?.popups ?? [];
    const live = new Set(list.map((p) => p.id));
    for (const [id, el] of shownPopups) {
      if (live.has(id)) continue;
      el.remove();
      shownPopups.delete(id);
    }
    for (const p of list) {
      if (shownPopups.has(p.id)) continue;
      const el = document.createElement("div");
      el.className = `popup ${p.tone}`;
      el.append(p.label);
      if (p.points) {
        const points = document.createElement("b");
        points.textContent = `+${formatNumber(p.points)}`;
        el.append(points);
      }
      popups.append(el);
      shownPopups.set(p.id, el);
    }
  };

  const updateHints = (snap: SimulationSnapshot, playing: boolean, dt: number) => {
    const used = app.input.takeUsed();
    const driving = playing && !snap.playerOnFoot;
    if (driving) {
      drivingSec += dt;
      app.learn(used);
    }
    const due = driving ? nextHints(app.learned, { drivingSec }) : [];
    if (!changed("hints", `${app.touchMode}|${due.join()}`)) return;
    for (const el of root.querySelectorAll(".hint-glow")) el.classList.remove("hint-glow");
    hints.replaceChildren(...due.map((id) => {
      const chip = document.createElement("div");
      chip.className = "hint";
      if (app.touchMode) {
        chip.append(TOUCH_HINTS[id][0]);
        $(TOUCH_HINTS[id][1]).classList.add("hint-glow");
        return chip;
      }
      const [caps, label] = KEY_HINTS[id];
      for (const cap of caps) {
        const kbd = document.createElement("kbd");
        kbd.textContent = cap;
        chip.append(kbd);
      }
      chip.append(label);
      return chip;
    }));
  };

  /** One banner says who is after you and the single thing to do about it. */
  const updateChase = (snap: SimulationSnapshot) => {
    const { pursuit: p, gang: g } = snap;
    show("chase", p.active || g.active);
    if (!p.active && !g.active) return;
    const hold = Math.max(0, ...[...p.units, ...g.units].map((u) => u.arrestProgress));
    const hiding = p.active && p.elapsedSec > 5 && !p.anyObserverSeesPlayer && p.unseenSec > 0;
    const leaving = g.active ? g.lostSec / GANG_LOST_SEC : hiding ? p.unseenSec / p.escapeThresholdSec : 0;
    const mood = hold > 0 ? "grab" : leaving > 0 ? "hidden" : "run";
    if (changed("mood", `${mood}${g.active}`)) {
      $("chase").dataset.mood = mood;
      $("chase").classList.toggle("gang", g.active);
    }
    text("chaseWho", [p.active ? "★".repeat(p.stars) : "", g.active ? "MOTI SETH" : ""].filter(Boolean).join(" + "));
    text("chaseText", mood === "grab" ? "DRIVE AWAY!" : mood === "run" ? (g.active ? "OUTRUN THEM!" : "GET AWAY!")
      : g.active ? "LOSING THEM…" : "STAY HIDDEN…");
    scale("chaseBar", mood === "grab" ? hold : leaving);
  };

  return (snap: SimulationSnapshot, meta: AppMeta): void => {
    const dt = Math.max(0, Math.min(0.1, snap.activeTimeSec - lastTime));
    lastTime = snap.activeTimeSec;
    const playing = meta.screen === "playing";
    show("hud", playing);
    if (meta.screen === "home") drivingSec = 0;
    updateHints(snap, playing, dt);
    updatePopups(snap);

    const speed = Math.abs(snap.jeep.speed) * 3.6;
    const blurry = playing && !snap.playerOnFoot && meta.renderTier !== "low" && !app.settings.reducedShake && !reducedMotion();
    const blur = (blurry && speed > 16 ? Math.min(0.9, (speed - 16) / 42) : 0).toFixed(2);
    if (changed("blur", blur)) blurEl.style.opacity = blur;
    if (!playing || !snap.arcade) return;

    let hit = 0;
    for (const e of snap.lastEvents) if (e.type === "VehicleImpact") hit = Math.max(hit, e.strength);
    if (hit > 0.15) rumble(Math.min(1, hit));

    const run = snap.arcade;
    text("score", formatNumber(run.score));
    text("coins", formatNumber(run.coins));
    show("mult", run.multiplier > 1);
    text("mult", `×${run.multiplier}`);
    updateChase(snap);
    updateMap(snap);

    show("gauges", !snap.playerOnFoot);
    text("speed", String(Math.round(speed)));
    scale("nitroBar", snap.jeep.nitro ?? 0);
    if (changed("boost", String(Boolean(snap.jeep.nitroActive)))) $("gauges").classList.toggle("boost", Boolean(snap.jeep.nitroActive));
    const health = 1 - (snap.jeep.damage ?? 0);
    show("health", health < 0.97);
    scale("healthBar", health);
    if (changed("weak", String(health < 0.35))) $("health").classList.toggle("weak", health < 0.35);

    show("tNitro", !snap.playerOnFoot);
    text("tGas", snap.playerOnFoot ? "▲" : "GAS");
    text("tBrake", snap.playerOnFoot ? "▼" : "BRAKE");

    // Nobody needs to be told about the door while they are still pulling away.
    const door = meta.doorAction === "in" || (meta.doorAction === "out" && drivingSec > 12) ? meta.doorAction : null;
    show("door", door !== null);
    if (door) text("doorText", door === "in" ? "Get in" : "Get out");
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
  press("door", () => app.useDoor());
  press("pauseBtn", () => app.togglePause());

  const hold = (id: string, key: "throttle" | "brake" | "nitro") => {
    const el = $(id);
    el.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      el.setPointerCapture(event.pointerId);
      el.classList.add("down");
      app.audio.unlock();
      app.input.setTouchControl({ [key]: 1 });
    });
    const release = () => {
      el.classList.remove("down");
      app.input.setTouchControl({ [key]: 0 });
    };
    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);
    el.addEventListener("lostpointercapture", release);
  };
  hold("tGas", "throttle");
  hold("tBrake", "brake");
  hold("tNitro", "nitro");

  const pad = $("tSteer");
  const knob = pad.querySelector("i")!;
  let pointer: number | null = null;
  const steer = (x: number) => {
    const box = pad.getBoundingClientRect();
    const raw = Math.max(-1, Math.min(1, (box.left + box.width / 2 - x) / (box.width * 0.36)));
    const value = Math.abs(raw) < 0.08 ? 0 : raw;
    knob.style.translate = `${-value * box.width * 0.36}px 0`;
    app.input.setTouchControl({ steer: value });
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
    app.input.setTouchControl({ steer: 0 });
  };
  pad.addEventListener("pointerup", centre);
  pad.addEventListener("pointercancel", centre);
  pad.addEventListener("lostpointercapture", centre);
}
