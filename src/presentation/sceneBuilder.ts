import * as THREE from "three";
import { NOORABAD_PROTECTED_BAYS, NOORABAD_SPEED_HUMPS } from "../systems/world/noorabad";
import type { AABB, QualityTier } from "../contracts";
import { createCinemaScreenTexture, createSignTexture, createSpeedHumpTexture } from "./textures";
import { buildCityAtlas } from "./gfx/atlas";
import { buildCity, layoutBackdrop } from "./gfx/buildings";
import { REFLECT_LAYER } from "./gfx/common";
import { buildForest } from "./gfx/foliage";
import { buildFurniture, buildStreetSurfaces } from "./gfx/furniture";
import { CityBatches, MeshBatch, rgb, trs } from "./gfx/kit";
import { bakeLightField, buildStreetLamps, createHalos, layoutLamps, type Glow, type Lamp } from "./gfx/lamps";
import { addCityLight, createSurfaceMaterial } from "./gfx/surfaces";
import { NOORABAD_BUILDINGS } from "../systems/world/noorabad";

export interface NoorabadSceneRefs {
  root: THREE.Group;
  cinemaScreen: THREE.Mesh;
  naazLetterMeshes: THREE.Mesh[];
  ceilingFan: THREE.Group;
  peacockVane: THREE.Group;
  cullGroups: { group: THREE.Group; centerX: number; centerZ: number; radius: number }[];
  lamps: Lamp[];
  /** Volumes the chase camera must stay out of. */
  solids: AABB[];
  updateCinemaScreen: (mode: "blank" | "film_tight" | "film_dev_insert" | "credits" | "photos" | "b2_full" | "dark") => void;
  updateNaazLetters: (litCount: number) => void;
  setTier: (tier: QualityTier) => void;
}

function glowSign(
  opts: Parameters<typeof createSignTexture>[0],
  width: number,
  height: number,
  power: number
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map: createSignTexture(opts), color: new THREE.Color(power, power, power) })
  );
  mesh.layers.enable(REFLECT_LAYER);
  return mesh;
}

