import type * as THREE from "three";
import { getJeepTexturePack } from "../presentation/jeepTextures";

type Paintable = {
  setJeepPaint?(hex: string | null): void;
  jeepVis?: { root: THREE.Object3D };
};

const painted = new WeakMap<object, THREE.MeshStandardMaterial[]>();

/**
 * Recolours the player's jeep; null restores the factory red.
 * Prefers renderer.setJeepPaint; otherwise recolours the body-paint material, found by its texture.
 */
export function applyJeepPaint(renderer: unknown, hex: string | null): void {
  const target = renderer as Paintable;
  if (target.setJeepPaint) {
    target.setJeepPaint(hex);
    return;
  }
  const root = target.jeepVis?.root;
  if (!root || typeof document === "undefined") return;
  let materials = painted.get(root);
  if (!materials) {
    const map = getJeepTexturePack().paintMap;
    const found = new Set<THREE.MeshStandardMaterial>();
    root.traverse((node) => {
      const material = (node as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (material?.map === map) found.add(material);
    });
    materials = [...found];
    painted.set(root, materials);
  }
  for (const material of materials) {
    // The factory texture has red baked in, so another colour needs the flat material.
    const map = hex ? null : getJeepTexturePack().paintMap;
    if (material.map !== map) material.needsUpdate = true;
    material.map = map;
    material.color.set(hex ?? "#ffffff");
  }
}
