/// <reference types="vite/client" />
import "@fontsource/baloo-2/latin-700.css";
import "@fontsource/baloo-2/latin-800.css";
import "../presentation/styles.css";
import { GameApp } from "./gameApp";
import { bindHudControls, createHud, HUD_TEMPLATE } from "./hud";
import { createScreens } from "./screens";

function bootstrap(): void {
  const root = document.getElementById("app")!;
  root.innerHTML = `
    <div id="viewport"></div>
    <div id="motionBlur" aria-hidden="true"></div>
    ${HUD_TEMPLATE}
    <div id="screens"></div>`;
  const screens = document.getElementById("screens")!;

  let updateHud: ReturnType<typeof createHud> | null = null;
  let updateScreens: ReturnType<typeof createScreens> | null = null;
  const app = new GameApp(document.getElementById("viewport")!, {
    onSnapshot(snap, meta) {
      updateHud?.(snap, meta);
      updateScreens?.(meta);
    },
    onMenuPad(press) {
      const target = screens.querySelector<HTMLElement>(press.back ? "[data-pad-back]" : "[data-pad-primary]");
      if (target && !target.closest("[inert]")) target.click();
    }
  });
  updateHud = createHud(root, app);
  updateScreens = createScreens(screens, app);
  // Lets playtest scripts stage a situation. Vite drops this from production builds.
  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__REEL_RUN_APP__ = app;
  bindHudControls(root, app);

  // Thumb controls appear on touch screens, and on the first touch of a hybrid laptop.
  const useTouch = () => {
    app.touchMode = true;
    root.classList.add("touch");
  };
  if (window.matchMedia("(pointer: coarse)").matches) useTouch();
  window.addEventListener("pointerdown", (event) => { if (event.pointerType === "touch") useTouch(); }, true);

  app.startLoop();
  // The menu is on screen before physics and characters are fetched.
  requestAnimationFrame(() => setTimeout(() => app.warmUp(), 0));
}

bootstrap();
