import type { Chapter } from "../contracts";
import type { AppMeta, GameApp } from "../app/gameApp";
import "./title.css";

export function renderTitle(root: HTMLElement, app: GameApp, meta: AppMeta, chapters: readonly Chapter[]): void {
  const ready = chapters.filter(ch => meta.unlockedChapters.includes(ch.id));
  const next = ready.find(ch => ch.id === meta.resumeChapter) ??
    ready.find(ch => !meta.completedChapters.includes(ch.id));
  const list = chapters.map(ch => {
    const state = meta.completedChapters.includes(ch.id) ? "Replay" : ch.id === meta.resumeChapter ? "Continue"
      : ready.includes(ch) ? "Play" : "Locked";
    return `<button data-ch="${ch.id}" ${state === "Locked" ? "disabled" : ""}>
      <span>${ch.title}<small lang="hi">${ch.titleHi}</small></span><b>${state}</b></button>`;
  }).join("");
  root.innerHTML = `<main class="title-screen">
    <figure class="tribute">
      <img src="./salman-khan.jpg" alt="Salman Khan at the launch of Bigg Boss 6" width="406" height="486">
      <figcaption><small>Fan tribute</small>Salman Khan</figcaption>
    </figure>
    <section class="title-intro">
      <div class="timecode"><i></i> NOORABAD &nbsp; / &nbsp; 11:30 PM</div>
      <h1>REEL RUN</h1>
      <div class="subtitle-logo"><span>AAKHRI SHOW</span><em lang="hi">आख़िरी शो</em></div>
      <p>The screen goes blank at Naaz Cinema.<br>The missing reel holds a clue to your father's last stunt.</p>
      <div class="title-actions">
        <button class="play-story" ${meta.loading ? "disabled" : ""}>
          <span aria-hidden="true">▶</span>
          ${meta.loading ? "Loading…" : !next ? "Replay story" : meta.resumeChapter || meta.completedChapters.length ? "Continue" : "Start story"}
        </button>
        <button id="quickChaseBtn" class="quick-chase" ${meta.loading ? "disabled" : ""}>Quick Chase</button>
      </div>
      <button id="menuSound" aria-pressed="false" ${meta.loading ? "disabled" : ""}>${meta.settings.volumeMaster === 0 ? "Unmute and preview" : "♪ Preview sound"}</button>
      <div class="title-links"><button id="browse">Chapters</button><b>·</b>
        <button id="freeDriveBtn">Free drive</button><b>·</b><button id="controls">Controls</button><b>·</b><button id="creditsBtn">Credits</button></div>
    </section>
    <section class="title-panel" hidden></section>
  </main>`;
  const sound = root.querySelector<HTMLButtonElement>("#menuSound")!;
  sound.addEventListener("click", () => {
    app.menuSound = !app.menuSound;
    if (app.menuSound) {
      if (app.settings.volumeMaster === 0) app.updateSettings({ volumeMaster: 0.7 });
      app.audio.unlock();
    }
    app.audio.setPaused(!app.menuSound);
    if (app.menuSound) app.audio.playLatch();
    sound.setAttribute("aria-pressed", String(app.menuSound));
    sound.textContent = app.menuSound ? "Ⅱ Stop preview" : "♪ Preview sound";
  });
  const intro = root.querySelector<HTMLElement>(".title-intro")!;
  const panel = root.querySelector<HTMLElement>(".title-panel")!;
  function panelView(title: string, body: string) {
    intro.hidden = true;
    panel.hidden = false;
    panel.innerHTML = `<button id="titleBack">← Main menu</button><h2>${title}</h2>${body}`;
    panel.querySelector("#titleBack")!.addEventListener("click", () => {
      intro.hidden = false;
      panel.hidden = true;
    });
  }
  root.querySelector(".play-story")!.addEventListener("click", () =>
    app.startChapter(next?.id ?? chapters[0].id, { replay: !next }));
  root.querySelector("#quickChaseBtn")!.addEventListener("click", () => app.startQuickChase());
  root.querySelector("#freeDriveBtn")!.addEventListener("click", () => app.startFreeDrive());
  root.querySelector("#controls")!.addEventListener("click", () => panelView("Controls", `
    <dl><dt>Arrows / WASD</dt><dd>Walk, drive, brake/reverse &amp; steer</dd><dt>Shift / Space</dt><dd>Jog / handbrake</dd>
    <dt>Enter / E</dt><dd>Board/exit jeep &amp; interact</dd><dt>C / drag</dt><dd>Camera / look around</dd>
    <dt>Esc</dt><dd>Pause, settings and resume</dd>
    <dt>F / H</dt><dd>Equip / stow on foot</dd><dt>Right + left click</dt><dd>Aim and fire</dd></dl>
    <p>Keep left. The gold ring marks your goal. On the way back, orange leads through the market and green crosses the forest bridge.</p>`));
  root.querySelector("#creditsBtn")!.addEventListener("click", () => panelView("Credits &amp; Licenses", `
    <p>Fan tribute photo · <a href="https://commons.wikimedia.org/wiki/File:Salman_Khan.jpg" target="_blank" rel="noopener">Salman Khan</a> by Bollywood Hungama, <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC BY 3.0</a>. Shown with a caption. No affiliation or endorsement.</p>
    <p>Cast models by <a href="https://grab3d.com/models/characters/" target="_blank" rel="noopener">Grab3D</a> (CC0). Optimized with custom idle animation and facial movement for the three leads.</p>
    <p><strong>3D Casual People Models:</strong> <em>Man in Polo Shirt</em>, <em>Woman in Denim Jacket</em>, and <em>Older Man in Cardigan</em> by <strong>Vinish (vinish.dev)</strong>.</p>
    <p>Source: <a href="https://vinish.dev/free-3d-models/casual-people" target="_blank" rel="noopener" style="color:#ffd163">vinish.dev/free-3d-models/casual-people</a></p>
    <p>License: <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener" style="color:#ffd163">CC BY 4.0</a></p>
    <p>Modifications: stored locally, cloned via SkeletonUtils, scaled to Noorabad cast proportions, blended Idle/Walk/Run clips, and driven with procedural seated driving, passenger, and match-cut gesture bone overrides.</p>`));
  root.querySelector("#browse")!.addEventListener("click", () => {
    panelView("Chapters", list);
    panel.querySelectorAll<HTMLButtonElement>("[data-ch]").forEach(btn => btn.addEventListener("click", () => {
      const id = btn.dataset.ch!;
      app.startChapter(id, { replay: meta.completedChapters.includes(id) });
    }));
  });
}
