import * as THREE from "three";
import type { ActorState } from "../contracts";
import { createFaceTexture, createFabricTexture, createHairTexture, createQuiltTexture } from "./humanTextures";

export interface HumanRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  torso: THREE.Mesh;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftForearm: THREE.Group;
  rightForearm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftShin: THREE.Group;
  rightShin: THREE.Group;
  quilt?: THREE.Mesh;
  leftEye?: THREE.Mesh;
  rightEye?: THREE.Mesh;
  actorId: string;
  pose: ActorState["pose"];
}

// Shared reusable lightweight geometries to keep draw-call/memory overhead low
const shadowCircleGeo = new THREE.CircleGeometry(0.45, 16);
shadowCircleGeo.rotateX(-Math.PI / 2);
const sharedShadowMat = new THREE.MeshBasicMaterial({
  color: 0x05070a,
  transparent: true,
  opacity: 0.42,
  depthWrite: false
});
const chappalMat = new THREE.MeshStandardMaterial({ color: "#33251c", roughness: 0.85 });
const chappalGeo = new THREE.BoxGeometry(0.095, 0.025, 0.22);

function makeSculptedHeadGeo(r: number, isChild: boolean): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(r, 18, 16);
  const pos = geo.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const yn = y / r; // -1 chin .. +1 crown
    const zn = z / r;
    // Elongate head subtly like a natural human skull; soften child cheeks
    y *= isChild ? 1.07 : 1.15;
    x *= isChild ? 0.94 : 0.87;
    z *= 0.96;
    // Taper jaw below cheekbones
    if (yn < -0.15) {
      const t = Math.min(1, (-yn - 0.15) / 0.85);
      x *= 1 - t * (isChild ? 0.16 : 0.24);
      if (zn > 0.15) z += t * r * 0.06; // subtle chin projection
    }
    // Slight occipital cranium fullness at back of skull
    if (zn < -0.2 && yn > -0.1) {
      z *= 1.07;
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function makeSculptedTorsoGeo(w: number, h: number, d: number, gender: ActorState["gender"], build: ActorState["build"]): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(w * 0.46, w * 0.37, h, 14, 6);
  const pos = geo.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    const yn = (y + h / 2) / h; // 0 hip .. 1 shoulder
    const shoulderCurve = yn > 0.78 ? 1 - ((yn - 0.78) / 0.22) * 0.22 : 1;
    const chestBoost = yn > 0.52 && yn < 0.8 ? 1.06 + (gender === "woman" && build !== "child" ? 0.07 : 0) : 1;
    const waistPinch = yn > 0.2 && yn < 0.48 ? (gender === "woman" ? 0.84 : 0.92) : 1;
    const hipCurve = yn < 0.25 ? (gender === "woman" ? 1.12 : 1.0) : 1;
    const rx = shoulderCurve * waistPinch * hipCurve;
    const rz = (d / (w * 0.86)) * chestBoost * (yn > 0.82 ? 0.82 : 1.0);
    x *= rx;
    z *= rz;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function makeTaperedLimbGeo(rTop: number, rBot: number, len: number): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(rTop, rBot, len, 10, 2);
  geo.translate(0, -len / 2, 0);
  return geo;
}

/**
 * Builds anatomically proportioned, richly textured, articulated PBR 3D human rigs.
 * Uses local procedural CanvasTextures for faces, eyes, lips, hair strands, stubble,
 * checked cotton shirts, saris, salwar kameez, knitted children's sweaters, woven mats & razai quilts.
 */
