import * as THREE from "three";
import type { PropState } from "../../contracts";
import { rgb, trs } from "./kit";
import { FINISH, VehicleBatch, bodyMaterial } from "./vehicleKit";

type Kind = PropState["kind"];

/** Unit-sized (1x1x1, centred) geometry per prop kind; instances scale it to the body's extents. */
function propGeometry(kind: Kind): THREE.BufferGeometry {
  const b = new VehicleBatch();
  if (kind === "cone") {
    const cone = new THREE.CylinderGeometry(0.07, 0.34, 0.92, 16);
    b.add(cone, trs(0, 0.02, 0), rgb("#ff5a12"), FINISH.vinyl);
    b.add(new THREE.CylinderGeometry(0.185, 0.235, 0.17, 16), trs(0, 0.07, 0), rgb("#eeeeea"), FINISH.paint);
    b.box(0, -0.455, 0, 0.95, 0.09, 0.95, rgb("#17181a"), FINISH.rubber);
    cone.dispose();
  } else if (kind === "crate") {
    b.box(0, 0, 0, 0.9, 0.9, 0.9, rgb("#7a5530"), FINISH.matte);
    for (const y of [-0.45, 0.45]) {
      for (const z of [-0.45, 0.45]) b.box(0, y, z, 1, 0.1, 0.1, rgb("#a47c48"), FINISH.matte);
      for (const x of [-0.45, 0.45]) b.box(x, y, 0, 0.1, 0.1, 1, rgb("#a47c48"), FINISH.matte);
    }
    for (const x of [-0.45, 0.45]) for (const z of [-0.45, 0.45]) b.box(x, 0, z, 0.1, 1, 0.1, rgb("#a47c48"), FINISH.matte);
    for (const z of [-0.465, 0.465]) b.box(0, 0, z, 1.15, 0.1, 0.04, rgb("#94703f"), FINISH.matte, 0, 0, 0.72);
  } else if (kind === "barrel") {
    b.add(new THREE.CylinderGeometry(0.47, 0.47, 1, 18), null, rgb("#1f5a8a"), FINISH.paint);
    for (const y of [-0.48, -0.17, 0.17, 0.48]) b.add(new THREE.CylinderGeometry(0.5, 0.5, 0.045, 18), trs(0, y, 0), rgb("#9aa2aa"), FINISH.steel);
  } else if (kind === "barricade") {
    for (let i = 0; i < 8; i++) {
      b.box(-0.4375 + i * 0.125, 0.28, 0, 0.125, 0.3, 0.14, rgb(i % 2 ? "#f2f1ea" : "#e8a20c"), FINISH.paint);
    }
    b.box(0, -0.06, 0, 0.98, 0.1, 0.09, rgb("#d9d6cc"), FINISH.paint);
    for (const x of [-0.42, 0.42]) {
      b.box(x, -0.02, 0, 0.05, 0.84, 0.1, rgb("#585e66"), FINISH.steel);
      b.box(x, -0.46, 0, 0.09, 0.08, 1, rgb("#40454c"), FINISH.steel);
    }
  } else if (kind === "fruit_cart") {
    b.box(0, -0.05, 0, 0.96, 0.12, 0.92, rgb("#8a5a30"), FINISH.matte);
    for (const z of [-0.46, 0.46]) b.box(0, 0.06, z, 0.96, 0.14, 0.05, rgb("#a8743c"), FINISH.matte);
    for (const x of [-0.46, 0.46]) b.box(x, 0.06, 0, 0.05, 0.14, 0.92, rgb("#a8743c"), FINISH.matte);
    const ball = new THREE.SphereGeometry(0.5, 9, 7);
    const fruit = ["#ef8d14", "#d93a2a", "#e8c021", "#5f9b33"];
    for (let i = 0; i < 30; i++) {
      const col = i % 6;
      const row = Math.floor(i / 6);
      b.add(ball, trs((col / 5 - 0.5) * 0.76, 0.1 + (i % 3) * 0.04, (row / 4 - 0.5) * 0.72, 0, 0, 0, 0.16, 0.17, 0.16), rgb(fruit[Math.floor(col / 1.6) % 4]), FINISH.vinyl);
    }
    for (const x of [-0.5, 0.5]) {
      b.add(new THREE.TorusGeometry(0.22, 0.035, 6, 18), trs(x, -0.27, 0, 0, Math.PI / 2, 0), rgb("#1b1c1f"), FINISH.rubber);
      b.box(x, -0.27, 0, 0.03, 0.42, 0.03, rgb("#8d939a"), FINISH.steel);
      b.box(x, -0.27, 0, 0.03, 0.03, 0.42, rgb("#8d939a"), FINISH.steel);
    }
    b.box(0.42, 0.28, 0.4, 0.04, 0.45, 0.04, rgb("#585e66"), FINISH.steel);
  } else {
    b.add(new THREE.CylinderGeometry(0.46, 0.38, 0.9, 16), trs(0, -0.04, 0), rgb("#2f6b45"), FINISH.paint);
    b.add(new THREE.CylinderGeometry(0.5, 0.5, 0.08, 16), trs(0, 0.45, 0), rgb("#1d4a2e"), FINISH.paint);
    b.box(0, 0.1, 0.43, 0.4, 0.22, 0.03, rgb("#e8e4d8"), FINISH.matte);
  }
  return b.geometry();
}

const KINDS: Kind[] = ["cone", "crate", "barrel", "barricade", "fruit_cart", "bin"];
const CAPACITY = 96;

/** Knockable street objects, one instanced draw per kind. */
export class PropRenderer {
  readonly group = new THREE.Group();
  private meshes = new Map<Kind, THREE.InstancedMesh>();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor() {
    for (const kind of KINDS) {
      const mesh = new THREE.InstancedMesh(propGeometry(kind), bodyMaterial(), CAPACITY);
      mesh.count = 0;
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      this.meshes.set(kind, mesh);
      this.group.add(mesh);
    }
  }

  update(props: readonly PropState[] | undefined): void {
    for (const mesh of this.meshes.values()) mesh.count = 0;
    for (const prop of props ?? []) {
      const mesh = this.meshes.get(prop.kind);
      if (!mesh || mesh.count >= CAPACITY) continue;
      this.q.set(prop.rotation.x, prop.rotation.y, prop.rotation.z, prop.rotation.w).normalize();
      this.p.set(prop.position.x, prop.position.y, prop.position.z);
      this.s.set(prop.size.x, prop.size.y, prop.size.z);
      mesh.setMatrixAt(mesh.count++, this.m.compose(this.p, this.q, this.s));
    }
    for (const mesh of this.meshes.values()) {
      mesh.visible = mesh.count > 0;
      if (mesh.visible) mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
