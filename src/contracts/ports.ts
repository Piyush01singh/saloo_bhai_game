import type { AssetManifestEntry, SaveDTO, SettingsDTO, SimulationSnapshot } from "./types";

export interface StoragePort {
  isAvailable(): boolean;
  isSessionOnly(): boolean;
  loadCampaign(): Promise<SaveDTO | null>;
  saveCampaign(save: SaveDTO): Promise<void>;
  loadPreviousCampaign(): Promise<SaveDTO | null>;
  clearCampaign(): Promise<void>;
  loadSettings(): Promise<SettingsDTO | null>;
  saveSettings(settings: SettingsDTO): Promise<void>;
}

export interface AssetLease {
  readonly id: string;
  readonly version: string;
  release(): void;
}

export interface AssetCachePort {
  acquire(entry: AssetManifestEntry): Promise<AssetLease>;
  getActiveLeaseCount(id: string): number;
  getTotalLeases(): number;
  getLoadedIds(): string[];
  evictUnreferenced(): string[];
}

export interface AudioPort {
  unlock(): void;
  setPaused(paused: boolean): void;
  update(snapshot: SimulationSnapshot): void;
  playHorn(short?: boolean): void;
  playTap(): void;
  playLatch(): void;
  playShutter(): void;
  playMirrorDetent(): void;
  playProjectorStart(): void;
  playStarterClick(): void;
  playEngineStart(): void;
  playSpanner(): void;
  dispose(): void;
}

export interface RendererPort {
  mount(container: HTMLElement): void;
  render(snapshot: SimulationSnapshot, alpha: number): void;
  resize(width: number, height: number): void;
  dispose(): void;
}