export function buildHumanRig(actor: ActorState): HumanRig {
  const root = new THREE.Group();
  root.name = `actor:${actor.id}`;

  const scale = actor.height / 1.72;
  const isChild = actor.ageGroup === "child";
  const widthScale =
    actor.build === "broad" ? 1.14 : actor.build === "slim" ? 0.91 : actor.build === "child" ? 0.86 : 1.0;

  const skinMat = new THREE.MeshStandardMaterial({
    color: actor.skinTone,
    roughness: 0.56,
    metalness: 0.02
  });
  const faceMat = new THREE.MeshStandardMaterial({
    map: createFaceTexture(actor),
    roughness: 0.54,
    metalness: 0.02
  });
  const garmentMat = new THREE.MeshStandardMaterial({
    map: createFabricTexture(actor),
    roughness: 0.86,
    metalness: 0.0
  });
  const secondaryMat = new THREE.MeshStandardMaterial({
    color: actor.garmentSecondary,
    roughness: 0.88,
    metalness: 0.0
  });
  const hairBase = actor.ageGroup === "older" ? "#504b47" : "#181310";
  const hairMat = new THREE.MeshStandardMaterial({
    map: createHairTexture(hairBase),
    roughness: 0.72,
    metalness: 0.04
  });
  const shoeMat = new THREE.MeshStandardMaterial({ color: "#211914", roughness: 0.72 });

  // Soft grounded contact shadow underneath figure/bedding
  const shadowMesh = new THREE.Mesh(shadowCircleGeo, sharedShadowMat);
  shadowMesh.position.y = 0.014;
  if (actor.pose === "sleep") {
    shadowMesh.scale.set(isChild ? 1.55 : 2.55, 1, isChild ? 1.0 : 1.35);
  } else {
    shadowMesh.scale.setScalar(0.92 * scale);
  }
  root.add(shadowMesh);

  const body = new THREE.Group();
  root.add(body);

  // Anatomical proportions (children have naturally larger head-to-body ratio)
  const headR = (isChild ? 0.12 : 0.106) * (isChild ? scale * 1.15 : scale);
  const hipY = 0.84 * scale;
  const torsoH = 0.56 * scale;
  const torsoW = 0.37 * scale * widthScale;
  const torsoD = 0.21 * scale * (actor.gender === "woman" ? 0.94 : 1.0);
  const upperArmLen = 0.29 * scale;
  const forearmLen = 0.26 * scale;
  const thighLen = 0.43 * scale;
  const shinLen = 0.40 * scale;

  // Pelvis / hip block seamlessly connecting torso and thighs
  const pelvis = new THREE.Mesh(
    new THREE.SphereGeometry(torsoW * 0.41, 12, 8),
    actor.garmentType === "sari" || actor.garmentType === "salwar_kameez" ? garmentMat : secondaryMat
  );
  pelvis.scale.set(1.04, 0.62, 0.74);
  pelvis.position.set(0, hipY, 0);
  body.add(pelvis);

  // Sculpted Torso
  const torso = new THREE.Mesh(makeSculptedTorsoGeo(torsoW, torsoH, torsoD, actor.gender, actor.build), garmentMat);
  torso.position.y = hipY + torsoH * 0.48;
  torso.castShadow = actor.role === "lead";
  torso.receiveShadow = true;
  body.add(torso);

  // Shirt collar / kurti neckline detail
  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.082 * scale, 0.017 * scale, 6, 12),
    garmentMat
  );
  collar.rotation.x = Math.PI / 2 - 0.14;
  collar.position.set(0, hipY + torsoH - 0.01 * scale, 0.01 * scale);
  body.add(collar);

  // Sari drape / kurta hem / dupatta shawl for authentic Indian silhouette
  if (actor.garmentType === "sari" || actor.garmentType === "salwar_kameez") {
    const skirt = new THREE.Mesh(
      new THREE.CylinderGeometry(torsoW * 0.42, torsoW * 0.56, thighLen * 0.95, 12, 1),
      actor.garmentType === "sari" ? garmentMat : secondaryMat
    );
    skirt.position.set(0, hipY - thighLen * 0.36, 0);
    body.add(skirt);

    const pallu = new THREE.Mesh(
      new THREE.BoxGeometry(torsoW * 0.22, torsoH * 0.92, torsoD * 0.98),
      secondaryMat
    );
    pallu.position.set(actor.garmentType === "sari" ? -0.05 * scale : 0.04 * scale, hipY + torsoH * 0.5, 0);
    pallu.rotation.z = actor.garmentType === "sari" ? 0.52 : -0.38;
    body.add(pallu);
  } else if (actor.id === "lead.kabir") {
    // Subtle curved crew-neck t-shirt peeking beneath open dark overshirt
    const innerShirt = new THREE.Mesh(
      new THREE.CylinderGeometry(torsoW * 0.39, torsoW * 0.37, torsoH * 0.72, 10, 1, true, -Math.PI * 0.14, Math.PI * 0.28),
      new THREE.MeshStandardMaterial({ color: "#bfc6ca", roughness: 0.92 })
    );
    innerShirt.rotation.y = Math.PI * 0.5;
    innerShirt.position.set(0, hipY + torsoH * 0.5, 0.022 * scale);
    body.add(innerShirt);
  }

  // Neck + Sculpted UV-painted Head
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.056 * scale, 0.072 * scale, 0.14 * scale, 10), skinMat);
  neck.position.set(0, hipY + torsoH + 0.04 * scale, 0.01 * scale);
  body.add(neck);

  const head = new THREE.Group();
  head.position.set(0, hipY + torsoH + headR * 1.18, 0.012 * scale);

  const skull = new THREE.Mesh(makeSculptedHeadGeo(headR, isChild), faceMat);
  // SphereGeometry places u=0.5 along -X by default; rotate -PI/2 so painted face looks straight along +Z!
  skull.rotation.y = -Math.PI / 2;
  skull.castShadow = actor.role === "lead";
  head.add(skull);

  // Subtle sculpted nose bridge & ears for real 3D silhouette from side/chase camera
  const nose = new THREE.Mesh(new THREE.ConeGeometry(headR * 0.14, headR * 0.34, 6), skinMat);
  nose.rotation.x = Math.PI * 0.42;
  nose.position.set(0, -headR * 0.06, headR * 0.98);
  head.add(nose);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.16, 6, 6), skinMat);
    ear.scale.set(0.45, 1.0, 0.72);
    ear.position.set(side * headR * 0.88, -headR * 0.05, -headR * 0.05);
    head.add(ear);
  }

  // Layered natural hair cap tilted back cleanly off the forehead so painted eyes & brows are clearly visible!
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(headR * 1.045, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.54),
    hairMat
  );
  hairCap.scale.set(0.92, 1.14, 1.04);
  hairCap.position.set(0, headR * 0.06, -headR * 0.14);
  hairCap.rotation.x = -0.62;
  head.add(hairCap);

  // Subtle side hair / temples blending into ears
  for (const side of [-1, 1]) {
    const temple = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.34, 8, 6), hairMat);
    temple.scale.set(0.45, 1.25, 0.95);
    temple.position.set(side * headR * 0.78, headR * 0.14, -headR * 0.24);
    head.add(temple);
  }

  if (actor.gender === "woman" && !isChild) {
    const bun = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.44, 10, 8), hairMat);
    bun.position.set(0, -headR * 0.14, -headR * 0.92);
    head.add(bun);
    if (actor.id === "lead.meera") {
      const braid = new THREE.Mesh(new THREE.CylinderGeometry(headR * 0.24, headR * 0.13, headR * 1.65, 8), hairMat);
      braid.position.set(headR * 0.15, -headR * 0.85, -headR * 0.76);
      braid.rotation.z = -0.14;
      head.add(braid);
    }
  } else if (actor.gender === "girl") {
    for (const side of [-1, 1]) {
      const tail = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.28, 8, 6), hairMat);
      tail.position.set(side * headR * 0.82, -headR * 0.12, -headR * 0.45);
      head.add(tail);
    }
  }

  // Lit skin-matched eyelid overlays (hidden when eyes open — never glow white!)
  let leftEye: THREE.Mesh | undefined;
  let rightEye: THREE.Mesh | undefined;
  if (actor.role === "lead") {
    const lidMat = new THREE.MeshStandardMaterial({ color: actor.skinTone, roughness: 0.58, metalness: 0.02 });
    const lidGeo = new THREE.SphereGeometry(headR * 0.13, 8, 6);
    lidGeo.scale(1.1, 0.6, 0.45);
    leftEye = new THREE.Mesh(lidGeo, lidMat);
    rightEye = new THREE.Mesh(lidGeo, lidMat);
    leftEye.position.set(headR * 0.30, headR * 0.04, headR * 0.89);
    rightEye.position.set(-headR * 0.30, headR * 0.04, headR * 0.89);
    leftEye.visible = false;
    rightEye.visible = false;
    head.add(leftEye, rightEye);
  }

  body.add(head);

  // Articulated Multi-Joint Arms (Shoulder -> Upper Arm -> Elbow -> Forearm -> Sculpted Hand)
  const createArm = (side: 1 | -1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * (torsoW * 0.51), hipY + torsoH - 0.07 * scale, 0);

    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.064 * scale * widthScale, 10, 8), garmentMat);
    shoulder.add(cap);

    const upperArm = new THREE.Mesh(
      makeTaperedLimbGeo(0.056 * scale * widthScale, 0.047 * scale * widthScale, upperArmLen),
      garmentMat
    );
    upperArm.castShadow = actor.role === "lead";
    shoulder.add(upperArm);

    const forearm = new THREE.Group();
    forearm.position.set(0, -upperArmLen, 0);
    const elbowJoint = new THREE.Mesh(new THREE.SphereGeometry(0.044 * scale * widthScale, 8, 6), actor.role === "lead" ? garmentMat : skinMat);
    const lowerArm = new THREE.Mesh(
      makeTaperedLimbGeo(0.045 * scale * widthScale, 0.036 * scale * widthScale, forearmLen),
      actor.id === "lead.raghu" || actor.pose === "sleep" ? skinMat : garmentMat
    );
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.042 * scale, 10, 8), skinMat);
    palm.scale.set(0.68, 1.32, 0.92);
    palm.position.set(0, -forearmLen - 0.036 * scale, 0.008 * scale);
    forearm.add(elbowJoint, lowerArm, palm);
    shoulder.add(forearm);
    return { shoulder, forearm };
  };

  const lArm = createArm(1);
  const rArm = createArm(-1);
  body.add(lArm.shoulder, rArm.shoulder);

  // Articulated Multi-Joint Legs (Hip -> Thigh -> Knee -> Shin -> Contoured Shoe/Foot)
  const createLeg = (side: 1 | -1) => {
    const hip = new THREE.Group();
    hip.position.set(side * (torsoW * 0.23), hipY, 0);

    const thigh = new THREE.Mesh(
      makeTaperedLimbGeo(0.084 * scale * widthScale, 0.064 * scale * widthScale, thighLen),
      secondaryMat
    );
    thigh.castShadow = actor.role === "lead";
    hip.add(thigh);

    const shin = new THREE.Group();
    shin.position.set(0, -thighLen, 0);
    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.058 * scale * widthScale, 8, 6), secondaryMat);
    const calf = new THREE.Mesh(
      makeTaperedLimbGeo(0.062 * scale * widthScale, 0.044 * scale * widthScale, shinLen),
      secondaryMat
    );
    const footMat = actor.pose === "sleep" ? skinMat : shoeMat;
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.092 * scale, 0.065 * scale, 0.22 * scale), footMat);
    foot.position.set(0, -shinLen + 0.012 * scale, 0.058 * scale);
    shin.add(knee, calf, foot);
    hip.add(shin);
    return { hip, shin };
  };

  const lLeg = createLeg(1);
  const rLeg = createLeg(-1);
  body.add(lLeg.hip, rLeg.hip);

  // Stage distinct sleeping poses on woven chatai mats & patterned razai quilts
  let quilt: THREE.Mesh | undefined;
  if (actor.pose === "sleep") {
    const matTex = createQuiltTexture(
      actor.sleepPose === "side_towel" ? "#8c6e4b" : actor.sleepPose === "curl_pillow" ? "#5d7266" : "#776252",
      "#d9c39a"
    );
    const matMesh = new THREE.Mesh(
      new THREE.BoxGeometry(isChild ? 1.18 : 1.98, 0.032, isChild ? 0.72 : 1.02),
      new THREE.MeshStandardMaterial({ map: matTex, roughness: 0.94 })
    );
    matMesh.position.set(0, 0.016, 0);
    matMesh.receiveShadow = true;
    root.add(matMesh);

    // Folded towel / pillow supporting the head
    const pillow = new THREE.Mesh(
      new THREE.BoxGeometry(isChild ? 0.28 : 0.36, 0.095, isChild ? 0.36 : 0.48),
      new THREE.MeshStandardMaterial({
        color: actor.sleepPose === "side_towel" ? "#dfd4be" : "#d8d1ca",
        roughness: 0.9
      })
    );
    pillow.position.set(0.72 * scale, 0.088, 0);
    root.add(pillow);

    // Sandals neatly placed aside
    if (!isChild) {
      const s1 = new THREE.Mesh(chappalGeo, chappalMat);
      const s2 = new THREE.Mesh(chappalGeo, chappalMat);
      s1.position.set(0.84, 0.018, 0.39);
      s2.position.set(0.98, 0.018, 0.33);
      root.add(s1, s2);
    }

    body.rotation.z = -Math.PI / 2;
    body.position.set(-0.74 * scale, isChild ? 0.19 : 0.22, 0);

    switch (actor.sleepPose) {
      case "side_towel":
        body.rotation.x = -0.35;
        lArm.shoulder.rotation.x = -0.65; lArm.forearm.rotation.x = -0.9;
        rArm.shoulder.rotation.x = -1.0; rArm.forearm.rotation.x = -0.7;
        lLeg.hip.rotation.x = 0.28; lLeg.shin.rotation.x = 0.45;
        rLeg.hip.rotation.x = 0.12; rLeg.shin.rotation.x = 0.25;
        break;
      case "curl_pillow":
        body.rotation.x = -0.45;
        lArm.shoulder.rotation.x = -1.15; lArm.forearm.rotation.x = -1.0;
        rArm.shoulder.rotation.x = -0.95; rArm.forearm.rotation.x = -0.9;
        lLeg.hip.rotation.x = -0.65; lLeg.shin.rotation.x = 0.88;
        rLeg.hip.rotation.x = -0.52; rLeg.shin.rotation.x = 0.72;
        break;
      case "tuck_both_knees":
        body.rotation.x = -0.25;
        lLeg.hip.rotation.x = -0.95; lLeg.shin.rotation.x = 1.25;
        rLeg.hip.rotation.x = -0.88; rLeg.shin.rotation.x = 1.15;
        lArm.shoulder.rotation.x = -0.85; lArm.forearm.rotation.x = -0.85;
        break;
      case "one_knee_bent":
        body.rotation.x = -1.18;
        lLeg.hip.rotation.x = -0.65; lLeg.shin.rotation.x = 1.05;
        rLeg.hip.rotation.x = 0.04; rLeg.shin.rotation.x = 0.1;
        lArm.shoulder.rotation.z = 0.2;
        break;
      case "nestle_caregiver":
        body.rotation.x = -0.6;
        lLeg.hip.rotation.x = -0.72; lLeg.shin.rotation.x = 0.9;
        rLeg.hip.rotation.x = -0.58; rLeg.shin.rotation.x = 0.8;
        break;
      default:
        body.rotation.x = -Math.PI / 2;
        lArm.shoulder.rotation.z = 0.25;
        rArm.shoulder.rotation.z = -0.25;
        break;
    }

    // Soft sculpted cotton razai quilt with folds
    const qBase = isChild ? "#5f8276" : actor.sleepPose === "one_knee_bent" ? "#7b4e5a" : "#445f75";
    const clothGeo = new THREE.SphereGeometry(1, 20, 10);
    const verts = clothGeo.getAttribute("position");
    for (let i = 0; i < verts.count; i++) {
      const x = verts.getX(i);
      const z = verts.getZ(i);
      const fold = 0.016 * Math.sin(18 * x + 2.5 * z) + 0.01 * Math.cos(14 * z);
      const kneeBump = isChild || actor.sleepPose === "one_knee_bent" ? 0.08 * Math.exp(-12 * x * x) : 0;
      verts.setXYZ(i, x * 0.64 * scale, Math.max(-0.11, verts.getY(i) * 0.18 + fold + kneeBump), z * 0.42 * scale);
    }
    clothGeo.computeVertexNormals();
    quilt = new THREE.Mesh(
      clothGeo,
      new THREE.MeshStandardMaterial({ map: createQuiltTexture(qBase, "#e0d0b0"), roughness: 0.94 })
    );
    quilt.position.set(-0.22 * scale, 0.18, 0.03);
    quilt.receiveShadow = true;
    root.add(quilt);
  } else if (actor.pose === "sit") {
    lLeg.hip.rotation.x = -1.42;
    rLeg.hip.rotation.x = -1.42;
    lLeg.shin.rotation.x = 1.32;
    rLeg.shin.rotation.x = 1.32;
    body.position.y = -0.44 * scale;
  }

  return {
    root,
    body,
    head,
    torso,
    leftArm: lArm.shoulder,
    rightArm: rArm.shoulder,
    leftForearm: lArm.forearm,
    rightForearm: rArm.forearm,
    leftLeg: lLeg.hip,
    rightLeg: rLeg.hip,
    leftShin: lLeg.shin,
    rightShin: rLeg.shin,
    quilt,
    leftEye,
    rightEye,
    actorId: actor.id,
    pose: actor.pose
  };
}

