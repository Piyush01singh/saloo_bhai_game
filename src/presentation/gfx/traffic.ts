import * as THREE from "three";
import type { TrafficVehicleState } from "../../contracts";
import { REFLECT_LAYER } from "./common";
import { MeshBatch, rgb, trs } from "./kit";
import {
  addWheel, arc, contactShadow, FINISH, headlightBeams, headlightPool, lightMesh, sideProfile, VehicleBatch
} from "./vehicleKit";

interface TrafficGeometry {
  body: THREE.BufferGeometry;
  lights: THREE.BufferGeometry;
}

const cache = new Map<string, TrafficGeometry>();
const sphere = new THREE.SphereGeometry(0.5, 12, 9);
const capsule = new THREE.CapsuleGeometry(0.5, 1, 4, 10);

const head = rgb("#fff0c8", 7);
const tail = rgb("#ff2414", 3.2);

function rider(b: VehicleBatch, x: number, y: number, z: number, shirt: string, helmet: string | null) {
  b.add(capsule, trs(x, y + 0.32, z, 0.18, 0, 0, 0.36, 0.3, 0.28), rgb(shirt), FINISH.matte);
  b.add(sphere, trs(x, y + 0.82, z + 0.06, 0, 0, 0, 0.24, 0.27, 0.25), rgb("#9a6a48"), FINISH.matte);
  if (helmet) b.add(sphere, trs(x, y + 0.89, z + 0.05, 0, 0, 0, 0.3, 0.26, 0.31), rgb(helmet), FINISH.paint);
  else b.add(sphere, trs(x, y + 0.89, z + 0.04, 0, 0, 0, 0.26, 0.2, 0.26), rgb("#17110e"), FINISH.matte);
  for (const side of [-1, 1]) {
    b.tube([x + side * 0.17, y + 0.52, z + 0.03], [x + side * 0.22, y + 0.28, z + 0.42], 0.042, rgb(shirt), FINISH.matte);
    b.tube([x + side * 0.11, y, z], [x + side * 0.16, y - 0.04, z + 0.38], 0.062, rgb("#2b2f38"), FINISH.matte);
    b.tube([x + side * 0.16, y - 0.04, z + 0.38], [x + side * 0.16, y - 0.42, z + 0.42], 0.052, rgb("#2b2f38"), FINISH.matte);
  }
}

/** Black-and-yellow three-wheeler. */
function rickshaw(b: VehicleBatch, l: MeshBatch, w: number, _h: number, d: number) {
  const black = rgb("#121214");
  const yellow = rgb("#f2b708");
  const hz = d / 2;
  b.add(sideProfile([[-hz, 0.34], [-hz, 0.98], [-hz + 0.5, 1.02], [-hz + 0.55, 0.55], [hz - 0.75, 0.5], [hz - 0.55, 0.34]], w, 0.08), null, black, FINISH.paint);
  b.add(sideProfile([[hz - 0.6, 0.34], [hz - 0.68, 1.12], [hz - 0.34, 1.16], [hz - 0.04, 0.82], [hz, 0.46], [hz - 0.1, 0.34]], w * 0.66, 0.11), null, black, FINISH.paint);
  b.box(0, 0.62, hz - 0.62, w * 0.98, 0.1, 0.05, yellow, FINISH.paint);
  for (const side of [-1, 1]) b.box(side * w * 0.5, 0.78, -hz + 0.28, 0.03, 0.09, 0.5, yellow, FINISH.paint);
  // Canvas hood.
  b.add(sideProfile([[-hz, 0.96], [-hz - 0.02, 1.55], [-hz + 0.28, 1.74], [hz - 0.62, 1.74], [hz - 0.5, 1.62], [hz - 0.62, 1.6], [-hz + 0.34, 1.62], [-hz + 0.14, 1.48], [-hz + 0.12, 0.96]], w * 1.02, 0.07), null, yellow, FINISH.vinyl);
  b.box(0, 1.33, -hz + 0.08, w * 0.72, 0.28, 0.03, rgb("#10151d"), FINISH.glass);
  // Windscreen posts and glass.
  for (const side of [-1, 1]) b.tube([side * w * 0.33, 1.1, hz - 0.56], [side * w * 0.36, 1.68, hz - 0.66], 0.028, black, FINISH.paint);
  b.box(0, 1.6, hz - 0.64, w * 0.72, 0.1, 0.05, black, FINISH.paint);
  b.box(0, 0.68, -hz + 0.62, w * 0.86, 0.16, 0.42, rgb("#5a1c18"), FINISH.vinyl);
  rider(b, 0, 0.72, hz - 0.98, "#c9c1a6", null);
  rider(b, -0.22, 0.78, -hz + 0.62, "#2f5f86", null);
  addWheel(b, 0, 0.25, hz - 0.22, 0.25, 0.13, rgb("#9aa0a6"), 0, false);
  for (const side of [-1, 1]) {
    addWheel(b, side * w * 0.46, 0.25, -hz + 0.34, 0.25, 0.14, rgb("#9aa0a6"), 0, false);
    b.soft(side * w * 0.46, 0.47, -hz + 0.34, 0.2, 0.14, 0.58, black, FINISH.paint, 0.07);
  }
  l.add(sphere, trs(0, 0.86, hz - 0.035, 0, 0, 0, 0.17, 0.17, 0.08), head);
  for (const side of [-1, 1]) l.box(side * w * 0.36, 0.72, -hz - 0.02, 0.11, 0.16, 0.04, tail);
  l.box(0, 0.56, -hz - 0.02, 0.36, 0.11, 0.02, rgb("#f3f1e6", 0.7));
}

