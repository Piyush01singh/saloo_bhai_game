import * as THREE from "three";
import type { CoinState } from "../../contracts";
import { REFLECT_LAYER } from "./common";

const DRAW_DIST_M = 85;
const MAX = 72;

function coinFace(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#ffc22a";
  g.fillRect(0, 0, 128, 128);
  g.lineWidth = 9;
  g.strokeStyle = "#a85f00";
  g.beginPath();
  g.arc(64, 64, 47, 0, Math.PI * 2);
  g.stroke();
  // The cap's own UVs lie on their side once the coin stands up.
  g.fillStyle = "#8f4d00";
  g.font = "800 74px system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.translate(64, 64);
  g.rotate(-Math.PI / 2);
  g.fillText("₹", 0, 4);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Spinning gold coins, one draw call. Only the ones near the player are drawn. */
export class CoinRenderer {
  readonly mesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();

  constructor() {
    const geometry = new THREE.CylinderGeometry(0.44, 0.44, 0.1, 20).rotateX(Math.PI / 2);
    // Lit by its own glow so it reads as gold in the darkest lane without blooming white.
    const rim = new THREE.MeshStandardMaterial({ color: "#c98a12", metalness: 0.7, roughness: 0.32, emissive: "#8a4b00", emissiveIntensity: 0.45 });
    const map = coinFace();
    const face = new THREE.MeshStandardMaterial({ map, color: "#8c8c8c", metalness: 0.2, roughness: 0.42, emissive: "#ffffff", emissiveMap: map, emissiveIntensity: 0.3 });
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
