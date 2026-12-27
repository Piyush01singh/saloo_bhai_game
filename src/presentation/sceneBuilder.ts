import { dressStreets } from "./streets";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { NOORABAD_BUILDINGS, NOORABAD_PROTECTED_BAYS, NOORABAD_ROADS, NOORABAD_SPEED_HUMPS } from "../systems/world/noorabad";
import {
  createBrickTexture,
  createCinemaScreenTexture,
  createSignTexture,
  createSpeedHumpTexture,
  createWetAsphaltTexture
} from "./textures";

export interface NoorabadSceneRefs {
  root: THREE.Group;
  roadMat: THREE.MeshStandardMaterial;
  cinemaScreen: THREE.Mesh;
  cinemaScreenMode: string;
  naazLetterMeshes: THREE.Mesh[];
  ceilingFan: THREE.Group;
  peacockVane: THREE.Group;
  cullGroups: { group: THREE.Group; centerX: number; centerZ: number; radius: number }[];
  updateCinemaScreen: (mode: "blank" | "film_tight" | "film_dev_insert" | "credits" | "photos" | "b2_full" | "dark") => void;
  updateNaazLetters: (litCount: number) => void;
  updateRain: (dt: number, intensity: number, center: THREE.Vector3) => void;
  setRainDensity: (scale: number) => void;
}

