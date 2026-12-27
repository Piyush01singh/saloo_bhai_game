import type { RunResult } from "../arcade/session";
import type { GameApp } from "./gameApp";
import { esc, formatNumber, reducedMotion } from "./html";

/** Ignore presses this soon after the card appears, so a held key cannot skip it unseen. */
const ARM_MS = 250;

let listeners: AbortController | null = null;

export function closeResultCard(): void {
  listeners?.abort();
  listeners = null;
}

export function renderResultCard(root: HTMLElement, app: GameApp, result: RunResult): void {
  closeResultCard();
  const busted = result.outcome === "busted";
  const stats: [string, string][] = [
    ["Distance", `${formatNumber(result.distanceM)} m`],
    ["Top combo", `×${result.maxCombo}`],
    ["Near misses", String(result.nearMisses)],
    ["Drift", `${result.driftSec.toFixed(1)} s`],
    ["Escapes", String(result.escapes)],
    ["Time", `${Math.floor(result.elapsedSec / 60)}:${String(Math.floor(result.elapsedSec % 60)).padStart(2, "0")}`]
  ];
  const goals = [
    ...result.missions.map((m) => ({ ...m, kind: "Mission" })),
    { ...result.daily, kind: "Today" }
  ];

  root.innerHTML = `
    <div class="result-screen" data-outcome="${esc(result.outcome)}">
      <section class="result-card" role="dialog" aria-modal="true" aria-labelledby="resultTitle">
        <header class="result-head">
          <p class="result-kicker">${busted ? "The siren caught up" : "Three minutes and still free"}</p>
          <h2 id="resultTitle" class="result-stamp">${busted ? "PAKDE GAYE!" : "BACH NIKLE!"}</h2>
          <p class="result-hi" lang="hi">${busted ? "पकड़े गए!" : "बच निकले!"}</p>
          <p class="result-score"><span>Score</span><strong id="resultScore">${formatNumber(result.score)}</strong></p>
          ${result.newRecord
            ? `<p class="result-record">★ New record ★</p>`
            : `<p class="result-best">Best ${formatNumber(result.best)}</p>`}
        </header>
        <div class="result-body">
          <dl class="result-stats">${stats.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
          <ul class="result-goals">${goals.map((g) => `
            <li class="${g.done ? "done" : ""}">
              <span><b>${g.kind}</b> ${esc(g.label)}</span>
              <em>${g.done ? "✓" : `${formatNumber(g.progress)}/${formatNumber(g.target)}`}</em>
              <i style="--p:${Math.round((100 * g.progress) / g.target)}%"></i>
            </li>`).join("")}</ul>
          <p class="result-reels"><span class="reel-icon" aria-hidden="true"></span><strong>+${formatNumber(result.reelsEarned)}</strong> film reels · ${formatNumber(result.reels)} total · score ×${result.multiplier.toFixed(1)}</p>
        </div>
        <footer class="result-actions">
          <button type="button" id="retryBtn" class="result-retry" data-pad-primary>Retry <kbd>R</kbd></button>
          <button type="button" id="resultHome" class="result-home" data-pad-back>Home <kbd>Esc</kbd></button>
        </footer>
      </section>
    </div>`;

  const shownAt = performance.now();
  const armed = () => performance.now() - shownAt >= ARM_MS;
  const retry = () => {
    if (!armed()) return;
    closeResultCard();
    app.startQuickChase();
  };
  const home = () => {
    if (!armed()) return;
    closeResultCard();
    app.showTitle();
  };
  const retryButton = root.querySelector<HTMLButtonElement>("#retryBtn")!;
  retryButton.addEventListener("click", retry);
  root.querySelector("#resultHome")!.addEventListener("click", home);
  retryButton.focus({ preventScroll: true });

  listeners = new AbortController();
  window.addEventListener("keydown", (e) => {
    if (e.repeat) return;
    const onControl = (e.target as HTMLElement | null)?.closest?.("button, a");
    const enter = e.code === "Enter" || e.code === "NumpadEnter";
    if (e.code === "KeyR" || (enter && !onControl)) {
      e.preventDefault();
      retry();
    } else if (e.code === "Escape") {
      e.preventDefault();
      home();
    }
  }, { signal: listeners.signal });

  if (!reducedMotion()) countUp(root.querySelector<HTMLElement>("#resultScore")!, result.score);
}

function countUp(el: HTMLElement, total: number): void {
  const started = performance.now();
  const tick = (now: number) => {
    const t = Math.min(1, (now - started) / 700);
    el.textContent = formatNumber(total * (1 - (1 - t) ** 3));
    if (t < 1 && el.isConnected) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
