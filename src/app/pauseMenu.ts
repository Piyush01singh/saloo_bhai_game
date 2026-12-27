import type { AppMeta, GameApp } from "./gameApp";
import { esc } from "./html";

export function renderPauseMenu(root: HTMLElement, app: GameApp, meta: AppMeta): void {
  const s = meta.settings;
  const volumes = [
    ["volumeMaster", "Master volume"],
    ["volumeAmbience", "Rain and road"],
    ["volumeVoice", "Dialogue"]
  ] as const;
  root.innerHTML = `
    <div class="overlay-backdrop">
      <div class="modal-card" role="dialog" aria-modal="true" aria-label="Paused">
        <div class="title-kicker">Paused &amp; Settings</div>
        <div class="pause-title">${esc(meta.chapterTitle)}</div>
        <div class="modal-actions">
          <button id="resumeBtn" class="btn btn-gold" data-pad-primary>Resume</button>
          <button id="cpBtn" class="btn">${meta.quickChase ? "Restart run" : "Restore Checkpoint"}</button>
          <button id="titleBtn" class="btn">Main Menu</button>
        </div>
        <div class="settings-grid">
          ${volumes.map(([id, label]) => `<label class="settings-row">${label}
            <input type="range" min="0" max="100" id="${id}" value="${Math.round(s[id] * 100)}">
          </label>`).join("")}
          <label class="settings-row">Show subtitles
            <input type="checkbox" id="setSubs" ${meta.prefs.subtitles ? "checked" : ""}></label>
          <label class="settings-row">Read story dialogue aloud
            <input type="checkbox" id="storyVoice" ${s.storyVoice !== false ? "checked" : ""}></label>
          <label class="settings-row">Subtitle language
            <select id="setLang">
              <option value="both" ${s.subtitleLanguage === "both" ? "selected" : ""}>Hindi + English</option>
              <option value="hi" ${s.subtitleLanguage === "hi" ? "selected" : ""}>Hindi Only</option>
              <option value="en" ${s.subtitleLanguage === "en" ? "selected" : ""}>English Only</option>
            </select></label>
          <label class="settings-row">Subtitle size
            <select id="setSize">
              <option value="small" ${s.subtitleSize === "small" ? "selected" : ""}>Small</option>
              <option value="medium" ${s.subtitleSize === "medium" ? "selected" : ""}>Medium</option>
              <option value="large" ${s.subtitleSize === "large" ? "selected" : ""}>Large</option>
            </select></label>
          <label class="settings-row">Graphics quality
            <select id="setQual">
              <option value="auto" ${s.adaptiveQuality ? "selected" : ""}>Auto · ${esc(meta.renderTier)}</option>
              <option value="high" ${!s.adaptiveQuality && s.qualityTier === "high" ? "selected" : ""}>High</option>
              <option value="medium" ${!s.adaptiveQuality && s.qualityTier === "medium" ? "selected" : ""}>Medium</option>
              <option value="low" ${!s.adaptiveQuality && s.qualityTier === "low" ? "selected" : ""}>Low</option>
            </select></label>
          <label class="settings-row">Auto-accelerate in Quick Chase (touch)
            <input type="checkbox" id="setAuto" ${meta.prefs.autoAccelerate ? "checked" : ""}></label>
          <label class="settings-row">Vibrate on impact
            <input type="checkbox" id="setBuzz" ${meta.prefs.vibration ? "checked" : ""}></label>
          <label class="settings-row">Reduced camera shake
            <input type="checkbox" id="setShake" ${s.reducedShake ? "checked" : ""}></label>
          <label class="settings-row">Speed peripheral blur
            <input type="checkbox" id="setBlur" ${s.motionBlur !== false ? "checked" : ""}></label>
          <details class="reaction-settings">
            <summary>Chase &amp; scenario audio</summary>
            <label class="settings-row">Enable local voice clips<input id="reactionMasterToggle" type="checkbox" checked></label>
            <div id="scenarioAudioList" class="scenario-audio-list"></div>
            <small>Separate local clips saved on this device · 2 MB max · first 8 seconds · fictional Kabir only</small>
          </details>
        </div>
      </div>
    </div>`;

  const on = (id: string, event: string, fn: (el: HTMLInputElement) => void) => {
    const el = root.querySelector<HTMLInputElement>(`#${id}`);
    el?.addEventListener(event, () => fn(el));
  };
  for (const [id] of volumes) on(id, "input", (el) => app.updateSettings({ [id]: el.valueAsNumber / 100 }));
  on("setSubs", "change", (el) => app.updatePrefs({ subtitles: el.checked }));
  on("setAuto", "change", (el) => app.updatePrefs({ autoAccelerate: el.checked }));
  on("setBuzz", "change", (el) => app.updatePrefs({ vibration: el.checked }));
  on("storyVoice", "change", (el) => app.updateSettings({ storyVoice: el.checked }));
  on("setLang", "change", (el) => app.updateSettings({ subtitleLanguage: el.value as "both" | "hi" | "en" }));
  on("setSize", "change", (el) => app.updateSettings({ subtitleSize: el.value as "small" | "medium" | "large" }));
  on("setQual", "change", (el) => {
    if (el.value === "auto") app.updateSettings({ adaptiveQuality: true, qualityTier: "medium" });
    else app.updateSettings({ adaptiveQuality: false, qualityTier: el.value as "low" | "medium" | "high" });
  });
  on("setShake", "change", (el) => app.updateSettings({ reducedShake: el.checked }));
  on("setBlur", "change", (el) => app.updateSettings({ motionBlur: el.checked }));
  root.querySelector("#resumeBtn")?.addEventListener("click", () => app.togglePause());
  root.querySelector("#cpBtn")?.addEventListener("click", () => {
    app.togglePause();
    app.restoreCheckpoint();
  });
  root.querySelector("#titleBtn")?.addEventListener("click", () => app.showTitle());
}
