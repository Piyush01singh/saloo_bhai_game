/** Everything that covers the game: home, settings, credits, pause and the result card. */
import type { SettingsDTO } from "../contracts";
import type { AppMeta, GameApp, Outcome, RunResult } from "./gameApp";
import { formatNumber } from "./html";
import { COIN, ICON } from "./icons";

type Graphics = "auto" | SettingsDTO["qualityTier"];

const GRAPHICS: [Graphics, string][] = [["auto", "Auto"], ["low", "Low"], ["medium", "Medium"], ["high", "High"]];

const OUTCOME: Record<Outcome, [string, string]> = {
  police: ["BUSTED!", "Keep moving when the police get close."],
  gang: ["CAUGHT!", "Moti Seth's men only stop when you leave them behind."],
  wrecked: ["WRECKED!", "The jeep repairs itself when you stop hitting things."]
};

const KEYS: [string[], string][] = [
  [["W", "A", "S", "D"], "Drive"],
  [["Space"], "Drift"],
  [["Shift"], "Nitro"],
  [["E"], "Get in or out"],
  [["H"], "Horn"],
  [["C"], "Look around"],
  [["Esc"], "Pause"]
];

const TOUCH_KEYS: [string[], string][] = [
  [["◀ ▶"], "Slide to steer"],
  [["GAS"], "Go"],
  [["BRAKE"], "Stop, or drift while turning"],
  [["NITRO"], "Boost"]
];

const CREDITS = `
  <p><b>Reel Run — Aakhri Show</b> is made up. Kabir, Meera, Raghu, Moti Seth and Noorabad are all invented.</p>
  <figure class="tribute">
    <img src="./salman-khan.jpg" alt="Salman Khan at the launch of Bigg Boss 6" width="406" height="486" loading="lazy" decoding="async">
    <figcaption><b>Fan tribute.</b> <a href="https://commons.wikimedia.org/wiki/File:Salman_Khan.jpg" target="_blank" rel="noopener">Salman Khan at the launch of Bigg Boss 6</a> by Bollywood Hungama, <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC BY 3.0</a>. Shown unaltered. He does not appear in this game. No endorsement or affiliation is implied.</figcaption>
  </figure>
  <p><b>People:</b> <a href="https://grab3d.com/models/characters/" target="_blank" rel="noopener">Grab3D</a> (CC0 1.0), and <a href="https://vinish.dev/free-3d-models/casual-people" target="_blank" rel="noopener">Vinish (vinish.dev)</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>.</p>
  <p><b>Lettering:</b> Baloo 2 by Ek Type, <a href="https://openfontlicense.org" target="_blank" rel="noopener">SIL Open Font License 1.1</a>.</p>`;

const graphicsOf = (s: SettingsDTO): Graphics => (s.adaptiveQuality ? "auto" : s.qualityTier);

function settingsRows(app: GameApp): string {
  const now = graphicsOf(app.settings);
  return `
    <label class="row"><span>Sound</span>
      <input type="range" id="volume" min="0" max="100" value="${Math.round(app.settings.volume * 100)}" aria-label="Sound volume"></label>
    <div class="row"><span>Graphics</span>
      <div class="segments" role="group" aria-label="Graphics quality">${GRAPHICS.map(([id, label]) =>
        `<button type="button" data-graphics="${id}" aria-pressed="${id === now}">${label}</button>`).join("")}</div></div>`;
}

function bindSettings(root: HTMLElement, app: GameApp): void {
  root.querySelector<HTMLInputElement>("#volume")?.addEventListener("input", (e) => {
    app.updateSettings({ volume: Number((e.target as HTMLInputElement).value) / 100 });
  });
  for (const el of root.querySelectorAll<HTMLElement>("[data-graphics]")) {
    el.addEventListener("click", () => {
      const pick = el.dataset.graphics as Graphics;
      app.updateSettings(pick === "auto"
        ? { adaptiveQuality: true, qualityTier: "medium" }
        : { adaptiveQuality: false, qualityTier: pick });
      for (const b of root.querySelectorAll<HTMLElement>("[data-graphics]")) {
        b.setAttribute("aria-pressed", String(b === el));
      }
    });
  }
}

const click = (root: HTMLElement, selector: string, fn: () => void) =>
  root.querySelector<HTMLElement>(selector)?.addEventListener("click", fn);

function openPanel(root: HTMLElement, app: GameApp, credits = false): void {
  closePanel(root);
  const keys = (app.touchMode ? TOUCH_KEYS : KEYS)
    .map(([caps, label]) => `<li>${caps.map((c) => `<kbd>${c}</kbd>`).join("")}<span>${label}</span></li>`).join("");
  const panel = document.createElement("div");
  panel.className = "panel-wrap";
  panel.innerHTML = `
    <div class="panel" role="dialog" aria-modal="true" aria-label="${credits ? "Credits" : "Settings"}">
      <header><h2>${credits ? "Credits" : "Settings"}</h2>
        <button type="button" class="round red" id="closePanel" aria-label="Close" data-pad-back>${ICON.close}</button></header>
      <div class="panel-body">${credits ? CREDITS : `${settingsRows(app)}<ul class="keys">${keys}</ul>
        <button type="button" class="link" id="credits">Credits</button>`}</div>
    </div>`;
  root.append(panel);
  root.querySelector(".home")?.setAttribute("inert", "");
  bindSettings(panel, app);
  click(panel, "#credits", () => openPanel(root, app, true));
  const back = () => (credits ? openPanel(root, app) : closePanel(root));
  click(panel, "#closePanel", back);
  panel.addEventListener("click", (e) => { if (e.target === panel) back(); });
  panel.querySelector<HTMLElement>("#closePanel")!.focus();
}

