import * as THREE from "three";
import type { JeepState, PursuitUnitState, TrafficVehicleState, WildlifeState } from "../contracts";
import { createPlateTexture } from "./textures";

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
}

export function buildJeepVisual(): JeepVisual {
  const root = new THREE.Group();
  root.name = "jeep:NB_04_2711";

  const chassis = new THREE.Group();
  root.add(chassis);

  const redPaint = new THREE.MeshStandardMaterial({
    color: "#9f241f",
    roughness: 0.36,
    metalness: 0.38
  });
  const darkMetal = new THREE.MeshStandardMaterial({
    color: "#22252a",
    roughness: 0.65,
    metalness: 0.6
  });
  const seatVinyl = new THREE.MeshStandardMaterial({
    color: "#4a3225",
    roughness: 0.78
  });

  // Lower body tub
  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.56, 3.85), redPaint);
  lowerBody.position.set(0, 0.66, 0);
  lowerBody.castShadow = true;
  lowerBody.receiveShadow = true;
  chassis.add(lowerBody);

  // Side sills & fenders
  const floorPan = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.14, 3.7), darkMetal);
  floorPan.position.set(0, 0.38, 0);
  chassis.add(floorPan);

  // Hinged Bonnet (opens in Ch 4 for earth strap repair!)
  const bonnet = new THREE.Group();
  bonnet.position.set(0, 0.96, 0.75);
  const bonnetLid = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.14, 1.18), redPaint);
  bonnetLid.position.set(0, 0.04, 0.59);
  bonnetLid.castShadow = true;
  bonnet.add(bonnetLid);
  chassis.add(bonnet);

  // Engine bay details (visible when bonnet open)
  const engineBlock = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.34, 0.72), darkMetal);
  engineBlock.position.set(0, 0.76, 1.32);
  chassis.add(engineBlock);
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.025, 6, 16), new THREE.MeshStandardMaterial({ color: "#151619", roughness: 0.9 }));
  belt.position.set(0, 0.8, 1.68);
  chassis.add(belt);
  const earthStrap = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.035, 0.07),
    new THREE.MeshStandardMaterial({ color: "#c99f54", roughness: 0.45, metalness: 0.8 })
  );
  earthStrap.position.set(-0.34, 0.92, 1.44);
  chassis.add(earthStrap);

  // Front grille
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.48, 0.08), redPaint);
  grille.position.set(0, 0.76, 1.92);
  chassis.add(grille);

  for (let i = -3; i <= 3; i++) {
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, 0.09), darkMetal);
    slot.position.set(i * 0.16, 0.76, 1.925);
    chassis.add(slot);
  }

  // Windshield frame (open-top classic jeep)
  const wsFrame = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.08, 0.08), darkMetal);
  wsFrame.position.set(0, 1.68, 0.56);
  const wsLeft = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.74, 0.08), darkMetal);
  wsLeft.position.set(0.79, 1.32, 0.58);
  const wsRight = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.74, 0.08), darkMetal);
  wsRight.position.set(-0.79, 1.32, 0.58);
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 0.64),
    new THREE.MeshPhysicalMaterial({
      color: "#b7d3dc",
      transparent: true,
      opacity: 0.28,
      roughness: 0.08,
      metalness: 0.1
    })
  );
  glass.position.set(0, 1.32, 0.58);
  chassis.add(wsFrame, wsLeft, wsRight, glass);

  // Rear roll bar (open top!)
  const rollTop = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.07, 0.07), darkMetal);
  rollTop.position.set(0, 1.66, -1.55);
  const rollL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.74, 0.07), darkMetal);
  rollL.position.set(0.78, 1.3, -1.55);
  const rollR = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.74, 0.07), darkMetal);
  rollR.position.set(-0.78, 1.3, -1.55);
  chassis.add(rollTop, rollL, rollR);

  // Seats (Indian RHD: driver on -X right, front passenger +X left)
  const makeSeat = (x: number, z: number) => {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 0.54), seatVinyl);
    base.position.set(x, 0.62, z);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.52, 0.14), seatVinyl);
    back.position.set(x, 0.9, z - 0.22);
    chassis.add(base, back);
  };
  makeSeat(-0.46, 0.06);
  makeSeat(0.46, 0.06);
  const rearBench = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.18, 0.52), seatVinyl);
  rearBench.position.set(0, 0.68, -0.98);
  const rearBack = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.48, 0.14), seatVinyl);
  rearBack.position.set(0, 0.96, -1.2);
  chassis.add(rearBench, rearBack);

  // Dashboard & Concealed Letter Compartment Seam (drops open in Ch 2!)
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.34, 0.36), redPaint);
  dash.position.set(0, 0.96, 0.56);
  chassis.add(dash);

  const dashPanel = new THREE.Mesh(
    new THREE.BoxGeometry(0.52, 0.14, 0.04),
    new THREE.MeshStandardMaterial({ color: "#8d201c", roughness: 0.42, metalness: 0.35 })
  );
  dashPanel.position.set(0.36, 1.0, 0.37);
  chassis.add(dashPanel);

  // Steering wheel (right side -X)
  const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.024, 8, 20), darkMetal);
  steeringWheel.position.set(-0.46, 1.12, 0.34);
  steeringWheel.rotation.x = 0.55;
  chassis.add(steeringWheel);

  // Rearview mirror with center stem notch
  const mirror = new THREE.Group();
  mirror.position.set(0, 1.56, 0.52);
  const mirrorStem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.12), darkMetal);
  mirrorStem.position.y = 0.06;
  const mirrorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.03), darkMetal);
  const mirrorGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.21, 0.068),
    new THREE.MeshStandardMaterial({ color: "#d4e3ea", metalness: 0.92, roughness: 0.06 })
  );
  mirrorGlass.position.z = -0.016;
  mirrorGlass.rotation.y = Math.PI;
  mirror.add(mirrorStem, mirrorFrame, mirrorGlass);
  chassis.add(mirror);

  // Dry reel transit case behind Meera's seat (holds Six in Ch 1, B2 in Ch 4)
  const dryCase = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.18, 0.46),
    new THREE.MeshStandardMaterial({ color: "#2d3b42", roughness: 0.65, metalness: 0.4 })
  );
  dryCase.position.set(0.42, 0.85, -0.52);
  dryCase.visible = false;
  chassis.add(dryCase);

  const b2Case = new THREE.Mesh(
    new THREE.BoxGeometry(0.44, 0.14, 0.44),
    new THREE.MeshStandardMaterial({ color: "#6e5536", roughness: 0.72 })
  );
  b2Case.position.set(-0.38, 0.85, -0.54);
  b2Case.visible = false;
  chassis.add(b2Case);

  // Number plate NB 04 2711 with signature chipped left corner (front & rear)
  const plateTex = createPlateTexture("NB 04 2711", true);
  const plateMat = new THREE.MeshBasicMaterial({ map: plateTex });
  const frontPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.18), plateMat);
  frontPlate.position.set(0, 0.46, 1.98);
  const rearPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.18), plateMat);
  rearPlate.position.set(0, 0.56, -1.94);
  rearPlate.rotation.y = Math.PI;
  chassis.add(frontPlate, rearPlate);

  // Headlights + real SpotLights
  const lampGeo = new THREE.CircleGeometry(0.11, 14);
  const lampMat = new THREE.MeshBasicMaterial({ color: "#fff1c7" });
  const hlL = new THREE.Mesh(lampGeo, lampMat);
  hlL.position.set(0.48, 0.78, 1.97);
  const hlR = new THREE.Mesh(lampGeo, lampMat);
  hlR.position.set(-0.48, 0.78, 1.97);
  chassis.add(hlL, hlR);

  const headlightLeft = new THREE.SpotLight("#ffebd0", 38, 42, Math.PI / 5.2, 0.65, 1.25);
  headlightLeft.position.set(0.48, 0.82, 1.95);
  headlightLeft.target.position.set(0.5, 0.1, 18);
  chassis.add(headlightLeft, headlightLeft.target);

  const headlightRight = new THREE.SpotLight("#ffebd0", 38, 42, Math.PI / 5.2, 0.65, 1.25);
  headlightRight.position.set(-0.48, 0.82, 1.95);
  headlightRight.target.position.set(-0.5, 0.1, 18);
  chassis.add(headlightRight, headlightRight.target);

  // Warm interior map lamp (turns on in Ch 2!)
  const mapLamp = new THREE.PointLight("#ffd08a", 0, 3.2);
  mapLamp.position.set(0, 1.48, 0.3);
  chassis.add(mapLamp);

  // Brake / tail lights
  const brakeLights: THREE.Mesh[] = [];
  for (const side of [-0.62, 0.62]) {
    const bl = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.11, 0.05),
      new THREE.MeshBasicMaterial({ color: "#6b1512" })
    );
    bl.position.set(side, 0.78, -1.94);
    chassis.add(bl);
    brakeLights.push(bl);
  }

  // Wheels (4 wheels, front 2 on steer pivots)
  const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.24, 18);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelMat = new THREE.MeshStandardMaterial({ color: "#1a1c1f", roughness: 0.92 });
  const rimGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.26, 10);
  rimGeo.rotateZ(Math.PI / 2);
  const rimMat = new THREE.MeshStandardMaterial({ color: "#c2c7cc", roughness: 0.4, metalness: 0.7 });

  const wheels: THREE.Mesh[] = [];
  const frontSteerPivots: THREE.Group[] = [];

  const wheelCoords: [number, number, boolean][] = [
    [0.86, 1.25, true],
    [-0.86, 1.25, true],
    [0.86, -1.2, false],
    [-0.86, -1.2, false]
  ];

  for (const [x, z, isFront] of wheelCoords) {
    const mesh = new THREE.Mesh(wheelGeo, wheelMat);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    mesh.add(rim);
    mesh.castShadow = true;

    if (isFront) {
      const pivot = new THREE.Group();
      pivot.position.set(x, 0.38, z);
      pivot.add(mesh);
      root.add(pivot);
      frontSteerPivots.push(pivot);
    } else {
      mesh.position.set(x, 0.38, z);
      root.add(mesh);
    }
    wheels.push(mesh);
  }

  return {
    root,
    chassis,
    wheels,
    frontSteerPivots,
    steeringWheel,
    mirror,
    dashPanel,
    bonnet,
    earthStrap,
    headlightLeft,
    headlightRight,
    mapLamp,
    dryCase,
    b2Case,
    brakeLights
  };
}

