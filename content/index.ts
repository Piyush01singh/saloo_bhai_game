import { validateContentRegistry } from "../src/contracts";
import { NAAZ_CHAPTERS } from "./arcs/naaz/chapters";
import { POSTCARD_CHAPTER } from "./arcs/postcard/chapter";
import { SCENES } from "./locales/scenes";
import { ACTION_PRESETS, ASSET_MANIFEST, START_PRESETS } from "./shared/presets";

export const ALL_CHAPTERS = [...NAAZ_CHAPTERS, POSTCARD_CHAPTER];

export const CONTENT_REGISTRY = {
  chapters: ALL_CHAPTERS,
  presets: ACTION_PRESETS,
  scenes: SCENES,
  startPresets: START_PRESETS,
  assetBundles: ASSET_MANIFEST.map((a) => a.id)
};

export function assertValidContent(): void {
  const res = validateContentRegistry(CONTENT_REGISTRY);
  if (!res.valid) {
    throw new Error(`Invalid content registry:\n${res.errors.join("\n")}`);
  }
}

export { ASSET_MANIFEST, START_PRESETS, ACTION_PRESETS, SCENES, NAAZ_CHAPTERS, POSTCARD_CHAPTER };