function closePanel(root: HTMLElement): void {
  const panel = root.querySelector(".panel-wrap");
  if (!panel) return;
  panel.remove();
  root.querySelector(".home")?.removeAttribute("inert");
  root.querySelector<HTMLElement>("#gear")?.focus();
}

function home(root: HTMLElement, app: GameApp): void {
  root.innerHTML = `
    <div class="screen home">
      <div class="home-top">
        <span class="chip" aria-label="Best score">${ICON.trophy}<b>${formatNumber(app.profile.bestScore)}</b></span>
        <span class="chip" aria-label="Coins collected">${COIN}<b>${formatNumber(app.profile.coins)}</b></span>
        <button type="button" class="round" id="gear" aria-label="Settings">${ICON.gear}</button>
      </div>
      <h1 class="logo"><span>REEL</span> <span>RUN</span><small lang="hi">आखिरी शो</small></h1>
      <div class="home-play">
        <button type="button" class="big green" id="play" data-pad-primary>${ICON.play}<span>PLAY</span></button>
        <p id="loadNote" role="status"></p>
      </div>
    </div>`;
  click(root, "#play", () => app.play());
  click(root, "#gear", () => openPanel(root, app));
}

function pause(root: HTMLElement, app: GameApp): void {
  root.innerHTML = `
    <div class="screen shade">
      <div class="panel" role="dialog" aria-modal="true" aria-label="Paused">
        <header><h2>Paused</h2></header>
        <div class="panel-body">
          <button type="button" class="big green" id="resume" data-pad-primary data-pad-back>${ICON.play}<span>RESUME</span></button>
          <div class="pair">
            <button type="button" class="big blue" id="restart">${ICON.retry}<span>Restart</span></button>
            <button type="button" class="big blue" id="home">${ICON.home}<span>Home</span></button>
          </div>
          ${settingsRows(app)}
        </div>
      </div>
    </div>`;
  bindSettings(root, app);
  click(root, "#resume", () => app.togglePause());
  click(root, "#restart", () => app.restart());
  click(root, "#home", () => app.showTitle());
  root.querySelector<HTMLElement>("#resume")!.focus();
}

function result(root: HTMLElement, app: GameApp, r: RunResult): void {
  const [title, tip] = OUTCOME[r.outcome];
  root.innerHTML = `
    <div class="screen shade">
      <div class="panel result" role="dialog" aria-modal="true" aria-label="${title}">
        <header><h2>${title}</h2></header>
        <div class="panel-body">
          ${r.newRecord ? '<p class="record">NEW BEST!</p>' : ""}
          <strong class="total">${formatNumber(r.score)}</strong>
          <div class="tally">
            <span>${COIN}<b>${formatNumber(r.coins)}</b></span>
            <span>${ICON.trophy}<b>${formatNumber(r.best)}</b></span>
          </div>
          <p class="tip">${tip}</p>
          <button type="button" class="big green" id="retry" data-pad-primary>${ICON.retry}<span>PLAY AGAIN</span></button>
          <button type="button" class="big blue" id="home" data-pad-back>${ICON.home}<span>Home</span></button>
        </div>
      </div>
    </div>`;
  click(root, "#retry", () => app.play());
  click(root, "#home", () => app.showTitle());
  // Keys still held from the crash must not press the button by accident.
  setTimeout(() => root.querySelector<HTMLElement>("#retry")?.focus(), 450);
}

export function createScreens(root: HTMLElement, app: GameApp) {
  let shown = "";
  window.addEventListener("keydown", (e) => {
    if (shown !== "home") return;
    if (e.code === "Escape") {
      root.querySelector<HTMLElement>("#closePanel")?.click();
      return;
    }
    const onControl = (e.target as HTMLElement | null)?.closest?.("button, a, input");
    if (e.repeat || onControl || root.querySelector(".panel-wrap")) return;
    if (["Enter", "NumpadEnter", "Space"].includes(e.code)) {
      e.preventDefault();
      app.play();
    }
  });
  return (meta: AppMeta): void => {
    if (meta.screen !== shown) {
      shown = meta.screen;
      if (shown === "home") home(root, app);
      else if (shown === "paused") pause(root, app);
      else if (shown === "result" && app.result) result(root, app, app.result);
      else root.replaceChildren();
    }
    if (shown === "home") {
      const note = root.querySelector("#loadNote");
      const words = meta.ready ? (app.touchMode ? "" : "or press Enter") : "Getting the city ready…";
      if (note && note.textContent !== words) note.textContent = words;
    }
  };
}
