import * as THREE from "three";
import type { JeepState, PursuitUnitState, WildlifeState } from "../contracts";
import { createPlateTexture } from "./textures";
import { radialTexture, REFLECT_LAYER } from "./gfx/common";
import { MeshBatch, rgb, trs, type Color3 } from "./gfx/kit";
import {
  addWheel, arc, contactShadow, createVehicleMaterial, FACTORY_RED, FINISH, headlightBeams, headlightPool, lightMesh,
  sideProfile, VehicleBatch, type VehicleMaterial
} from "./gfx/vehicleKit";

export { buildTrafficMesh } from "./gfx/traffic";

export interface JeepVisual {
  root: THREE.Group;
  chassis: THREE.Group;
  wheels: THREE.Mesh[];
  frontSteerPivots: THREE.Group[];
  steeringWheel: THREE.Mesh;
  mirror: THREE.Group;
  dashPanel: THREE.Mesh;
  bonnet: THREE.Group;
  earthStrap: THREE.Mesh;
  headlightLeft: THREE.SpotLight;
  headlightRight: THREE.SpotLight;
  mapLamp: THREE.PointLight;
  dryCase: THREE.Mesh;
  b2Case: THREE.Mesh;
  brakeLights: THREE.Mesh[];
  body: VehicleMaterial;
  nitroFlame: THREE.Group;
  beams: THREE.Object3D;
}

const RED = rgb(FACTORY_RED);
const DARK = rgb("#1b1d20");
const CHROME = rgb("#d6dbe0");
const VINYL = rgb("#3a2016");
const LENS = rgb("#fff0cc", 9);
const AMBER = rgb("#ff9a14", 2.4);

interface Paint {
  lower: Color3;
  upper: Color3;
}

/** Curved, tapered bonnet lid built as a loft. Origin at its rear hinge. */
function bonnetGeometry(length: number, rearHalf: number, frontHalf: number): THREE.BufferGeometry {
  const NZ = 10;
  const NX = 18;
  const positions: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= NZ; i++) {
    const t = i / NZ;
    const half = THREE.MathUtils.lerp(rearHalf, frontHalf, t);
    const crown = THREE.MathUtils.lerp(0.2, 0.135, t) - Math.pow(t, 5) * 0.045;
    for (let j = 0; j <= NX; j++) {
      const u = (j / NX) * 2 - 1;
      // Superellipse cross-section: flat top, rounded shoulders.
      const y = crown * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 3.4)), 0.45) - 0.015;
      const ridge = 0.016 * Math.exp(-u * u * 90);
      positions.push(u * half, y + ridge, t * length);
    }
  }
  for (let i = 0; i < NZ; i++) {
    for (let j = 0; j < NX; j++) {
      const a = i * (NX + 1) + j;
      const b = a + NX + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((positions.length / 3) * 2), 2));
  return geo;
}

