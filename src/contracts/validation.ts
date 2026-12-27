import type { ActionPreset, Chapter, SaveDTO, SceneDef } from "./types";

export const SUPPORTED_SAVE_SCHEMA_VERSION = 2;

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export interface ContentRegistryLike {
  chapters: readonly Chapter[];
  presets: readonly ActionPreset[];
  scenes: readonly SceneDef[];
  startPresets: readonly { id: string }[];
  assetBundles: readonly string[];
}

export function validateContentRegistry(registry: ContentRegistryLike): ValidationResult {
  const errors: string[] = [];

  const chapterIds = new Set<string>();
  const presetIds = new Set<string>();
  const sceneIds = new Set<string>();
  const startIds = new Set<string>();
  const bundleIds = new Set<string>(registry.assetBundles);

  for (const preset of registry.presets) {
    if (presetIds.has(preset.id)) {
      errors.push(`Duplicate preset ID: ${preset.id}`);
    }
    presetIds.add(preset.id);
  }

  for (const scene of registry.scenes) {
    if (sceneIds.has(scene.id)) {
      errors.push(`Duplicate scene ID: ${scene.id}`);
    }
    sceneIds.add(scene.id);
    if (scene.lines.length === 0) {
      errors.push(`Scene ${scene.id} has no subtitle lines`);
    }
    for (const line of scene.lines) {
      if (!line.hi.trim() || !line.en.trim()) {
        errors.push(`Scene ${scene.id} line ${line.id} missing Hindi or English text`);
      }
    }
  }

  for (const start of registry.startPresets) {
    if (startIds.has(start.id)) {
      errors.push(`Duplicate start preset ID: ${start.id}`);
    }
    startIds.add(start.id);
  }

  for (const preset of registry.presets) {
    if (preset.sceneId && !sceneIds.has(preset.sceneId)) {
      errors.push(`Preset ${preset.id} references missing scene: ${preset.sceneId}`);
    }
  }

  for (const ch of registry.chapters) {
    if (chapterIds.has(ch.id)) {
      errors.push(`Duplicate chapter ID: ${ch.id}`);
    }
    chapterIds.add(ch.id);
  }

  for (const ch of registry.chapters) {
    if (!startIds.has(ch.start)) {
      errors.push(`Chapter ${ch.id} references missing start preset: ${ch.start}`);
    }
    if (!bundleIds.has(ch.bundle)) {
      errors.push(`Chapter ${ch.id} references missing asset bundle: ${ch.bundle}`);
    }
    if (ch.party.includes(ch.lead)) {
      errors.push(`Chapter ${ch.id} party must list companions only (contains lead ${ch.lead})`);
    }
    if (ch.steps.length === 0) {
      errors.push(`Chapter ${ch.id} has no steps`);
    }
    const stepIds = new Set<string>();
    for (const step of ch.steps) {
      if (stepIds.has(step.id)) {
        errors.push(`Chapter ${ch.id} has duplicate step ID: ${step.id}`);
      }
      stepIds.add(step.id);
      const preset = registry.presets.find((p) => p.id === step.preset);
      if (!preset) {
        errors.push(`Chapter ${ch.id} step ${step.id} references missing preset: ${step.preset}`);
      } else if (preset.action !== step.action) {
        errors.push(
          `Chapter ${ch.id} step ${step.id} action mismatch: step=${step.action}, preset=${preset.action}`
        );
      }
    }
    if (ch.unlock && !chapterIds.has(ch.unlock)) {
      errors.push(`Chapter ${ch.id} unlocks unknown chapter: ${ch.unlock}`);
    }
    if (ch.requiresCompleted) {
      for (const req of ch.requiresCompleted) {
        if (!chapterIds.has(req)) {
          errors.push(`Chapter ${ch.id} requires unknown chapter: ${req}`);
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

export function validateSaveDTO(candidate: unknown): ValidationResult {
  const errors: string[] = [];
  if (!candidate || typeof candidate !== "object") {
    return { valid: false, errors: ["Save is not an object"] };
  }
  const s = candidate as Partial<SaveDTO>;
  if (typeof s.schemaVersion !== "number" || !Number.isInteger(s.schemaVersion) || s.schemaVersion < 1) {
    errors.push("Invalid schemaVersion");
  }
  if (typeof s.arcId !== "string" || !s.arcId) errors.push("Missing arcId");
  if (typeof s.chapterId !== "string" || !s.chapterId) errors.push("Missing chapterId");
  if (typeof s.chapterRevision !== "number") errors.push("Missing chapterRevision");
  if (typeof s.nextStepId !== "string" || !s.nextStepId) errors.push("Missing nextStepId");
  if (!Array.isArray(s.completedChapters)) errors.push("completedChapters must be an array");
  if (!Array.isArray(s.unlockedChapters)) errors.push("unlockedChapters must be an array");
  if (!Array.isArray(s.facts)) errors.push("facts must be an array");
  if (!s.playerTransform || typeof s.playerTransform.yaw !== "number") errors.push("Invalid playerTransform");
  if (!s.jeepTransform || typeof s.jeepTransform.yaw !== "number") errors.push("Invalid jeepTransform");
  if (!s.itemOwners || typeof s.itemOwners !== "object") errors.push("Invalid itemOwners");
  return { valid: errors.length === 0, errors };
}