/** Saloon car. The taxi wears the classic black body and yellow roof. */
function car(b: VehicleBatch, l: MeshBatch, w: number, d: number, bodyHex: string, roofHex: string, taxi: boolean) {
  const body = rgb(bodyHex);
  const roof = rgb(roofHex);
  const hz = d / 2;
  const lower: [number, number][] = [
    [-hz, 0.46], [-hz + 0.02, 0.9], [-hz + 0.16, 0.99], [-hz * 0.45, 1.01], [hz * 0.4, 0.97], [hz - 0.12, 0.82], [hz, 0.66], [hz - 0.02, 0.4],
    [hz * 0.62 + 0.42, 0.36], ...arc(hz * 0.62, 0.33, 0.39, 0, Math.PI, 8), [hz * 0.62 - 0.42, 0.36],
    [-hz * 0.62 + 0.42, 0.36], ...arc(-hz * 0.62, 0.33, 0.39, 0, Math.PI, 8), [-hz * 0.62 - 0.42, 0.36]
  ];
  b.add(sideProfile(lower, w, 0.1), null, body, FINISH.paint);
  // Greenhouse glass with a painted roof and pillars.
  b.add(sideProfile([[-hz * 0.62, 0.97], [-hz * 0.38, 1.42], [hz * 0.12, 1.44], [hz * 0.44, 0.95]], w * 0.86, 0.05), null, rgb("#0e141d"), FINISH.glass);
  b.add(sideProfile([[-hz * 0.45, 1.38], [-hz * 0.34, 1.49], [hz * 0.08, 1.5], [hz * 0.2, 1.39]], w * 0.9, 0.05), null, roof, FINISH.paint);
  for (const side of [-1, 1]) {
    const x = side * w * 0.43;
    b.tube([x, 0.97, -hz * 0.12], [x, 1.42, -hz * 0.12], 0.035, body, FINISH.paint);
    b.tube([x, 0.97, hz * 0.43], [x, 1.42, hz * 0.13], 0.03, body, FINISH.paint);
    b.tube([x, 0.97, -hz * 0.61], [x, 1.42, -hz * 0.38], 0.05, body, FINISH.paint);
    b.box(side * (w / 2 + 0.07), 1.04, hz * 0.36, 0.16, 0.1, 0.09, body, FINISH.paint);
    b.box(side * (w / 2 + 0.004), 0.76, 0, 0.012, 0.035, d * 0.7, rgb("#c9ced4"), FINISH.chrome);
    for (const z of [hz * 0.62, -hz * 0.62]) addWheel(b, side * (w / 2 - 0.11), 0.33, z, 0.33, 0.2, rgb("#b9bfc6"), 0, false);
  }
  for (const s of [-1, 1]) {
    b.soft(0, 0.45, s * (hz + 0.01), w * 0.98, 0.15, 0.12, rgb("#9ba1a8"), FINISH.chrome, 0.05);
    l.box(s * w * 0.33, 0.69, hz - 0.005, 0.24, 0.12, 0.05, head);
    l.box(s * w * 0.36, 0.78, -hz - 0.004, 0.2, 0.13, 0.04, tail);
  }
  b.box(0, 0.66, hz + 0.005, w * 0.34, 0.14, 0.03, rgb("#0d0f12"), FINISH.matte);
  l.box(0, 0.6, -hz - 0.03, 0.42, 0.11, 0.02, rgb(taxi ? "#ffd42a" : "#eceade", 0.75));
  if (taxi) {
    b.soft(0, 1.56, -hz * 0.1, 0.46, 0.12, 0.2, rgb("#141414"), FINISH.matte, 0.04);
    l.box(0, 1.56, -hz * 0.1, 0.4, 0.08, 0.22, rgb("#ffd34a", 2.4));
    // Roof carrier.
    for (const z of [-hz * 0.3, hz * 0.02]) b.box(0, 1.53, z, w * 0.74, 0.03, 0.04, rgb("#8c9298"), FINISH.chrome);
  }
}

