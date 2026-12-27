import type * as THREE from "three";

/**
 * The jeep is painted with vertex colours, so there is no paint texture to swap.
 * Kept for src/app/paint.ts, which only uses it when a renderer lacks setJeepPaint().
 */
export function getJeepTexturePack(): { paintMap: THREE.Texture | null } {
  return { paintMap: null };
}