export function buildNoorabadEnvironment(): NoorabadSceneRefs {
  const root = new THREE.Group();
  root.name = "noorabad_environment";

  const atlas = buildCityAtlas();
  const glows: Glow[] = [];
  const batches = new CityBatches();
  batches.defaults.glow = atlas.white;

  const solid = (color: string | null, roughness: number, metalness: number, light = 1, side: THREE.Side = THREE.FrontSide) => {
    const mat = new THREE.MeshStandardMaterial({ roughness, metalness, side });
    if (color) mat.color.set(color);
    else mat.vertexColors = true;
    addCityLight(mat, light);
    return mat;
  };
  const matte = (light: number, side: THREE.Side) => {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side });
    addCityLight(mat, light);
    return mat;
  };
  const concrete = createSurfaceMaterial({ kind: "wall", set: "concrete", scale: 3.2, roughness: 0.9, gain: 1.15 });
  const metal = solid(null, 0.42, 0.55);
  const materials: Record<string, THREE.Material> = {
    road: createSurfaceMaterial({ kind: "road", set: "road", scale: 5.5, roughness: 0.82, normalStrength: 1.1, gain: 1.15 }),
    deck: createSurfaceMaterial({ kind: "road", set: "concrete", scale: 3, roughness: 0.6, metalness: 0.3 }),
    pave: createSurfaceMaterial({ kind: "pavement", set: "pave", scale: 2.6, roughness: 0.85, gain: 1.05 }),
    ground: createSurfaceMaterial({ kind: "ground", set: "concrete", scale: 4.5, roughness: 0.95, gain: 0.85 }),
    water: createSurfaceMaterial({ kind: "water", set: "concrete", scale: 6, roughness: 0.05, metalness: 0.1 }),
    plaster: createSurfaceMaterial({ kind: "wall", set: "plaster", scale: 3.6, roughness: 0.9, gain: 1.1 }),
    brick: createSurfaceMaterial({ kind: "wall", set: "brick", scale: 2.4, roughness: 0.88, gain: 1.2 }),
    concrete,
    trim: matte(1, THREE.FrontSide),
    metal,
    glass: solid(null, 0.07, 0.72, 0.4),
    cloth: matte(1.1, THREE.DoubleSide),
    glow: new THREE.MeshBasicMaterial({ map: atlas.texture, vertexColors: true }),
    occluder: new THREE.MeshBasicMaterial({ color: "#000000" })
  };

  const quad = new THREE.PlaneGeometry(1, 1);
  const flat = (bucket: string, x: number, y: number, z: number, w: number, d: number, color: [number, number, number]) =>
    batches.at(bucket, x, z).add(quad, trs(x, y, z, -Math.PI / 2, 0, 0, w, d, 1), color);

  // Ground in large tiles so off-screen parts are culled, leaving a cut for the river.
  for (let x = -170; x < 310; x += 40) {
    for (let z = -210; z < 150; z += 40) {
      const overRiver = x < 118 && x + 40 > 68 && z < -69 && z + 40 > -103;
      if (!overRiver) {
        flat("ground", x + 20, -0.02, z + 20, 40, 40, rgb("#8d8578"));
        continue;
      }
      for (let sx = x; sx < x + 40; sx += 2) {
        for (let sz = z; sz < z + 40; sz += 2) {
          if (sx >= 68 && sx < 118 && sz >= -103 && sz < -69) continue;
          flat("ground", sx + 1, -0.02, sz + 1, 2, 2, rgb("#8d8578"));
        }
      }
    }
  }
  flat("water", 93, -0.6, -86, 50, 34, rgb("#16262c"));
  for (const [x, z, w, d] of [[93, -69, 50, 0.4], [93, -103, 50, 0.4], [68, -86, 0.4, 34], [118, -86, 0.4, 34]]) {
    batches.at("concrete", x, z).box(x, -0.32, z, w, 0.62, d, rgb("#77756c"));
  }

  buildStreetSurfaces(batches);
  const backdrop = layoutBackdrop();
  buildCity({ batches, atlas, glows }, backdrop);
  buildFurniture({ batches, atlas, glows }, root);

  // === NAAZ CINEMA (hero landmark) ===
  const naazGroup = new THREE.Group();
  const naaz = new MeshBatch();
  naaz.box(0, 4.62, 5.8, 16.5, 0.55, 5.4, rgb("#d4c8b0"));
  naaz.box(0, 4.98, 8.45, 16.6, 0.2, 0.2, rgb("#8c2f31"));
  naaz.box(0, 4.3, 8.45, 16.6, 0.14, 0.14, rgb("#8c2f31"));
  naaz.box(0, 6.25, 5.98, 12.1, 2.9, 0.24, rgb("#3a1a18"));
  for (const x of [-7.6, 7.6]) naaz.box(x, 2.2, 8.1, 0.42, 4.4, 0.42, rgb("#8c2f31"));
  for (const x of [-6.3, 6.3]) naaz.box(x, 7.4, 6.05, 0.5, 5.6, 0.4, rgb("#8c2f31"));
  naaz.box(9.5, 1.4, 15.5, 0.12, 2.8, 0.12, rgb("#565c64"));
  const naazMat = solid(null, 0.6, 0.15);
  const naazShell = naaz.build(naazMat)!;
  naazGroup.add(naazShell);

  const naazSign = glowSign(
    { bg: "#261614", border: "#d44a3c", textHi: "नाज़ सिनेमा", textEn: "NAAZ CINEMA · AAKHRI SHOW", hiColor: "#ff4838", enColor: "#f0d7b8", glow: true, width: 640, height: 200 },
    11.5, 2.5, 2.3
  );
  naazSign.position.set(0, 6.2, 6.15);
  naazGroup.add(naazSign);

  const naazLetterMeshes: THREE.Mesh[] = [];
  ["N", "A", "A", "Z"].forEach((ch, idx) => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#1d1010";
    ctx.fillRect(0, 0, 64, 64);
    ctx.shadowColor = "#ff4433";
    ctx.shadowBlur = 10;
    ctx.fillStyle = "#ff5544";
    ctx.font = "900 48px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(ch, 32, 34);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const letter = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ map: tex, color: 0xffffff }));
    (letter.material as THREE.MeshBasicMaterial).color.setScalar(3);
    letter.position.set(-2.1 + idx * 1.4, 8.2, 6.15);
    letter.layers.enable(REFLECT_LAYER);
    naazGroup.add(letter);
    naazLetterMeshes.push(letter);
  });

  const cinemaScreen = new THREE.Mesh(new THREE.PlaneGeometry(10.5, 4.9), new THREE.MeshBasicMaterial({ map: createCinemaScreenTexture("blank") }));
  cinemaScreen.position.set(0, 3.8, -11.9);
  cinemaScreen.layers.enable(REFLECT_LAYER);
  naazGroup.add(cinemaScreen);

  // Marquee bulbs.
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 6, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffd07a").multiplyScalar(5) }), 74);
  for (let i = 0; i < 74; i++) bulbs.setMatrixAt(i, trs(-8 + (i % 37) * 0.445, i < 37 ? 4.45 : 4.8, 8.57));
  bulbs.layers.enable(REFLECT_LAYER);
  bulbs.computeBoundingSphere();
  naazGroup.add(bulbs);

  const autoSign = glowSign({ bg: "#1b4a33", border: "#f0c832", textHi: "ऑटो स्टैंड", textEn: "AUTO STAND", hiColor: "#f7dc6f" }, 4.2, 1.4, 1.2);
  autoSign.position.set(9.5, 2.8, 15.56);
  autoSign.rotation.y = Math.PI / 4;
  naazGroup.add(autoSign);
  root.add(naazGroup);
  glows.push(
    { x: 0, z: 10, radius: 13, color: "#ff5a3a", strength: 0.85 },
    { x: -5, z: 9, radius: 7, color: "#ffc070", strength: 0.6 },
    { x: 5, z: 9, radius: 7, color: "#ffc070", strength: 0.6 }
  );

  // === PHARMACY BEND & PROTECTED BAYS ===
  const pharm = new MeshBatch();
  pharm.box(26.5, 3.65, 34.8, 42, 0.18, 4.2, rgb("#575c5e"));
  pharm.box(26.5, 3.86, 32.75, 42, 0.26, 0.14, rgb("#23403a"));
  for (const x of [6, 16, 26, 36, 47]) pharm.box(x, 1.8, 36.8, 0.14, 3.6, 0.14, rgb("#4a5056"));
  for (const bay of NOORABAD_PROTECTED_BAYS) {
    const len = bay.bounds.maxX - bay.bounds.minX;
    const cx = (bay.bounds.minX + bay.bounds.maxX) / 2;
    const rz = bay.bounds.minZ;
    const steel = rgb("#8b939c");
    pharm.box(cx, 0.96, rz, len, 0.08, 0.08, steel);
    pharm.box(cx, 0.52, rz, len, 0.06, 0.06, steel);
    const posts = Math.max(4, Math.floor(len / 2.6));
    for (let i = 0; i <= posts; i++) pharm.box(bay.bounds.minX + (len * i) / posts, 0.5, rz, 0.1, 1.0, 0.1, steel);
  }
  root.add(pharm.build(metal)!);
  const tubes = new MeshBatch();
  for (const lx of [12, 18, 32, 38]) tubes.box(lx, 3.5, 33.4, 2.4, 0.08, 0.14, rgb("#e4f7f9", 5));
  const tubeMesh = tubes.build(new THREE.MeshBasicMaterial({ vertexColors: true }))!;
  tubeMesh.layers.enable(REFLECT_LAYER);
  root.add(tubeMesh);
  const pharmSign = glowSign({ bg: "#15472f", border: "#d8eee2", textHi: "दवाइयाँ", textEn: "MEDICINES · PHARMACY", hiColor: "#e6fff0", glow: true }, 7.5, 1.6, 1.7);
  pharmSign.position.set(16.2, 3.9, 32.62);
  pharmSign.rotation.y = Math.PI;
  root.add(pharmSign);
  for (const lx of [13, 24, 36]) glows.push({ x: lx, z: 32.5, radius: 9, color: "#cfeee6", strength: 0.62 });

  // === RAGHU MOTORS ===
  const garageGroup = new THREE.Group();
  garageGroup.position.set(50, 0, -28);
  const garage = new MeshBatch();
  garage.box(0, 3.6, -7.8, 9.6, 4.2, 0.2, rgb("#2d5d8c"));
  for (let i = 0; i < 20; i++) garage.box(0, 1.62 + i * 0.21, -7.68, 9.6, 0.06, 0.05, rgb("#356d9f"));
  garage.box(5.2, 0.5, -3, 0.7, 1.0, 0.7, rgb("#7a2b22"));
  garage.box(-3.6, 0.35, -6.4, 1.2, 0.7, 0.8, rgb("#3a3f45"));
  for (let i = 0; i < 3; i++) garage.box(3.6, 0.14 + i * 0.26, -5.6, 0.78, 0.24, 0.78, rgb("#17181b"), i);
  garageGroup.add(garage.build(metal)!);
  const garageSign = glowSign({ bg: "#1e3a57", border: "#f0c832", textHi: "रघु मोटर्स", textEn: "RAGHU MOTORS", hiColor: "#f7e6a8" }, 8.2, 2.0, 1.3);
  garageSign.position.set(0, 5.4, -7.4);
  garageGroup.add(garageSign);
  const tracingTable = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.9, 1.3),
    new THREE.MeshStandardMaterial({ color: "#e8e3cf", emissive: "#ffe4a8", emissiveIntensity: 0.8 })
  );
  tracingTable.position.set(-1.5, 0.45, -3.5);
  garageGroup.add(tracingTable);
  const ceilingFan = new THREE.Group();
  ceilingFan.position.set(0, 4.8, -3.2);
  const fan = new MeshBatch();
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3;
    fan.box(Math.cos(a) * 0.45, 0, -Math.sin(a) * 0.45, 0.9, 0.04, 0.18, rgb("#57534c"), a);
  }
  ceilingFan.add(fan.build(metal)!);
  garageGroup.add(ceilingFan);
  root.add(garageGroup);
  glows.push({ x: 50, z: -31, radius: 12, color: "#ffd9a0", strength: 0.85 });

  // === OLD STUDIO & CUTTING ROOM ===
  const studioGroup = new THREE.Group();
  studioGroup.position.set(150, 0, 26);
  const studio = new MeshBatch();
  studio.box(0, 4.8, -4, 14, 0.22, 12, rgb("#4e5759"));
  for (const x of [-6.8, 6.8]) for (const z of [-9.6, 1.6]) studio.box(x, 2.4, z, 0.22, 4.8, 0.22, rgb("#3c4246"));
  studio.box(5.2, 0.47, -2, 3.2, 0.95, 1.1, rgb("#694e36"));
  studio.box(5.5, 1.0, -2, 0.52, 0.09, 0.52, rgb("#a8b0b5"), 0.6);
  studioGroup.add(studio.build(metal)!);
  const studioSign = glowSign({ bg: "#2e241d", border: "#b89c72", textHi: "पुराना स्टूडियो", textEn: "CUTTING ROOM · VAULT 17", hiColor: "#f0d9ad" }, 7.2, 1.8, 1.3);
  studioSign.position.set(0, 5.9, 1.8);
  studioSign.rotation.y = Math.PI;
  studioGroup.add(studioSign);
  root.add(studioGroup);
  glows.push({ x: 150, z: 22, radius: 12, color: "#ffd9a0", strength: 0.75 });

  const bazaarSign = glowSign({ bg: "#164675", border: "#e8eef2", textHi: "सदर बाज़ार", textEn: "SADAR BAZAAR · DELIVERY LANE ↗", hiColor: "#ffffff" }, 6.8, 1.8, 1.2);
  bazaarSign.position.set(126, 4.4, -51);
  bazaarSign.rotation.y = Math.PI / 2;
  root.add(bazaarSign);
  glows.push({ x: 92, z: -56, radius: 14, color: "#ffc474", strength: 0.6 });

  // Highway direction boards.
  const boardPost = new MeshBatch();
  const board = (x: number, z: number, yaw: number, lines: string[]) => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 160;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#145736";
    ctx.fillRect(0, 0, 512, 160);
    ctx.strokeStyle = "#f2f0e4";
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 492, 140);
    ctx.fillStyle = "#f8f6ec";
    ctx.font = "bold 36px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    lines.forEach((txt, i) => ctx.fillText(txt, 256, lines.length === 1 ? 80 : 56 + i * 50));
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 1.35),
      new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(0.7, 0.7, 0.7) })
    );
    mesh.position.set(x, 4.6, z);
    mesh.rotation.y = yaw;
    root.add(mesh);
    boardPost.box(x, 2.4, z, 0.14, 4.8, 0.14, rgb("#4a505a"));
    // Bare metal back, so the writing is not seen mirrored from behind.
    const alongX = Math.abs(Math.cos(yaw)) > 0.5;
    boardPost.box(x - Math.sin(yaw) * 0.04, 4.6, z - Math.cos(yaw) * 0.04, alongX ? 4.4 : 0.05, 1.35, alongX ? 0.05 : 4.4, rgb("#5a6068"));
  };
  board(67.9, 20.3, -Math.PI / 2, ["← MARINE / BRIDGE", "↑ ART DECO · FOREST →"]);
  board(68.2, -51, 0, ["↑ BRIDGE & DEER TRAIL", "← SADAR BAZAAR"]);
  root.add(boardPost.build(metal)!);

  // === RIVER GHAT, IRON TRUSS BRIDGE & PEACOCK WEATHER VANE ===
  const ghatGroup = new THREE.Group();
  const truss = new MeshBatch();
  const iron = rgb("#5a4038");
  for (let i = 0; i <= 5; i++) {
    const gx = 68 + i * 10;
    for (const gz of [-82.7, -89.3]) {
      truss.box(gx, 2.4, gz, 0.35, 4.8, 0.35, iron);
      if (i < 5) truss.box(gx + 5, 2.4, gz, 0.22, 11.05, 0.22, iron, 0, 0, i % 2 === 0 ? 1.13 : -1.13);
      // Rivet plates.
      truss.box(gx, 0.5, gz, 0.6, 0.6, 0.4, iron);
      truss.box(gx, 4.6, gz, 0.6, 0.45, 0.4, iron);
    }
    truss.box(gx, 4.75, -86, 0.32, 0.32, 6.9, iron);
  }
  for (const z of [-82.74, -89.26]) for (const y of [0.46, 1.05, 4.7]) truss.box(93, y, z, 50, 0.14, 0.16, iron);
  for (const px of [78, 93, 108]) truss.box(px, -1.05, -86, 1.6, 2.0, 7.6, rgb("#77746a"));
  ghatGroup.add(truss.build(metal)!);
  const ghatSign = glowSign({ bg: "#154970", border: "#cfe6f5", textHi: "नदी घाट", textEn: "RIVER GHAT · PUMP HOUSE", hiColor: "#f0f9ff" }, 5.6, 1.6, 1.1);
  ghatSign.position.set(61, 4.2, -68.8);
  ghatGroup.add(ghatSign);
  const peacockVane = new THREE.Group();
  peacockVane.position.set(61, 7.2, -73);
  const vane = new MeshBatch();
  vane.box(0, 0, 0, 0.1, 1.8, 0.1, rgb("#3a3e42"));
  vane.box(0, 0.78, 0, 1.15, 0.32, 0.12, rgb("#2d8a68"));
  vane.box(0.62, 1.0, 0, 0.14, 0.4, 0.1, rgb("#1c5a75"));
  peacockVane.add(vane.build(metal)!);
  ghatGroup.add(peacockVane);
  // Sea wall along the riverside promenade, with warm globe lamps.
  const wall = new MeshBatch();
  for (const [x0, x1] of [[4, 66], [120, 154]]) {
    wall.box((x0 + x1) / 2, 0.52, -93.15, x1 - x0, 0.92, 0.48, rgb("#aaa395"));
    wall.box((x0 + x1) / 2, 1.04, -93.15, x1 - x0 + 0.2, 0.14, 0.68, rgb("#bdb6a6"));
  }
  const globes: { x: number; y: number; z: number; color: string; size: number; power: number }[] = [];
  for (let x = 10; x <= 148; x += 13) {
    if (x > 62 && x < 122) continue;
    wall.box(x, 2.8, -92.8, 0.13, 3.8, 0.13, rgb("#3a3f45"));
    globes.push({ x, y: 4.78, z: -92.8, color: "#ffc870", size: 2.6, power: 0.9 });
    glows.push({ x, z: -91, radius: 9, color: "#ffc070", strength: 0.8 });
  }
  ghatGroup.add(wall.build(concrete)!);
  const globeMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.2, 10, 8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffcf7c").multiplyScalar(6) }),
    globes.length
  );
  globes.forEach((g, i) => globeMesh.setMatrixAt(i, trs(g.x, g.y, g.z)));
  globeMesh.computeBoundingSphere();
  globeMesh.layers.enable(REFLECT_LAYER);
  ghatGroup.add(globeMesh, createHalos(globes));
  // Reflective roadside markers guiding the forest run.
  const posts = new MeshBatch();
  const caps = new MeshBatch();
  for (const [from, to, step, a, b] of [[120, 150, 6, -82.0, -90.0], [46, 66, 5, -82.4, -89.8], [6, 40, 7, -82.0, -90.0]]) {
    for (let x = from; x <= to; x += step) {
      for (const z of [a, b]) {
        posts.box(x, 0.4, z, 0.14, 0.8, 0.14, rgb("#d8d4c8"));
        caps.box(x, 0.76, z, 0.16, 0.12, 0.16, rgb("#ffab30", 2.2));
      }
    }
  }
  ghatGroup.add(posts.build(metal)!);
  const capMesh = caps.build(new THREE.MeshBasicMaterial({ vertexColors: true }))!;
  capMesh.layers.enable(REFLECT_LAYER);
  ghatGroup.add(capMesh);
  root.add(ghatGroup);
  glows.push({ x: 61, z: -68, radius: 10, color: "#bfe4ee", strength: 0.6 });

  // Painted speed humps.
  const humps = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    solid("#ffffff", 0.6, 0.05),
    NOORABAD_SPEED_HUMPS.length
  );
  (humps.material as THREE.MeshStandardMaterial).map = createSpeedHumpTexture();
  NOORABAD_SPEED_HUMPS.forEach((h, i) => {
    humps.setMatrixAt(i, trs(h.position.x, h.height * 0.28, h.position.z, 0, h.yaw, 0, h.width, Math.min(0.11, h.height), h.length));
  });
  humps.receiveShadow = true;
  humps.computeBoundingSphere();
  root.add(humps);

  const lamps = layoutLamps();
  const streetLamps = buildStreetLamps(lamps, metal);
  root.add(streetLamps.group);

  batches.build(root, materials, (mesh, bucket) => {
    if (bucket === "occluder") {
      mesh.layers.set(REFLECT_LAYER);
      return;
    }
    if (bucket === "glow") {
      mesh.layers.enable(REFLECT_LAYER);
      return;
    }
    mesh.receiveShadow = bucket !== "glass" && bucket !== "water";
    mesh.castShadow = bucket === "plaster" || bucket === "brick" || bucket === "concrete";
  });

  const forest = buildForest(backdrop);
  root.add(forest.group);
  bakeLightField(lamps, glows);

  let currentScreenMode = "blank";
  return {
    root,
    cinemaScreen,
    naazLetterMeshes,
    ceilingFan,
    peacockVane,
    lamps,
    solids: [
      ...NOORABAD_BUILDINGS.map((b) => b.bounds),
      ...backdrop.map((b) => b.bounds),
      // Overhangs: pharmacy walkway, cinema marquee and studio roof.
      { minX: 5.5, maxX: 47.5, minY: 3.4, maxY: 4, minZ: 32.6, maxZ: 36.9 },
      { minX: -8.3, maxX: 8.3, minY: 4.2, maxY: 5.1, minZ: 3, maxZ: 8.6 },
      { minX: 143, maxX: 157, minY: 4.6, maxY: 5, minZ: 16, maxZ: 28 }
    ],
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
      naazLetterMeshes.forEach((letter, idx) => {
        const mat = letter.material as THREE.MeshBasicMaterial;
        mat.color.setScalar(idx < litCount ? 3 : 0.12);
      });
    },
    setTier(tier) {
      forest.setDensity(tier);
    }
  };
}