export function updateHumanRig(rig: HumanRig, actor: ActorState, timeSec: number): void {
  rig.root.position.set(actor.position.x, actor.position.y, actor.position.z);
  rig.root.rotation.y = actor.yaw;

  const breath = Math.sin(actor.breathPhase) * 0.5 + 0.5;

  if (actor.pose === "sleep") {
    rig.torso.scale.z = 1 + breath * 0.06;
    if (rig.quilt) {
      rig.quilt.scale.y = 1 + breath * 0.12;
      rig.quilt.position.y = 0.18 + breath * 0.013;
    }
    return;
  }

  if (actor.injured) {
    rig.body.rotation.z = Math.PI / 2;
    rig.body.position.y = 0.18;
    return;
  }

  rig.body.rotation.z = 0;
  rig.torso.scale.z = 1 + breath * 0.025;

  // Natural head gaze, subtle breathing bob, blink/wink eyelids
  rig.head.rotation.y = actor.gazeYaw;
  rig.head.rotation.x = actor.gazePitch;
  if (rig.leftEye && rig.rightEye) {
    const blinking = Math.sin(timeSec * 0.85 + actor.breathPhase) > 0.992;
    rig.rightEye.visible = actor.expression === "wink" || blinking;
    rig.leftEye.visible = blinking;
  }

  if (actor.pose === "sit") {
    rig.body.position.y = -0.46;
    rig.leftLeg.rotation.x = -1.42;
    rig.rightLeg.rotation.x = -1.42;
    rig.leftShin.rotation.x = 1.32;
    rig.rightShin.rotation.x = 1.32;
    if (actor.seat === "driver") {
      // Hands forward gripping the steering wheel rim cleanly
      rig.leftArm.rotation.x = -0.68;
      rig.rightArm.rotation.x = -0.68;
      rig.leftArm.rotation.z = -0.18;
      rig.rightArm.rotation.z = 0.18;
      rig.leftForearm.rotation.x = -0.58;
      rig.rightForearm.rotation.x = -0.58;
    } else {
      // Relaxed passenger posture looking gently around
      rig.leftArm.rotation.x = -0.35;
      rig.rightArm.rotation.x = -0.35;
      rig.leftArm.rotation.z = 0.06;
      rig.rightArm.rotation.z = -0.06;
      rig.leftForearm.rotation.x = -0.95;
      rig.rightForearm.rotation.x = -0.95;
      rig.head.rotation.y += Math.sin(timeSec * 0.9 + actor.breathPhase * 0.18) * 0.12;
    }
  } else if (actor.pose === "walk" || actor.pose === "jog") {
    const freq = actor.pose === "jog" ? 10.5 : 6.0;
    const amp = actor.pose === "jog" ? 0.68 : 0.4;
    const phase = timeSec * freq;
    const swing = Math.sin(phase) * amp;
    rig.body.position.y = Math.abs(Math.cos(phase)) * 0.032;
    rig.leftLeg.rotation.x = swing;
    rig.rightLeg.rotation.x = -swing;
    rig.leftShin.rotation.x = Math.max(0.05, Math.sin(phase - 0.8) * (amp * 0.9));
    rig.rightShin.rotation.x = Math.max(0.05, Math.sin(phase + Math.PI - 0.8) * (amp * 0.9));
    rig.leftArm.rotation.x = -swing * 0.72;
    rig.rightArm.rotation.x = swing * 0.72;
    rig.leftForearm.rotation.x = -0.25 - Math.max(0, swing * 0.45);
    rig.rightForearm.rotation.x = -0.25 - Math.max(0, -swing * 0.45);
  } else {
    rig.body.position.y = 0;
    rig.leftLeg.rotation.x = 0;
    rig.rightLeg.rotation.x = 0;
    rig.leftShin.rotation.x = 0.04;
    rig.rightShin.rotation.x = 0.04;
    rig.leftArm.rotation.x = Math.sin(timeSec * 1.2 + actor.breathPhase) * 0.03;
    rig.rightArm.rotation.x = -Math.sin(timeSec * 1.2 + actor.breathPhase) * 0.03;
    rig.leftArm.rotation.z = 0.04;
    rig.rightArm.rotation.z = -0.04;
    rig.leftForearm.rotation.x = -0.14;
    rig.rightForearm.rotation.x = -0.14;
  }
}
