import { readFile } from "node:fs/promises";
import { afterEach, expect, it, vi } from "vitest";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { GltfCastLibrary, updateGltfHumanRig } from "../src/presentation/gltfCast";
import { createInitialActors } from "../src/systems/world";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("decodes the shipped rigs, drives facial weights and clears seated IK on exit", async () => {
  // Stub only image decoding and the network. Parse the real meshopt data and animation tracks.
  vi.stubGlobal("self", globalThis);
  vi.stubGlobal("createImageBitmap", async () => ({ width: 1, height: 1 }));
  vi.spyOn(GLTFLoader.prototype, "loadAsync").mockImplementation(async function (url) {
    const bytes = await readFile(new URL("../public/" + url, import.meta.url));
    return this.parseAsync(Uint8Array.from(bytes).buffer, "");
  });
  const library = new GltfCastLibrary();
  const ready = [];
  await library.preload(key => ready.push(key));
  expect(ready.sort()).toEqual(["commuter", "kabir_hero", "meera", "raghu", "traveller"]);

  for (const actor of createInitialActors()) {
    if (actor.ageGroup === "child" || actor.pose === "sleep") {
      expect(library.instantiate(actor)).toBeNull();
      continue;
    }
    const rig = library.instantiate(actor);
    expect(Object.keys(rig.actions).sort()).toEqual(["Idle", "Run", "Walk"]);
    if (actor.role !== "lead") continue;
    const face = rig.face;
    expect(face.morphTargetDictionary).toEqual({ blinkLeft: 0, blinkRight: 1, jawOpen: 2 });
    for (const target of face.geometry.morphAttributes.position) {
      expect(target.array.some(value => value !== 0)).toBe(true);
    }
    updateGltfHumanRig(rig, { ...actor, pose: "sit" }, 1, { wink: 1, speaking: true });
    expect(face.morphTargetInfluences[1]).toBe(1);
    expect(face.morphTargetInfluences[2]).toBeGreaterThan(0);
    const standing = { ...actor, pose: "stand", gazeYaw: 0, gazePitch: 0 };
    updateGltfHumanRig(rig, standing, 1.1);
    expect(rig.currentClip).toBe("Idle");
    expect(rig.bones.lowerLegL.quaternion.angleTo(rig.restPose.get(rig.bones.lowerLegL).quat)).toBeLessThan(0.001);
    const head = rig.bones.head.quaternion.clone();
    updateGltfHumanRig(rig, standing, 1.2);
    expect(head.angleTo(rig.bones.head.quaternion)).toBeGreaterThan(0.0001);
    updateGltfHumanRig(rig, { ...standing, pose: "walk" }, 1.25);
    expect(rig.actions.Idle.getEffectiveWeight()).toBeGreaterThan(0);
    expect(rig.actions.Walk.getEffectiveWeight()).toBeGreaterThan(0);
  }
});
