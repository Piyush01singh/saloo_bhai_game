import type { Chapter } from "../contracts";
import type { AppMeta, GameApp } from "../app/gameApp";
import { PAINTS } from "../arcade/missions";
import type { GoalView } from "../arcade/session";
import { esc, formatNumber } from "../app/html";
import { TITLE_ART } from "./titleArt";
import "./title.css";

const icon = (path: string) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;

const ICONS = {
  garage: icon('<path d="M15 6a4 4 0 0 0-5.4 5L4 16.6V20h3.4L13 14.4a4 4 0 0 0 5-5.4l-2.6 2.6-2.4-.6-.6-2.4Z"/>'),
  browse: icon('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>'),
  freeDriveBtn: icon('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.2"/><path d="M12 14.2V21M9.9 11.4 3.3 9.6M14.1 11.4l6.6-1.8"/>'),
  controls: icon('<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 10.5v4M5 12.5h4"/><circle cx="16" cy="11.5" r=".6"/><circle cx="18" cy="14" r=".6"/>'),
  menuSettings: icon('<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2.2"/><circle cx="10" cy="17" r="2.2"/>'),
  creditsBtn: icon('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
  soundOn: icon('<path d="M4 9v6h4l5 4V5L8 9Z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>'),
  soundOff: icon('<path d="M4 9v6h4l5 4V5L8 9Z"/><path d="m17 9 5 6M22 9l-5 6"/>')
};

const NAV: [keyof typeof ICONS, string][] = [
  ["garage", "Garage"],
  ["browse", "Chapters"],
  ["freeDriveBtn", "Free drive"],
  ["controls", "Controls"],
  ["menuSettings", "Settings"],
  ["creditsBtn", "Credits"]
];

let keys: AbortController | null = null;

function goalBar(g: GoalView): string {
  return `<li class="${g.done ? "done" : ""}">
    <span>${esc(g.label)}</span><em>${g.done ? "✓" : `${formatNumber(g.progress)}/${formatNumber(g.target)}`}</em>
    <i style="--p:${Math.round((100 * g.progress) / g.target)}%"></i></li>`;
}

function strip(app: GameApp): string {
  const profile = app.arcade.profile;
  const daily = app.arcade.daily();
  return `
    <div class="stat"><span>Best score</span><strong>${formatNumber(profile.bestScore)}</strong></div>
    <div class="stat"><span>Film reels</span><strong><i class="reel-icon" aria-hidden="true"></i>${formatNumber(profile.reels)}</strong></div>
    <div class="goals today"><h3>Today's challenge <b>+${daily.reward}</b></h3><ul>${goalBar(daily)}</ul></div>
    <div class="goals missions"><h3>Missions <b>score ×${(1 + Math.min(40, profile.missionsDone) / 10).toFixed(1)}</b></h3>
      <ul>${app.arcade.missions().map(goalBar).join("")}</ul></div>`;
}

function storyLabel(meta: AppMeta, chapters: readonly Chapter[]) {
  const ready = chapters.filter((ch) => meta.unlockedChapters.includes(ch.id));
  const resume = ready.find((ch) => ch.id === meta.resumeChapter);
  const next = resume ?? ready.find((ch) => !meta.completedChapters.includes(ch.id));
  if (meta.loading) return { next, title: "Story", sub: "Opening your save…" };
  if (!next) return { next, title: "Story", sub: "Replay from the first chapter" };
  if (resume || meta.completedChapters.length) return { next, title: "Continue", sub: `Story · ${next.title}` };
  return { next, title: "Story", sub: "Find the missing reel" };
}

export function renderTitle(root: HTMLElement, app: GameApp, meta: AppMeta, chapters: readonly Chapter[]): void {
  const story = storyLabel(meta, chapters);

  root.innerHTML = `<main class="title-screen">
    <div class="home-art" aria-hidden="true">${TITLE_ART}</div>
    <div class="home-scrim" aria-hidden="true"></div>
    <div class="home">
      <nav class="home-icons" aria-label="Menu">
        ${NAV.map(([id, label]) => `<button type="button" id="${id}">${ICONS[id]}<span>${label}</span></button>`).join("")}
        <button type="button" id="menuSound" aria-pressed="false"><i></i><span>Sound</span></button>
      </nav>
      <section class="home-hero">
        <p class="home-kicker">Noorabad · 11:30 PM</p>
        <h1 class="logo"><span class="logo-main">REEL RUN</span><span class="logo-ribbon">AAKHRI SHOW</span><span class="logo-hi" lang="hi">आख़िरी शो</span></h1>
        <p class="home-hook">The police are on your tail and the last reel is on board. <b>How long can you last?</b></p>
        <div class="home-actions">
          <button type="button" id="quickChaseBtn" class="play-btn" data-pad-primary>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5Z" fill="currentColor"/></svg>
            <span>PLAY</span><small>Police chase</small>
          </button>
          <button type="button" class="play-story story-btn"><span>${esc(story.title)}</span><small>${esc(story.sub)}</small></button>
        </div>
        <div class="warm" role="status"><i></i><span></span></div>
      </section>
      <section class="home-strip" aria-label="Your progress">${strip(app)}</section>
    </div>
    <section class="title-panel" hidden></section>
  </main>`;

  const screen = root.querySelector<HTMLElement>(".title-screen")!;
  const home = root.querySelector<HTMLElement>(".home")!;
  const panel = root.querySelector<HTMLElement>(".title-panel")!;
  const playButton = root.querySelector<HTMLButtonElement>("#quickChaseBtn")!;
  const soundButton = root.querySelector<HTMLButtonElement>("#menuSound")!;
  // With the 3D showroom the canvas is the hero; otherwise the painted poster is.
  screen.classList.toggle("has-3d", "renderMenu" in app.renderer && Boolean(document.querySelector("#viewport canvas")));
  const paintArt = () => {
    const paint = PAINTS.find((p) => p.id === app.arcade.profile.paint);
    screen.style.setProperty("--paint", paint?.hex ?? PAINTS[0].hex);
  };
  paintArt();

  const syncSound = () => {
    const on = app.menuSound && app.settings.volumeMaster > 0;
    soundButton.setAttribute("aria-pressed", String(on));
    soundButton.setAttribute("aria-label", on ? "Stop menu sound" : "Play menu sound");
    soundButton.querySelector("i")!.innerHTML = on ? ICONS.soundOn : ICONS.soundOff;
  };
  syncSound();
  soundButton.addEventListener("click", () => {
    app.menuSound = !app.menuSound;
    if (app.menuSound) {
      if (app.settings.volumeMaster === 0) app.updateSettings({ volumeMaster: 0.7 });
      app.audio.unlock();
      app.audio.setPaused(false);
      app.audio.playLatch();
    } else {
      app.audio.setPaused(true);
    }
    syncSound();
  });

  const closePanel = () => {
    panel.hidden = true;
    home.inert = false;
    screen.classList.remove("panel-open");
    playButton.focus({ preventScroll: true });
  };
  function panelView(title: string, body: string, wide = false): void {
    home.inert = true;
    panel.hidden = false;
    panel.classList.toggle("wide", wide);
    screen.classList.add("panel-open");
    panel.innerHTML = `<button id="titleBack" type="button" data-pad-back>← Back</button><h2>${title}</h2>${body}`;
    const back = panel.querySelector<HTMLButtonElement>("#titleBack")!;
    back.addEventListener("click", closePanel);
    back.focus({ preventScroll: true });
  }

  const click = (selector: string, fn: () => void) =>
    root.querySelector(selector)!.addEventListener("click", fn);

  const play = () => app.startQuickChase();
  click("#quickChaseBtn", play);
  click(".play-story", () => {
    const start = () => {
      // Recomputed: the save may have loaded after this screen was drawn.
      const state = app.runner.getState();
      const done = [...state.completedChapters];
      const ready = chapters.filter((ch) => app.runner.isChapterUnlocked(ch.id));
      const next = story.next ?? ready.find((ch) => !done.includes(ch.id));
      app.startChapter(next?.id ?? chapters[0].id, { replay: !next });
    };
    if (meta.loading) void app.ready.then(start);
    else start();
  });
  click("#freeDriveBtn", () => app.startFreeDrive());

  const garage = () => {
    const profile = app.arcade.profile;
    panelView("Garage", `
      <p class="garage-balance"><i class="reel-icon" aria-hidden="true"></i> <strong>${formatNumber(profile.reels)}</strong> film reels. Earn more in the chase.</p>
      <div class="paints">${PAINTS.map((p) => {
        const owned = profile.paints.includes(p.id);
        const wearing = profile.paint === p.id;
        const short = !owned && profile.reels < p.price;
        return `<button type="button" data-paint="${p.id}" aria-pressed="${wearing}" ${short ? "disabled" : ""}>
          <i style="background:${p.hex}"></i><span>${esc(p.name)}</span>
          <small>${wearing ? "Wearing" : owned ? "Use" : `${p.price} reels`}</small></button>`;
      }).join("")}</div>`);
    panel.querySelectorAll<HTMLButtonElement>("[data-paint]").forEach((button) =>
      button.addEventListener("click", () => {
        if (!app.choosePaint(button.dataset.paint!)) return;
        paintArt();
        root.querySelector(".home-strip")!.innerHTML = strip(app);
        garage();
        panel.querySelector<HTMLButtonElement>(`[data-paint="${button.dataset.paint}"]`)?.focus();
      }));
  };
  click("#garage", garage);

  click("#browse", () => {
    panelView("Chapters", `<div class="chapters">${chapters.map((ch) => {
      const state = meta.completedChapters.includes(ch.id) ? "Replay" : ch.id === meta.resumeChapter ? "Continue"
        : meta.unlockedChapters.includes(ch.id) ? "Play" : "Locked";
      return `<button type="button" data-ch="${esc(ch.id)}" ${state === "Locked" || meta.loading ? "disabled" : ""}>
        <span>${esc(ch.title)}<small lang="hi">${esc(ch.titleHi)}</small></span><b>${state}</b></button>`;
    }).join("")}</div>`);
    panel.querySelectorAll<HTMLButtonElement>("[data-ch]").forEach((button) => button.addEventListener("click", () => {
      const id = button.dataset.ch!;
      app.startChapter(id, { replay: meta.completedChapters.includes(id) });
    }));
  });

  click("#controls", () => panelView("Controls", `
    <dl class="keys">
      <dt><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / arrows</dt><dd>Drive, brake, reverse and steer. Walk on foot.</dd>
      <dt><kbd>Space</kbd></dt><dd>Handbrake drift</dd>
      <dt><kbd>Shift</kbd></dt><dd>Nitro in the jeep, jog on foot</dd>
      <dt><kbd>E</kbd> <kbd>Enter</kbd></dt><dd>Get in or out, interact</dd>
      <dt><kbd>C</kbd> / drag</dt><dd>Camera and look around</dd>
      <dt><kbd>Esc</kbd></dt><dd>Pause and settings</dd>
      <dt><kbd>F</kbd> / <kbd>H</kbd></dt><dd>Equip or stow on foot, right + left click to aim and fire</dd>
      <dt>Gamepad</dt><dd>RT gas, LT brake, A drift, B nitro, X interact, Start pause</dd>
      <dt>Touch</dt><dd>Left thumb steers; right thumb has gas, brake, drift and nitro</dd>
    </dl>
    <p>Keep left. The gold ring on the map marks your goal.</p>`));

  click("#menuSettings", () => {
    const s = app.settings;
    const slider = (id: string, label: string, value: number) => `
      <label class="ts-row"><span>${label}</span><output id="${id}Out">${Math.round(value * 100)}%</output>
        <input id="${id}" type="range" min="0" max="100" value="${Math.round(value * 100)}"></label>`;
    const check = (id: string, label: string, on: boolean) => `
      <label class="ts-check"><span>${label}</span><input id="${id}" type="checkbox" ${on ? "checked" : ""}></label>`;
    const options = (list: [string, string][], value: string) =>
      list.map(([v, l]) => `<option value="${v}" ${v === value ? "selected" : ""}>${esc(l)}</option>`).join("");
    panelView("Settings", `
      <div class="title-settings">
        ${slider("tsMaster", "Master volume", s.volumeMaster)}
        ${slider("tsAmb", "Rain &amp; road", s.volumeAmbience)}
        ${slider("tsVoice", "Dialogue", s.volumeVoice)}
        ${check("tsSubs", "Show subtitles", app.prefs.subtitles)}
        <label class="ts-select"><span>Subtitle language</span><select id="tsLang">${options(
          [["both", "Hindi + English"], ["hi", "Hindi only"], ["en", "English only"]], s.subtitleLanguage)}</select></label>
        ${check("tsStoryVoice", "Read story dialogue aloud", s.storyVoice !== false)}
        <label class="ts-select"><span>Graphics quality</span><select id="tsQual">${options(
          [["auto", `Auto (${meta.renderTier})`], ["high", "High"], ["medium", "Medium"], ["low", "Low"]],
          s.adaptiveQuality ? "auto" : s.qualityTier)}</select></label>
        ${check("tsAuto", "Auto-accelerate in Quick Chase (touch)", app.prefs.autoAccelerate)}
        ${check("tsBuzz", "Vibrate on impact", app.prefs.vibration)}
        ${check("tsShake", "Reduced camera shake", s.reducedShake)}
        ${check("tsBlur", "Speed peripheral blur", s.motionBlur !== false)}
        <p class="ts-note">Press Esc in-game to set per-scenario local audio clips.</p>
      </div>`);
    const on = (id: string, event: string, fn: (el: HTMLInputElement) => void) => {
      const el = panel.querySelector<HTMLInputElement>(`#${id}`)!;
      el.addEventListener(event, () => fn(el));
    };
    for (const [id, key] of [["tsMaster", "volumeMaster"], ["tsAmb", "volumeAmbience"], ["tsVoice", "volumeVoice"]] as const) {
      on(id, "input", (el) => {
        panel.querySelector(`#${id}Out`)!.textContent = `${el.valueAsNumber}%`;
        app.updateSettings({ [key]: el.valueAsNumber / 100 });
        syncSound();
      });
    }
    on("tsSubs", "change", (el) => app.updatePrefs({ subtitles: el.checked }));
    on("tsAuto", "change", (el) => app.updatePrefs({ autoAccelerate: el.checked }));
    on("tsBuzz", "change", (el) => app.updatePrefs({ vibration: el.checked }));
    on("tsStoryVoice", "change", (el) => app.updateSettings({ storyVoice: el.checked }));
    on("tsLang", "change", (el) => app.updateSettings({ subtitleLanguage: el.value as "both" | "hi" | "en" }));
    on("tsQual", "change", (el) => {
      if (el.value === "auto") app.updateSettings({ adaptiveQuality: true, qualityTier: "medium" });
      else app.updateSettings({ adaptiveQuality: false, qualityTier: el.value as "low" | "medium" | "high" });
    });
    on("tsShake", "change", (el) => app.updateSettings({ reducedShake: el.checked }));
    on("tsBlur", "change", (el) => app.updateSettings({ motionBlur: el.checked }));
  });

  click("#creditsBtn", () => panelView("Credits", `
    <p><strong>Reel Run — Aakhri Show</strong> is original fiction. Kabir, Meera, Raghu, Vikram Rawat and Noorabad are invented.</p>
    <figure class="tribute">
      <img src="./salman-khan.jpg" alt="Salman Khan at the launch of Bigg Boss 6" width="406" height="486" loading="lazy" decoding="async">
      <figcaption><b>Fan tribute</b> <a href="https://commons.wikimedia.org/wiki/File:Salman_Khan.jpg" target="_blank" rel="noopener">Salman Khan at the launch of Bigg Boss 6</a> by Bollywood Hungama, <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC BY 3.0</a>. Shown unaltered. He does not appear in this game. No endorsement or affiliation is implied.</figcaption>
    </figure>
    <p><strong>Cast and walkers:</strong> <a href="https://grab3d.com/models/characters/" target="_blank" rel="noopener">Grab3D</a> (CC0 1.0), optimised with custom idle loops and facial morphs.</p>
    <p><strong>Fallback characters:</strong> <a href="https://vinish.dev/free-3d-models/casual-people" target="_blank" rel="noopener">Vinish (vinish.dev)</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>.</p>`));

  keys?.abort();
  keys = new AbortController();
  window.addEventListener("keydown", (e) => {
    if (!screen.isConnected) {
      keys?.abort();
      return;
    }
    if (e.code === "Escape" && !panel.hidden) {
      closePanel();
      return;
    }
    const onControl = (e.target as HTMLElement | null)?.closest?.("button, a, input, select, textarea, summary");
    if (!panel.hidden || e.repeat || onControl) return;
    if (e.code === "Enter" || e.code === "NumpadEnter" || e.code === "Space") {
      e.preventDefault();
      play();
    }
  }, { signal: keys.signal });

  // Focus PLAY so Enter, Space and a gamepad start the chase straight away.
  playButton.focus({ preventScroll: true });
}

/** Per-frame touches while the menu is up: the loading bar tracks real start-up work. */
export function updateTitle(root: HTMLElement, meta: AppMeta): void {
  const warm = root.querySelector<HTMLElement>(".warm");
  if (!warm) return;
  const { done, total, label } = meta.warmUp;
  const key = `${done}/${total}`;
  if (warm.dataset.step === key) return;
  warm.dataset.step = key;
  warm.style.setProperty("--p", `${Math.max(8, Math.round((100 * done) / total))}%`);
  warm.classList.toggle("ready", done === total);
  warm.querySelector("span")!.textContent = done === total ? (matchMedia("(pointer: coarse)").matches ? "Ready. Tap PLAY" : "Ready. Press Enter") : `${label}… ${done}/${total}`;
}
