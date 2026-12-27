import * as THREE from "three";
import type { CoinState } from "../../contracts";
import { REFLECT_LAYER } from "./common";

const DRAW_DIST_M = 85;
const MAX = 72;

/** Spinning gold coins, one draw call. Only the ones near the player are drawn. */
export class CoinRenderer {
  readonly mesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();

  constructor() {
    const geometry = new THREE.CylinderGeometry(0.44, 0.44, 0.1, 20).rotateX(Math.PI / 2);
    // Lit by its own glow so it reads as gold in the darkest lane without blooming white.
    const rim = new THREE.MeshStandardMaterial({ color: "#c98a12", metalness: 0.7, roughness: 0.32, emissive: "#b86a00", emissiveIntensity: 0.9 });
    const face = new THREE.MeshStandardMaterial({ color: "#ffcf3f", metalness: 0.45, roughness: 0.3, emissive: "#ffa200", emissiveIntensity: 1.05 });
    this.mesh = new THREE.InstancedMesh(geometry, [rim, face, face], MAX);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.layers.enable(REFLECT_LAYER);
  }

  update(coins: readonly CoinState[] | undefined, timeSec: number, x = 0, z = 0): void {
    let n = 0;
    for (const coin of coins ?? []) {
      if (n === MAX) break;
      if (coin.awaySec > 0 || Math.abs(coin.x - x) > DRAW_DIST_M || Math.abs(coin.z - z) > DRAW_DIST_M) continue;
      this.dummy.position.set(coin.x, 0.95 + Math.sin(timeSec * 2.4 + coin.x + coin.z) * 0.07, coin.z);
      this.dummy.rotation.y = timeSec * 3.2 + (coin.x + coin.z) * 0.2;
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(n++, this.dummy.matrix);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
