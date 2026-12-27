import * as THREE from "three";
import type { JeepState, PursuitUnitState, TrafficVehicleState, WildlifeState } from "../contracts";
import { getJeepTexturePack } from "./jeepTextures";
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
  reflectiveMaterials: THREE.MeshStandardMaterial[];
}

function makeBeveledBox(w: number, h: number, d: number, bevel = 0.035): THREE.BufferGeometry {
  const hw = w / 2 - bevel;
  const hh = h / 2 - bevel;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, d - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2
  });
  geo.center();
  return geo;
}

function makeDetailedWheel(radius: number, width: number, treadMat: THREE.MeshStandardMaterial, hubMat: THREE.MeshStandardMaterial): THREE.Mesh {
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 24, 1, false);
  tireGeo.rotateZ(Math.PI / 2);
  // Three.js CylinderGeometry material groups: [0]=side tread, [1]=cap (+X), [2]=cap (-X)
  const wheel = new THREE.Mesh(tireGeo, [treadMat, hubMat, hubMat]);
  wheel.castShadow = true;

  // Raised center locking hub boss on outer face (+X/-X)
  const bossGeo = new THREE.CylinderGeometry(radius * 0.14, radius * 0.17, width + 0.035, 10);
  bossGeo.rotateZ(Math.PI / 2);
  const boss = new THREE.Mesh(bossGeo, hubMat);
  wheel.add(boss);
  return wheel;
}

