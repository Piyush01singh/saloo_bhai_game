/** Everything Quick Chase remembers between visits, plus small UI preferences. localStorage, never trusted. */

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface ActiveMission {
  /** Position in the endless mission sequence; see missionAt(). */
  index: number;
  progress: number;
}

export interface Profile {
  bestScore: number;
  bestDistanceM: number;
  reels: number;
  runs: number;
  missionsDone: number;
  missions: ActiveMission[];
  daily: { date: string; progress: number; done: boolean };
  paints: string[];
  paint: string;
}

export interface UiPrefs {
  subtitles: boolean;
  autoAccelerate: boolean;
  vibration: boolean;
  learned: { steer: boolean; gas: boolean; drift: boolean; nitro: boolean };
}

const PROFILE_KEY = "reelrun.arcade.v1";
const PREFS_KEY = "reelrun.prefs.v1";

export const FREE_PAINT = "naaz-red";

export function defaultProfile(): Profile {
  return {
    bestScore: 0,
    bestDistanceM: 0,
    reels: 0,
    runs: 0,
    missionsDone: 0,
    missions: [{ index: 0, progress: 0 }, { index: 1, progress: 0 }, { index: 2, progress: 0 }],
    daily: { date: "", progress: 0, done: false },
    paints: [FREE_PAINT],
    paint: FREE_PAINT
  };
}

export function defaultPrefs(): UiPrefs {
  return {
    subtitles: true,
    autoAccelerate: true,
    vibration: true,
    learned: { steer: false, gas: false, drift: false, nitro: false }
  };
}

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

const count = (v: unknown, fallback = 0): number =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback;

export function loadProfile(store: KeyValueStore | null): Profile {
  const raw = read(store, PROFILE_KEY);
  const out = defaultProfile();
  out.bestScore = count(raw.bestScore);
  out.bestDistanceM = count(raw.bestDistanceM);
  out.reels = count(raw.reels);
  out.runs = count(raw.runs);
  out.missionsDone = count(raw.missionsDone);
  if (Array.isArray(raw.missions) && raw.missions.length === 3) {
    out.missions = raw.missions.map((m, i) => ({
      index: count((m as ActiveMission | null)?.index, i),
      progress: count((m as ActiveMission | null)?.progress)
    }));
  }
  const daily = raw.daily as Profile["daily"] | undefined;
  if (daily && typeof daily.date === "string") {
    out.daily = { date: daily.date, progress: count(daily.progress), done: daily.done === true };
  }
  if (Array.isArray(raw.paints)) {
    out.paints = [...new Set([FREE_PAINT, ...raw.paints.filter((p): p is string => typeof p === "string")])];
  }
  if (typeof raw.paint === "string" && out.paints.includes(raw.paint)) out.paint = raw.paint;
  return out;
}

export function saveProfile(store: KeyValueStore | null, profile: Profile): void {
  write(store, PROFILE_KEY, profile);
}

export function loadPrefs(store: KeyValueStore | null): UiPrefs {
  const raw = read(store, PREFS_KEY);
  const out = defaultPrefs();
  for (const key of ["subtitles", "autoAccelerate", "vibration"] as const) {
    if (typeof raw[key] === "boolean") out[key] = raw[key];
  }
  const learned = (raw.learned ?? {}) as Record<string, unknown>;
  for (const key of ["steer", "gas", "drift", "nitro"] as const) out.learned[key] = learned[key] === true;
  return out;
}

export function savePrefs(store: KeyValueStore | null, prefs: UiPrefs): void {
  write(store, PREFS_KEY, prefs);
}