/** Everything that does not move: the open classic 4x4 tub, fenders, grille and fittings. */
function buildShell(paint: Paint, hardTop: boolean): { body: VehicleBatch; lights: MeshBatch } {
  const b = new VehicleBatch();
  const l = new MeshBatch();
  const P = FINISH.paint;
  const C = FINISH.chrome;
  const M = FINISH.matte;
  const S = FINISH.steel;

  // Floor, axles and drivetrain.
  b.box(0, 0.52, -0.55, 1.58, 0.09, 2.65, DARK, M);
  b.box(0, 0.45, 0.25, 0.9, 0.12, 3.4, DARK, S);
  for (const z of [1.25, -1.2]) {
    b.tube([-0.8, 0.38, z], [0.8, 0.38, z], 0.055, DARK, S);
    b.soft(0.12, 0.38, z, 0.26, 0.22, 0.24, DARK, S, 0.1);
  }
  b.tube([0.12, 0.38, -1.2], [0, 0.48, 0.6], 0.035, DARK, S);

  // Side panels with door scoops and wheel arches.
  const side: [number, number][] = [
    [-1.9, 0.6], [-1.9, 1.1], [-0.62, 1.11], [-0.48, 0.98], [-0.3, 0.9], [0.3, 0.9], [0.45, 0.98], [0.54, 1.16], [0.82, 1.17],
    [0.82, 0.52], [-0.68, 0.52], ...arc(-1.2, 0.42, 0.5, 0.2, Math.PI - 0.2, 10)
  ];
  const panel = sideProfile(side, 0.09, 0.028);
  for (const s of [-1, 1]) {
    b.add(panel, trs(s * 0.775, 0, 0), paint.lower, P);
    // Rolled top edge and the pressed swage line along the flank.
    b.tube([s * 0.79, 1.115, -1.86], [s * 0.79, 1.115, -0.66], 0.022, paint.lower, P);
    b.box(s * 0.826, 0.8, -0.05, 0.012, 0.022, 1.25, paint.lower, P);
    // Side step.
    b.soft(s * 0.9, 0.46, 0.04, 0.24, 0.07, 1.34, DARK, S, 0.03);
    b.box(s * 0.9, 0.5, 0.04, 0.17, 0.01, 1.24, rgb("#8d939a"), C);
    // Grab handle by the door.
    b.tube([s * 0.83, 1.06, -0.78], [s * 0.83, 1.06, -0.6], 0.012, CHROME, C);
  }
  panel.dispose();

  // Tailgate, scuttle and engine bay sides.
  b.soft(0, 0.83, -1.875, 1.6, 0.54, 0.075, paint.lower, P, 0.025);
  b.tube([-0.76, 1.115, -1.875], [0.76, 1.115, -1.875], 0.022, paint.lower, P);
  for (const y of [0.72, 0.9]) b.box(0, y, -1.918, 1.36, 0.02, 0.012, paint.lower, P);
  b.soft(0, 0.85, 0.74, 1.62, 0.66, 0.14, paint.lower, P, 0.045);
  b.soft(0, 1.165, 0.68, 1.58, 0.1, 0.3, paint.lower, P, 0.045);
  for (const s of [-1, 1]) b.soft(s * 0.555, 0.76, 1.36, 0.07, 0.42, 1.12, paint.lower, P, 0.02);
  b.box(0, 0.56, 1.35, 1.1, 0.06, 1.1, DARK, M);

  // Front fenders: one pressed curve over each tyre running back into the step.
  const fender = sideProfile([...arc(1.25, 0.4, 0.55, 0.3, Math.PI - 0.35, 12), [0.66, 0.52], [0.72, 0.5], ...arc(1.25, 0.4, 0.47, Math.PI - 0.38, 0.34, 12)], 0.47, 0.022);
  const rearFender = sideProfile([...arc(-1.2, 0.41, 0.55, 0.3, Math.PI - 0.3, 12), ...arc(-1.2, 0.41, 0.48, Math.PI - 0.33, 0.33, 12)], 0.3, 0.022);
  for (const s of [-1, 1]) {
    b.add(fender, trs(s * 0.805, 0, 0), paint.lower, P);
    b.add(rearFender, trs(s * 0.885, 0, 0), paint.lower, P);
    // Apron linking fender to bonnet side, so no daylight shows through the nose.
    b.soft(s * 0.66, 0.9, 1.3, 0.22, 0.08, 0.95, paint.lower, P, 0.035);
    b.soft(s * 0.86, 0.95, 1.55, 0.09, 0.07, 0.14, rgb("#30343a"), C, 0.03);
    l.box(s * 0.86, 0.955, 1.625, 0.07, 0.045, 0.012, AMBER);
    // Mud flaps.
    b.box(s * 0.87, 0.38, -1.74, 0.29, 0.3, 0.025, rgb("#101012"), FINISH.rubber);
  }
  fender.dispose();
  rearFender.dispose();

  // Grille: rounded surround with horizontal chrome slats.
  b.soft(0, 0.84, 1.91, 1.14, 0.56, 0.11, paint.lower, P, 0.05);
  b.box(0, 0.83, 1.958, 0.62, 0.36, 0.025, rgb("#07080a"), M);
  for (let i = 0; i < 5; i++) b.tube([-0.3, 0.7 + i * 0.065, 1.975], [0.3, 0.7 + i * 0.065, 1.975], 0.013, CHROME, C);
  b.tube([-0.33, 1.02, 1.972], [0.33, 1.02, 1.972], 0.017, CHROME, C);
  b.tube([-0.33, 0.645, 1.972], [0.33, 0.645, 1.972], 0.017, CHROME, C);
  for (const s of [-1, 1]) b.tube([s * 0.33, 0.645, 1.972], [s * 0.33, 1.02, 1.972], 0.017, CHROME, C);

  // Round headlamps: chrome bowl, bezel and glass lens.
  const bezel = new THREE.TorusGeometry(0.115, 0.022, 8, 28);
  const bowl = new THREE.CylinderGeometry(0.125, 0.085, 0.11, 24);
  const lens = new THREE.SphereGeometry(0.108, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2.6);
  for (const s of [-1, 1]) {
    const x = s * 0.45;
    b.add(bowl, trs(x, 0.86, 1.955, Math.PI / 2, 0, 0), CHROME, C);
    b.add(bezel, trs(x, 0.86, 2.01), CHROME, C);
    l.add(lens, trs(x, 0.86, 1.945, Math.PI / 2, 0, 0), LENS);
  }
  bezel.dispose();
  bowl.dispose();
  lens.dispose();

  // Steel bumpers, over-riders, bull bar and tow eyes.
  for (const s of [-1, 1]) {
    b.soft(0, 0.47, s * 2.02, 1.86, 0.15, 0.13, rgb("#3a3e44"), C, 0.055);
    for (const x of [-0.56, 0.56]) b.soft(x, 0.49, s * 2.1, 0.11, 0.21, 0.07, rgb("#111113"), FINISH.rubber, 0.03);
    for (const x of [-0.74, 0.74]) b.box(x, 0.4, s * 2.1, 0.07, 0.07, 0.08, RED, P);
  }
  const bar = CHROME;
  b.tube([-0.56, 0.5, 2.13], [-0.5, 0.86, 2.15], 0.026, bar, C);
  b.tube([0.56, 0.5, 2.13], [0.5, 0.86, 2.15], 0.026, bar, C);
  b.tube([-0.5, 0.86, 2.15], [-0.34, 0.93, 2.15], 0.026, bar, C);
  b.tube([0.5, 0.86, 2.15], [0.34, 0.93, 2.15], 0.026, bar, C);
  b.tube([-0.34, 0.93, 2.15], [0.34, 0.93, 2.15], 0.026, bar, C);
  b.tube([-0.62, 0.32, -1.6], [-0.62, 0.32, -2.1], 0.04, rgb("#8a8f95"), C);

  // Windscreen frame (raked), wipers and side mirrors.
  for (const s of [-1, 1]) {
    b.tube([s * 0.775, 1.17, 0.69], [s * 0.755, 2.02, 0.54], 0.036, paint.lower, P);
    b.tube([s * 0.76, 1.42, 0.65], [s * 0.93, 1.34, 0.6], 0.014, DARK, S);
    b.soft(s * 0.98, 1.36, 0.6, 0.15, 0.2, 0.07, DARK, P, 0.03);
    b.box(s * 0.98, 1.36, 0.562, 0.12, 0.17, 0.006, rgb("#aab6c2"), FINISH.glass);
  }
  b.tube([-0.77, 2.02, 0.54], [0.77, 2.02, 0.54], 0.038, paint.lower, P);
  b.tube([-0.77, 1.2, 0.69], [0.77, 1.2, 0.69], 0.032, paint.lower, P);
  for (const x of [-0.45, 0.3]) b.tube([x, 1.24, 0.73], [x + 0.3, 1.38, 0.7], 0.008, DARK, M);

  // Interior: bucket seats, rear bench, dash, transmission hump.
  for (const x of [-0.46, 0.46]) {
    b.soft(x, 0.64, 0.06, 0.52, 0.15, 0.52, VINYL, FINISH.vinyl, 0.06);
    b.soft(x, 0.95, -0.23, 0.5, 0.56, 0.13, VINYL, FINISH.vinyl, 0.06, -0.1);
    for (const s of [-1, 1]) b.soft(x + s * 0.22, 0.97, -0.17, 0.08, 0.46, 0.11, VINYL, FINISH.vinyl, 0.035, -0.1);
    b.tube([x, 0.52, 0.06], [x, 0.58, 0.06], 0.07, DARK, S);
  }
  b.soft(0, 0.69, -0.98, 1.36, 0.17, 0.52, VINYL, FINISH.vinyl, 0.06);
  b.soft(0, 0.98, -1.24, 1.36, 0.5, 0.13, VINYL, FINISH.vinyl, 0.06, -0.08);
  b.soft(0, 0.56, 0.28, 0.24, 0.16, 0.72, DARK, M, 0.07);
  b.tube([0, 0.62, 0.26], [0.02, 0.9, 0.18], 0.016, CHROME, C);
  b.soft(0.02, 0.92, 0.17, 0.06, 0.06, 0.06, DARK, M, 0.028);
  b.soft(0, 0.99, 0.59, 1.5, 0.28, 0.16, paint.lower, P, 0.04);
  b.box(-0.46, 1.06, 0.502, 0.42, 0.13, 0.02, DARK, M);
  for (const x of [-0.56, -0.38]) l.box(x, 1.065, 0.49, 0.09, 0.075, 0.004, rgb("#9fd8c0", 0.8));

  // Roll bar with rear stays.
  for (const s of [-1, 1]) {
    b.tube([s * 0.75, 0.6, -1.44], [s * 0.72, 1.82, -1.42], 0.038, DARK, S);
    b.tube([s * 0.72, 1.82, -1.42], [s * 0.6, 1.93, -1.42], 0.038, DARK, S);
    b.tube([s * 0.7, 1.84, -1.44], [s * 0.74, 1.1, -1.84], 0.028, DARK, S);
  }
  b.tube([-0.6, 1.93, -1.42], [0.6, 1.93, -1.42], 0.038, DARK, S);

  // Tail lamp housings, jerry can, fuel cap, whip aerial, hinges.
  for (const x of [-0.62, 0.62]) b.soft(x, 0.79, -1.925, 0.2, 0.3, 0.05, rgb("#202327"), C, 0.02);
  b.soft(-0.42, 0.86, -1.99, 0.22, 0.4, 0.16, rgb("#4a5630"), P, 0.05);
  b.box(-0.42, 1.08, -1.99, 0.08, 0.05, 0.07, DARK, S);
  b.tube([-0.82, 0.9, -0.62], [-0.85, 0.9, -0.62], 0.055, CHROME, C);
  b.tube([0.77, 1.16, 0.76], [0.86, 2.25, 0.62], 0.005, rgb("#777c82"), C);
  for (const x of [-0.7, 0.7]) b.box(x, 0.6, -1.92, 0.09, 0.07, 0.03, DARK, S);

  // Spare wheel on the tailgate.
  addWheel(b, 0.2, 0.98, -2.05, 0.37, 0.22, rgb("#b8bec5"), Math.PI / 2);

  if (hardTop) {
    b.soft(0, 2.03, -0.68, 1.62, 0.09, 2.55, paint.upper, P, 0.045);
    for (const s of [-1, 1]) {
      for (const z of [-1.84, -0.7, 0.5]) b.tube([s * 0.77, 1.1, z], [s * 0.77, 2.0, z], 0.038, paint.upper, P);
      b.soft(s * 0.78, 1.3, -1.26, 0.06, 0.42, 1.1, paint.upper, P, 0.02);
      b.box(s * 0.78, 1.72, -1.26, 0.02, 0.44, 1.04, rgb("#0d141d"), FINISH.glass);
      b.soft(s * 0.8, 1.02, -0.1, 0.05, 0.3, 1.0, paint.upper, P, 0.02);
    }
    b.box(0, 1.55, -1.87, 1.46, 0.92, 0.02, rgb("#0d141d"), FINISH.glass);
  }
  return { body: b, lights: l };
}