function scooter(b: VehicleBatch, l: MeshBatch, color: string, d: number) {
  const body = rgb(color);
  const hz = d / 2;
  addWheel(b, 0, 0.23, hz - 0.22, 0.23, 0.11, rgb("#aeb4ba"), 0, false);
  addWheel(b, 0, 0.23, -hz + 0.24, 0.23, 0.12, rgb("#aeb4ba"), 0, false);
  b.add(sideProfile([[-hz, 0.34], [-hz + 0.06, 0.72], [-0.02, 0.72], [0.04, 0.36], [hz - 0.55, 0.3], [hz - 0.34, 0.3], [-0.1, 0.26], [-hz + 0.2, 0.3]], 0.34, 0.08), null, body, FINISH.paint);
  b.add(sideProfile([[hz - 0.5, 0.3], [hz - 0.3, 0.98], [hz - 0.18, 1.0], [hz - 0.22, 0.5], [hz - 0.4, 0.3]], 0.36, 0.08), null, body, FINISH.paint);
  b.soft(0, 0.77, -hz + 0.4, 0.28, 0.1, 0.62, rgb("#161412"), FINISH.vinyl, 0.05);
  b.tube([-0.32, 1.06, hz - 0.28], [0.32, 1.06, hz - 0.28], 0.022, rgb("#2a2d31"), FINISH.steel);
  b.soft(0, 0.5, hz - 0.22, 0.16, 0.08, 0.44, body, FINISH.paint, 0.04);
  rider(b, 0, 0.82, -0.18, "#8a3b34", "#20242c");
  l.add(sphere, trs(0, 0.96, hz - 0.14, 0, 0, 0, 0.17, 0.14, 0.09), head);
  l.box(0, 0.6, -hz - 0.02, 0.13, 0.09, 0.04, tail);
}

function bicycle(b: VehicleBatch, l: MeshBatch, color: string, d: number) {
  const frame = rgb(color);
  const hz = d / 2;
  const front = hz - 0.34;
  const back = -hz + 0.34;
  for (const z of [front, back]) {
    const rim = new THREE.TorusGeometry(0.31, 0.022, 6, 24);
    b.add(rim, trs(0, 0.33, z, 0, Math.PI / 2, 0), rgb("#17181a"), FINISH.rubber);
    rim.dispose();
    for (let i = 0; i < 4; i++) b.box(0, 0.33, z, 0.008, 0.6, 0.008, rgb("#b9bfc6"), FINISH.chrome, (i * Math.PI) / 4);
  }
  b.tube([0, 0.33, back], [0, 0.34, -0.05], 0.018, frame, FINISH.paint);
  b.tube([0, 0.34, -0.05], [0, 0.82, -0.2], 0.022, frame, FINISH.paint);
  b.tube([0, 0.82, -0.2], [0, 0.33, back], 0.018, frame, FINISH.paint);
  b.tube([0, 0.34, -0.05], [0, 0.82, front - 0.12], 0.022, frame, FINISH.paint);
  b.tube([0, 0.82, -0.2], [0, 0.84, front - 0.14], 0.02, frame, FINISH.paint);
  b.tube([0, 0.98, front - 0.18], [0, 0.33, front], 0.022, frame, FINISH.paint);
  b.tube([-0.24, 0.98, front - 0.18], [0.24, 0.98, front - 0.18], 0.016, rgb("#2a2d31"), FINISH.steel);
  b.soft(0, 0.86, -0.21, 0.14, 0.06, 0.24, rgb("#1b1410"), FINISH.vinyl, 0.025);
  rider(b, 0, 0.9, -0.2, "#d8d2c2", null);
  l.box(0, 0.62, back - 0.3, 0.07, 0.05, 0.02, tail);
}