export function buildJeepVisual(): JeepVisual {
  const root = new THREE.Group();
  root.name = "jeep:NB_04_2711";
  const tex = getJeepTexturePack();

  // Always-on soft grounded contact shadow oval beneath the jeep (all quality tiers!)
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.55, 4.9),
    new THREE.MeshBasicMaterial({
      map: tex.contactShadowMap,
      transparent: true,
      depthWrite: false
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, 0.025, 0);
  root.add(contactShadow);

  const chassis = new THREE.Group();
  root.add(chassis);

  const redPaint = new THREE.MeshStandardMaterial({
    map: tex.paintMap,
    roughnessMap: tex.paintRough,
    bumpMap: tex.paintBump,
    bumpScale: 0.015,
    roughness: 0.34,
    metalness: 0.42
  });
  const darkMetal = new THREE.MeshStandardMaterial({
    color: "#22262b",
    roughness: 0.62,
    metalness: 0.62
  });
  const chrome = new THREE.MeshStandardMaterial({
    map: tex.bumperMap,
    roughnessMap: tex.bumperRough,
    roughness: 0.3,
    metalness: 0.78
  });
  const rubberMat = new THREE.MeshStandardMaterial({ color: "#15171a", roughness: 0.92 });
  const seatVinyl = new THREE.MeshStandardMaterial({ color: "#4a3225", roughness: 0.78 });
  const treadMat = new THREE.MeshStandardMaterial({
    map: tex.treadMap,
    bumpMap: tex.treadBump,
    bumpScale: 0.028,
    roughness: 0.88,
    metalness: 0.04
  });
  const hubMat = new THREE.MeshStandardMaterial({
    map: tex.hubMap,
    bumpMap: tex.hubBump,
    bumpScale: 0.02,
    roughness: 0.42,
    metalness: 0.68
  });

  // Beveled / chamfered lower body tub (no flat sharp box corners!)
  const lowerBody = new THREE.Mesh(makeBeveledBox(1.74, 0.56, 3.86, 0.045), redPaint);
  lowerBody.position.set(0, 0.67, 0);
  lowerBody.castShadow = true;
  lowerBody.receiveShadow = true;
  chassis.add(lowerBody);

  // Underbody skid / floor pan
  const floorPan = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.14, 3.68), darkMetal);
  floorPan.position.set(0, 0.38, 0);
  chassis.add(floorPan);

  // Hinged Beveled Bonnet (opens in Ch 4 for earth strap repair!)
  const bonnet = new THREE.Group();
  bonnet.position.set(0, 0.96, 0.75);
  const bonnetLid = new THREE.Mesh(makeBeveledBox(1.52, 0.14, 1.18, 0.032), redPaint);
  bonnetLid.position.set(0, 0.04, 0.59);
  bonnetLid.castShadow = true;
  bonnet.add(bonnetLid);
  chassis.add(bonnet);

  // Engine bay details (visible when bonnet open)
  const engineBlock = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.34, 0.72), darkMetal);
  engineBlock.position.set(0, 0.76, 1.32);
  chassis.add(engineBlock);
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.025, 6, 16), rubberMat);
  belt.position.set(0, 0.8, 1.68);
  chassis.add(belt);
  const earthStrap = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.035, 0.07),
    new THREE.MeshStandardMaterial({ color: "#c99f54", roughness: 0.45, metalness: 0.8 })
  );
  earthStrap.position.set(-0.34, 0.92, 1.44);
  chassis.add(earthStrap);

  // Front grille with 7 recessed vertical slots
  const grille = new THREE.Mesh(makeBeveledBox(1.42, 0.48, 0.09, 0.02), redPaint);
  grille.position.set(0, 0.76, 1.92);
  chassis.add(grille);
  for (let i = -3; i <= 3; i++) {
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, 0.1), darkMetal);
    slot.position.set(i * 0.16, 0.76, 1.925);
    chassis.add(slot);
  }

  // Chamfered steel bumpers with rubber bumperettes, tow shackles, side steps, flared arches & mirrors
  const mirrorGlassMat = new THREE.MeshStandardMaterial({ color: "#d6e6ee", metalness: 0.95, roughness: 0.05 });
  const trim = (x: number, y: number, z: number, w: number, h: number, d: number, mat: THREE.Material) => {
    const part = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    part.position.set(x, y, z);
    chassis.add(part);
  };
  for (const side of [-1, 1]) {
    // Chamfered steel bumper
    const bumper = new THREE.Mesh(makeBeveledBox(1.94, 0.145, 0.18, 0.025), chrome);
    bumper.position.set(0, 0.36, side * 2.0);
    chassis.add(bumper);
    // Rubber bumperettes + tow shackles
    trim(side * 0.56, 0.37, side * 2.09, 0.1, 0.16, 0.06, rubberMat);
    const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.012, 6, 12), redPaint);
    shackle.position.set(side * 0.42, 0.32, side * 2.08);
    chassis.add(shackle);

    // Flared chamfered wheel arches
    const archF = new THREE.Mesh(makeBeveledBox(0.36, 0.09, 1.18, 0.022), redPaint);
    archF.position.set(side * 0.88, 0.83, 1.24);
    const archR = new THREE.Mesh(makeBeveledBox(0.36, 0.09, 1.18, 0.022), redPaint);
    archR.position.set(side * 0.88, 0.83, -1.18);
    chassis.add(archF, archR);

    // Side step boards + rear mudflaps
    trim(side * 0.94, 0.36, 0, 0.19, 0.08, 1.48, darkMetal);
    trim(side * 0.86, 0.25, -1.68, 0.28, 0.28, 0.03, rubberMat);

    // Side tub rail
    trim(side * 0.81, 1.0, -1.06, 0.09, 0.32, 1.71, redPaint);

    // Side mirrors with proper dark housing, arm stalk & reflective silvered mirror glass!
    trim(side * 0.95, 1.26, 0.48, 0.28, 0.032, 0.036, darkMetal);
    trim(side * 1.08, 1.32, 0.48, 0.21, 0.17, 0.045, darkMetal);
    const sGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.13), mirrorGlassMat);
    sGlass.position.set(side * 1.08, 1.32, 0.455);
    sGlass.rotation.y = Math.PI;
    chassis.add(sGlass);
  }

  // Tailgate + horizontal pressed ribs + spare tyre carrier bracket
  trim(0, 1.0, -1.88, 1.64, 0.26, 0.1, redPaint);
  const carrierBracket = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.28, 0.14), darkMetal);
  carrierBracket.position.set(0.14, 1.08, -1.96);
  chassis.add(carrierBracket);

  // Detailed Rear Spare Tyre with knobby tread, sidewall & 5-lug steel hub!
  const spareWheel = makeDetailedWheel(0.37, 0.22, treadMat, hubMat);
  spareWheel.rotation.y = Math.PI / 2; // rotate tread cylinder outward behind tailgate
  spareWheel.position.set(0.14, 1.1, -2.07);
  chassis.add(spareWheel);

  // Batched small metal details: tailgate hinges, hood latches, grab handles, fuel cap (1 InstancedMesh!)
  const hwSpecs: [number, number, number, number, number, number][] = [
    [-0.78, 0.84, -1.94, 0.1, 0.045, 0.04],   // tailgate hinge L
    [-0.78, 0.62, -1.94, 0.1, 0.045, 0.04],   // tailgate hinge L2
    [0.78, 0.84, -1.94, 0.1, 0.045, 0.04],    // tailgate hinge R
    [0.78, 0.62, -1.94, 0.1, 0.045, 0.04],    // tailgate hinge R2
    [-0.74, 0.99, 1.72, 0.04, 0.07, 0.12],    // hood latch R
    [0.74, 0.99, 1.72, 0.04, 0.07, 0.12],     // hood latch L
    [-0.88, 0.86, -0.45, 0.04, 0.09, 0.09],   // fuel filler cap
    [-0.65, 1.15, -1.86, 0.22, 0.03, 0.035],  // rear grab handle R
    [0.65, 1.15, -1.86, 0.22, 0.03, 0.035]    // rear grab handle L
  ];
  const hwInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), darkMetal, hwSpecs.length);
  const hwDummy = new THREE.Object3D();
  hwSpecs.forEach(([x, y, z, w, h, d], i) => {
    hwDummy.position.set(x, y, z);
    hwDummy.scale.set(w, h, d);
    hwDummy.updateMatrix();
    hwInst.setMatrixAt(i, hwDummy.matrix);
  });
  chassis.add(hwInst);

  // Windshield frame + glossy wet glass + dual wipers
  const wsFrame = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.08, 0.08), darkMetal);
  wsFrame.position.set(0, 2.03, 0.56);
  const wsLeft = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.09, 0.08), darkMetal);
  wsLeft.position.set(0.79, 1.49, 0.58);
  const wsRight = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.09, 0.08), darkMetal);
  wsRight.position.set(-0.79, 1.49, 0.58);
  const glassMat = new THREE.MeshStandardMaterial({
    color: "#a8c9d6",
    transparent: true,
    opacity: 0.18,
    roughness: 0.1,
    metalness: 0.62
  });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.01), glassMat);
  glass.position.set(0, 1.49, 0.58);
  chassis.add(wsFrame, wsLeft, wsRight, glass);
  for (const wx of [-0.36, 0.28]) {
    const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.024, 0.02), darkMetal);
    wiper.position.set(wx, 1.08, 0.605);
    wiper.rotation.z = 0.22;
    chassis.add(wiper);
  }

  // Tubular bullbar & exhaust pipe
  const bullbar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.38, 8), darkMetal);
  bullbar.rotation.z = Math.PI / 2;
  bullbar.position.set(0, 0.66, 2.08);
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.36, 8), chrome);
  exhaust.rotation.x = Math.PI / 2;
  exhaust.position.set(-0.62, 0.34, -2.02);
  chassis.add(bullbar, exhaust);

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
    const base = new THREE.Mesh(makeBeveledBox(0.56, 0.16, 0.54, 0.025), seatVinyl);
    base.position.set(x, 0.62, z);
    const back = new THREE.Mesh(makeBeveledBox(0.56, 0.52, 0.14, 0.025), seatVinyl);
    back.position.set(x, 0.9, z - 0.22);
    chassis.add(base, back);
  };
  makeSeat(-0.46, 0.06);
  makeSeat(0.46, 0.06);
  const rearBench = new THREE.Mesh(makeBeveledBox(1.42, 0.18, 0.52, 0.025), seatVinyl);
  rearBench.position.set(0, 0.68, -0.98);
  const rearBack = new THREE.Mesh(makeBeveledBox(1.42, 0.48, 0.14, 0.025), seatVinyl);
  rearBack.position.set(0, 0.96, -1.2);
  chassis.add(rearBench, rearBack);

  // Dashboard & Concealed Letter Compartment Seam (drops open in Ch 2!)
  const dash = new THREE.Mesh(makeBeveledBox(1.56, 0.34, 0.36, 0.022), redPaint);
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

  // Rearview mirror with center stem notch & reflective silvered glass
  const mirror = new THREE.Group();
  mirror.position.set(0, 1.87, 0.52);
  const mirrorStem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.12), darkMetal);
  mirrorStem.position.y = 0.06;
  const mirrorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.03), darkMetal);
  const mirrorGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.068), mirrorGlassMat);
  mirrorGlass.position.z = -0.017;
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
  rearPlate.position.set(0, 0.56, -1.96);
  rearPlate.rotation.y = Math.PI;
  chassis.add(frontPlate, rearPlate);

  // Headlights + consolidated SpotLight
  const lampGeo = new THREE.CircleGeometry(0.11, 14);
  const lampMat = new THREE.MeshBasicMaterial({ color: "#fff1c7" });
  const hlL = new THREE.Mesh(lampGeo, lampMat);
  hlL.position.set(0.48, 0.78, 1.98);
  const hlR = new THREE.Mesh(lampGeo, lampMat);
  hlR.position.set(-0.48, 0.78, 1.98);
  chassis.add(hlL, hlR);

  const headlightLeft = new THREE.SpotLight("#ffebd0", 48, 46, Math.PI / 4.4, 0.65, 1.2);
  headlightLeft.position.set(0, 0.84, 1.98);
  headlightLeft.target.position.set(0, 0.0, 20);
  chassis.add(headlightLeft, headlightLeft.target);

  const headlightRight = new THREE.SpotLight("#ffebd0", 0, 1, Math.PI / 6, 1, 1);
  headlightRight.visible = false;
  chassis.add(headlightRight);

  const beamGeo = new THREE.PlaneGeometry(2.6, 11.5);
  const beamMat = new THREE.MeshBasicMaterial({
    color: "#fff0cb",
    transparent: true,
    opacity: 0.07,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  for (const bx of [-0.48, 0.48]) {
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.rotation.x = -Math.PI / 2;
    beam.position.set(bx * 1.15, 0.06, 7.6);
    chassis.add(beam);
  }

  // Warm interior map lamp (turns on in Ch 2!)
  const mapLamp = new THREE.PointLight("#ffd08a", 0, 3.2);
  mapLamp.position.set(0, 1.48, 0.3);
  chassis.add(mapLamp);

  // Detailed multi-chamber tail lamps with dark bezels & Fresnel lenses (red brake, amber signal, white reverse)
  const brakeLights: THREE.Mesh[] = [];
  for (const side of [-0.62, 0.62]) {
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.055), darkMetal);
    bezel.position.set(side, 0.77, -1.945);
    chassis.add(bezel);
    const lensMat = new THREE.MeshStandardMaterial({
      map: tex.tailLensMap,
      emissiveMap: tex.tailLensMap,
      emissive: new THREE.Color("#ff4422"),
      emissiveIntensity: 0.72,
      roughness: 0.22,
      metalness: 0.12
    });
    const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.13), lensMat);
    lens.position.set(side, 0.77, -1.976);
    lens.rotation.y = Math.PI;
    chassis.add(lens);
    brakeLights.push(lens);
  }

  // 4 detailed off-road road wheels with knobby treads, sidewalls & 5-lug steel hubs
  const wheels: THREE.Mesh[] = [];
  const frontSteerPivots: THREE.Group[] = [];
  const wheelCoords: [number, number, boolean][] = [
    [0.86, 1.25, true],
    [-0.86, 1.25, true],
    [0.86, -1.2, false],
    [-0.86, -1.2, false]
  ];
  for (const [x, z, isFront] of wheelCoords) {
    const wheel = makeDetailedWheel(0.38, 0.24, treadMat, hubMat);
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
    brakeLights,
    reflectiveMaterials: [redPaint, chrome, hubMat, glassMat, mirrorGlassMat]
  };
}

