import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { SCENES } from "../content/locales/scenes";
import manifest from "../content/voice/manifest.json";
import { VOICE_SCRIPT } from "../src/presentation/voiceDirector";

const seconds = manifest;
const clip = (id) => `public/audio/voice/${id}.mp3`;

it("bundles a playable clip for every chase line and every public story line", () => {
  const chase = Object.values(VOICE_SCRIPT).flat(2).map((l) => l.id);
  const story = SCENES.flatMap((s) => s.lines)
    .filter((l) => !l.privateAudio && ["Kabir", "Meera", "Raghu"].includes(l.speaker)).map((l) => `scene_${l.id}`);
  for (const id of [...chase, ...story]) {
    expect(existsSync(clip(id)), id).toBe(true);
    expect(seconds[id], id).toBeGreaterThan(0.6);
    expect(seconds[id], id).toBeLessThan(8);
  }
  // Spoken story lines must fit their slot, unless silent film captions follow.
  for (const s of SCENES) s.lines.forEach((l, i) => {
    const slot = s.lines[i + 1]?.speaker === "B2 Print" ? 9 : (s.lines[i + 1]?.startSec ?? s.durationSec) - l.startSec;
    if (seconds[`scene_${l.id}`]) expect(seconds[`scene_${l.id}`], l.id).toBeLessThanOrEqual(slot + 0.1);
  });
  expect(new Set(Object.keys(seconds))).toEqual(new Set([...chase, ...story]));
});

it("gives every line its own audio and never voices a private confession", () => {
  const hashes = Object.keys(seconds).map((id) => createHash("sha256").update(readFileSync(clip(id))).digest("hex"));
  expect(new Set(hashes).size).toBe(hashes.length);
  for (const l of SCENES.flatMap((s) => s.lines).filter((x) => x.privateAudio)) expect(seconds[`scene_${l.id}`]).toBeUndefined();
});