export function updateJeepVisual(vis: JeepVisual, jeep: JeepState): void {
  vis.root.position.set(jeep.position.x, 0, jeep.position.z);
  vis.root.rotation.y = jeep.yaw;

  vis.chassis.position.y = jeep.suspensionY;
  vis.chassis.rotation.x = jeep.pitch;
  vis.chassis.rotation.z = jeep.roll;

  for (const pivot of vis.frontSteerPivots) {
    pivot.rotation.y = jeep.steerAngle;
  }
  for (const wheel of vis.wheels) {
    wheel.rotation.x = jeep.wheelSpin;
  }
  vis.steeringWheel.rotation.z = -jeep.steerAngle * 2.2;
  vis.mirror.rotation.z = jeep.mirrorTilted ? 0.22 : 0;
  vis.dashPanel.rotation.x = jeep.dashOpen ? 1.15 : 0;
  vis.dashPanel.position.y = jeep.dashOpen ? 0.94 : 1.0;
  vis.bonnet.rotation.x = jeep.bonnetOpen ? -0.95 : 0;
  vis.earthStrap.material = new THREE.MeshStandardMaterial({
    color: jeep.earthStrapTight ? "#c99f54" : "#805c30",
    roughness: 0.45,
    metalness: 0.8
  });

  vis.headlightLeft.intensity = jeep.headlightsOn ? 38 : 0;
  vis.headlightRight.intensity = jeep.headlightsOn ? 38 : 0;
  vis.mapLamp.intensity = jeep.mapLampOn ? 3.2 : 0;
  vis.dryCase.visible = jeep.dryCaseHasSix;
  vis.b2Case.visible = jeep.dryCaseHasB2;

  const blColor = jeep.braking ? 0xff2b20 : jeep.reversing ? 0xffe4b8 : 0x6b1512;
  for (const bl of vis.brakeLights) {
    (bl.material as THREE.MeshBasicMaterial).color.setHex(blColor);
  }
}