export function applyJeepEnvMap(vis: JeepVisual, envMap: THREE.Texture | null): void {
  for (const mat of vis.reflectiveMaterials) {
    mat.envMap = envMap;
    mat.envMapIntensity = mat.metalness > 0.7 ? 1.15 : 0.72;
    mat.needsUpdate = true;
  }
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
  (vis.earthStrap.material as THREE.MeshStandardMaterial).color.set(
    jeep.earthStrapTight ? "#c99f54" : "#805c30"
  );

  vis.headlightLeft.intensity = jeep.headlightsOn ? 48 : 0;
  vis.headlightRight.intensity = 0;
  vis.mapLamp.visible = jeep.mapLampOn;
  vis.mapLamp.intensity = jeep.mapLampOn ? 3.2 : 0;
  vis.dryCase.visible = jeep.dryCaseHasSix;
  vis.b2Case.visible = jeep.dryCaseHasB2;

  for (const bl of vis.brakeLights) {
    const mat = bl.material as THREE.MeshStandardMaterial;
    if (jeep.braking) {
      mat.emissive.setHex(0xff2b18);
      mat.emissiveIntensity = 1.65;
    } else if (jeep.reversing) {
      mat.emissive.setHex(0xffe6ba);
      mat.emissiveIntensity = 1.15;
    } else {
      mat.emissive.setHex(0xff4422);
      mat.emissiveIntensity = 0.65;
    }
  }
}

