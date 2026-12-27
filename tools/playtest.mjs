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
const name = args[0] ?? "drive";

// Steps: ["click", selector] ["wait", ms] ["down", key] ["up", key] ["press", key] ["shot", name] ["eval", js] ["fps", ms]
const BUILT_IN = {
  home: [["wait", 3000], ["shot", "home"], ["fps", 3000]],
  // Drive off peacefully, then run someone over and see the police arrive.
  drive: [
    ["wait", 6000], ["shot", "home"], ["click", "#play"], ["down", "KeyW"], ["wait", 4000], ["shot", "driving"],
    ["eval", "({ calm: !__REEL_RUN_APP__.state.pursuit.active, score: __REEL_RUN_APP__.run.state.score, coins: __REEL_RUN_APP__.run.state.coins })"],
    ["eval", "(() => { const s = __REEL_RUN_APP__.state, j = s.jeep, w = s.actors.find((a) => a.id.startsWith('walker.')); w.position = { x: j.position.x + Math.sin(j.yaw) * 5, y: 0, z: j.position.z + Math.cos(j.yaw) * 5 }; })()"],
    ["wait", 2500], ["shot", "crime"], ["up", "KeyW"],
    ["eval", "({ chased: __REEL_RUN_APP__.state.pursuit.active, stars: __REEL_RUN_APP__.state.pursuit.stars })"],
    ["press", "Escape"], ["wait", 500], ["shot", "paused"]
  ]
};
const steps = existsSync(name) ? JSON.parse(readFileSync(name, "utf8")) : BUILT_IN[name];
if (!steps) throw new Error(`Unknown scenario ${name}`);
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  // Scripted Chrome renders in software here: use it for behaviour and screenshots, never for FPS claims.
  ignoreDefaultArgs: ["--enable-unsafe-swiftshader"],
  args: ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required", "--mute-audio"]
});
const page = await browser.newPage(mobile
  ? { viewport: { width: Number(opt("width", 844)), height: Number(opt("height", 390)) }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }
  : { viewport: { width: Number(opt("width", 960)), height: Number(opt("height", 540)) } });
const report = { url, name, errors: [], evals: [], fps: [], failedRequests: [] };
page.on("console", (m) => { if (m.type() === "error") report.errors.push(m.text()); });
page.on("pageerror", (e) => report.errors.push(String(e)));
page.on("response", (r) => { if (r.status() >= 400) report.failedRequests.push(`${r.status()} ${r.url()}`); });

const t0 = Date.now();
await page.goto(url, { waitUntil: "load" });
report.loadMs = Date.now() - t0;
for (const [op, a] of steps) {
  if (op === "click") {
    // A plain mouse click: Playwright's own click waits for the pulsing PLAY button to stand still.
    const box = await page.locator(a).first().boundingBox({ timeout: 15000 });
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }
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
report.stats = await page.evaluate(() => window.__REEL_RUN_STATS__ ?? null);
report.prof = await page.evaluate(() => window.__REEL_RUN_PROF__ ?? null);
report.speed = await page.evaluate(() => document.getElementById("speed")?.textContent ?? null);
report.gpu = await page.evaluate(() => {
  const gl = document.createElement("canvas").getContext("webgl2");
  const e = gl?.getExtension("WEBGL_debug_renderer_info");
  return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : null;
});
console.log(JSON.stringify(report, null, 1));
await browser.close();
