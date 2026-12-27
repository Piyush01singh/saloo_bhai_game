import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { NOORABAD_BUILDINGS } from "../../systems/world/noorabad";
import type { AABB, QualityTier } from "../../contracts";
import { canvas2d, canvasTexture, seededRandom } from "./common";
import { distanceToRoadEdge } from "./lamps";
import { addCityLight, createSurfaceMaterial } from "./surfaces";
import { trs } from "./kit";

function leafTexture(kind: "cluster" | "frond" | "grass"): THREE.Texture {
  const size = 256;
  const [c, ctx] = canvas2d(size, size);
  const rand = seededRandom(kind === "cluster" ? 11 : kind === "frond" ? 23 : 37);
  const leaf = (x: number, y: number, len: number, wid: number, a: number, light: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.fillStyle = `hsl(${92 + rand() * 42},${32 + rand() * 24}%,${light}%)`;
    ctx.beginPath();
    ctx.ellipse(0, 0, len, wid, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(190,210,150,0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-len, 0);
    ctx.lineTo(len, 0);
    ctx.stroke();
    ctx.restore();
  };
  if (kind === "cluster") {
    for (let i = 0; i < 420; i++) {
      const r = Math.sqrt(rand()) * 112;
      const a = rand() * Math.PI * 2;
      leaf(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, 9 + rand() * 8, 4 + rand() * 3, rand() * Math.PI, 14 + rand() * 22 + (r < 60 ? -5 : 0));
    }
  } else if (kind === "frond") {
    ctx.strokeStyle = "#4d5a2c";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, 128);
    ctx.lineTo(250, 128);
    ctx.stroke();
    for (let x = 8; x < 244; x += 7) {
      const len = 62 * Math.sin((x / 256) * Math.PI) + 18;
      leaf(x + len * 0.28, 128 - len * 0.44, len * 0.55, 3.4, -1.0, 20 + rand() * 16);
      leaf(x + len * 0.28, 128 + len * 0.44, len * 0.55, 3.4, 1.0, 16 + rand() * 16);
    }
  } else {
    for (let i = 0; i < 70; i++) {
      const x = 24 + rand() * 208;
      ctx.strokeStyle = `hsl(${80 + rand() * 45},${35 + rand() * 20}%,${16 + rand() * 24}%)`;
      ctx.lineWidth = 3 + rand() * 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(128 + (x - 128) * 0.35, 256);
      ctx.quadraticCurveTo(x, 190 - rand() * 80, x + (rand() - 0.5) * 70, 70 + rand() * 120);
      ctx.stroke();
    }
  }
  const tex = canvasTexture(c);
  tex.anisotropy = 2;
  return tex;
}

function leafMaterial(map: THREE.Texture): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ map, alphaTest: 0.45, side: THREE.DoubleSide });
  addCityLight(mat, 1.3);
  return mat;
}

/** A ball of crossed leaf cards with outward normals, so it shades like a soft crown. */
function crownGeometry(cards: number, radius: number, cardSize: number, seed: number): THREE.BufferGeometry {
  const rand = seededRandom(seed);
  const parts: THREE.BufferGeometry[] = [];
  const centre = new THREE.Vector3();
  const normal = new THREE.Vector3();
  for (let i = 0; i < cards; i++) {
    const g = new THREE.PlaneGeometry(cardSize, cardSize);
    centre.set(rand() * 2 - 1, (rand() * 2 - 1) * 0.62, rand() * 2 - 1).normalize().multiplyScalar(radius * (0.45 + rand() * 0.55));
    g.applyMatrix4(trs(centre.x, centre.y, centre.z, (rand() - 0.5) * 1.8, rand() * Math.PI * 2, (rand() - 0.5) * 1.2));
    normal.copy(centre).setY(centre.y + radius * 0.5).normalize();
    const n = g.getAttribute("normal") as THREE.BufferAttribute;
    for (let v = 0; v < n.count; v++) n.setXYZ(v, normal.x, normal.y, normal.z);
    parts.push(g);
  }
  const merged = mergeGeometries(parts, false)!;
  parts.forEach((g) => g.dispose());
  return merged;
}

function palmCrown(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 11; i++) {
    const g = new THREE.PlaneGeometry(3.2, 1.25, 6, 1);
    g.translate(1.6, 0, 0);
    g.rotateX(-Math.PI / 2);
    const pos = g.getAttribute("position") as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v++) {
      const t = pos.getX(v) / 3.2;
      pos.setY(v, t * 1.35 - t * t * 2.1);
    }
    g.computeVertexNormals();
    g.rotateY((i / 11) * Math.PI * 2 + (i % 2) * 0.2);
    if (i % 3 === 0) g.rotateZ(0.08);
    parts.push(g);
  }
  const merged = mergeGeometries(parts, false)!;
  parts.forEach((g) => g.dispose());
  return merged;
}