export function buildTrafficMesh(tv: TrafficVehicleState): THREE.Group {
  const g = new THREE.Group();
  g.name = `traffic:${tv.id}`;

  const bodyMat = new THREE.MeshStandardMaterial({ color: tv.color, roughness: 0.55, metalness: 0.25 });
  const accentMat = new THREE.MeshStandardMaterial({ color: tv.accentColor, roughness: 0.5 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(tv.width, tv.height * 0.55, tv.length), bodyMat);
  base.position.y = 0.35 + tv.height * 0.27;
  base.castShadow = true;
  g.add(base);

  if (tv.kind === "rickshaw" || tv.kind === "bus" || tv.kind === "milk_van") {
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(tv.width * 0.96, tv.height * 0.42, tv.length * 0.9), accentMat);
    canopy.position.y = 0.35 + tv.height * 0.72;
    g.add(canopy);
  }

  // Headlight glow
  const hl = new THREE.Mesh(
    new THREE.BoxGeometry(tv.width * 0.55, 0.14, 0.08),
    new THREE.MeshBasicMaterial({ color: "#fff0c2" })
  );
  hl.position.set(0, 0.72, tv.length * 0.5 + 0.02);
  g.add(hl);

  // Indicators (left +X, right -X)
  const indL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.08), new THREE.MeshBasicMaterial({ color: "#ff9d00" }));
  indL.position.set(tv.width * 0.45, 0.72, tv.length * 0.5 + 0.03);
  indL.name = "indL";
  const indR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.08), new THREE.MeshBasicMaterial({ color: "#ff9d00" }));
  indR.position.set(-tv.width * 0.45, 0.72, tv.length * 0.5 + 0.03);
  indR.name = "indR";
  g.add(indL, indR);

  return g;
}

