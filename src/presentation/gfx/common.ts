import * as THREE from "three";

/** Deterministic random stream so the city looks the same on every run. */
export function seededRandom(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Reflection layer: emissive things and black occluders seen by the wet-road mirror camera. */
export const REFLECT_LAYER = 1;

let noiseTex: THREE.DataTexture | null = null;

/** 256px tiling value noise. R = broad, G = medium, B = fine, A = white grain. */
export function getNoiseTexture(): THREE.DataTexture {
  if (noiseTex) return noiseTex;
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const rand = seededRandom(9173);
  const lattice = (cells: number) => {
    const v = Array.from({ length: cells * cells }, () => rand());
    return (x: number, y: number) => {
      const fx = (x / size) * cells;
      const fy = (y / size) * cells;
      const x0 = Math.floor(fx) % cells;
      const y0 = Math.floor(fy) % cells;
      const x1 = (x0 + 1) % cells;
      const y1 = (y0 + 1) % cells;
      let tx = fx - Math.floor(fx);
      let ty = fy - Math.floor(fy);
      tx = tx * tx * (3 - 2 * tx);
      ty = ty * ty * (3 - 2 * ty);
      const a = v[y0 * cells + x0] + (v[y0 * cells + x1] - v[y0 * cells + x0]) * tx;
      const b = v[y1 * cells + x0] + (v[y1 * cells + x1] - v[y1 * cells + x0]) * tx;
      return a + (b - a) * ty;
    };
  };
  const octaves = [[lattice(4), lattice(8), lattice(16)], [lattice(16), lattice(32), lattice(64)], [lattice(64), lattice(128)]];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      data[i] = 255 * (octaves[0][0](x, y) * 0.57 + octaves[0][1](x, y) * 0.29 + octaves[0][2](x, y) * 0.14);
      data[i + 1] = 255 * (octaves[1][0](x, y) * 0.57 + octaves[1][1](x, y) * 0.29 + octaves[1][2](x, y) * 0.14);
      data[i + 2] = 255 * (octaves[2][0](x, y) * 0.66 + octaves[2][1](x, y) * 0.34);
      data[i + 3] = 255 * rand();
    }
  }
  noiseTex = new THREE.DataTexture(data, size, size);
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
  noiseTex.magFilter = THREE.LinearFilter;
  noiseTex.minFilter = THREE.LinearMipmapLinearFilter;
  noiseTex.generateMipmaps = true;
  noiseTex.needsUpdate = true;
  return noiseTex;
}

export function canvas2d(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return [c, c.getContext("2d")!];
}

export function canvasTexture(c: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(c);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Soft radial dot used for halos, smoke and light pools. */
export function radialTexture(stops: [number, string][], size = 64): THREE.CanvasTexture {
  const [c, ctx] = canvas2d(size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, color] of stops) g.addColorStop(at, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return canvasTexture(c);
}
