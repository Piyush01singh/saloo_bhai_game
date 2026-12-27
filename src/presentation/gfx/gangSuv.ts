import * as THREE from "three";
import { createPlateTexture } from "../textures";
import { REFLECT_LAYER } from "./common";
import { MeshBatch, rgb, trs, type Color3 } from "./kit";
import {
  addWheel, arc, contactShadow, createVehicleMaterial, headlightBeams, headlightPool, sideProfile,
  VehicleBatch, FINISH, type Finish
} from "./vehicleKit";

/**
 * The gangster's 4x4: an invented, unbadged black-and-gold SUV. Same axes, origin and road height
 * as the police jeep (forward is +Z, y = 0 is the road). The boss car carries more gold and a
 * film-reel ornament on the bonnet.
 */

const WHEEL_R = 0.43;
const AXLE_Z = 1.36;
const TRACK = 0.93;

const BLACK = rgb("#060608");
const TRIM_BLACK = rgb("#141518");
const WINDOW = rgb("#05080e");
const GOLD = rgb("#e0a82c");
const AMBER = rgb("#ff9d0a", 4);
const WHITE = rgb("#f4f8ff", 7);
const RED = rgb("#ff1c10", 2.2);

const GLOSS: Finish = [0.16, 0.5, 1];
/** Less mirror-like than chrome, so the gold still shows under street lamps. */
const GILT: Finish = [0.26, 0.72, 0.6];