export function buildWildlifeMesh(w: WildlifeState): THREE.Group {
  const g = new THREE.Group();
  g.name = `wildlife:${w.id}`;
  if (w.kind === "deer") {
    const fur = new THREE.MeshStandardMaterial({ color: "#8c6540", roughness: 0.9 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.48, 1.15), fur);
    body.position.y = 0.78;
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.48, 0.24), fur);
    neck.position.set(0, 1.1, 0.48);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.36), fur);
    head.position.set(0, 1.32, 0.62);
    g.add(body, neck, head);
    for (const [lx, lz] of [[0.14, 0.38], [-0.14, 0.38], [0.14, -0.38], [-0.14, -0.38]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.03, 0.68, 6), fur);
      leg.position.set(lx, 0.34, lz);
      g.add(leg);
    }
  } else {
    // Peacock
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

export function buildPursuitUnitMesh(u: PursuitUnitState): THREE.Group {
  const g = new THREE.Group();
  g.name = `pursuit:${u.id}`;
  if (u.kind === "barrier") {
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 0.9, 0.45),
      new THREE.MeshStandardMaterial({ color: "#d6a429", roughness: 0.7 })
    );
    bar.position.y = 0.45;
    g.add(bar);
    return g;
  }
  if (u.kind === "searchlight") {
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.15, 0.2, 4.2, 8),
      new THREE.MeshStandardMaterial({ color: "#2f343c" })
    );
    mast.position.y = 2.1;
    const spot = new THREE.SpotLight("#eef5ff", 90, 65, Math.PI / 6, 0.45, 1.0);
    spot.position.set(0, 4.2, 0);
    spot.target.position.set(0, 0, 20);
    g.add(mast, spot, spot.target);
    return g;
  }

  const color =
    u.kind === "rescue" ? "#e8e8e4" : u.service === "ranger" ? "#2d5a3b" : "#1f2e45";
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(1.75, 1.25, 3.7),
    new THREE.MeshStandardMaterial({ color, roughness: 0.5 })
  );
  body.position.y = 0.85;
  g.add(body);

  // Siren light bar (blue/red for police, amber/green for ranger, white/amber for rescue)
  const siren = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.16, 0.22),
    new THREE.MeshBasicMaterial({
      color: u.kind === "rescue" ? "#ffb340" : u.service === "ranger" ? "#3ce68a" : "#ff3333"
    })
  );
  siren.position.set(0, 1.56, 0.2);
  siren.name = "siren";
  g.add(siren);

  return g;
}
