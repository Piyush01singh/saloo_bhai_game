import type { Chapter } from "../contracts";
import type { AppMeta, GameApp } from "../app/gameApp";
import "./title.css";

function formatSoundState(app: GameApp): { badge: string; action: string; muted: boolean; active: boolean } {
  const pct = Math.round(app.settings.volumeMaster * 100);
  if (pct <= 0) {
    return { badge: "Sound · Muted", action: "Unmute & preview", muted: true, active: false };
  }
  if (app.menuSound && app.audio.running) {
    return { badge: `Sound · Playing (${pct}%)`, action: "Stop preview", muted: false, active: true };
  }
  return { badge: `Sound · Ready (${pct}%)`, action: "Preview sound", muted: false, active: false };
}

export function renderTitle(root: HTMLElement, app: GameApp, meta: AppMeta, chapters: readonly Chapter[]): void {
  const ready = chapters.filter((ch) => meta.unlockedChapters.includes(ch.id));
  const next = ready.find((ch) => ch.id === meta.resumeChapter) ??
    ready.find((ch) => !meta.completedChapters.includes(ch.id));
  const list = chapters.map((ch) => {
    const state = meta.completedChapters.includes(ch.id) ? "Replay" : ch.id === meta.resumeChapter ? "Continue"
      : ready.includes(ch) ? "Play" : "Locked";
    return `<button data-ch="${ch.id}" ${state === "Locked" ? "disabled" : ""}>
      <span>${ch.title}<small lang="hi">${ch.titleHi}</small></span><b>${state}</b></button>`;
  }).join("");

  const playLabel = meta.loading
    ? "Loading…"
    : !next
    ? "Replay story"
    : meta.resumeChapter || meta.completedChapters.length
    ? "Continue"
    : "Play story";
  const snd = formatSoundState(app);

  root.innerHTML = `<main class="title-screen">
    <div class="title-layout">
      <section class="title-intro">
        <div class="title-eyebrow">
          <span class="timecode"><i></i> NOORABAD &nbsp;/&nbsp; 11:30 PM</span>
          <span class="fiction-tag">Original fiction · Play as Kabir</span>
        </div>
        <h1>REEL RUN</h1>
        <div class="subtitle-logo"><span>AAKHRI SHOW</span><em lang="hi">आख़िरी शो</em></div>
        <p class="title-premise">The screen goes blank at Naaz Cinema.<br>The missing reel holds a clue to Kabir&rsquo;s father&rsquo;s last stunt.</p>

        <div class="title-actions">
          <button class="play-story" ${meta.loading ? "disabled" : ""}>
            <span aria-hidden="true">▶</span> ${playLabel}
          </button>
          <button id="quickChaseBtn" class="quick-chase" ${meta.loading ? "disabled" : ""}>Quick Chase</button>
        </div>

        <div class="title-utility">
          <button id="menuSound" class="sound-pill" type="button" data-muted="${snd.muted}" data-active="${snd.active}" aria-pressed="${app.menuSound}" ${meta.loading ? "disabled" : ""}>
            <span class="sound-dot" aria-hidden="true"></span>
            <span id="menuSoundState">${snd.badge}</span>
            <small id="menuSoundAction">${snd.action}</small>
          </button>
          <button id="menuSettings" class="settings-pill" type="button" ${meta.loading ? "disabled" : ""}>Settings</button>
        </div>

        <nav class="title-links" aria-label="Menu navigation">
          <button id="browse" type="button">Chapters</button><b>·</b>
          <button id="freeDriveBtn" type="button">Free drive</button><b>·</b>
          <button id="controls" type="button">Controls</button><b>·</b>
          <button id="creditsBtn" type="button">Credits</button>
        </nav>
      </section>

      <figure class="tribute-hero">
        <div class="tribute-frame">
          <img src="./salman-khan.jpg" alt="Salman Khan at the launch of Bigg Boss 6" width="406" height="486" decoding="async">
        </div>
        <figcaption class="tribute-plaque">
          <span class="tribute-kicker">Fan tribute</span>
          <strong class="tribute-name">Salman Khan</strong>
          <span class="tribute-credit">Photo: <a href="https://commons.wikimedia.org/wiki/File:Salman_Khan.jpg" target="_blank" rel="noopener">Bollywood Hungama</a> · <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC BY 3.0</a> · No endorsement or affiliation implied.</span>
        </figcaption>
      </figure>
    </div>

    <section class="title-panel" hidden></section>
  </main>`;

  const layout = root.querySelector<HTMLElement>(".title-layout")!;
  const panel = root.querySelector<HTMLElement>(".title-panel")!;
  const soundBtn = root.querySelector<HTMLButtonElement>("#menuSound")!;
  const soundStateEl = root.querySelector<HTMLElement>("#menuSoundState")!;
  const soundActionEl = root.querySelector<HTMLElement>("#menuSoundAction")!;

  const syncSoundUI = () => {
    const cur = formatSoundState(app);
    soundBtn.dataset.muted = String(cur.muted);
    soundBtn.dataset.active = String(cur.active);
    soundBtn.setAttribute("aria-pressed", String(app.menuSound));
    soundStateEl.textContent = cur.badge;
    soundActionEl.textContent = cur.action;
  };

  soundBtn.addEventListener("click", () => {
    app.menuSound = !app.menuSound;
    if (app.menuSound) {
      if (app.settings.volumeMaster === 0) app.updateSettings({ volumeMaster: 0.7 });
      app.audio.unlock();
      app.audio.setPaused(false);
      app.audio.playLatch();
    } else {
      app.audio.setPaused(true);
    }
    syncSoundUI();
  });

  function panelView(title: string, body: string) {
    layout.hidden = true;
    panel.hidden = false;
    panel.innerHTML = `<button id="titleBack" type="button">← Back to home</button><h2>${title}</h2>${body}`;
    panel.querySelector("#titleBack")!.addEventListener("click", () => {
      layout.hidden = false;
      panel.hidden = true;
      syncSoundUI();
    });
  }

  root.querySelector(".play-story")!.addEventListener("click", () =>
    app.startChapter(next?.id ?? chapters[0].id, { replay: !next }));
  root.querySelector("#quickChaseBtn")!.addEventListener("click", () => app.startQuickChase());
  root.querySelector("#freeDriveBtn")!.addEventListener("click", () => app.startFreeDrive());

  root.querySelector("#menuSettings")!.addEventListener("click", () => {
    const s = app.settings;
    panelView("Settings", `
      <div class="title-settings">
        <label class="ts-row"><span>Master volume</span><output id="tsMasterOut">${Math.round(s.volumeMaster * 100)}%</output>
          <input id="tsMaster" type="range" min="0" max="100" value="${Math.round(s.volumeMaster * 100)}"></label>
        <label class="ts-row"><span>Rain &amp; road</span><output id="tsAmbOut">${Math.round(s.volumeAmbience * 100)}%</output>
          <input id="tsAmb" type="range" min="0" max="100" value="${Math.round(s.volumeAmbience * 100)}"></label>
        <label class="ts-row"><span>Dialogue</span><output id="tsVoiceOut">${Math.round(s.volumeVoice * 100)}%</output>
          <input id="tsVoice" type="range" min="0" max="100" value="${Math.round(s.volumeVoice * 100)}"></label>
        <label class="ts-check"><span>Read story dialogue aloud</span>
          <input id="tsStoryVoice" type="checkbox" ${s.storyVoice !== false ? "checked" : ""}></label>
        <label class="ts-select"><span>Subtitles</span>
          <select id="tsLang">
            <option value="both" ${s.subtitleLanguage === "both" ? "selected" : ""}>Hindi + English</option>
            <option value="hi" ${s.subtitleLanguage === "hi" ? "selected" : ""}>Hindi only</option>
            <option value="en" ${s.subtitleLanguage === "en" ? "selected" : ""}>English only</option>
          </select></label>
        <label class="ts-select"><span>Graphics quality</span>
          <select id="tsQual">
            <option value="auto" ${s.adaptiveQuality ? "selected" : ""}>Auto (${meta.renderTier})</option>
            <option value="high" ${!s.adaptiveQuality && s.qualityTier === "high" ? "selected" : ""}>High</option>
            <option value="medium" ${!s.adaptiveQuality && s.qualityTier === "medium" ? "selected" : ""}>Medium</option>
            <option value="low" ${!s.adaptiveQuality && s.qualityTier === "low" ? "selected" : ""}>Low</option>
          </select></label>
        <label class="ts-check"><span>Reduced camera shake</span>
          <input id="tsShake" type="checkbox" ${s.reducedShake ? "checked" : ""}></label>
        <label class="ts-check"><span>Speed peripheral blur</span>
          <input id="tsBlur" type="checkbox" ${s.motionBlur !== false ? "checked" : ""}></label>
        <p class="ts-note">Press Esc in-game to configure per-scenario local audio clips (6 slots).</p>
      </div>
    `);
    const bindSlider = (id: string, outId: string, key: "volumeMaster" | "volumeAmbience" | "volumeVoice") => {
      const inp = panel.querySelector<HTMLInputElement>(`#${id}`)!;
      const out = panel.querySelector<HTMLElement>(`#${outId}`)!;
      inp.addEventListener("input", () => {
        out.textContent = `${inp.valueAsNumber}%`;
        app.updateSettings({ [key]: inp.valueAsNumber / 100 });
        syncSoundUI();
      });
    };
    bindSlider("tsMaster", "tsMasterOut", "volumeMaster");
    bindSlider("tsAmb", "tsAmbOut", "volumeAmbience");
    bindSlider("tsVoice", "tsVoiceOut", "volumeVoice");
    panel.querySelector<HTMLInputElement>("#tsStoryVoice")!.addEventListener("change", (e) =>
      app.updateSettings({ storyVoice: (e.target as HTMLInputElement).checked }));
    panel.querySelector<HTMLSelectElement>("#tsLang")!.addEventListener("change", (e) =>
      app.updateSettings({ subtitleLanguage: (e.target as HTMLSelectElement).value as "both" | "hi" | "en" }));
    panel.querySelector<HTMLSelectElement>("#tsQual")!.addEventListener("change", (e) => {
      const val = (e.target as HTMLSelectElement).value;
      if (val === "auto") app.updateSettings({ adaptiveQuality: true, qualityTier: "medium" });
      else if (val === "low" || val === "medium" || val === "high") app.updateSettings({ adaptiveQuality: false, qualityTier: val });
    });
    panel.querySelector<HTMLInputElement>("#tsShake")!.addEventListener("change", (e) =>
      app.updateSettings({ reducedShake: (e.target as HTMLInputElement).checked }));
    panel.querySelector<HTMLInputElement>("#tsBlur")!.addEventListener("change", (e) =>
      app.updateSettings({ motionBlur: (e.target as HTMLInputElement).checked }));
  });

  root.querySelector("#controls")!.addEventListener("click", () => panelView("Controls", `
    <dl><dt>Arrows / WASD</dt><dd>Walk, drive, brake/reverse &amp; steer</dd><dt>Shift / Space</dt><dd>Jog / handbrake</dd>
    <dt>Enter / E</dt><dd>Board/exit jeep &amp; interact</dd><dt>C / drag</dt><dd>Camera / look around</dd>
    <dt>Esc</dt><dd>Pause, settings and scenario audio</dd>
    <dt>F / H</dt><dd>Equip / stow on foot</dd><dt>Right + left click</dt><dd>Aim and fire</dd></dl>
    <p>Keep left. The gold ring marks your goal. On the way back, orange leads through the market and green crosses the forest bridge.</p>`));

  root.querySelector("#creditsBtn")!.addEventListener("click", () => panelView("Credits &amp; Licenses", `
    <p><strong>Fan tribute photograph:</strong> <a href="https://commons.wikimedia.org/wiki/File:Salman_Khan.jpg" target="_blank" rel="noopener">Salman Khan at the launch of Bigg Boss 6</a> by Bollywood Hungama, <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC BY 3.0</a>. Displayed unaltered as a static fan tribute only. No endorsement or affiliation is implied.</p>
    <p><strong>Primary cast &amp; walkers:</strong> <a href="https://grab3d.com/models/characters/" target="_blank" rel="noopener">Grab3D</a> (CC0 1.0). Original fictional Kabir, Meera, Raghu, and street walkers optimized with custom idle loops and lead facial morphs.</p>
    <p><strong>Fallback characters:</strong> <a href="https://vinish.dev/free-3d-models/casual-people" target="_blank" rel="noopener">Vinish (vinish.dev)</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>.</p>`));

  root.querySelector("#browse")!.addEventListener("click", () => {
    panelView("Chapters", list);
    panel.querySelectorAll<HTMLButtonElement>("[data-ch]").forEach((btn) => btn.addEventListener("click", () => {
      const id = btn.dataset.ch!;
      app.startChapter(id, { replay: meta.completedChapters.includes(id) });
    }));
  });
}