export function buildTrafficMesh(tv: TrafficVehicleState): THREE.Group {
  const g = new THREE.Group();
  g.name = `traffic:${tv.id}`;

  const bodyMat = new THREE.MeshStandardMaterial({ color: tv.color, roughness: 0.52, metalness: 0.25 });
  const accentMat = new THREE.MeshStandardMaterial({ color: tv.accentColor, roughness: 0.5 });

  const { width: w, height: h, length: d } = tv;
  const rubber = new THREE.MeshStandardMaterial({ color: "#171a1a" });
  const windows = new THREE.MeshStandardMaterial({ color: "#2c4854", roughness: 0.23 });
  const part = (x: number, y: number, z: number, a: number, b: number, c: number, mat: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(a, b, c), mat);
    mesh.position.set(x, y, z);
    g.add(mesh);
  };
  const auto = tv.kind === "rickshaw";
  const bus = tv.kind === "bus";
  const van = tv.kind === "milk_van";
  const radius = bus ? 0.46 : van ? 0.34 : 0.24;
  for (const sign of [-1, 1]) {
    const front = sign === 1;
    const xs = (auto && front) || !(auto || bus || van) ? [0] : [-w * 0.46, w * 0.46];
    for (const x of xs) {
      const tyre = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.19, 16), rubber);
      tyre.rotation.z = Math.PI / 2;
      tyre.position.set(x, radius, sign * d * 0.33);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.52, radius * 0.52, 0.2, 10), accentMat);
      tyre.add(hub);
      g.add(tyre);
    }
  }
  if (tv.kind === "handcart") {
    part(0, 0.52, 0, w, 0.16, d, bodyMat);
    for (const side of [-1, 1]) {
      part(side * w * 0.48, 0.67, 0, 0.06, 0.22, d, bodyMat);
      part(side * w * 0.37, 0.52, -d * 0.65, 0.07, 0.07, d * 0.6, bodyMat);
    }
    const fruit = new THREE.MeshStandardMaterial({ color: "#ef9220" });
    for (let i = 0; i < 12; i++) {
      const orange = new THREE.Mesh(new THREE.SphereGeometry(0.108, 8, 6), fruit);
      orange.position.set(((i % 3) - 1) * 0.23, 0.68, (Math.floor(i / 3) - 1.5) * 0.26);
      g.add(orange);
    }
    return g;
  }
  part(0, h * 0.39, 0, w, h * 0.46, d, bodyMat);
  if (auto || bus || van) {
    part(0, h * 0.77, 0, w * 0.94, h * 0.36, d * 0.92, windows);
    part(0, h * 0.95, 0, w, 0.13, d * 0.96, accentMat);
    part(0, h * 0.56, 0, w + 0.02, 0.09, d + 0.02, accentMat);
    const n = bus ? 8 : 3;
    for (let j = 0; j < n; j++) part(0, h * 0.78, d * 0.91 * (j / (n - 1) - 0.5), w * 0.96, h * 0.33, 0.07, accentMat);
    if (van) part(0, h * 0.75, -d * 0.15, w, h * 0.46, d * 0.66, bodyMat);
    if (auto) part(0, h * 0.71, -d * 0.45, w * 0.98, h * 0.34, 0.18, accentMat);
    const drv = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.18, 0.32, 4, 6),
      new THREE.MeshStandardMaterial({ color: "#1d242b", roughness: 0.9 })
    );
    drv.position.set(bus ? -w * 0.25 : 0, h * 0.66, d * (bus ? 0.32 : 0.15));
    g.add(drv);
    const tail = new THREE.MeshBasicMaterial({ color: "#ff4931" });
    for (const side of [-1, 1]) part(side * w * 0.39, h * 0.38, -d * 0.502, 0.14, 0.12, 0.05, tail);
  }

  const hl = new THREE.Mesh(
    new THREE.BoxGeometry(tv.width * 0.55, 0.14, 0.08),
    new THREE.MeshBasicMaterial({ color: "#fff0c2" })
  );
  hl.position.set(0, 0.72, tv.length * 0.5 + 0.02);
  g.add(hl);

  const indL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.08), new THREE.MeshBasicMaterial({ color: "#ff9d00" }));
  indL.position.set(tv.width * 0.45, 0.72, tv.length * 0.5 + 0.03);
  indL.name = "indL";
  const indR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.08), new THREE.MeshBasicMaterial({ color: "#ff9d00" }));
  indR.position.set(-tv.width * 0.45, 0.72, tv.length * 0.5 + 0.03);
  indR.name = "indR";
  g.add(indL, indR);

  return g;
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
    const kit = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.2, 0.14),
      new THREE.MeshStandardMaterial({ color: "#f0eee9", roughness: 0.5 })
    );
    kit.position.set(0.26, 0.92, 0.12);
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 8, 6),
      new THREE.MeshBasicMaterial({ color: u.service === "ranger" ? "#45e695" : "#ffb340" })
    );
    beacon.position.set(0, 1.72, 0);
    beacon.name = "siren";
    g.add(legs, torso, head, kit, beacon);
    return g;
  }

  // Detailed marked Police Jeep (the ONLY pursuit vehicle allowed in Phase 16!)
  const tex = getJeepTexturePack();
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.55, 4.85),
    new THREE.MeshBasicMaterial({ map: tex.contactShadowMap, transparent: true, depthWrite: false })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, 0.025, 0);
  g.add(contactShadow);

  const whitePaint = new THREE.MeshStandardMaterial({ color: "#e8edf2", roughness: 0.38, metalness: 0.22 });
  const navyPaint = new THREE.MeshStandardMaterial({ color: "#1c3352", roughness: 0.42, metalness: 0.35 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: "#1f242a", roughness: 0.62, metalness: 0.6 });
  const glassMat = new THREE.MeshStandardMaterial({ color: "#2b4254", roughness: 0.16, metalness: 0.68 });
  const treadMat = new THREE.MeshStandardMaterial({ map: tex.treadMap, bumpMap: tex.treadBump, bumpScale: 0.025, roughness: 0.88 });
  const hubMat = new THREE.MeshStandardMaterial({ map: tex.hubMap, roughness: 0.42, metalness: 0.65 });

  // Lower navy chassis tub + white upper body shell
  const lower = new THREE.Mesh(makeBeveledBox(1.76, 0.56, 3.92, 0.045), navyPaint);
  lower.position.set(0, 0.66, 0);
  lower.castShadow = true;
  lower.receiveShadow = true;
  const upper = new THREE.Mesh(makeBeveledBox(1.66, 0.68, 2.38, 0.04), whitePaint);
  upper.position.set(0, 1.24, -0.35);
  upper.castShadow = true;
  const bonnet = new THREE.Mesh(makeBeveledBox(1.56, 0.2, 1.24, 0.03), whitePaint);
  bonnet.position.set(0, 0.98, 1.22);
  g.add(lower, upper, bonnet);

  // Side POLICE livery stripe textures
  const liveryCanvas = document.createElement("canvas");
  liveryCanvas.width = 256;
  liveryCanvas.height = 64;
  const lctx = liveryCanvas.getContext("2d")!;
  lctx.fillStyle = "#1c3352";
  lctx.fillRect(0, 0, 256, 64);
  lctx.fillStyle = "#e03a2d";
  lctx.fillRect(0, 0, 256, 10);
  lctx.fillStyle = "#ffffff";
  lctx.font = "900 34px sans-serif";
  lctx.textAlign = "center";
  lctx.textBaseline = "middle";
  lctx.fillText("POLICE", 128, 38);
  const liveryTex = new THREE.CanvasTexture(liveryCanvas);
  liveryTex.colorSpace = THREE.SRGBColorSpace;
  const liveryMat = new THREE.MeshBasicMaterial({ map: liveryTex });
  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.36), liveryMat);
    panel.position.set(side * 0.888, 0.72, -0.2);
    panel.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    g.add(panel);
  }

  // Windshield + rear/side windows
  const ws = new THREE.Mesh(new THREE.PlaneGeometry(1.48, 0.56), glassMat);
  ws.position.set(0, 1.26, 0.848);
  const rw = new THREE.Mesh(new THREE.PlaneGeometry(1.44, 0.48), glassMat);
  rw.position.set(0, 1.26, -1.545);
  rw.rotation.y = Math.PI;
  g.add(ws, rw);

  // Headlights, rear lamps & bumpers
  for (const side of [-1, 1]) {
    const bumper = new THREE.Mesh(makeBeveledBox(1.88, 0.14, 0.18, 0.02), darkMetal);
    bumper.position.set(0, 0.36, side * 2.02);
    g.add(bumper);
    const hl = new THREE.Mesh(
      new THREE.CircleGeometry(0.11, 12),
      new THREE.MeshBasicMaterial({ color: "#fff4d2" })
    );
    hl.position.set(side * 0.52, 0.78, 1.97);
    const tl = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.13, 0.04),
      new THREE.MeshBasicMaterial({ color: "#ff3322" })
    );
    tl.position.set(side * 0.62, 0.78, -1.965);
    g.add(hl, tl);
  }

  // Single police headlight beam cone (no extra dynamic SpotLight cost!)
  const beam = new THREE.Mesh(
    new THREE.PlaneGeometry(2.8, 12.5),
    new THREE.MeshBasicMaterial({
      color: "#d9ecff",
      transparent: true,
      opacity: 0.08,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
  );
  beam.rotation.x = -Math.PI / 2;
  beam.position.set(0, 0.06, 8.2);
  g.add(beam);

  // Alternating Red/Blue roof lightbar
  const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.08, 0.24), darkMetal);
  barBase.position.set(0, 1.62, 0.16);
  const beaconL = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.15, 0.22),
    new THREE.MeshBasicMaterial({ color: "#ff2b2b" })
  );
  beaconL.position.set(0.32, 1.7, 0.16);
  beaconL.name = "beaconL";
  const beaconR = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.15, 0.22),
    new THREE.MeshBasicMaterial({ color: "#2b7fff" })
  );
  beaconR.position.set(-0.32, 1.7, 0.16);
  beaconR.name = "beaconR";
  g.add(barBase, beaconL, beaconR);

  // 4 detailed off-road wheels
  const wheelCoords: [number, number][] = [
    [0.86, 1.25], [-0.86, 1.25], [0.86, -1.2], [-0.86, -1.2]
  ];
  for (const [x, z] of wheelCoords) {
    const wheel = makeDetailedWheel(0.38, 0.24, treadMat, hubMat);
    wheel.position.set(x, 0.38, z);
    wheel.name = "policeWheel";
    g.add(wheel);
  }

  return g;
}
