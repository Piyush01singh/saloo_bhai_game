/** Best score, coins and settings, kept in localStorage. Stored values are never trusted. */
import type { SettingsDTO } from "../contracts";
import type { HintId } from "./hints";

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface Profile {
  bestScore: number;
  coins: number;
}

export type Learned = Record<HintId, boolean>;

// The old story and garage saves scored differently, so they are left alone under their own keys.
const PROFILE_KEY = "reelrun.city.v1";
const SETTINGS_KEY = "reelrun.settings.v1";
const LEARNED_KEY = "reelrun.learned.v1";

/** localStorage throws in private windows and sandboxed frames, even on property access. */
export function browserStore(): KeyValueStore | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function read(store: KeyValueStore | null, key: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(store?.getItem(key) ?? "null");
    return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function write(store: KeyValueStore | null, key: string, value: unknown): void {
  try {
    store?.setItem(key, JSON.stringify(value));
  } catch {
    // Quota or privacy mode: progress stays for this visit only.
  }
}

const count = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

export function loadProfile(store: KeyValueStore | null): Profile {
  const raw = read(store, PROFILE_KEY);
  return { bestScore: count(raw.bestScore), coins: count(raw.coins) };
}

export const saveProfile = (store: KeyValueStore | null, profile: Profile): void => write(store, PROFILE_KEY, profile);

export function defaultSettings(): SettingsDTO {
  return { volume: 0.7, qualityTier: "medium", adaptiveQuality: true, reducedShake: false };
}

export function loadSettings(store: KeyValueStore | null): SettingsDTO {
  const raw = read(store, SETTINGS_KEY);
  const out = defaultSettings();
  if (typeof raw.volume === "number" && raw.volume >= 0 && raw.volume <= 1) out.volume = raw.volume;
  if (raw.qualityTier === "low" || raw.qualityTier === "medium" || raw.qualityTier === "high") out.qualityTier = raw.qualityTier;
  if (typeof raw.adaptiveQuality === "boolean") out.adaptiveQuality = raw.adaptiveQuality;
  return out;
}

export const saveSettings = (store: KeyValueStore | null, settings: SettingsDTO): void => write(store, SETTINGS_KEY, settings);

export function loadLearned(store: KeyValueStore | null): Learned {
  const raw = read(store, LEARNED_KEY);
  return { gas: raw.gas === true, steer: raw.steer === true, nitro: raw.nitro === true };
}

export const saveLearned = (store: KeyValueStore | null, learned: Learned): void => write(store, LEARNED_KEY, learned);