function handcart(b: VehicleBatch, l: MeshBatch, w: number, d: number, color: string) {
  const wood = rgb(color);
  b.box(0, 0.62, 0, w, 0.09, d, wood, FINISH.matte);
  for (const side of [-1, 1]) {
    b.box(side * w * 0.49, 0.74, 0, 0.05, 0.18, d, wood, FINISH.matte);
    b.tube([side * w * 0.36, 0.6, -d / 2], [side * w * 0.36, 0.86, -d / 2 - 0.55], 0.025, rgb("#6b4a2a"), FINISH.matte);
    addWheel(b, side * (w / 2 + 0.03), 0.34, 0.12, 0.34, 0.07, rgb("#8a5a2e"), 0, false);
  }
  const fruit = ["#ef8d14", "#d93a2a", "#e8c021", "#5f9b33"];
  for (let i = 0; i < 34; i++) {
    const col = i % 6;
    const row = Math.floor(i / 6);
    b.add(sphere, trs((col / 5 - 0.5) * (w - 0.2), 0.74 + (i % 3) * 0.04, (row / 5 - 0.5) * (d - 0.2), 0, 0, 0, 0.19, 0.18, 0.19), rgb(fruit[Math.floor(col / 1.6) % 4]), FINISH.vinyl);
  }
  b.tube([w * 0.4, 0.66, d * 0.35], [w * 0.4, 1.5, d * 0.35], 0.018, rgb("#4b4f55"), FINISH.steel);
  l.add(sphere, trs(w * 0.4, 1.52, d * 0.35, 0, 0, 0, 0.11, 0.13, 0.11), rgb("#ffd48a", 7));
}

function bus(b: VehicleBatch, l: MeshBatch, w: number, h: number, d: number, color: string, accent: string) {
  const body = rgb(color);
  const trim = rgb(accent);
  const hz = d / 2;
  b.soft(0, 1.05, 0, w, 1.2, d, body, FINISH.paint, 0.22);
  b.soft(0, h - 0.12, 0, w, 0.26, d, trim, FINISH.paint, 0.12);
  b.box(0, 1.6, 0, w + 0.015, 0.1, d - 0.2, trim, FINISH.paint);
  // Lit saloon seen through the windows, with passengers in silhouette.
  l.box(0, (1.65 + h - 0.25) / 2, 0, w - 0.14, h - 1.9, d - 0.24, rgb("#e9d9ae", 0.34));
  for (let i = 0; i <= 8; i++) {
    const z = -hz + 0.12 + (i * (d - 0.24)) / 8;
    for (const side of [-1, 1]) b.box(side * (w / 2 - 0.04), (1.65 + h - 0.2) / 2, z, 0.09, h - 1.82, 0.1, body, FINISH.paint);
  }
  for (let i = 0; i < 7; i++) {
    for (const side of [-1, 1]) {
      if ((i * 7 + side + 3) % 3 === 0) continue;
      const z = -hz + 0.55 + i * ((d - 1.1) / 6);
      b.add(sphere, trs(side * (w / 2 - 0.07), 1.98, z, 0, 0, 0, 0.1, 0.26, 0.24), rgb("#17100e"), FINISH.matte);
      b.add(sphere, trs(side * (w / 2 - 0.07), 1.76, z, 0, 0, 0, 0.11, 0.24, 0.42), rgb("#232c3a"), FINISH.matte);
    }
  }
  b.box(0, 1.9, hz - 0.02, w * 0.9, 0.62, 0.05, rgb("#101826"), FINISH.glass);
  l.box(0, h - 0.32, hz + 0.012, w * 0.5, 0.2, 0.02, rgb("#ffb21e", 2));
  for (const side of [-1, 1]) {
    for (const z of [hz - 1.1, -hz + 1.3]) addWheel(b, side * (w / 2 - 0.16), 0.48, z, 0.48, 0.28, rgb("#8d939a"), 0, false);
    l.box(side * w * 0.34, 0.72, hz + 0.005, 0.24, 0.16, 0.04, head);
    l.box(side * w * 0.4, 0.86, -hz - 0.005, 0.14, 0.34, 0.04, tail);
    b.box(side * (w / 2 + 0.16), 2.05, hz - 0.15, 0.08, 0.34, 0.16, rgb("#141518"), FINISH.matte);
    b.soft(0, 0.52, side * hz, w * 0.99, 0.2, 0.16, rgb("#33363b"), FINISH.steel, 0.07);
  }
}

