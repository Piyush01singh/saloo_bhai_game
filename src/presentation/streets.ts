import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { NOORABAD_BUILDINGS } from "../systems/world/noorabad";
import {
  createAwningTexture,
  createColabaFacadeTexture,
  createMarineDriveDecoTexture
} from "./textures";

const COLABA_IDS = new Set([
  "b.pharmacy",
  "b.row_corner",
  "b.row_depot",
  "b.row_west",
  "b.bazaar_north_1",
  "b.bazaar_north_2",
  "b.bazaar_south"
]);

const ART_DECO_IDS = new Set([
  "b.depot_wall",
  "b.row_east",
  "b.studio_hall",
  "b.studio_vault",
  "b.balcony_base",
  "b.pump_house"
]);

/**
 * Phase 17 Mumbai-inspired Noorabad street architecture:
 * - Colaba Causeway: cream arched shop buildings, worn striped awnings, Marathi/English signs, AC units, overhead cables.
 * - Marine Drive: cream Art Deco facades with maroon horizontal bands, curved corner balconies, coastal sea wall & warm lamps.
 * - Continuous raised footpaths along all city blocks (clear of protected sleeping bays and driving lanes).
 * Heavily batched with InstancedMesh + single merged LineSegments cable pass for high FPS.
 */
export function dressStreets(root: THREE.Group): void {
  const colabaTex = createColabaFacadeTexture();
  const decoTex = createMarineDriveDecoTexture();
  const awningTex = createAwningTexture();

  const colabaMat = new THREE.MeshBasicMaterial({ map: colabaTex, color: "#9e9890", toneMapped: false });
  const decoMat = new THREE.MeshBasicMaterial({ map: decoTex, color: "#9e9890", toneMapped: false });
  const awningMat = new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.9, side: THREE.DoubleSide });
  const creamMat = new THREE.MeshStandardMaterial({ color: "#b5aa94", roughness: 0.85 });
  const maroonMat = new THREE.MeshStandardMaterial({ color: "#6e2230", roughness: 0.72 });
  const footpathMat = new THREE.MeshStandardMaterial({ color: "#4a4e54", roughness: 0.88 });
  const acMat = new THREE.MeshStandardMaterial({ color: "#9da2a6", roughness: 0.65, metalness: 0.25 });
  const seaWallMat = new THREE.MeshStandardMaterial({ color: "#9e9888", roughness: 0.9 });

  const cube = new THREE.BoxGeometry(1, 1, 1);
  const tmp = new THREE.Object3D();

  const ledgeMats: THREE.Matrix4[] = [];
  const awningMats: THREE.Matrix4[] = [];
  const acMats: THREE.Matrix4[] = [];
  const decoBandMats: THREE.Matrix4[] = [];
  const curveBalcMats: THREE.Matrix4[] = [];
  const curveBandMats: THREE.Matrix4[] = [];
  const colabaGeos: THREE.BufferGeometry[] = [];
  const decoGeos: THREE.BufferGeometry[] = [];

  function addFacade(
    x: number,
    z: number,
    width: number,
    height: number,
    angle: number,
    style: "colaba" | "deco",
    tileOffset: number
  ) {
    const geo = new THREE.PlaneGeometry(width, height);
    const uv = geo.getAttribute("uv");
    const repeat = Math.max(1, Math.round(width / (style === "colaba" ? 13 : 16)));
    for (let i = 0; i < uv.count; i++) {
      uv.setX(i, tileOffset * 0.25 + repeat * uv.getX(i));
    }
    tmp.position.set(x, height / 2, z);
    tmp.rotation.set(0, angle, 0);
    tmp.scale.set(1, 1, 1);
    tmp.updateMatrix();
    geo.applyMatrix4(tmp.matrix);
    if (style === "colaba") colabaGeos.push(geo);
    else decoGeos.push(geo);

    const nx = Math.sin(angle);
    const nz = Math.cos(angle);
    const tx = Math.cos(angle);
    const tz = -Math.sin(angle);

    // Molded horizontal cornice / parapet ledge
    for (const ly of style === "colaba" ? [height * 0.5, height] : [height]) {
      tmp.position.set(x + nx * 0.14, ly, z + nz * 0.14);
      tmp.rotation.set(0, angle, 0);
      tmp.scale.set(width + 0.2, style === "deco" ? 0.34 : 0.2, 0.42);
      tmp.updateMatrix();
      if (style === "deco") decoBandMats.push(tmp.matrix.clone());
      else ledgeMats.push(tmp.matrix.clone());
    }

    if (style === "colaba" && width >= 10) {
      const bayCount = Math.max(1, Math.floor(width / 6.2));
      for (let i = 0; i < bayCount; i++) {
        const u = ((i + 0.5) / bayCount - 0.5) * (width - 1.5);
        // Worn striped awning projecting slightly over footpath
        tmp.position.set(x + tx * u + nx * 0.85, 3.25, z + tz * u + nz * 0.85);
        tmp.rotation.set(0, angle, 0);
        tmp.rotateX(0.32);
        tmp.scale.set(3.4, 0.08, 1.55);
        tmp.updateMatrix();
        awningMats.push(tmp.matrix.clone());

        // Split AC condenser unit mounted beside upper window
        if (i % 2 === 0 && height >= 7) {
          tmp.position.set(x + tx * (u + 1.35) + nx * 0.28, height * 0.62, z + tz * (u + 1.35) + nz * 0.28);
          tmp.rotation.set(0, angle, 0);
          tmp.scale.set(0.82, 0.54, 0.36);
          tmp.updateMatrix();
          acMats.push(tmp.matrix.clone());
        }
      }
    }

    if (style === "deco") {
      // Bold projecting maroon Art Deco slab bands
      for (const frac of [0.34, 0.66]) {
        tmp.position.set(x + nx * 0.18, height * frac, z + nz * 0.18);
        tmp.rotation.set(0, angle, 0);
        tmp.scale.set(width + 0.3, 0.28, 0.45);
        tmp.updateMatrix();
        decoBandMats.push(tmp.matrix.clone());
      }
    }
  }

  for (const { id, bounds: b } of NOORABAD_BUILDINGS) {
    const cx = (b.minX + b.maxX) / 2;
    const cz = (b.minZ + b.maxZ) / 2;
    const w = b.maxX - b.minX;
    const d = b.maxZ - b.minZ;
    const h = b.maxY;

    if (COLABA_IDS.has(id)) {
      addFacade(cx, b.minZ - 0.06, w, h, Math.PI, "colaba", Math.abs(Math.floor(cx)) % 4);
      addFacade(cx, b.maxZ + 0.06, w, h, 0, "colaba", 2);
      addFacade(b.maxX + 0.06, cz, d, h, Math.PI / 2, "colaba", 1);
      addFacade(b.minX - 0.06, cz, d, h, -Math.PI / 2, "colaba", 3);
    } else if (ART_DECO_IDS.has(id)) {
      addFacade(cx, b.minZ - 0.06, w, h, Math.PI, "deco", 0);
      addFacade(cx, b.maxZ + 0.06, w, h, 0, "deco", 1);
      addFacade(b.maxX + 0.06, cz, d, h, Math.PI / 2, "deco", 2);
      addFacade(b.minX - 0.06, cz, d, h, -Math.PI / 2, "deco", 3);

      // Iconic curved Marine Drive Art Deco corner balconies with maroon wrap bands!
      const corners: [number, number][] = [
        [b.minX, b.minZ],
        [b.maxX, b.minZ],
        [b.minX, b.maxZ],
        [b.maxX, b.maxZ]
      ];
      for (const [kx, kz] of corners) {
        if (h >= 6.5) {
          for (const fy of [h * 0.36, h * 0.68]) {
            tmp.position.set(kx, fy, kz);
            tmp.rotation.set(0, 0, 0);
            tmp.scale.set(0.92, 0.72, 0.92);
            tmp.updateMatrix();
            curveBalcMats.push(tmp.matrix.clone());

            tmp.position.set(kx, fy + 0.34, kz);
            tmp.scale.set(0.98, 0.16, 0.98);
            tmp.updateMatrix();
            curveBandMats.push(tmp.matrix.clone());
          }
        }
      }
    }
  }

  // Merge all Colaba & Marine Drive facade planes into 2 draw calls total (down from ~52!)
  if (colabaGeos.length > 0) {
    const mergedColaba = mergeGeometries(colabaGeos, false);
    if (mergedColaba) root.add(new THREE.Mesh(mergedColaba, colabaMat));
    colabaGeos.forEach((g) => g.dispose());
  }
  if (decoGeos.length > 0) {
    const mergedDeco = mergeGeometries(decoGeos, false);
    if (mergedDeco) root.add(new THREE.Mesh(mergedDeco, decoMat));
    decoGeos.forEach((g) => g.dispose());
  }

  // Batched architectural instances (single draw call per material!)
  const pushInst = (geo: THREE.BufferGeometry, mat: THREE.Material, mats: THREE.Matrix4[]) => {
    if (mats.length === 0) return;
    const inst = new THREE.InstancedMesh(geo, mat, mats.length);
    mats.forEach((m, i) => inst.setMatrixAt(i, m));
    inst.instanceMatrix.needsUpdate = true;
    root.add(inst);
  };
  pushInst(cube, creamMat, ledgeMats);
  pushInst(cube, awningMat, awningMats);
  pushInst(cube, acMat, acMats);
  pushInst(cube, maroonMat, decoBandMats);
  const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 12);
  pushInst(cylGeo, creamMat, curveBalcMats);
  pushInst(cylGeo, maroonMat, curveBandMats);

  // === Continuous Raised Footpaths along ALL city blocks (1 InstancedMesh!) ===
  const walkwaySpecs: [number, number, number, number][] = [
    // [centerX, centerZ, widthX, depthZ]
    [-6.3, 12.5, 2.2, 15],        // Naaz west spawn footpath
    [6.3, 12.5, 2.2, 15],         // Naaz east spawn footpath
    [-12.5, 19.6, 13, 2.8],       // West Colaba corner footpath
    [34, 19.6, 40, 2.8],          // Colaba Bend north footpath (clear of protected sleeping bays!)
    [92, 19.6, 48, 2.8],          // Marine Drive / Depot-Studio north footpath
    [75, 32.8, 44, 2.6],          // Depot south footpath (east of protected bays!)
    [68.2, -16, 2.4, 62],         // Raghu Motors Lane east footpath
    [63, -62.3, 100, 2.8],        // Sadar Bazaar north footpath
    [36, -91.5, 62, 3.2],         // Marine Drive Promenade walkway (west of bridge)
    [136, -91.5, 34, 3.2],        // Marine Drive Promenade walkway (east of bridge)
    [-28.3, 4, 2.4, 58]           // Station Road west footpath
  ];
  const fpMats: THREE.Matrix4[] = walkwaySpecs.map(([x, z, w, d]) => {
    tmp.position.set(x, 0.065, z);
    tmp.rotation.set(0, 0, 0);
    tmp.scale.set(w, 0.13, d);
    tmp.updateMatrix();
    return tmp.matrix.clone();
  });
  pushInst(cube, footpathMat, fpMats);

  // === Marine Drive Coastal Sea Wall Parapet & Warm Promenade Lamps ===
  const wallMats: THREE.Matrix4[] = [];
  for (const [x0, x1] of [[4, 66], [120, 154]]) {
    const cx = (x0 + x1) / 2;
    const len = x1 - x0;
    tmp.position.set(cx, 0.52, -93.15);
    tmp.rotation.set(0, 0, 0);
    tmp.scale.set(len, 0.92, 0.48);
    tmp.updateMatrix();
    wallMats.push(tmp.matrix.clone());
    // Coping cap
    tmp.position.set(cx, 1.0, -93.15);
    tmp.scale.set(len + 0.2, 0.14, 0.68);
    tmp.updateMatrix();
    wallMats.push(tmp.matrix.clone());
  }
  pushInst(cube, seaWallMat, wallMats);

  // Black-and-yellow kerbs + Naaz Cinema facade window grilles (1 InstancedMesh!)
  const parts: [number, number, number, number, number, number, string][] = [];
  for (const [start, end, z] of [
    [5, 48, 31.15],
    [14, 53, 20.9],
    [70, 114, 20.9],
    [54, 96, 31.3],
    [15, 45, -60.9],
    [74, 111, -60.9]
  ]) {
    for (let i = start; i < end; i++) {
      parts.push([i + 0.5, 0.085, z, 1, 0.17, 0.22, i % 2 ? "#d9a63a" : "#171d22"]);
    }
  }
  // Zebra crossing at Naaz spawn
  for (let i = 0; i < 11; i++) parts.push([-3.5 + 0.68 * i, 0.042, 19, 0.34, 0.01, 2.2, "#bab6a0"]);
  // Naaz Cinema recessed side glass bays
  for (const x of [-11, 11]) {
    for (const y of [2, 5, 8]) {
      for (let j = -2; j <= 2; j++) {
        parts.push([x + j * 1.2, y, 6.1, 0.95, 1.95, 0.2, "#1d353e"]);
      }
    }
    for (let i = -2; i <= 2; i++) parts.push([x + i * 1.2 + 0.6, 5, 6.16, 0.15, 10, 0.22, "#865445"]);
  }
  const blocks = new THREE.InstancedMesh(cube, new THREE.MeshStandardMaterial({ roughness: 0.78 }), parts.length);
  parts.forEach(([x, y, z, w, h, d, c], i) => {
    tmp.position.set(x, y, z);
    tmp.rotation.set(0, 0, 0);
    tmp.scale.set(w, h, d);
    tmp.updateMatrix();
    blocks.setMatrixAt(i, tmp.matrix);
    blocks.setColorAt(i, new THREE.Color(c));
  });
  root.add(blocks);

  // Naaz luminous marquee bulbs (1 InstancedMesh)
  const bulbs = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.075, 6, 4),
    new THREE.MeshBasicMaterial({ color: "#ffd07a", toneMapped: false }),
    74
  );
  for (let i = 0; i < 74; i++) {
    bulbs.setMatrixAt(i, new THREE.Matrix4().makeTranslation(-8 + (i % 37) * 0.445, i < 37 ? 4.45 : 4.76, 8.55));
  }
  root.add(bulbs);

  // Marine Drive "Queen's Necklace" warm globe promenade lamps (batched!)
  const globePts: [number, number][] = [];
  for (let x = 10; x <= 62; x += 13) globePts.push([x, -92.8]);
  for (let x = 122; x <= 148; x += 13) globePts.push([x, -92.8]);
  const poleMat = new THREE.MeshStandardMaterial({ color: "#2d3238", roughness: 0.7 });
  const poleGeo = new THREE.CylinderGeometry(0.06, 0.09, 3.8, 6);
  const polesInst = new THREE.InstancedMesh(poleGeo, poleMat, globePts.length);
  const globesInst = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.24, 8, 6),
    new THREE.MeshBasicMaterial({ color: "#ffcf7c", toneMapped: false }),
    globePts.length
  );
  globePts.forEach(([lx, lz], i) => {
    tmp.position.set(lx, 2.8, lz);
    tmp.rotation.set(0, 0, 0);
    tmp.scale.set(1, 1, 1);
    tmp.updateMatrix();
    polesInst.setMatrixAt(i, tmp.matrix);
    tmp.position.set(lx, 4.75, lz);
    tmp.updateMatrix();
    globesInst.setMatrixAt(i, tmp.matrix);
  });
  root.add(polesInst, globesInst);

  // Overhead draped Colaba power cables merged into ONE LineSegments draw call!
  const cableVerts: number[] = [];
  for (let c = 0; c < 3; c++) {
    const zBase = 18.8 + c * 0.35;
    for (let x = -18; x < 148; x += 3) {
      const y1 = 6.7 + c * 0.32 - Math.abs(Math.sin(x * 0.085)) * (0.95 + c * 0.1);
      const y2 = 6.7 + c * 0.32 - Math.abs(Math.sin((x + 3) * 0.085)) * (0.95 + c * 0.1);
      cableVerts.push(x, y1, zBase, x + 3, y2, zBase);
    }
  }
  const cableGeo = new THREE.BufferGeometry();
  cableGeo.setAttribute("position", new THREE.Float32BufferAttribute(cableVerts, 3));
  root.add(new THREE.LineSegments(cableGeo, new THREE.LineBasicMaterial({ color: "#12161f" })));

  // Soft wet street lamp glow pools (reduced count, cleaner placement)
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "#fff");
  g.addColorStop(0.38, "#ffffff5e");
  g.addColorStop(1, "#ffffff00");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const glow = new THREE.CanvasTexture(canvas);
  const spillGeos: THREE.BufferGeometry[] = [];
  const tmpColor = new THREE.Color();
  for (const [x, z, col] of [
    [0, 11, "#fe421c"],
    [22, 22, "#ffbc66"],
    [52, 22, "#ffcb78"],
    [90, 22, "#ffd082"],
    [130, 22, "#ffd082"],
    [34, -52, "#ffb352"],
    [36, -90, "#ffcf78"]
  ] as [number, number, string][]) {
    const gPlane = new THREE.PlaneGeometry(13, 15);
    gPlane.rotateX(-Math.PI / 2);
    gPlane.translate(x, 0.052, z);
    tmpColor.set(col);
    const vCount = gPlane.attributes.position.count;
    const cols = new Float32Array(vCount * 3);
    for (let i = 0; i < vCount; i++) {
      cols[i * 3] = tmpColor.r;
      cols[i * 3 + 1] = tmpColor.g;
      cols[i * 3 + 2] = tmpColor.b;
    }
    gPlane.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    spillGeos.push(gPlane);
  }
  const mergedSpills = mergeGeometries(spillGeos, false);
  spillGeos.forEach((g) => g.dispose());
  if (mergedSpills) {
    root.add(
      new THREE.Mesh(
        mergedSpills,
        new THREE.MeshBasicMaterial({
          map: glow,
          vertexColors: true,
          transparent: true,
          opacity: 0.2,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      )
    );
  }
}