function shell(boss: boolean) {
  const b = new VehicleBatch();
  const l = new MeshBatch();

  // Chassis and axles.
  b.box(0, 0.5, 0, 1.3, 0.14, 3.7, TRIM_BLACK, FINISH.steel);
  for (const z of [AXLE_Z, -AXLE_Z]) b.tube([-0.85, WHEEL_R, z], [0.85, WHEEL_R, z], 0.06, TRIM_BLACK, FINISH.steel);

  // Slab-sided lower body with open wheel arches.
  const lower = sideProfile(
    [
      [-2.16, 0.64], [-2.16, 1.36], [0.9, 1.36], [2.02, 1.27], [2.18, 1.12], [2.18, 0.64], [1.96, 0.56],
      ...arc(AXLE_Z, WHEEL_R, 0.55, 0.24, Math.PI - 0.24, 10), [0.76, 0.54], [-0.76, 0.54],
      ...arc(-AXLE_Z, WHEEL_R, 0.55, 0.24, Math.PI - 0.24, 10), [-1.96, 0.56]
    ],
    1.9, 0.07
  );
  b.add(lower, null, BLACK, GLOSS);
  lower.dispose();

  // Tall square cabin.
  const cabin = sideProfile([[-2.12, 1.34], [-2.04, 2.02], [-1.86, 2.12], [0.34, 2.12], [0.54, 2.03], [0.94, 1.34]], 1.82, 0.08);
  b.add(cabin, null, BLACK, GLOSS);
  cabin.dispose();

  // Blacked-out glass: three panes a side, windscreen and tailgate window.
  const panes: [number, number][][] = [
    [[0.8, 1.45], [0.44, 1.97], [-0.14, 1.97], [-0.14, 1.45]],
    [[-0.28, 1.45], [-0.28, 1.97], [-1.14, 1.97], [-1.14, 1.45]],
    [[-1.28, 1.45], [-1.28, 1.97], [-1.9, 1.97], [-1.97, 1.45]]
  ];
  for (const pane of panes) {
    const g = sideProfile(pane, 0.02, 0);
    for (const s of [-1, 1]) {
      b.add(g, trs(s * 0.912, 0, 0), WINDOW, FINISH.glass);
      // Gold surround, so the glass reads against the paint.
      pane.forEach(([z, y], i) => {
        const [z2, y2] = pane[(i + 1) % pane.length];
        b.tube([s * 0.92, y, z], [s * 0.92, y2, z2], boss ? 0.024 : 0.017, GOLD, GILT);
      });
    }
    g.dispose();
  }
  b.box(0, 1.69, 0.762, 1.66, 0.7, 0.02, WINDOW, FINISH.glass, -0.522);
  b.box(0, 1.7, -2.093, 1.54, 0.52, 0.02, WINDOW, FINISH.glass, 0.117);
  for (const s of [-1, 1]) b.tube([s * 0.85, 1.38, 0.945], [s * 0.85, 2.02, 0.575], 0.03, GOLD, GILT);
  b.tube([-0.85, 2.02, 0.575], [0.85, 2.02, 0.575], 0.028, GOLD, GILT);

  // Flank: beltline, sill stripe, handles, flared arches, running boards, mirrors.
  const flare = sideProfile([...arc(0, 0, 0.64, 0.2, Math.PI - 0.2, 12), ...arc(0, 0, 0.53, Math.PI - 0.22, 0.22, 12)], 0.17, 0.02);
  for (const s of [-1, 1]) {
    b.tube([s * 0.955, 1.34, -2.12], [s * 0.955, 1.34, 0.9], 0.036, GOLD, GILT);
    b.tube([s * 0.955, 1.34, 0.9], [s * 0.93, 1.25, 2.0], 0.036, GOLD, GILT);
    b.box(s * 0.956, 0.73, 0, 0.014, boss ? 0.13 : 0.07, 1.46, GOLD, GILT);
    if (boss) b.box(s * 0.956, 0.93, 0, 0.012, 0.035, 1.46, GOLD, GILT);
    for (const z of [-0.42, -1.3]) b.box(s * 0.962, 1.19, z, 0.03, 0.05, 0.2, GOLD, GILT);
    for (const z of [-0.2, -1.22]) b.box(s * 0.953, 1.0, z, 0.006, 0.66, 0.02, TRIM_BLACK, FINISH.matte);
    for (const z of [AXLE_Z, -AXLE_Z]) {
      b.add(flare, trs(s * 0.98, WHEEL_R, z), TRIM_BLACK, FINISH.matte);
    }
    b.soft(s * 0.98, 0.46, 0, 0.26, 0.09, 1.48, TRIM_BLACK, FINISH.steel, 0.035);
    b.box(s * 1.11, 0.47, 0, 0.02, 0.05, 1.42, GOLD, GILT);
    b.tube([s * 0.9, 1.45, 0.82], [s * 1.08, 1.5, 0.76], 0.022, TRIM_BLACK, FINISH.steel);
    b.soft(s * 1.14, 1.53, 0.74, 0.17, 0.26, 0.11, boss ? GOLD : BLACK, boss ? GILT : GLOSS, 0.04);
  }
  flare.dispose();

  // Bonnet creases.
  for (const s of [-1, 1]) b.tube([s * 0.5, 1.385, 0.95], [s * 0.5, 1.305, 1.98], 0.016, GOLD, GILT);

  // Gold grille: heavy frame with upright bars.
  b.box(0, 0.99, 2.18, 1.02, 0.46, 0.06, rgb("#020203"), FINISH.matte);
  for (let i = -4; i <= 4; i++) b.box(i * 0.11, 0.99, 2.22, 0.045, 0.42, 0.035, GOLD, GILT);
  for (const y of [0.75, 1.23]) b.tube([-0.54, y, 2.22], [0.54, y, 2.22], 0.036, GOLD, GILT);
  for (const s of [-1, 1]) {
    b.tube([s * 0.54, 0.75, 2.22], [s * 0.54, 1.23, 2.22], 0.036, GOLD, GILT);
    b.box(s * 0.75, 1.04, 2.19, 0.3, 0.2, 0.05, GOLD, GILT);
    l.box(s * 0.75, 1.04, 2.222, 0.24, 0.13, 0.02, WHITE);
    l.box(s * 0.86, 0.85, 2.215, 0.1, 0.07, 0.02, AMBER);
  }

  // Bumpers and bull bar.
  b.soft(0, 0.62, 2.2, 1.98, 0.22, 0.2, TRIM_BLACK, FINISH.steel, 0.07);
  b.soft(0, 0.62, -2.18, 1.96, 0.22, 0.18, TRIM_BLACK, FINISH.steel, 0.07);
  const bar = boss ? GOLD : TRIM_BLACK;
  const barFinish = boss ? GILT : FINISH.steel;
  for (const s of [-1, 1]) {
    b.tube([s * 0.42, 0.5, 2.36], [s * 0.42, 1.1, 2.36], 0.055, bar, barFinish);
    b.tube([s * 0.42, 1.1, 2.36], [s * 0.86, 1.02, 2.3], 0.045, bar, barFinish);
    b.tube([s * 0.86, 1.02, 2.3], [s * 0.92, 0.66, 2.24], 0.045, bar, barFinish);
  }
  b.tube([-0.42, 1.1, 2.36], [0.42, 1.1, 2.36], 0.055, GOLD, GILT);
  b.tube([-0.9, 0.7, 2.34], [0.9, 0.7, 2.34], 0.05, bar, barFinish);
  b.box(0, 0.52, 2.3, 0.9, 0.14, 0.05, GOLD, GILT, -0.35);

  // Tail lamps, spare wheel, tailgate trim.
  for (const s of [-1, 1]) {
    b.box(s * 0.8, 1.08, -2.165, 0.18, 0.46, 0.03, TRIM_BLACK, FINISH.steel);
    l.box(s * 0.8, 1.08, -2.183, 0.12, 0.38, 0.012, RED);
  }
  b.box(0, 1.34, -2.17, 1.86, 0.06, 0.03, GOLD, GILT);
  addWheel(b, 0, 1.06, -2.32, 0.38, 0.22, GOLD, Math.PI / 2, false);

  // Roof rails and the amber light bar.
  for (const s of [-1, 1]) {
    for (const z of [0.2, -0.8, -1.75]) b.tube([s * 0.72, 2.1, z], [s * 0.72, 2.24, z], 0.025, TRIM_BLACK, FINISH.steel);
    b.tube([s * 0.72, 2.24, 0.28], [s * 0.72, 2.24, -1.84], 0.032, boss ? GOLD : TRIM_BLACK, boss ? GILT : FINISH.steel);
    b.tube([s * 0.62, 2.1, 0.12], [s * 0.62, 2.26, 0.12], 0.035, TRIM_BLACK, FINISH.steel);
  }
  if (boss) {
    for (const z of [-0.8, -1.75]) b.tube([-0.72, 2.24, z], [0.72, 2.24, z], 0.028, GOLD, GILT);
  }
  b.soft(0, 2.31, 0.14, 1.6, 0.1, 0.24, TRIM_BLACK, FINISH.steel, 0.035);
  for (let i = 0; i < 6; i++) l.box(-0.65 + i * 0.26, 2.32, 0.14, 0.18, 0.11, 0.27, AMBER);

  // Boss car only: a gold film reel standing on the bonnet.
  if (boss) {
    const cy = 1.62;
    const cz = 1.72;
    b.box(0, 1.34, cz, 0.2, 0.07, 0.16, GOLD, GILT);
    b.tube([0, 1.34, cz], [0, cy - 0.16, cz], 0.028, GOLD, GILT);
    const rim = new THREE.TorusGeometry(0.19, 0.034, 8, 24);
    b.add(rim, trs(0, cy, cz), GOLD, GILT);
    rim.dispose();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + Math.PI / 2;
      b.tube([0, cy, cz], [Math.cos(a) * 0.18, cy + Math.sin(a) * 0.18, cz], 0.03, GOLD, GILT);
    }
    b.soft(0, cy, cz, 0.09, 0.09, 0.07, GOLD, GILT, 0.035);
  }

  const wheel = new VehicleBatch();
  addWheel(wheel, 0, 0, 0, WHEEL_R, 0.32, GOLD, 0, false);
  // A broad gilt hub cap on both faces, so the gold rims carry at a distance.
  const hub = new THREE.CylinderGeometry(1, 1, 1, 14);
  for (const s of [-1, 1]) wheel.add(hub, trs(s * 0.135, 0, 0, 0, 0, Math.PI / 2, boss ? 0.17 : 0.12, 0.02, boss ? 0.17 : 0.12), GOLD as Color3, GILT);
  hub.dispose();

  return { body: b.geometry(), lights: l.geometry(), wheel: wheel.geometry() };
}