function milkVan(b: VehicleBatch, l: MeshBatch, w: number, h: number, d: number, color: string, accent: string) {
  const body = rgb(color);
  const hz = d / 2;
  b.add(sideProfile([[hz - 1.25, 0.45], [hz - 1.25, h - 0.15], [hz - 0.45, h - 0.15], [hz - 0.04, h * 0.6], [hz, 0.5]], w, 0.12), null, body, FINISH.paint);
  b.add(sideProfile([[hz - 1.05, h * 0.62], [hz - 1.05, h - 0.3], [hz - 0.5, h - 0.3], [hz - 0.14, h * 0.62]], w + 0.02, 0.01), null, rgb("#0f1620"), FINISH.glass);
  b.box(0, 0.55, -0.62, w * 0.9, 0.12, d - 1.3, rgb("#2a2d31"), FINISH.steel);
  const tank = new THREE.CylinderGeometry(0.5, 0.5, 1, 22);
  b.add(tank, trs(0, 1.18, -0.66, Math.PI / 2, 0, 0, w * 0.98, d - 1.42, 1.16), rgb("#e9ecee"), FINISH.chrome);
  for (const z of [-0.66 - (d - 1.42) * 0.32, -0.66 + (d - 1.42) * 0.32]) b.add(tank, trs(0, 1.18, z, Math.PI / 2, 0, 0, w + 0.01, 0.07, 1.19), rgb(accent), FINISH.paint);
  tank.dispose();
  b.box(0, 1.79, -0.66, 0.4, 0.1, 0.5, rgb("#8d939a"), FINISH.steel);
  for (const side of [-1, 1]) {
    for (const z of [hz - 0.62, -hz + 0.6]) addWheel(b, side * (w / 2 - 0.13), 0.36, z, 0.36, 0.22, rgb("#8d939a"), 0, false);
    l.box(side * w * 0.33, 0.74, hz - 0.002, 0.2, 0.14, 0.04, head);
    l.box(side * w * 0.38, 0.62, -hz - 0.01, 0.16, 0.14, 0.04, tail);
  }
}

/** Painted goods lorry with a tarp load. */
function truck(b: VehicleBatch, l: MeshBatch, w: number, h: number, d: number, color: string, accent: string) {
  const cab = rgb(color);
  const trim = rgb(accent);
  const hz = d / 2;
  b.soft(0, 0.62, 0, w * 0.55, 0.22, d - 0.3, rgb("#1c1d20"), FINISH.steel, 0.04);
  b.add(sideProfile([[hz - 1.55, 0.7], [hz - 1.55, h - 0.06], [hz - 0.25, h - 0.06], [hz - 0.03, h * 0.62], [hz, 0.72]], w, 0.13), null, cab, FINISH.paint);
  b.box(0, h * 0.76, hz - 0.08, w * 0.88, h * 0.22, 0.06, rgb("#0f1620"), FINISH.glass, -0.14);
  for (const side of [-1, 1]) b.box(side * w / 2, h * 0.74, hz - 0.85, 0.03, h * 0.24, 0.8, rgb("#0f1620"), FINISH.glass);
  b.soft(0, h + 0.04, hz - 0.5, w * 0.96, 0.22, 0.5, trim, FINISH.paint, 0.08);
  b.box(0, 0.98, hz + 0.005, w * 0.62, 0.3, 0.03, trim, FINISH.paint);
  const boxZ = -0.82;
  const boxL = d - 1.75;
  b.soft(0, 1.3, boxZ, w + 0.04, 0.95, boxL, rgb("#8a3a22"), FINISH.matte, 0.05);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const z = boxZ - boxL / 2 + 0.25 + i * ((boxL - 0.5) / 8);
      b.box(side * (w / 2 + 0.035), 1.3, z, 0.012, 0.72, 0.09, i % 2 ? trim : rgb("#e8c340"), FINISH.paint);
    }
    b.box(side * (w / 2 + 0.035), 1.76, boxZ, 0.03, 0.07, boxL, rgb("#e8c340"), FINISH.paint);
  }
  b.soft(0, 2.14, boxZ, w * 0.96, 0.85, boxL * 0.97, rgb("#3f5a48"), FINISH.vinyl, 0.32);
  for (let i = 0; i < 4; i++) b.box(0, 2.15, boxZ - boxL * 0.36 + i * boxL * 0.24, w * 0.99, 0.9, 0.03, rgb("#b8a47a"), FINISH.matte);
  for (const side of [-1, 1]) {
    for (const z of [hz - 0.75, -hz + 0.9, -hz + 1.95]) addWheel(b, side * (w / 2 - 0.17), 0.5, z, 0.5, 0.3, rgb("#7d838a"), 0, false);
    l.box(side * w * 0.34, 0.95, hz + 0.02, 0.22, 0.18, 0.04, head);
    l.box(side * w * 0.4, 0.86, -hz - 0.01, 0.2, 0.14, 0.04, tail);
    l.box(side * w * 0.36, h + 0.04, hz - 0.24, 0.1, 0.08, 0.04, rgb("#ff8a14", 3));
  }
  l.box(0, 1.3, -hz + 0.04, w * 0.5, 0.2, 0.02, rgb("#e8c340", 0.5));
}