export function buildNoorabadEnvironment(): NoorabadSceneRefs {
  const root = new THREE.Group();
  root.name = "noorabad_environment";

  // Dark night ground plane with subtle wet reflection feel
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(420, 320),
    new THREE.MeshStandardMaterial({ color: "#293740", roughness: 0.94, metalness: 0.04 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(70, -0.02, -30);
  ground.receiveShadow = true;
  root.add(ground);

  // River cutting beneath the iron truss bridge (z = -72 to -102, x = 68..118)
  const river = new THREE.Mesh(
    new THREE.PlaneGeometry(180, 34),
    new THREE.MeshStandardMaterial({
      color: "#0e1d26",
      roughness: 0.14,
      metalness: 0.72
    })
  );
  river.rotation.x = -Math.PI / 2;
  river.position.set(93, .003, -86);
  river.scale.set(.276,1,1);
  root.add(river);

  // Wet Asphalt PBR textures shared across roads
  const asphalt = createWetAsphaltTexture();
  const roadMat = new THREE.MeshStandardMaterial({
    map: asphalt.map,
    roughnessMap: asphalt.roughnessMap,
    normalMap: asphalt.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.72,
    metalness: 0.14
  });
  const forestRoadMat = new THREE.MeshStandardMaterial({
    color: "#22241f",
    roughness: 0.75,
    metalness: 0.08
  });
  const bridgeDeckMat = new THREE.MeshStandardMaterial({
    color: "#36383b",
    roughness: 0.62,
    metalness: 0.45
  });

  // Roads merged by material (3 draw calls instead of ~20!) + batched centre-line dashes (1 draw call!)
  const dashMatrices: THREE.Matrix4[] = [];
  const dashTmp = new THREE.Object3D();
  const roadAsphaltGeos: THREE.BufferGeometry[] = [];
  const roadForestGeos: THREE.BufferGeometry[] = [];
  const roadBridgeGeos: THREE.BufferGeometry[] = [];
  for (const r of NOORABAD_ROADS) {
    const dx = r.b.x - r.a.x;
    const dz = r.b.z - r.a.z;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    const rGeo = new THREE.BoxGeometry(r.width, 0.06, len + 2.2);
    if (r.kind !== "forest" && r.kind !== "bridge") {
      // Keep one texture tile near five metres on all streets, even the long bazaar.
      const uv = rGeo.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * r.width / 5, uv.getY(i) * (len + 2.2) / 5);
      }
    }
    dashTmp.position.set((r.a.x + r.b.x) / 2, r.kind === "bridge" ? 0.02 : 0.0, (r.a.z + r.b.z) / 2);
    dashTmp.rotation.set(0, angle, 0);
    dashTmp.scale.set(1, 1, 1);
    dashTmp.updateMatrix();
    rGeo.applyMatrix4(dashTmp.matrix);
    if (r.kind === "forest") roadForestGeos.push(rGeo);
    else if (r.kind === "bridge") roadBridgeGeos.push(rGeo);
    else roadAsphaltGeos.push(rGeo);

    if (len > 14 && r.kind !== "lane") {
      const dashCount = Math.floor(len / 7);
      for (let i = 1; i < dashCount; i++) {
        const t = i / dashCount;
        dashTmp.position.set(r.a.x + dx * t, 0.04, r.a.z + dz * t);
        dashTmp.rotation.set(-Math.PI / 2, 0, -angle);
        dashTmp.scale.set(1, 1, 1);
        dashTmp.updateMatrix();
        dashMatrices.push(dashTmp.matrix.clone());
      }
    }
  }
  for (const [geos, mat] of [
    [roadAsphaltGeos, roadMat],
    [roadForestGeos, forestRoadMat],
    [roadBridgeGeos, bridgeDeckMat]
  ] as [THREE.BufferGeometry[], THREE.Material][]) {
    if (geos.length === 0) continue;
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (merged) {
      const m = new THREE.Mesh(merged, mat);
      m.receiveShadow = true;
      root.add(m);
    }
  }
  if (dashMatrices.length > 0) {
    const dashGeo = new THREE.PlaneGeometry(0.16, 2.2);
    const dashMat = new THREE.MeshBasicMaterial({ color: "#b5b0a2", transparent: true, opacity: 0.45 });
    const dashes = new THREE.InstancedMesh(dashGeo, dashMat, dashMatrices.length);
    dashMatrices.forEach((m, i) => dashes.setMatrixAt(i, m));
    root.add(dashes);
  }

  // Batched Indian dark-asphalt painted speed humps (grounded look, 1 draw call!)
  const humpMat = new THREE.MeshStandardMaterial({
    map: createSpeedHumpTexture(),
    roughness: 0.78,
    metalness: 0.05
  });
  const humpGeo = new THREE.BoxGeometry(1, 1, 1);
  const humpsMesh = new THREE.InstancedMesh(humpGeo, humpMat, NOORABAD_SPEED_HUMPS.length);
  NOORABAD_SPEED_HUMPS.forEach((h, i) => {
    dashTmp.position.set(h.position.x, h.height * 0.28, h.position.z);
    dashTmp.rotation.set(0, h.yaw, 0);
    dashTmp.scale.set(h.width, Math.min(0.11, h.height), h.length);
    dashTmp.updateMatrix();
    humpsMesh.setMatrixAt(i, dashTmp.matrix);
  });
  humpsMesh.receiveShadow = true;
  root.add(humpsMesh);

  dressStreets(root);

  // Building shells merged by material (3 draw calls instead of ~18!)
  const brickTex = createBrickTexture();
  const plasterMat = new THREE.MeshStandardMaterial({ color: "#c2b69e", roughness: 0.88 });
  const brickMat = new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.86 });
  const darkWallMat = new THREE.MeshStandardMaterial({ color: "#4d504c", roughness: 0.85 });
  const plasterGeos: THREE.BufferGeometry[] = [];
  const brickGeos: THREE.BufferGeometry[] = [];
  const darkGeos: THREE.BufferGeometry[] = [];

  for (const b of NOORABAD_BUILDINGS) {
    const w = b.bounds.maxX - b.bounds.minX;
    const h = b.bounds.maxY - b.bounds.minY;
    const d = b.bounds.maxZ - b.bounds.minZ;
    const bGeo = new THREE.BoxGeometry(w, h, d);
    bGeo.translate((b.bounds.minX + b.bounds.maxX) / 2, h / 2, (b.bounds.minZ + b.bounds.maxZ) / 2);
    if (b.id.includes("depot")) brickGeos.push(bGeo);
    else if (b.id.includes("studio")) darkGeos.push(bGeo);
    else plasterGeos.push(bGeo);
  }
  for (const [geos, mat] of [
    [plasterGeos, plasterMat],
    [brickGeos, brickMat],
    [darkGeos, darkWallMat]
  ] as [THREE.BufferGeometry[], THREE.Material][]) {
    if (geos.length === 0) continue;
    const merged = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (merged) {
      const m = new THREE.Mesh(merged, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      root.add(m);
    }
  }

  // === NAAZ CINEMA (iconic hero landmark) ===
  const naazGroup = new THREE.Group();
  naazGroup.position.set(0, 0, 0);

  // Cream plaster front marquee awning
  const marquee = new THREE.Mesh(
    new THREE.BoxGeometry(16.5, 0.55, 5.4),
    new THREE.MeshStandardMaterial({ color: "#d4c8b0", roughness: 0.82 })
  );
  marquee.position.set(0, 4.6, 5.8);
  naazGroup.add(marquee);

  // Bilingual glowing red sign: नाज़ सिनेमा · Naaz Cinema
  const naazSignTex = createSignTexture({
    bg: "#261614",
    border: "#d44a3c",
    textHi: "नाज़ सिनेमा",
    textEn: "NAAZ CINEMA · AAKHRI SHOW",
    hiColor: "#ff4838",
    enColor: "#f0d7b8",
    glow: true,
    width: 640,
    height: 200
  });
  const naazSign = new THREE.Mesh(
    new THREE.PlaneGeometry(11.5, 2.5),
    new THREE.MeshBasicMaterial({ map: naazSignTex })
  );
  naazSign.position.set(0, 6.2, 6.15);
  naazGroup.add(naazSign);

  // Four individual N-A-A-Z neon letters that go dark one by one in Chapter 4 finale!
  const naazLetterMeshes: THREE.Mesh[] = [];
  const letters = ["N", "A", "A", "Z"];
  letters.forEach((ch, idx) => {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#1d1010";
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = "#ff4433";
    ctx.font = "900 48px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(ch, 32, 34);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const letterMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 1.1),
      new THREE.MeshBasicMaterial({ map: tex, color: 0xffffff })
    );
    letterMesh.position.set(-2.1 + idx * 1.4, 8.2, 6.15);
    naazGroup.add(letterMesh);
    naazLetterMeshes.push(letterMesh);
  });

  // Cinema screen visible through the open centre aisle!
  const cinemaScreenMat = new THREE.MeshBasicMaterial({ map: createCinemaScreenTexture("blank") });
  const cinemaScreen = new THREE.Mesh(new THREE.PlaneGeometry(10.5, 4.9), cinemaScreenMat);
  cinemaScreen.position.set(0, 3.8, -11.9);
  naazGroup.add(cinemaScreen);

  // Reflective puddle under Naaz marquee reflecting red letters
  const puddle = new THREE.Mesh(
    new THREE.CircleGeometry(3.4, 24),
    new THREE.MeshStandardMaterial({
      color: "#502b28",
      opacity: .28,
      transparent: true,
      roughness: 0.05,
      metalness: 0.85
    })
  );
  puddle.rotation.x = -Math.PI / 2;
  puddle.position.set(0.4, 0.045, 9.8);
  naazGroup.add(puddle);

  // === Dynamic Light Budget (Phase B): 1 roaming landmark PointLight replaces 9 static PointLights! ===
  // Warm/cool additive ground spill pools in streets.ts provide rich local illumination across all districts.
  const landmarkLight = new THREE.PointLight("#ffad7a", 24, 30, 1.35);
  landmarkLight.position.set(0, 4.1, 7.6);
  root.add(landmarkLight);

  // Auto stand painted sign
  const autoSign = new THREE.Mesh(
    new THREE.PlaneGeometry(4.2, 1.4),
    new THREE.MeshBasicMaterial({
      map: createSignTexture({
        bg: "#1b4a33",
        border: "#f0c832",
        textHi: "ऑटो स्टैंड",
        textEn: "AUTO STAND",
        hiColor: "#f7dc6f"
      })
    })
  );
  autoSign.position.set(9.5, 2.8, 15.5);
  autoSign.rotation.y = Math.PI / 4;
  naazGroup.add(autoSign);
  root.add(naazGroup);

  // === PHARMACY BEND & PROTECTED RECESSED BAYS ===
  const pharmGroup = new THREE.Group();
  // Recessed raised footpath platform
  const footpath = new THREE.Mesh(
    new THREE.BoxGeometry(43, 0.18, 6.4),
    new THREE.MeshStandardMaterial({ color: "#3d3f3d", roughness: 0.78 })
  );
  footpath.position.set(26.5, 0.08, 34.4);
  footpath.receiveShadow = true;
  pharmGroup.add(footpath);

  // Cool fluorescent tube awning light over pharmacy (critical for night acceptance test!)
  const pharmAwning = new THREE.Mesh(
    new THREE.BoxGeometry(42, 0.25, 4.2),
    new THREE.MeshStandardMaterial({ color: "#575c5e", roughness: 0.72 })
  );
  pharmAwning.position.set(26.5, 3.65, 34.8);
  pharmGroup.add(pharmAwning);

  const pharmSign = new THREE.Mesh(
    new THREE.PlaneGeometry(7.5, 1.6),
    new THREE.MeshBasicMaterial({
      map: createSignTexture({
        bg: "#15472f",
        border: "#d8eee2",
        textHi: "दवाइयाँ",
        textEn: "MEDICINES · PHARMACY",
        hiColor: "#e6fff0",
        glow: true
      })
    })
  );
  pharmSign.position.set(16.2, 3.88, 32.64);
  pharmSign.rotation.y = Math.PI;
  pharmGroup.add(pharmSign);

  // Soft cool tube light meshes + awning bounce glow (lit efficiently by roaming landmark fill!)
  for (const lx of [12, 18, 32, 38]) {
    const tube = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.08, 0.14),
      new THREE.MeshBasicMaterial({ color: "#e4f7f9" })
    );
    tube.position.set(lx, 3.45, 33.4);
    pharmGroup.add(tube);
  }

  // Batched continuous iron safety rails & bollards guarding BOTH protected bays (1 draw call!)
  const railMat = new THREE.MeshStandardMaterial({ color: "#565e66", roughness: 0.48, metalness: 0.75 });
  const railMats: THREE.Matrix4[] = [];
  for (const bay of NOORABAD_PROTECTED_BAYS) {
    const len = bay.bounds.maxX - bay.bounds.minX;
    const cx = (bay.bounds.minX + bay.bounds.maxX) / 2;
    const rz = bay.bounds.minZ;
    dashTmp.rotation.set(0, 0, 0);
    dashTmp.position.set(cx, 0.96, rz); dashTmp.scale.set(len, 0.08, 0.08); dashTmp.updateMatrix(); railMats.push(dashTmp.matrix.clone());
    dashTmp.position.set(cx, 0.52, rz); dashTmp.scale.set(len, 0.06, 0.06); dashTmp.updateMatrix(); railMats.push(dashTmp.matrix.clone());
    const posts = Math.max(4, Math.floor(len / 2.6));
    for (let i = 0; i <= posts; i++) {
      const px = bay.bounds.minX + (len * i) / posts;
      dashTmp.position.set(px, 0.5, rz); dashTmp.scale.set(0.1, 1.0, 0.1); dashTmp.updateMatrix(); railMats.push(dashTmp.matrix.clone());
    }
  }
  const railInst = new THREE.InstancedMesh(humpGeo, railMat, railMats.length);
  railMats.forEach((m, i) => railInst.setMatrixAt(i, m));
  pharmGroup.add(railInst);
  root.add(pharmGroup);

  // === RAGHU MOTORS (रघु मोटर्स) ===
  const garageGroup = new THREE.Group();
  garageGroup.position.set(50, 0, -28);
  const shutter = new THREE.Mesh(
    new THREE.BoxGeometry(9.6, 4.2, 0.2),
    new THREE.MeshStandardMaterial({ color: "#2d5d8c", roughness: 0.6, metalness: 0.45 })
  );
  shutter.position.set(0, 3.6, -7.8); // half-open blue shutter
  garageGroup.add(shutter);

  const garageSign = new THREE.Mesh(
    new THREE.PlaneGeometry(8.2, 2.0),
    new THREE.MeshBasicMaterial({
      map: createSignTexture({
        bg: "#1e3a57",
        border: "#f0c832",
        textHi: "रघु मोटर्स",
        textEn: "RAGHU MOTORS",
        hiColor: "#f7e6a8"
      })
    })
  );
  garageSign.position.set(0, 5.4, -7.4);
  garageGroup.add(garageSign);

  // Tracing table (glows softly inside garage)
  const tracingTable = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.9, 1.3),
    new THREE.MeshStandardMaterial({ color: "#e8e3cf", emissive: "#ffe4a8", emissiveIntensity: 0.55 })
  );
  tracingTable.position.set(-1.5, 0.45, -3.5);
  garageGroup.add(tracingTable);

  // Old ceiling fan
  const ceilingFan = new THREE.Group();
  ceilingFan.position.set(0, 4.8, -3.2);
  for (let i = 0; i < 3; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.04, 0.18), new THREE.MeshStandardMaterial({ color: "#3d3d3c" }));
    blade.rotation.y = (i * Math.PI * 2) / 3;
    ceilingFan.add(blade);
  }
  garageGroup.add(ceilingFan);

  root.add(garageGroup);

  // === OLD STUDIO & CUTTING ROOM ===
  const studioGroup = new THREE.Group();
  studioGroup.position.set(150, 0, 26);
  const canopy = new THREE.Mesh(
    new THREE.BoxGeometry(14, 0.22, 12),
    new THREE.MeshStandardMaterial({ color: "#4e5759", roughness: 0.72, metalness: 0.5 })
  );
  canopy.position.set(0, 4.8, -4);
  studioGroup.add(canopy);

  // Rewind bench with reel tins
  const bench = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.95, 1.1),
    new THREE.MeshStandardMaterial({ color: "#694e36", roughness: 0.85 })
  );
  bench.position.set(5.2, 0.47, -2);
  studioGroup.add(bench);
  const tinSix = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.28, 0.09, 16),
    new THREE.MeshStandardMaterial({ color: "#a8b0b5", metalness: 0.75, roughness: 0.35 })
  );
  tinSix.position.set(5.5, 1.0, -2);
  studioGroup.add(tinSix);

  const studioSign = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 1.8),
    new THREE.MeshBasicMaterial({
      map: createSignTexture({
        bg: "#2e241d",
        border: "#b89c72",
        textHi: "पुराना स्टूडियो",
        textEn: "CUTTING ROOM · VAULT 17",
        hiColor: "#f0d9ad"
      })
    })
  );
  studioSign.position.set(0, 5.9, 1.8);
  studioSign.rotation.y = Math.PI;
  studioGroup.add(studioSign);

  root.add(studioGroup);

  // === SADAR BAZAAR (सदर बाज़ार) ===
  const bazaarSign = new THREE.Mesh(
    new THREE.PlaneGeometry(6.8, 1.8),
    new THREE.MeshBasicMaterial({
      map: createSignTexture({
        bg: "#164675",
        border: "#e8eef2",
        textHi: "सदर बाज़ार",
        textEn: "SADAR BAZAAR · DELIVERY LANE ↗",
        hiColor: "#ffffff"
      })
    })
  );
  bazaarSign.position.set(126, 4.4, -51);
  bazaarSign.rotation.y = Math.PI / 2;
  root.add(bazaarSign);

  // === RIVER GHAT, IRON TRUSS BRIDGE & PEACOCK WEATHER VANE ===
  const ghatGroup = new THREE.Group();
  const trussMat = new THREE.MeshStandardMaterial({ color: "#383c3e", roughness: 0.65, metalness: 0.68 });
  // Batched iron bridge truss girders spanning x = 68..118 at z = -86 (1 draw call instead of ~36!)
  const trussMats: THREE.Matrix4[] = [];
  for (let i = 0; i <= 5; i++) {
    const gx = 68 + i * 10;
    for (const gz of [-82.7, -89.3]) {
      dashTmp.position.set(gx, 2.4, gz); dashTmp.rotation.set(0, 0, 0); dashTmp.scale.set(0.35, 4.8, 0.35); dashTmp.updateMatrix(); trussMats.push(dashTmp.matrix.clone());
      if (i < 5) {
        dashTmp.position.set(gx + 5, 2.4, gz); dashTmp.rotation.set(0, 0, i % 2 === 0 ? 1.13 : -1.13); dashTmp.scale.set(0.22, 11.05, 0.22); dashTmp.updateMatrix(); trussMats.push(dashTmp.matrix.clone());
      }
    }
    dashTmp.position.set(gx, 4.75, -86); dashTmp.rotation.set(0, 0, 0); dashTmp.scale.set(0.32, 0.32, 6.9); dashTmp.updateMatrix(); trussMats.push(dashTmp.matrix.clone());
  }
  for (const z of [-82.74, -89.26]) {
    for (const y of [0.46, 1.05, 4.7]) {
      dashTmp.position.set(93, y, z); dashTmp.rotation.set(0, 0, 0); dashTmp.scale.set(50, 0.14, 0.16); dashTmp.updateMatrix(); trussMats.push(dashTmp.matrix.clone());
    }
  }
  const trussInst = new THREE.InstancedMesh(humpGeo, trussMat, trussMats.length);
  trussMats.forEach((m, i) => trussInst.setMatrixAt(i, m));
  ghatGroup.add(trussInst);

  // Bridge concrete piers extending into the river
  const pierMat = new THREE.MeshStandardMaterial({ color: "#4e5250", roughness: 0.9 });
  for (const px of [78, 93, 108]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.2, 7.6), pierMat);
    pier.position.set(px, -1.05, -86);
    ghatGroup.add(pier);
  }

  // Pump house board: नदी घाट · River Ghat
  const ghatSign = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 1.6),
    new THREE.MeshBasicMaterial({
      map: createSignTexture({
        bg: "#154970",
        border: "#cfe6f5",
        textHi: "नदी घाट",
        textEn: "RIVER GHAT · PUMP HOUSE",
        hiColor: "#f0f9ff"
      })
    })
  );
  ghatSign.position.set(61, 4.2, -68.8);
  ghatGroup.add(ghatSign);

  // Rotating peacock weather vane atop pump house (alignment landmark for Ch 2 & Ch 3!)
  const peacockVane = new THREE.Group();
  peacockVane.position.set(61, 7.2, -73);
  const vaneMast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.8), trussMat);
  const vaneBird = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 0.32, 0.12),
    new THREE.MeshStandardMaterial({ color: "#2d8a68", metalness: 0.45, roughness: 0.4 })
  );
  vaneBird.position.y = 0.78;
  peacockVane.add(vaneMast, vaneBird);
  ghatGroup.add(peacockVane);

  // Instanced rain-dark trees bordering the forest road & river
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 4.2, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: "#2e241b", roughness: 0.95 });
  const canopyGeo = new THREE.DodecahedronGeometry(2.3, 0);
  const canopyMat = new THREE.MeshStandardMaterial({ color: "#28462f", roughness: 0.88 });
  const treeCoords: [number, number][] = [
    [142, -74], [134, -96], [122, -97], [156, -78], [158, -94],
    [48, -96], [36, -96], [24, -76], [18, -96], [8, -74], [160, -28]
  ];
  // A wooded riverbank separates the iron bridge from the bazaar.
  for (let i = 0; i < 42; i++) {
    const tx = 39 + i * 2.02;
    if (tx < 55 || tx > 67) treeCoords.push([tx, -77 + Math.sin(i*2)*1.6]);
    if (tx < 87 || tx > 101) treeCoords.push([tx, -96 + Math.sin(i*.9)*1.8]);
  }
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCoords.length);
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCoords.length);
  const dummy = new THREE.Object3D();
  treeCoords.forEach(([tx, tz], i) => {
    dummy.position.set(tx, 2.1, tz);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    dummy.position.set(tx, 5.2, tz);
    dummy.scale.setScalar(0.85 + (i % 3) * 0.18);
    dummy.updateMatrix();
    canopies.setMatrixAt(i, dummy.matrix);
  });
  ghatGroup.add(trunks, canopies);

  // Warm reflective roadside cat-eye bollards guiding drivers cleanly through the forest & bridge approach (1 InstancedMesh!)
  const bollardCoords: [number, number][] = [];
  for (let bx = 120; bx <= 150; bx += 6) {
    bollardCoords.push([bx, -82.0], [bx, -90.0]);
  }
  for (let bx = 46; bx <= 66; bx += 5) {
    bollardCoords.push([bx, -82.4], [bx, -89.8]);
  }
  const bollardGeo = new THREE.CylinderGeometry(0.09, 0.11, 0.85, 6);
  const bollardMat = new THREE.MeshStandardMaterial({ color: "#d8a441", emissive: "#e8a538", emissiveIntensity: 0.45, roughness: 0.45 });
  const bollards = new THREE.InstancedMesh(bollardGeo, bollardMat, bollardCoords.length);
  bollardCoords.forEach(([bx, bz], i) => {
    dummy.position.set(bx, 0.42, bz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    bollards.setMatrixAt(i, dummy.matrix);
  });
  ghatGroup.add(bollards);
  root.add(ghatGroup);

  // Batched streetlamp poles & bulbs (2 draw calls instead of 12!)
  const lampSpecs: [number, number, string][] = [
    [4, 20.4, "#ffca80"],
    [48, 22, "#c8e0e8"],
    [82, 22, "#ffca80"],
    [120, 22, "#c8e0e8"],
    [34, -52, "#ffca80"],
    [12, -52, "#c8e0e8"]
  ];
  const poleMat = new THREE.MeshStandardMaterial({ color: "#2d3238", roughness: 0.7 });
  const poleGeo = new THREE.CylinderGeometry(0.08, 0.11, 5.6, 6);
  const polesInst = new THREE.InstancedMesh(poleGeo, poleMat, lampSpecs.length);
  const bulbGeo = new THREE.SphereGeometry(0.18, 8, 6);
  const bulbsInst = new THREE.InstancedMesh(bulbGeo, new THREE.MeshBasicMaterial({ color: "#ffffff" }), lampSpecs.length);
  lampSpecs.forEach(([lx, lz, col], i) => {
    dashTmp.position.set(lx, 2.8, lz); dashTmp.rotation.set(0, 0, 0); dashTmp.scale.set(1, 1, 1); dashTmp.updateMatrix();
    polesInst.setMatrixAt(i, dashTmp.matrix);
    dashTmp.position.set(lx, 5.65, lz); dashTmp.updateMatrix();
    bulbsInst.setMatrixAt(i, dashTmp.matrix);
    bulbsInst.setColorAt(i, new THREE.Color(col));
  });
  root.add(polesInst, bulbsInst);

  // === Short-range Rain Streaks (lightweight count for smooth laptop FPS) ===
  const rainCount = 360;
  const rainGeo = new THREE.BufferGeometry();
  const rainPositions = new Float32Array(rainCount * 6);
  for (let i = 0; i < rainCount; i++) {
    const rx = (Math.random() - 0.5) * 34;
    const ry = Math.random() * 14;
    const rz = (Math.random() - 0.5) * 34;
    rainPositions[i * 6] = rx;
    rainPositions[i * 6 + 1] = ry;
    rainPositions[i * 6 + 2] = rz;
    rainPositions[i * 6 + 3] = rx - 0.08;
    rainPositions[i * 6 + 4] = ry - 0.65;
    rainPositions[i * 6 + 5] = rz;
  }
  rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPositions, 3));
  const rainMat = new THREE.LineBasicMaterial({ color: "#c4dae6", transparent: true, opacity: 0.34 });
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.frustumCulled = false;
  root.add(rainLines);

  let currentScreenMode = "blank";
  let rainDensityScale = 1.0;

  const landmarkPresets: [number, number, number, string, number][] = [
    [0, 4.1, 7.6, "#ffbc8c", 28],      // Naaz Cinema warm marquee
    [22, 3.6, 32.8, "#d9f4f8", 30],    // Pharmacy cool fluorescent tubes (keeps sleepers & faces clear!)
    [50, 3.8, -30.5, "#ffe6bc", 28],   // Raghu Motors
    [152, 4.0, 23.5, "#ffddaa", 28],   // Old Studio
    [92, 4.5, -56, "#ffd08c", 28],     // Sadar Bazaar
    [61, 4.4, -67, "#ccecf2", 26]      // River Ghat pump house
  ];
  const tmpColor = new THREE.Color();
  const landmarkTarget = new THREE.Vector3();

  return {
    root,
    roadMat,
    cinemaScreen,
    cinemaScreenMode: currentScreenMode,
    naazLetterMeshes,
    ceilingFan,
    peacockVane,
    cullGroups: [
      { group: garageGroup, centerX: 50, centerZ: -28, radius: 135 },
      { group: studioGroup, centerX: 150, centerZ: 26, radius: 145 },
      { group: ghatGroup, centerX: 90, centerZ: -86, radius: 165 }
    ],
    updateCinemaScreen(mode) {
      if (mode === currentScreenMode) return;
      currentScreenMode = mode;
      const mat = cinemaScreen.material as THREE.MeshBasicMaterial;
      mat.map?.dispose();
      mat.map = createCinemaScreenTexture(mode);
      mat.needsUpdate = true;
    },
    updateNaazLetters(litCount) {
      naazLetterMeshes.forEach((m, idx) => {
        const mat = m.material as THREE.MeshBasicMaterial;
        const lit = idx < litCount;
        mat.color.setHex(lit ? 0xffffff : 0x2a1414);
        mat.opacity = lit ? 1 : 0.45;
        mat.transparent = !lit;
      });
    },
    updateRain(dt, intensity, center) {
      // Smoothly move the single roaming landmark light to the nearest hero district
      let best = landmarkPresets[0];
      let bestD2 = Infinity;
      for (const lp of landmarkPresets) {
        const dx = lp[0] - center.x;
        const dz = lp[2] - center.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) { bestD2 = d2; best = lp; }
      }
      const fade = 1 - Math.pow(0.88, dt * 60);
      landmarkLight.position.lerp(landmarkTarget.set(best[0], best[1], best[2]), fade);
      tmpColor.set(best[3]);
      landmarkLight.color.lerp(tmpColor, fade);
      landmarkLight.intensity += (best[4] - landmarkLight.intensity) * fade;
      roadMat.roughness = 1 - intensity * 0.48;
      roadMat.envMapIntensity = 0.16 + intensity * 0.68;

      const effective = intensity * rainDensityScale;
      rainLines.visible = effective > 0.04;
      if (!rainLines.visible) return;
      rainMat.opacity = Math.min(0.24, effective * 0.26);
      rainLines.position.set(center.x, 0, center.z);
      const posAttr = rainGeo.getAttribute("position") as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const fall = (11 + effective * 6) * dt;
      const activeCount = Math.floor(rainCount * Math.min(1, effective));
      rainGeo.setDrawRange(0, activeCount * 2);
      for (let i = 0; i < activeCount; i++) {
        let y1 = arr[i * 6 + 1] - fall;
        if (y1 < 0) y1 += 14;
        arr[i * 6 + 1] = y1;
        arr[i * 6 + 4] = y1 - 0.65;
      }
      posAttr.needsUpdate = true;
    },
    setRainDensity(scale) {
      rainDensityScale = Math.max(0, Math.min(1, scale));
    }
  };
}