function plates(text: string, chipped: boolean): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ map: createPlateTexture(text, chipped), color: new THREE.Color(0.62, 0.62, 0.62) });
  const geo = new THREE.PlaneGeometry(0.56, 0.17);
  const front = new THREE.Mesh(geo, mat);
  front.position.set(0, 0.47, 2.092);
  const rear = new THREE.Mesh(geo, mat);
  rear.position.set(0, 0.6, -2.0);
  rear.position.x = -0.42;
  rear.rotation.y = Math.PI;
  group.add(front, rear);
  return group;
}

function nitroFlames(): THREE.Group {
  const group = new THREE.Group();
  const cone = new THREE.ConeGeometry(0.11, 0.9, 12, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -0.45);
  const outer = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.55, 2.6), transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const inner = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.2, 2.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  for (const x of [-0.62, 0.62]) {
    const a = new THREE.Mesh(cone, outer);
    a.position.set(x, 0.33, -2.1);
    const b = new THREE.Mesh(cone, inner);
    b.position.copy(a.position);
    b.scale.set(0.5, 0.5, 0.55);
    a.layers.enable(REFLECT_LAYER);
    group.add(a, b);
  }
  group.visible = false;
  return group;
}

export function buildJeepVisual(): JeepVisual {
  const root = new THREE.Group();
  root.name = "jeep:NB_04_2711";
  root.add(contactShadow(1.9, 4.1));

  const chassis = new THREE.Group();
  root.add(chassis);
  const body = createVehicleMaterial();

  const shell = buildShell({ lower: RED, upper: RED }, false);
  chassis.add(shell.body.mesh(body), lightMesh(shell.lights));

  const glassMat = new THREE.MeshStandardMaterial({ color: "#9cc0d4", transparent: true, opacity: 0.14, roughness: 0.04, metalness: 0.9, envMapIntensity: 1.6, depthWrite: false });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.46, 0.8), glassMat);
  glass.position.set(0, 1.61, 0.615);
  glass.rotation.x = -0.175;
  chassis.add(glass);

  // Hinged bonnet (opens in Ch 4 for the earth strap repair).
  const bonnet = new THREE.Group();
  bonnet.position.set(0, 0.96, 0.75);
  const lid = new VehicleBatch();
  const lidGeo = bonnetGeometry(1.14, 0.64, 0.56);
  lid.add(lidGeo, null, RED, FINISH.paint);
  lidGeo.dispose();
  lid.tube([0, 0.205, 0.06], [0, 0.125, 1.1], 0.011, CHROME, FINISH.chrome);
  lid.soft(0, -0.01, 1.14, 1.12, 0.07, 0.05, RED, FINISH.paint, 0.02);
  for (const s of [-1, 1]) lid.soft(s * 0.57, 0.03, 0.9, 0.05, 0.05, 0.14, DARK, FINISH.steel, 0.015);
  bonnet.add(lid.mesh(body));
  chassis.add(bonnet);

  const engine = new VehicleBatch();
  engine.soft(0, 0.78, 1.32, 0.62, 0.34, 0.72, rgb("#2a2d31"), FINISH.steel, 0.07);
  engine.soft(0, 0.98, 1.22, 0.4, 0.1, 0.5, rgb("#8d939a"), FINISH.chrome, 0.04);
  const belt = new THREE.TorusGeometry(0.14, 0.025, 6, 20);
  engine.add(belt, trs(0, 0.8, 1.7), rgb("#111113"), FINISH.rubber);
  belt.dispose();
  chassis.add(engine.mesh(body));
  const earthStrap = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.035, 0.07), new THREE.MeshStandardMaterial({ color: "#c99f54", roughness: 0.45, metalness: 0.8 }));
  earthStrap.position.set(-0.34, 0.92, 1.44);
  chassis.add(earthStrap);

  const flap = new VehicleBatch();
  flap.soft(0, 0, 0, 0.52, 0.14, 0.035, RED, FINISH.paint, 0.012);
  flap.box(0, 0.035, -0.022, 0.08, 0.018, 0.012, CHROME, FINISH.chrome);
  const dashPanel = flap.mesh(body);
  dashPanel.position.set(0.36, 1.0, 0.49);
  chassis.add(dashPanel);

  // Steering wheel (right-hand drive). Rim radius 0.18 is what the driver's hands reach for.
  const wheelBatch = new VehicleBatch();
  const rim = new THREE.TorusGeometry(0.18, 0.021, 10, 32);
  wheelBatch.add(rim, null, rgb("#141416"), FINISH.vinyl);
  rim.dispose();
  for (const a of [Math.PI / 2 + Math.PI, Math.PI * 0.06, Math.PI * 0.94]) {
    wheelBatch.tube([0, 0, 0], [Math.cos(a) * 0.175, Math.sin(a) * 0.175, 0], 0.012, CHROME, FINISH.chrome);
  }
  wheelBatch.soft(0, 0, 0, 0.085, 0.085, 0.045, rgb("#141416"), FINISH.vinyl, 0.02);
  wheelBatch.tube([0, 0, 0], [0, -0.02, 0.2], 0.02, DARK, FINISH.steel);
  const steeringWheel = wheelBatch.mesh(body);
  steeringWheel.position.set(-0.46, 1.12, 0.34);
  steeringWheel.rotation.x = 0.55;
  chassis.add(steeringWheel);

  const mirror = new THREE.Group();
  mirror.position.set(0, 1.87, 0.52);
  const mirrorBatch = new VehicleBatch();
  mirrorBatch.tube([0, 0.02, 0], [0, 0.13, 0.02], 0.01, DARK, FINISH.steel);
  mirrorBatch.soft(0, 0, 0, 0.25, 0.095, 0.035, DARK, FINISH.paint, 0.015);
  mirrorBatch.box(0, 0, -0.019, 0.22, 0.072, 0.004, rgb("#c4d2dc"), FINISH.glass);
  mirror.add(mirrorBatch.mesh(body));
  chassis.add(mirror);

  const dryCase = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.18, 0.46), new THREE.MeshStandardMaterial({ color: "#2d3b42", roughness: 0.55, metalness: 0.4 }));
  dryCase.position.set(0.42, 0.87, -0.9);
  dryCase.visible = false;
  chassis.add(dryCase);
  const b2Case = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.14, 0.44), new THREE.MeshStandardMaterial({ color: "#6e5536", roughness: 0.72 }));
  b2Case.position.set(-0.38, 0.85, -0.9);
  b2Case.visible = false;
  chassis.add(b2Case);

  chassis.add(plates("NB 04 2711", true));

  const brakeLights: THREE.Mesh[] = [];
  const lensGeo = new THREE.BoxGeometry(0.14, 0.22, 0.03);
  for (const side of [-0.62, 0.62]) {
    const lensMat = new THREE.MeshStandardMaterial({ color: "#3a0605", emissive: new THREE.Color("#ff2414"), emissiveIntensity: 1.3, roughness: 0.15 });
    const lens = new THREE.Mesh(lensGeo, lensMat);
    lens.position.set(side, 0.79, -1.958);
    lens.layers.enable(REFLECT_LAYER);
    chassis.add(lens);
    brakeLights.push(lens);
  }

  const headlightLeft = new THREE.SpotLight("#ffe8c4", 90, 48, Math.PI / 5.2, 0.75, 1.35);
  headlightLeft.position.set(0, 0.9, 2.05);
  headlightLeft.target.position.set(0, 0.0, 17);
  headlightLeft.layers.enable(REFLECT_LAYER);
  chassis.add(headlightLeft, headlightLeft.target);
  const headlightRight = new THREE.SpotLight("#ffe8c4", 0, 1, Math.PI / 6, 1, 1);
  headlightRight.visible = false;

  const beams = headlightBeams([-0.45, 0.45], 0.86, 2.02);
  chassis.add(beams);
  const nitroFlame = nitroFlames();
  chassis.add(nitroFlame);

  // Interior map lamp: a glowing bulb. The light object is kept for the interface but never enters
  // the scene, because every extra point light costs every pixel on screen.
  const mapLamp = new THREE.PointLight("#ffd08a", 0, 3.2);
  mapLamp.position.set(0, 1.48, 0.3);
  const mapBulb = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffd08a").multiplyScalar(7) }));
  mapBulb.name = "mapBulb";
  mapBulb.visible = false;
  mapBulb.position.set(0, 1.8, 0.5);
  chassis.add(mapBulb);

  const wheels: THREE.Mesh[] = [];
  const frontSteerPivots: THREE.Group[] = [];
  const oneWheel = new VehicleBatch();
  addWheel(oneWheel, 0, 0, 0, 0.38, 0.27, rgb("#c3c9d0"));
  const wheelGeo = oneWheel.geometry();
  for (const [x, z, isFront] of [[0.87, 1.25, true], [-0.87, 1.25, true], [0.87, -1.2, false], [-0.87, -1.2, false]] as const) {
    const wheel = new THREE.Mesh(wheelGeo, body);
    wheel.castShadow = true;
    if (isFront) {
      const pivot = new THREE.Group();
      pivot.position.set(x, 0.38, z);
      pivot.add(wheel);
      root.add(pivot);
      frontSteerPivots.push(pivot);
    } else {
      wheel.position.set(x, 0.38, z);
      root.add(wheel);
    }
    wheels.push(wheel);
  }

  return {
    root, chassis, wheels, frontSteerPivots, steeringWheel, mirror, dashPanel, bonnet, earthStrap,
    headlightLeft, headlightRight, mapLamp, dryCase, b2Case, brakeLights, body, nitroFlame, beams
  };
}

