// Repeatable playtest: drives the real game in installed Chrome with real key input.
// Usage: node tools/playtest.mjs <scenario> [--url http://localhost:5199] [--out dir] [--mobile] [--quality high|medium|low]
// A scenario is a JSON file or one of the built-ins below. Prints a JSON report; saves screenshots to --out.
import { chromium } from "playwright-core";
import { mkdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : args[i + 1];
};
const url = opt("url", "http://localhost:5199");
const out = opt("out", "playtest-out");
const mobile = args.includes("--mobile");
const name = args[0] ?? "chase";

// Steps: ["click", selector] ["wait", ms] ["down", key] ["up", key] ["press", key] ["shot", name] ["eval", js] ["fps", ms]
const BUILT_IN = {
  home: [["wait", 3000], ["shot", "home"], ["fps", 3000]],
  chase: [
    ["wait", 2500], ["shot", "home"], ["click", "#quickChaseBtn"], ["down", "KeyW"],
    ["wait", 3000], ["shot", "chase-3s"], ["fps", 4000], ["shot", "chase-7s"],
    ["down", "KeyD"], ["wait", 700], ["up", "KeyD"], ["wait", 2500], ["shot", "chase-10s"], ["up", "KeyW"]
  ]
};
const steps = existsSync(name) ? JSON.parse(readFileSync(name, "utf8")) : BUILT_IN[name];
if (!steps) throw new Error(`Unknown scenario ${name}`);
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  // Scripted Chrome renders in software here: use it for behaviour, cues and screenshots, never for FPS claims.
  ignoreDefaultArgs: ["--enable-unsafe-swiftshader"],
  args: ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", "--mute-audio"]
});
const page = await browser.newPage(mobile
  ? { viewport: { width: Number(opt("width", 844)), height: Number(opt("height", 390)) }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }
  : { viewport: { width: Number(opt("width", 960)), height: Number(opt("height", 540)) } });
const report = { url, name, errors: [], cues: [], evals: [], fps: [], failedRequests: [] };
page.on("console", (m) => { if (m.type() === "error") report.errors.push(m.text()); });
page.on("pageerror", (e) => report.errors.push(String(e)));
page.on("response", (r) => { if (r.status() >= 400) report.failedRequests.push(`${r.status()} ${r.url()}`); });

const t0 = Date.now();
await page.goto(url, { waitUntil: "load" });
report.loadMs = Date.now() - t0;
// Record every distinct voice cue with its time so tests can check that lines match events.
await page.evaluate(() => {
  window.__CUES__ = [];
  let last = "";
  setInterval(() => {
    const cue = window.__REEL_RUN_LAST_CUE__;
    const key = cue ? `${cue.seq ?? ""}|${cue.scenario}|${cue.hi}` : "";
    if (cue && key !== last) window.__CUES__.push({ atMs: Math.round(performance.now()), ...cue });
    last = key;
  }, 50);
});
for (const [op, a] of steps) {
  if (op === "click") await page.locator(a).first().click({ timeout: 15000 });
  else if (op === "wait") await page.waitForTimeout(a);
  else if (op === "down") await page.keyboard.down(a);
  else if (op === "up") await page.keyboard.up(a);
  else if (op === "press") await page.keyboard.press(a);
  else if (op === "shot") await page.screenshot({ path: join(out, `${a}.jpg`), type: "jpeg", quality: 82 });
  else if (op === "eval") report.evals.push(await page.evaluate(a));
  else if (op === "fps") {
    report.fps.push(await page.evaluate((ms) => new Promise((done) => {
      const times = [];
      let prev = performance.now();
      const end = prev + ms;
      const f = (now) => {
        times.push(now - prev);
        prev = now;
        if (now < end) return requestAnimationFrame(f);
        times.sort((x, y) => x - y);
        done({ fps: Math.round(1000 * times.length / ms), p50: +times[times.length >> 1].toFixed(1), p95: +times[Math.floor(times.length * 0.95)].toFixed(1), max: +times.at(-1).toFixed(1) });
      };
      requestAnimationFrame(f);
    }), a));
  } else throw new Error(`Unknown step ${op}`);
}
report.cues = await page.evaluate(() => window.__CUES__);
report.stats = await page.evaluate(() => window.__REEL_RUN_STATS__ ?? null);
report.prof = await page.evaluate(() => window.__REEL_RUN_PROF__ ?? null);
report.speed = await page.evaluate(() => document.getElementById("speedNum")?.textContent ?? null);
report.gpu = await page.evaluate(() => {
  const gl = document.createElement("canvas").getContext("webgl2");
  const e = gl?.getExtension("WEBGL_debug_renderer_info");
  return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : null;
});
console.log(JSON.stringify(report, null, 1));
await browser.close();