const cache = new Map<boolean, ReturnType<typeof shell>>();
let plateMat: THREE.MeshBasicMaterial | null = null;

export function buildGangSuvMesh(boss: boolean): THREE.Group {
  let parts = cache.get(boss);
  if (!parts) cache.set(boss, (parts = shell(boss)));

  const g = new THREE.Group();
  g.name = boss ? "gang_suv:boss" : "gang_suv";
  // Own material, like the police jeep, so scrapes are per car.
  const material = createVehicleMaterial();
  const body = new THREE.Mesh(parts.body, material);
  body.castShadow = true;
  body.receiveShadow = true;
  const lights = new THREE.Mesh(parts.lights, new THREE.MeshBasicMaterial({ vertexColors: true }));
  lights.layers.enable(REFLECT_LAYER);
  g.add(body, lights, contactShadow(2.05, 4.5), headlightPool(2.35, 11, 4.6), headlightBeams([-0.75, 0.75], 1.04, 2.24));

  plateMat ??= new THREE.MeshBasicMaterial({ map: createPlateTexture(boss ? "NB 07 K 0001" : "NB 07 K 0007", false), color: new THREE.Color(0.62, 0.62, 0.62) });
  const plateGeo = new THREE.PlaneGeometry(0.56, 0.17);
  const front = new THREE.Mesh(plateGeo, plateMat);
  front.position.set(0, 0.62, 2.41);
  const rear = new THREE.Mesh(plateGeo, plateMat);
  rear.position.set(0, 0.62, -2.275);
  rear.rotation.y = Math.PI;
  g.add(front, rear);

  for (const [x, z] of [[TRACK, AXLE_Z], [-TRACK, AXLE_Z], [TRACK, -AXLE_Z], [-TRACK, -AXLE_Z]]) {
    const wheel = new THREE.Mesh(parts.wheel, material);
    wheel.position.set(x, WHEEL_R, z);
    // The renderer spins wheels by this name for every pursuit vehicle.
    wheel.name = "policeWheel";
    wheel.castShadow = true;
    g.add(wheel);
  }
  return g;
}