const tmpQuat = new THREE.Quaternion();

/** Recolours the body paint; null restores the factory red. */
export function setJeepVisualPaint(vis: JeepVisual, hex: string | null): void {
  vis.body.userData.paint.value.set(hex ?? FACTORY_RED);
}

export function updateJeepVisual(vis: JeepVisual, jeep: JeepState, timeSec = 0): void {
  vis.root.position.set(jeep.position.x, jeep.rotation ? jeep.position.y : 0, jeep.position.z);
  // With a physics rotation the pose is complete: adding suspension, pitch or roll would double it.
  vis.chassis.position.y = jeep.rotation ? 0 : jeep.suspensionY;
  if (jeep.rotation) {
    vis.root.quaternion.copy(tmpQuat.set(jeep.rotation.x, jeep.rotation.y, jeep.rotation.z, jeep.rotation.w).normalize());
    vis.chassis.rotation.set(0, 0, 0);
  } else {
    vis.root.rotation.set(0, jeep.yaw, 0);
    vis.chassis.rotation.set(jeep.pitch, 0, jeep.roll);
  }

  for (const pivot of vis.frontSteerPivots) pivot.rotation.y = jeep.steerAngle;
  for (let i = 0; i < vis.wheels.length; i++) {
    const wheel = vis.wheels[i];
    wheel.rotation.x = jeep.wheelSpin;
    // A wheel that has left the ground droops on its spring.
    const droop = jeep.wheelContact && !jeep.wheelContact[i] ? -0.09 : 0;
    const holder = i < 2 ? vis.frontSteerPivots[i] : wheel;
    holder.position.y += (0.38 + droop - holder.position.y) * 0.25;
  }
  vis.steeringWheel.rotation.z = -jeep.steerAngle * 2.2;
  vis.mirror.rotation.z = jeep.mirrorTilted ? 0.22 : 0;
  vis.dashPanel.rotation.x = jeep.dashOpen ? -1.15 : 0;
  vis.dashPanel.position.y = jeep.dashOpen ? 0.94 : 1.0;
  vis.bonnet.rotation.x = jeep.bonnetOpen ? -0.95 : 0;
  (vis.earthStrap.material as THREE.MeshStandardMaterial).color.set(jeep.earthStrapTight ? "#c99f54" : "#805c30");

  vis.headlightLeft.intensity = jeep.headlightsOn ? 90 : 0;
  vis.beams.visible = jeep.headlightsOn;
  vis.mapLamp.intensity = jeep.mapLampOn ? 3.2 : 0;
  const mapBulb = vis.chassis.getObjectByName("mapBulb");
  if (mapBulb) mapBulb.visible = jeep.mapLampOn;
  vis.dryCase.visible = jeep.dryCaseHasSix;
  vis.b2Case.visible = jeep.dryCaseHasB2;
  vis.body.userData.damage.value = THREE.MathUtils.clamp(jeep.damage ?? 0, 0, 1);

  vis.nitroFlame.visible = !!jeep.nitroActive;
  if (jeep.nitroActive) {
    const flicker = 0.85 + 0.3 * Math.abs(Math.sin(timeSec * 47)) + 0.12 * Math.sin(timeSec * 113);
    for (const flame of vis.nitroFlame.children) flame.scale.z = (flame.scale.x < 1 ? 0.55 : 1) * flicker;
  }

  for (const lamp of vis.brakeLights) {
    const mat = lamp.material as THREE.MeshStandardMaterial;
    if (jeep.braking) {
      mat.emissive.setHex(0xff2b18);
      mat.emissiveIntensity = 7;
    } else if (jeep.reversing) {
      mat.emissive.setHex(0xffe6ba);
      mat.emissiveIntensity = 4;
    } else {
      mat.emissive.setHex(0xff2414);
      mat.emissiveIntensity = 1.3;
    }
  }
}
let cachedDeerCoatTex: THREE.CanvasTexture | null = null;
function getSpottedDeerCoatTexture(): THREE.CanvasTexture | null {
  if (cachedDeerCoatTex) return cachedDeerCoatTex;
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  // Smooth rufous-fawn coat; CapsuleGeometry rotates X=90° so U wraps around the barrel!
  ctx.fillStyle = "#ae733b";
  ctx.fillRect(0, 0, 256, 256);
  // Subtle dark dorsal shading band along top centerline (u ~ 0.0 / 0.5 / 1.0 depending on seam)
  const dGrad = ctx.createLinearGradient(0, 0, 256, 0);
  dGrad.addColorStop(0.0, "#754822");
  dGrad.addColorStop(0.15, "#b3773f");
  dGrad.addColorStop(0.42, "#c68c52");
  dGrad.addColorStop(0.55, "#b3773f");
  dGrad.addColorStop(0.85, "#c68c52");
  dGrad.addColorStop(1.0, "#754822");
  ctx.fillStyle = dGrad;
  ctx.fillRect(0, 0, 256, 256);
  // Even circular ivory chital spots across back & flanks (equal aspect on CapsuleGeometry UVs)
  ctx.fillStyle = "rgba(248, 236, 206, 0.85)";
  for (let row = 0; row < 8; row++) {
    const y = 22 + row * 28;
    for (let col = 0; col < 8; col++) {
      const x = 14 + col * 30 + (row % 2) * 14;
      const r = 3.6 + ((row * 3 + col * 5) % 3) * 0.9;
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.4, r * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  cachedDeerCoatTex = tex;
  return tex;
}

export function buildWildlifeMesh(w: WildlifeState): THREE.Group {
  const g = new THREE.Group();
  g.name = `wildlife:${w.id}`;
  if (w.kind === "deer") {
    // Anatomically proportioned Indian spotted chital stag (~0.95 m shoulder height, ~1.30 m body length)
    const bodyRig = new THREE.Group();
    bodyRig.name = "deerBodyRig";
    g.add(bodyRig);

    const coatTex = getSpottedDeerCoatTexture();
    const fur = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      map: coatTex,
      roughness: 0.82,
      emissive: "#402814",
      emissiveIntensity: 0.14
    });
    const plainFur = new THREE.MeshStandardMaterial({ color: "#b1753d", roughness: 0.84, emissive: "#382210", emissiveIntensity: 0.12 });
    const cream = new THREE.MeshStandardMaterial({ color: "#ebd9b7", roughness: 0.88, emissive: "#302618", emissiveIntensity: 0.08 });
    const darkMat = new THREE.MeshStandardMaterial({ color: "#1c1511", roughness: 0.45 });
    const antlerMat = new THREE.MeshStandardMaterial({ color: "#d5c6aa", roughness: 0.68 });

    // Sculpted barrel torso, deep chest & rounded hindquarters
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.225, 0.72, 10, 18), fur);
    torso.rotation.x = Math.PI / 2;
    torso.scale.set(0.95, 1.0, 1.08);
    torso.position.set(0, 0.86, 0.02);
    bodyRig.add(torso);

    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.23, 14, 10), plainFur);
    chest.scale.set(0.92, 1.02, 1.08);
    chest.position.set(0, 0.88, 0.35);
    bodyRig.add(chest);

    const rump = new THREE.Mesh(new THREE.SphereGeometry(0.225, 14, 10), fur);
    rump.scale.set(0.94, 1.0, 1.12);
    rump.position.set(0, 0.88, -0.34);
    bodyRig.add(rump);

    // Cream underbelly & rump patch
    const belly = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.58, 6, 12), cream);
    belly.rotation.x = Math.PI / 2;
    belly.position.set(0, 0.73, 0.02);
    bodyRig.add(belly);

    const rumpPatch = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), cream);
    rumpPatch.position.set(0, 0.86, -0.52);
    bodyRig.add(rumpPatch);

    // Tail with white underside
    const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.16, 4, 8), cream);
    tail.position.set(0, 0.88, -0.62);
    tail.rotation.x = -0.38;
    bodyRig.add(tail);

    // Graceful tapered neck + head pivot
    const neckPivot = new THREE.Group();
    neckPivot.name = "deerNeck";
    neckPivot.position.set(0, 0.94, 0.43);
    neckPivot.rotation.x = 0.52;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.145, 0.48, 12), plainFur);
    neck.position.set(0, 0.22, 0);
    const throat = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.072, 0.34, 10), cream);
    throat.position.set(0, 0.21, 0.075);
    neckPivot.add(neck, throat);

    const headPivot = new THREE.Group();
    headPivot.name = "deerHead";
    headPivot.position.set(0, 0.45, 0.01);
    headPivot.rotation.x = -0.42; // poised alert tilt
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.108, 14, 10), plainFur);
    skull.scale.set(0.84, 0.88, 1.18);
    const muzzle = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.15, 6, 10), plainFur);
    muzzle.rotation.x = Math.PI / 2;
    muzzle.position.set(0, -0.02, 0.16);
    const chin = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), cream);
    chin.position.set(0, -0.048, 0.19);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), darkMat);
    nose.position.set(0, -0.004, 0.245);
    headPivot.add(skull, muzzle, chin, nose);

    // Eyes, cupped black-tipped ears, and physically connected three-tined lyre-shaped antlers
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), darkMat);
      eye.position.set(side * 0.074, 0.03, 0.072);
      const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.125, 6, 8), plainFur);
      ear.position.set(side * 0.105, 0.105, -0.045);
      ear.rotation.set(-0.22, 0, side * -0.62);
      const earTip = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), darkMat);
      earTip.position.set(side * 0.15, 0.168, -0.065);
      headPivot.add(ear, earTip, eye);

      // Anchored antler root directly on the brow so every tine connects cleanly!
      const antlerRoot = new THREE.Group();
      antlerRoot.position.set(side * 0.045, 0.088, -0.01);
      antlerRoot.rotation.set(-0.32, 0, side * -0.34);

      const lowerBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.022, 0.24, 6), antlerMat);
      lowerBeam.position.set(0, 0.12, 0);
      antlerRoot.add(lowerBeam);

      // Brow tine curving cleanly forward from lower beam base
      const browTine = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.013, 0.15, 5), antlerMat);
      browTine.position.set(0, 0.08, 0.06);
      browTine.rotation.set(0.95, 0, side * -0.08);
      antlerRoot.add(browTine);

      // Upper beam sweeping back & gently inward + inner fork tine
      const upperNode = new THREE.Group();
      upperNode.position.set(0, 0.23, 0);
      upperNode.rotation.set(-0.18, 0, side * 0.16);
      const upperBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.015, 0.24, 6), antlerMat);
      upperBeam.position.set(0, 0.12, 0);
      const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.011, 0.14, 5), antlerMat);
      fork.position.set(side * -0.03, 0.11, 0.05);
      fork.rotation.set(0.65, 0, side * 0.35);
      upperNode.add(upperBeam, fork);
      antlerRoot.add(upperNode);

      headPivot.add(antlerRoot);
    }
    neckPivot.add(headPivot);
    bodyRig.add(neckPivot);

    // 4 smooth articulated two-segment legs with spherical knee/hock joints (zero seam gaps!)
    const legSpecs: [string, number, number, number][] = [
      ["legFL", 0.125, 0.78, 0.35],
      ["legFR", -0.125, 0.78, 0.35],
      ["legBL", 0.13, 0.80, -0.35],
      ["legBR", -0.13, 0.80, -0.35]
    ];
    for (const [name, lx, ly, lz] of legSpecs) {
      const upperPivot = new THREE.Group();
      upperPivot.name = name;
      upperPivot.position.set(lx, ly, lz);
      const isBack = name.startsWith("legB");
      const upper = new THREE.Mesh(
        new THREE.CapsuleGeometry(isBack ? 0.058 : 0.048, 0.29, 6, 10),
        plainFur
      );
      upper.position.set(0, -0.18, isBack ? -0.018 : 0);
      upper.rotation.x = isBack ? -0.14 : 0.06;
      upperPivot.add(upper);

      const lowerPivot = new THREE.Group();
      lowerPivot.name = `${name}Lower`;
      lowerPivot.position.set(0, -0.35, isBack ? -0.042 : 0.018);
      const kneeJoint = new THREE.Mesh(new THREE.SphereGeometry(isBack ? 0.036 : 0.032, 8, 6), plainFur);
      const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.38, 8), plainFur);
      lower.position.set(0, -0.19, 0);
      const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.038, 0.075, 8), darkMat);
      hoof.position.set(0, -0.39, 0.012);
      lowerPivot.add(kneeJoint, lower, hoof);
      upperPivot.add(lowerPivot);
      bodyRig.add(upperPivot);
    }
  } else {
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 10, 8),
      new THREE.MeshStandardMaterial({ color: "#1c5a75", roughness: 0.45, metalness: 0.2 })
    );
    body.position.y = 0.48;
    const tail = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.08, 0.95),
      new THREE.MeshStandardMaterial({ color: "#2d7552", roughness: 0.55 })
    );
    tail.position.set(0, 0.38, -0.48);
    tail.rotation.x = 0.18;
    const neck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.055, 0.35, 6),
      new THREE.MeshStandardMaterial({ color: "#154a6b" })
    );
    neck.position.set(0, 0.72, 0.16);
    g.add(body, tail, neck);
  }
  return g;
}