function inside(x: number, z: number, boxes: readonly { bounds: AABB }[], margin: number): boolean {
  return boxes.some(({ bounds: b }) => x > b.minX - margin && x < b.maxX + margin && z > b.minZ - margin && z < b.maxZ + margin);
}

function isWater(x: number, z: number, margin = 0): boolean {
  return x > 68 - margin && x < 118 + margin && z > -103 - margin && z < -69 + margin;
}

/** Walkway and sea wall on the riverside must stay clear. */
function isPromenade(x: number, z: number): boolean {
  return z > -95 && z < -88.5 && ((x > 3 && x < 68) || (x > 117 && x < 156));
}

export interface Forest {
  group: THREE.Group;
  setDensity(tier: QualityTier): void;
}

export function buildForest(backdrop: readonly { bounds: AABB }[]): Forest {
  const rand = seededRandom(8080);
  const group = new THREE.Group();
  group.name = "vegetation";

  type Spot = { x: number; z: number; s: number; a: number };
  const trees: Spot[] = [];
  const bushes: Spot[] = [];
  const grass: Spot[] = [];
  const palms: Spot[] = [];
  const free = (x: number, z: number, road: number) =>
    distanceToRoadEdge(x, z) >= road && !isWater(x, z, 0.5) && !isPromenade(x, z) &&
    !inside(x, z, NOORABAD_BUILDINGS, 2) && !inside(x, z, backdrop, 2) &&
    Math.hypot(x - 61, z + 73) > 8 && Math.hypot(x - 152, z - 26) > 12;

  const scatter = (out: Spot[], count: number, x0: number, x1: number, z0: number, z1: number, road: number, minGap: number) => {
    let placed = 0;
    for (let i = 0; i < count * 4 && placed < count; i++) {
      const x = x0 + rand() * (x1 - x0);
      const z = z0 + rand() * (z1 - z0);
      if (!free(x, z, road)) continue;
      if (minGap && out.some((t) => Math.abs(t.x - x) < minGap && Math.abs(t.z - z) < minGap)) continue;
      out.push({ x, z, s: 0.75 + rand() * 0.6, a: rand() * Math.PI * 2 });
      placed++;
    }
  };
  // South bank and beyond: the forest road runs between walls of trees.
  scatter(trees, 250, -48, 200, -132, -92, 3.2, 3.2);
  scatter(trees, 60, 118, 188, -84, -62, 3.2, 3.6);
  scatter(trees, 42, 40, 68, -83, -62, 2.8, 3.6);
  scatter(trees, 34, -44, 26, -82, -61, 3.4, 4.2);
  scatter(trees, 26, 158, 196, -60, -2, 3.5, 4.5);
  // A few street trees in the town.
  scatter(trees, 30, -40, 150, -52, 58, 4.5, 11);
  scatter(bushes, 340, -46, 198, -130, -91, 1.3, 0);
  scatter(bushes, 130, 40, 188, -84, -61, 1.3, 0);
  scatter(bushes, 90, -44, 30, -82, -61, 1.3, 0);
  scatter(grass, 700, -30, 190, -108, -88, 0.45, 0);
  scatter(grass, 500, 36, 185, -84, -60, 0.45, 0);
  scatter(grass, 180, -40, 34, -82, -60, 0.45, 0);
  for (let x = 14; x <= 62; x += 9.5) palms.push({ x, z: -94.4, s: 0.9 + rand() * 0.25, a: rand() * 6 });
  for (let x = 124; x <= 152; x += 9.5) palms.push({ x, z: -94.4, s: 0.9 + rand() * 0.25, a: rand() * 6 });
  for (const [x, z] of [[-9.5, 20.5], [10, 21], [-27.5, -12], [-27.5, 24], [57, 19.3], [116, 19], [134, 33], [70, -50]]) {
    if (distanceToRoadEdge(x, z) > 0.4 && !inside(x, z, NOORABAD_BUILDINGS, 0.5)) palms.push({ x, z, s: 0.95 + rand() * 0.2, a: rand() * 6 });
  }

  const bark = createSurfaceMaterial({ kind: "wall", set: "bark", scale: 1.6, roughness: 0.95, gain: 1.1 });
  const trunkGeo = new THREE.CylinderGeometry(0.17, 0.34, 4.6, 7, 3);
  trunkGeo.translate(0, 2.3, 0);
  const paint = (g: THREE.BufferGeometry, r: number, gr: number, b: number) => {
    const n = g.getAttribute("position").count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([r, gr, b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  };
  paint(trunkGeo, 0.9, 0.85, 0.8);

  const clusterMat = leafMaterial(leafTexture("cluster"));
  const grassMat = leafMaterial(leafTexture("grass"));
  const frondMat = leafMaterial(leafTexture("frond"));
  const dummy = new THREE.Matrix4();
  const tint = new THREE.Color();

  // Split into map tiles so the camera only pays for what is in front of it.
  const tiles = <T extends Spot>(spots: T[], tile: number) => {
    const map = new Map<string, T[]>();
    for (const sp of spots) {
      const key = `${Math.floor(sp.x / tile)}:${Math.floor(sp.z / tile)}`;
      const list = map.get(key);
      if (list) list.push(sp);
      else map.set(key, [sp]);
    }
    return map.values();
  };
  const instanced = (geo: THREE.BufferGeometry, mat: THREE.Material, spots: Spot[], at: (s: Spot) => THREE.Matrix4, colour: boolean) => {
    const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
    spots.forEach((sp, i) => {
      mesh.setMatrixAt(i, at(sp));
      if (colour) mesh.setColorAt(i, tint.setRGB(0.75 + rand() * 0.45, 0.8 + rand() * 0.35, 0.7 + rand() * 0.3));
    });
    mesh.computeBoundingSphere();
    group.add(mesh);
    return mesh;
  };

  const crown = crownGeometry(34, 2.35, 2.1, 5);
  for (const list of tiles(trees, 80)) {
    const t = instanced(trunkGeo, bark, list, (sp) => dummy.copy(trs(sp.x, 0, sp.z, 0, sp.a, 0, sp.s, sp.s, sp.s)), false);
    t.castShadow = true;
    const k = instanced(crown, clusterMat, list, (sp) => dummy.copy(trs(sp.x, 5.0 * sp.s, sp.z, 0, sp.a, 0, sp.s, sp.s * 0.9, sp.s)), true);
    k.castShadow = true;
  }

  const bushGeo = crownGeometry(9, 0.75, 0.95, 9);
  const bushMeshes: THREE.InstancedMesh[] = [];
  for (const list of tiles(bushes, 100)) {
    bushMeshes.push(instanced(bushGeo, clusterMat, list, (sp) => dummy.copy(trs(sp.x, 0.42 * sp.s, sp.z, 0, sp.a, 0, sp.s, sp.s * 0.8, sp.s)), true));
  }

  const card = new THREE.PlaneGeometry(1, 0.75);
  card.translate(0, 0.36, 0);
  const card2 = card.clone().rotateY(Math.PI / 2);
  const tuft = mergeGeometries([card, card2], false)!;
  const tn = tuft.getAttribute("normal") as THREE.BufferAttribute;
  for (let i = 0; i < tn.count; i++) tn.setXYZ(i, 0, 1, 0);
  const grassMeshes: THREE.InstancedMesh[] = [];
  for (const list of tiles(grass, 100)) {
    grassMeshes.push(instanced(tuft, grassMat, list, (sp) => dummy.copy(trs(sp.x, -0.04, sp.z, 0, sp.a, 0, sp.s, sp.s * 0.85, sp.s)), true));
  }

  const palmTrunk = new THREE.CylinderGeometry(0.13, 0.23, 7.2, 8, 6);
  palmTrunk.translate(0, 3.6, 0);
  const pp = palmTrunk.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pp.count; i++) {
    const t = pp.getY(i) / 7.2;
    pp.setX(i, pp.getX(i) + t * t * 0.55);
  }
  paint(palmTrunk, 1.1, 1.0, 0.86);
  instanced(palmTrunk, bark, palms, (sp) => dummy.copy(trs(sp.x, 0, sp.z, 0, sp.a, 0, sp.s, sp.s, sp.s)), false);
  instanced(palmCrown(), frondMat, palms, (sp) =>
    dummy.copy(trs(sp.x + Math.cos(sp.a) * 0.55 * sp.s, 7.2 * sp.s, sp.z - Math.sin(sp.a) * 0.55 * sp.s, 0, sp.a, 0, sp.s, sp.s, sp.s)), true);

  return {
    group,
    setDensity(tier) {
      const k = tier === "high" ? 1 : tier === "medium" ? 0.65 : 0.3;
      for (const mesh of [...bushMeshes, ...grassMeshes]) mesh.count = Math.floor(mesh.instanceMatrix.count * k);
    }
  };
}
