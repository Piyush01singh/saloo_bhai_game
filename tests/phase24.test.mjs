import { readFile } from "node:fs/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { GltfCastLibrary, selectCastModelForActor } from "../src/presentation/gltfCast";
import { createInitialActors, createInitialTraffic, FOOTPATH_WALKER_SPECS } from "../src/systems/world";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Phase 24 · Tier-aware walker materials, readiness & crowd regression", () => {
  it("preserves full PBR on all 3 leads while using lightweight Lambert materials on street walkers", async () => {
    vi.stubGlobal("self", globalThis);
    vi.stubGlobal("createImageBitmap", async () => ({ width: 1, height: 1 }));
    vi.spyOn(GLTFLoader.prototype, "loadAsync").mockImplementation(async function (url) {
      const bytes = await readFile(new URL("../public/" + url, import.meta.url));
      return this.parseAsync(Uint8Array.from(bytes).buffer, "");
    });

    const lib = new GltfCastLibrary();
    const ready = [];
    await lib.preload((k) => ready.push(k));
    expect(ready.sort()).toEqual(["commuter", "kabir_hero", "meera", "raghu", "traveller"]);
    expect(lib.hasModel("kabir_hero")).toBe(true);
    expect(lib.isFailed("kabir_hero")).toBe(false);

    const actors = createInitialActors();
    for (const leadId of ["lead.kabir", "lead.meera", "lead.raghu"]) {
      const actor = actors.find((a) => a.id === leadId);
      const rig = lib.instantiate(actor);
      expect(rig).not.toBeNull();
      expect(rig.face?.morphTargetDictionary).toEqual({ blinkLeft: 0, blinkRight: 1, jawOpen: 2 });
      let stdCount = 0;
      rig.root.traverse((o) => {
        if (o.isMesh && o.material?.type === "MeshStandardMaterial") stdCount++;
      });
      expect(stdCount).toBeGreaterThan(0);
    }

    const walker = actors.find((a) => a.id.startsWith("walker.") && a.gender === "man");
    const walkerRig = lib.instantiate(walker);
    expect(walkerRig).not.toBeNull();
    let lambertCount = 0;
    let customShaderCount = 0;
    walkerRig.root.traverse((o) => {
      if (o.isMesh) {
        const m = o.material;
        if (m?.type === "MeshLambertMaterial") lambertCount++;
        if (m?.customProgramCacheKey?.().includes("commuter")) customShaderCount++;
      }
    });
    expect(lambertCount).toBeGreaterThan(0);
    expect(customShaderCount).toBe(0);
  });

  it("keeps full crowd count, bidirectional walkers, protected children, and street traffic", () => {
    const actors = createInitialActors();
    expect(actors).toHaveLength(28);
    expect(FOOTPATH_WALKER_SPECS.length).toBeGreaterThanOrEqual(16);
    expect(createInitialTraffic().length).toBeGreaterThanOrEqual(10);

    const children = actors.filter((a) => a.ageGroup === "child");
    expect(children).toHaveLength(2);
    expect(children.every((c) => selectCastModelForActor(c) === null && c.protected)).toBe(true);
  });
});