let beaconGlow: THREE.Texture | null = null;

function policeShell(): { body: THREE.BufferGeometry; lights: THREE.BufferGeometry; wheel: THREE.BufferGeometry } {
  const shell = buildShell({ lower: rgb("#16294a"), upper: rgb("#e8ebee") }, true);
  // Bonnet, door stripe and lightbar base.
  const lid = bonnetGeometry(1.14, 0.64, 0.56);
  shell.body.add(lid, trs(0, 0.96, 0.75), rgb("#e8ebee"), FINISH.paint);
  lid.dispose();
  for (const s of [-1, 1]) {
    shell.body.box(s * 0.83, 0.86, -0.1, 0.012, 0.09, 1.5, rgb("#e8ebee"), FINISH.paint);
    shell.body.box(s * 0.832, 0.75, -0.1, 0.012, 0.05, 1.5, rgb("#c4231c"), FINISH.paint);
  }
  shell.body.soft(0, 2.11, 0.1, 1.2, 0.07, 0.28, rgb("#1b1d20"), FINISH.steel, 0.025);
  const wheel = new VehicleBatch();
  addWheel(wheel, 0, 0, 0, 0.38, 0.27, rgb("#9aa0a7"), 0, false);
  return { body: shell.body.geometry(), lights: shell.lights.geometry(), wheel: wheel.geometry() };
}

