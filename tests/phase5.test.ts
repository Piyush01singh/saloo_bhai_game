import { describe, expect, it } from "vitest";
import { ACTION_PRESETS, ALL_CHAPTERS, ASSET_MANIFEST, NAAZ_CHAPTERS, POSTCARD_CHAPTER } from "../content";
import { MissionRunner } from "../src/missions";
import { AdaptiveQualityManager, IndexedDbStorage, LeaseAssetCache, migrateSaveDTO } from "../src/platform";
import { createDefaultItemOwners } from "../src/simulation";

describe("Phase 5 · Release validation, migrations, cache, quality & reuse", () => {
  it("migrates v1 save to v2 and preserves Six aboard on step split mapping", () => {
    const v1Save = {
      schemaVersion: 1,
      arcId: "naaz",
      chapterId: "naaz.forest",
      chapterRevision: 1,
      nextStepId: "back_split_a",
      completedChapters: [],
      unlockedChapters: ["naaz.forest"],
      facts: ["six_strapped"],
      checkpointId: "back_split_a",
      playerLead: "kabir",
      playerOnFoot: false,
      playerTransform: { position: { x: 150, y: 0, z: 24 }, yaw: 0 },
      jeepTransform: { position: { x: 150, y: 0, z: 24 }, yaw: 0 },
      jeepSeats: { driver: "kabir", front_passenger: "meera", rear_left: "raghu" },
      jeepFlags: { dashOpen: false, earthStrapTight: true, starterReady: true, plateInspected: true, dryCaseHasSix: true, dryCaseHasB2: false },
      itemOwners: { ...createDefaultItemOwners(), reel_six: "kabir" }
    };

    const res = migrateSaveDTO(v1Save);
    expect(res.status).toBe("migrated");
    expect(res.save?.schemaVersion).toBe(2);
    expect(res.save?.nextStepId).toBe("back");
    expect(res.save?.itemOwners.reel_six).toBe("jeep_case");
  });

  it("preserves unknown newer schemaVersion untouched and falls back gracefully in session-only mode", async () => {
    const future = { schemaVersion: 99, customFutureField: "keep-me" };
    const res = migrateSaveDTO(future);
    expect(res.status).toBe("unknown_future_preserved");
    expect((res.save as unknown as { customFutureField: string }).customFutureField).toBe("keep-me");

    const storage = new IndexedDbStorage(true);
    expect(storage.isSessionOnly()).toBe(true);
    await storage.saveCampaign({
      schemaVersion: 2,
      arcId: "naaz",
      chapterId: "naaz.forest",
      chapterRevision: 1,
      nextStepId: "plate",
      completedChapters: [],
      unlockedChapters: ["naaz.forest"],
      facts: [],
      checkpointId: null,
      playerLead: "kabir",
      playerOnFoot: true,
      playerTransform: { position: { x: 0, y: 0, z: 0 }, yaw: 0 },
      jeepTransform: { position: { x: 0, y: 0, z: 12 }, yaw: 0 },
      jeepSeats: { driver: null, front_passenger: "meera", rear_left: "raghu" },
      jeepFlags: { dashOpen: false, earthStrapTight: true, starterReady: true, plateInspected: false, dryCaseHasSix: false, dryCaseHasB2: false },
      itemOwners: createDefaultItemOwners(),
      weather: "rain",
      timeLabel: "11:30 PM",
      worldSeed: 1994,
      routeChoice: "none",
      savedAtIso: new Date().toISOString()
    });
    const loaded = await storage.loadCampaign();
    expect(loaded?.nextStepId).toBe("plate");
  });

  it("deduplicates concurrent asset leases and evicts zero-lease non-critical bundles across 10 chapter cycles", async () => {
    const cache = new LeaseAssetCache();
    const entry = ASSET_MANIFEST.find((a) => a.id === "naaz.forest.v1")!;
    const runner = new MissionRunner(ALL_CHAPTERS, ACTION_PRESETS);

    for (let i = 0; i < 10; i++) {
      runner.startChapter("naaz.forest");
      const [l1, l2] = await Promise.all([cache.acquire(entry), cache.acquire(entry)]);
      expect(cache.getActiveLeaseCount(entry.id)).toBe(2);
      l1.release();
      l2.release();
      runner.unloadChapter();
      const evicted = cache.evictUnreferenced();
      expect(evicted).toContain(entry.id);
    }
    expect(cache.getTotalLeases()).toBe(0);
  });

  it("drops promptly on sustained stalls, even right after an upgrade", () => {
    const mgr = new AdaptiveQualityManager("medium");
    for (let i = 0; i < 65; i++) mgr.recordFrame(16);
    expect(mgr.currentTier).toBe("high");
    mgr.recordFrame(800);
    expect(mgr.currentTier).toBe("high");
    for (let i = 0; i < 8; i++) mgr.recordFrame(130);
    expect(mgr.currentTier).toBe("low");
    mgr.reset("medium");
    expect(mgr.getState().renderScale).toBe(0.9);
  });

  it("keeps quality when the display is capped but the frame itself is cheap", () => {
    const mgr = new AdaptiveQualityManager("medium");
    for (let i = 0; i < 200; i++) mgr.recordFrame(100, 4);
    expect(mgr.currentTier).toBe("high");
    for (let i = 0; i < 8; i++) mgr.recordFrame(100, 90);
    expect(mgr.currentTier).toBe("low");
  });

  it("adapts quality downward under slow frames with hysteresis", () => {
    const mgr = new AdaptiveQualityManager("high");
    let changed = null;
    for (let i = 0; i < 60; i++) {
      const r = mgr.recordFrame(48);
      if (r) changed = r;
    }
    expect(changed?.tier).toBe("medium");
    expect(changed?.renderScale).toBeLessThan(1.0);
  });

  it("runs The Monsoon Postcard future arc after naaz.taps without modifying shared systems or Naaz definitions", () => {
    const runner = new MissionRunner(ALL_CHAPTERS, ACTION_PRESETS);
    // Locked before naaz.taps completes
    expect(runner.isChapterUnlocked("postcard.clock")).toBe(false);

    // Complete Naaz arc
    runner.setProgress(
      NAAZ_CHAPTERS.map((c) => c.id),
      NAAZ_CHAPTERS.map((c) => c.id),
      ["arc_naaz_complete"]
    );
    expect(runner.isChapterUnlocked(POSTCARD_CHAPTER.id)).toBe(true);

    runner.startChapter(POSTCARD_CHAPTER.id);
    // collect -> reach (checkpointAfter!)
    let rs = runner.getState();
    runner.handleEvent({ type: "ActionDone", run: rs.run, step: "collect", attempt: rs.attempt }, false);
    rs = runner.getState();
    runner.handleEvent({ type: "ActionDone", run: rs.run, step: "reach", attempt: rs.attempt }, false);
    expect(runner.getCurrentStep()?.id).toBe("compose");

    // Fail a pursuit after parking -> MUST resume at `compose`
    runner.handleEvent({ type: "PursuitEnded", result: "caught", tick: 500 }, false);
    expect(runner.getCurrentStep()?.id).toBe("compose");

    // Finish compose & share
    rs = runner.getState();
    runner.handleEvent({ type: "ActionDone", run: rs.run, step: "compose", attempt: rs.attempt }, false);
    rs = runner.getState();
    const end = runner.handleEvent({ type: "ActionDone", run: rs.run, step: "share", attempt: rs.attempt }, false);
    expect(end.finished).toBe(true);
    expect(runner.getState().completedChapters.has("postcard.clock")).toBe(true);
  });
});
