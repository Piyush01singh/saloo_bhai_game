import type { SaveDTO, SettingsDTO, StoragePort } from "../contracts";
import { SUPPORTED_SAVE_SCHEMA_VERSION, validateSaveDTO } from "../contracts";

const DB_NAME = "reel_run_noorabad";
const DB_VERSION = 1;
const STORE_NAME = "kv";
const KEY_CURRENT = "campaign_current";
const KEY_PREVIOUS = "campaign_previous";
const KEY_SETTINGS = "settings";

export interface MigrationResult {
  save: SaveDTO | null;
  status: "ok" | "migrated" | "unknown_future_preserved" | "invalid";
  message?: string;
}

/**
 * Pure ordered save migration pipeline.
 * - Keeps schemaVersion separate from chapterRevision.
 * - Maps renamed/split steps explicitly (e.g., old `back` -> `back` keeping Six aboard).
 * - Preserves unknown newer schemaVersion untouched!
 */
export function migrateSaveDTO(raw: unknown): MigrationResult {
  if (!raw || typeof raw !== "object") {
    return { save: null, status: "invalid", message: "Save payload is not an object" };
  }
  const obj = raw as Record<string, unknown>;
  const ver = typeof obj.schemaVersion === "number" ? obj.schemaVersion : 0;

  if (ver > SUPPORTED_SAVE_SCHEMA_VERSION) {
    // Unknown newer save must be preserved untouched!
    return {
      save: raw as SaveDTO,
      status: "unknown_future_preserved",
      message: `Save schema v${ver} is newer than supported v${SUPPORTED_SAVE_SCHEMA_VERSION}; preserving untouched.`
    };
  }

  let working: Record<string, unknown> = structuredClone(obj);
  let didMigrate = false;

  if (ver === 1) {
    didMigrate = true;
    working.schemaVersion = 2;
    working.routeChoice = working.routeChoice ?? "none";
    working.worldSeed = typeof working.worldSeed === "number" ? working.worldSeed : 1994;
    if (!working.savedAtIso) working.savedAtIso = new Date().toISOString();
    // Explicit step mapping example: if chapter naaz.forest revision upgraded and split `back`,
    // keep player on `back` safely with Six still aboard in jeep_case.
    if (working.chapterId === "naaz.forest" && working.nextStepId === "back_split_a") {
      working.nextStepId = "back";
      const owners = (working.itemOwners ?? {}) as Record<string, string>;
      owners.reel_six = "jeep_case";
      working.itemOwners = owners;
    }
  }

  // Strip any accidental live renderer handles
  delete working.scene;
  delete working.renderer;
  delete working.mesh;

  const check = validateSaveDTO(working);
  if (!check.valid) {
    return { save: null, status: "invalid", message: check.errors.join("; ") };
  }

  return {
    save: working as SaveDTO,
    status: didMigrate ? "migrated" : "ok"
  };
}

export class IndexedDbStorage implements StoragePort {
  private sessionOnly = false;
  private memCurrent: SaveDTO | null = null;
  private memPrevious: SaveDTO | null = null;
  private memSettings: SettingsDTO | null = null;
  private dbPromise: Promise<IDBDatabase | null> | null = null;

  constructor(forceSessionOnly = false) {
    this.sessionOnly = forceSessionOnly || typeof indexedDB === "undefined";
  }

  isAvailable(): boolean {
    return !this.sessionOnly;
  }

  isSessionOnly(): boolean {
    return this.sessionOnly;
  }

  private getDb(): Promise<IDBDatabase | null> {
    if (this.sessionOnly) return Promise.resolve(null);
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => {
          this.sessionOnly = true;
          resolve(null);
        };
      } catch {
        this.sessionOnly = true;
        resolve(null);
      }
    });
    return this.dbPromise;
  }

  private async readKey<T>(key: string): Promise<T | null> {
    const db = await this.getDb();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => resolve((req.result as T) ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  private async writeKey<T>(key: string, val: T): Promise<boolean> {
    const db = await this.getDb();
    if (!db) return false;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put(val, key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => {
          this.sessionOnly = true;
          resolve(false);
        };
      } catch {
        this.sessionOnly = true;
        resolve(false);
      }
    });
  }

  async loadCampaign(): Promise<SaveDTO | null> {
    const raw = this.sessionOnly ? this.memCurrent : await this.readKey<unknown>(KEY_CURRENT);
    if (!raw) return this.memCurrent;
    const migrated = migrateSaveDTO(raw);
    if (migrated.status === "unknown_future_preserved") {
      return migrated.save;
    }
    return migrated.save ?? this.memPrevious;
  }

  async loadPreviousCampaign(): Promise<SaveDTO | null> {
    if (this.sessionOnly) return this.memPrevious;
    return (await this.readKey<SaveDTO>(KEY_PREVIOUS)) ?? this.memPrevious;
  }

  async saveCampaign(save: SaveDTO): Promise<void> {
    const check = validateSaveDTO(save);
    if (!check.valid) return;

    // Never overwrite an unknown newer schema save!
    if (this.memCurrent && this.memCurrent.schemaVersion > SUPPORTED_SAVE_SCHEMA_VERSION) {
      return;
    }
    if (!this.sessionOnly) {
      const existing = await this.readKey<SaveDTO>(KEY_CURRENT);
      if (existing && existing.schemaVersion > SUPPORTED_SAVE_SCHEMA_VERSION) {
        return;
      }
      if (existing) {
        this.memPrevious = existing;
        await this.writeKey(KEY_PREVIOUS, existing);
      }
      const ok = await this.writeKey(KEY_CURRENT, save);
      if (!ok) {
        this.sessionOnly = true;
      }
    } else if (this.memCurrent) {
      this.memPrevious = this.memCurrent;
    }
    this.memCurrent = structuredClone(save);
  }

  async clearCampaign(): Promise<void> {
    this.memCurrent = null;
    this.memPrevious = null;
    const db = await this.getDb();
    if (!db) return;
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(KEY_CURRENT);
      tx.objectStore(STORE_NAME).delete(KEY_PREVIOUS);
    } catch {
      // ignore
    }
  }

  async loadSettings(): Promise<SettingsDTO | null> {
    if (this.sessionOnly) return this.memSettings;
    return (await this.readKey<SettingsDTO>(KEY_SETTINGS)) ?? this.memSettings;
  }

  async saveSettings(settings: SettingsDTO): Promise<void> {
    this.memSettings = structuredClone(settings);
    if (!this.sessionOnly) {
      await this.writeKey(KEY_SETTINGS, settings);
    }
  }
}