let policeCache: ReturnType<typeof policeShell> | null = null;

function policeSign(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#e8ebee";
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = "#16294a";
  ctx.font = `900 30px "Segoe UI",sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("पुलिस  POLICE", 128, 34, 244);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildPursuitUnitMesh(u: PursuitUnitState): THREE.Group {
  const g = new THREE.Group();
  g.name = `pursuit:${u.id}`;

  // On-foot wildlife/medical rescue responder (Phase 16: NEVER a vehicle!)
  if (u.kind === "rescue") {
    const vestColor = u.service === "ranger" ? "#2e7d52" : "#d97724";
    const skinMat = new THREE.MeshStandardMaterial({ color: "#b07b54", roughness: 0.75 });
    const vestMat = new THREE.MeshStandardMaterial({ color: vestColor, roughness: 0.65 });
    const pantMat = new THREE.MeshStandardMaterial({ color: "#2b3036", roughness: 0.85 });
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.78, 0.2), pantMat);
    legs.position.y = 0.39;
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.24), vestMat);
    torso.position.y = 1.05;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), skinMat);
    head.position.y = 1.48;
    const kit = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.2, 0.14), new THREE.MeshStandardMaterial({ color: "#f0eee9", roughness: 0.5 }));
    kit.position.set(0.26, 0.92, 0.12);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), new THREE.MeshBasicMaterial({ color: u.service === "ranger" ? "#45e695" : "#ffb340" }));
    beacon.position.set(0, 1.72, 0);
    beacon.name = "siren";
    g.add(legs, torso, head, kit, beacon);
    return g;
  }

  policeCache ??= policeShell();
  const material = createVehicleMaterial();
  const body = new THREE.Mesh(policeCache.body, material);
  body.castShadow = true;
  body.receiveShadow = true;
  const lights = new THREE.Mesh(policeCache.lights, new THREE.MeshBasicMaterial({ vertexColors: true }));
  lights.layers.enable(REFLECT_LAYER);
  g.add(body, lights, contactShadow(1.9, 4.1), plates("NB 01 G 100", false));
  g.add(headlightPool(2.3, 11, 4.6), headlightBeams([-0.45, 0.45], 0.86, 2.02));

  const sign = new THREE.MeshBasicMaterial({ map: policeSign(), color: new THREE.Color(0.7, 0.7, 0.7) });
  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.22), sign);
    panel.position.set(side * 0.832, 1.02, -0.1);
    panel.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    g.add(panel);
  }

  beaconGlow ??= radialTexture([[0, "rgba(255,255,255,0.9)"], [0.4, "rgba(255,255,255,0.3)"], [1, "rgba(255,255,255,0)"]], 128);
  const lens = new THREE.BoxGeometry(0.5, 0.14, 0.24);
  const floor = new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2);
  for (const [name, x, color] of [["beaconL", 0.31, "#ff2b2b"], ["beaconR", -0.31, "#2b7fff"]] as const) {
    const beacon = new THREE.Mesh(lens, new THREE.MeshBasicMaterial({ color }));
    beacon.position.set(x, 2.21, 0.1);
    beacon.name = name;
    beacon.layers.enable(REFLECT_LAYER);
    const pool = new THREE.Mesh(floor, new THREE.MeshBasicMaterial({ map: beaconGlow, color: new THREE.Color(color), transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    pool.position.set(x * 6, 0.09, 0);
    pool.name = `${name}Pool`;
    g.add(beacon, pool);
  }

  for (const [x, z] of [[0.87, 1.25], [-0.87, 1.25], [0.87, -1.2], [-0.87, -1.2]]) {
    const wheel = new THREE.Mesh(policeCache.wheel, material);
    wheel.position.set(x, 0.38, z);
    wheel.name = "policeWheel";
    wheel.castShadow = true;
    g.add(wheel);
  }
  return g;
}
