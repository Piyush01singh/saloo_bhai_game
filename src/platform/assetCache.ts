import type { AssetCachePort, AssetLease, AssetManifestEntry } from "../contracts";

interface CacheRecord {
  entry: AssetManifestEntry;
  leases: number;
  loaded: boolean;
}

/**
 * Lease-counted, versioned asset cache that deduplicates concurrent loads
 * and releases unreferenced entries when lease counts drop to zero.
 */
export class LeaseAssetCache implements AssetCachePort {
  private records = new Map<string, CacheRecord>();
  private inFlight = new Map<string, Promise<void>>();

  async acquire(entry: AssetManifestEntry): Promise<AssetLease> {
    const key = `${entry.id}@${entry.version}`;
    let rec = this.records.get(key);
    if (!rec) {
      rec = { entry, leases: 0, loaded: false };
      this.records.set(key, rec);
    }

    if (!rec.loaded) {
      let p = this.inFlight.get(key);
      if (!p) {
        p = Promise.resolve().then(() => {
          const r = this.records.get(key);
          if (r) r.loaded = true;
          this.inFlight.delete(key);
        });
        this.inFlight.set(key, p);
      }
      await p;
    }

    rec.leases += 1;
    let released = false;

    return {
      id: entry.id,
      version: entry.version,
      release: () => {
        if (released) return;
        released = true;
        const current = this.records.get(key);
        if (current && current.leases > 0) {
          current.leases -= 1;
        }
      }
    };
  }

  getActiveLeaseCount(id: string): number {
    let total = 0;
    for (const rec of this.records.values()) {
      if (rec.entry.id === id) total += rec.leases;
    }
    return total;
  }

  getTotalLeases(): number {
    let total = 0;
    for (const rec of this.records.values()) {
      total += rec.leases;
    }
    return total;
  }

  getLoadedIds(): string[] {
    const ids: string[] = [];
    for (const rec of this.records.values()) {
      if (rec.loaded) ids.push(rec.entry.id);
    }
    return ids;
  }

  evictUnreferenced(): string[] {
    const evicted: string[] = [];
    for (const [key, rec] of this.records) {
      if (rec.leases === 0 && !rec.entry.critical) {
        this.records.delete(key);
        evicted.push(rec.entry.id);
      }
    }
    return evicted;
  }
}