function geometryFor(tv: TrafficVehicleState): TrafficGeometry {
  const key = `${tv.kind}|${tv.color}|${tv.accentColor}|${tv.length}|${tv.width}|${tv.height}`;
  let entry = cache.get(key);
  if (entry) return entry;
  const b = new VehicleBatch();
  const l = new MeshBatch();
  const { width: w, height: h, length: d } = tv;
  if (tv.kind === "rickshaw") rickshaw(b, l, w, h, d);
  else if (tv.kind === "taxi") car(b, l, w, d, "#111113", "#f4bb0a", true);
  else if (tv.kind === "sedan") car(b, l, w, d, tv.color, tv.color, false);
  else if (tv.kind === "scooter") scooter(b, l, tv.color, d);
  else if (tv.kind === "bicycle") bicycle(b, l, tv.color, d);
  else if (tv.kind === "handcart") handcart(b, l, w, d, tv.color);
  else if (tv.kind === "bus") bus(b, l, w, h, d, tv.color, tv.accentColor);
  else if (tv.kind === "milk_van") milkVan(b, l, w, h, d, tv.color, tv.accentColor);
  else truck(b, l, w, h, d, tv.color, tv.accentColor);
  entry = { body: b.geometry(), lights: l.geometry() };
  cache.set(key, entry);
  return entry;
}

const indicatorGeo = new THREE.BoxGeometry(0.1, 0.09, 0.06);
let indicatorMat: THREE.MeshBasicMaterial | null = null;

export function buildTrafficMesh(tv: TrafficVehicleState): THREE.Group {
  const group = new THREE.Group();
  group.name = `traffic:${tv.id}`;
  const geo = geometryFor(tv);
  const body = new VehicleBatch().mesh();
  body.geometry = geo.body;
  body.castShadow = true;
  const lights = lightMesh(new MeshBatch());
  lights.geometry = geo.lights;
  group.add(body, lights, contactShadow(tv.width, tv.length));

  const motor = tv.kind !== "bicycle" && tv.kind !== "handcart";
  if (motor) {
    group.add(headlightPool(tv.length / 2 + 0.3, tv.kind === "scooter" ? 6 : 9, tv.kind === "scooter" ? 2.6 : 4));
    if (tv.kind !== "scooter") group.add(headlightBeams([-tv.width * 0.3, tv.width * 0.3], 0.72, tv.length / 2));
  }

  indicatorMat ??= new THREE.MeshBasicMaterial({ color: new THREE.Color("#ff9d00").multiplyScalar(5) });
  for (const [name, side] of [["indL", 1], ["indR", -1]] as const) {
    const ind = new THREE.Group();
    ind.name = name;
    ind.visible = false;
    for (const z of [tv.length / 2 + 0.01, -tv.length / 2 - 0.01]) {
      const m = new THREE.Mesh(indicatorGeo, indicatorMat);
      m.position.set(side * tv.width * 0.45, 0.72, z);
      m.layers.enable(REFLECT_LAYER);
      ind.add(m);
    }
    group.add(ind);
  }
  return group;
}
