import * as THREE from "three";
import type { ActorState } from "../contracts";

export interface HumanRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  torso: THREE.Mesh;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  quilt?: THREE.Mesh;
  leftEye?: THREE.Mesh;
  rightEye?: THREE.Mesh;
  actorId: string;
  pose: ActorState["pose"];
}

/**
 * Builds varied, age-appropriate, grounded procedural human rigs.
 * Sleeping people rest on woven mats with folded towels/pillows, footwear set aside,
 * separate silhouettes, soft contact shadows, and synchronized ribcage + quilt breathing.
 */
export function buildHumanRig(actor: ActorState): HumanRig {
  const root = new THREE.Group();
  root.name = `actor:${actor.id}`;

  const scale = actor.height / 1.72;
  const isChild = actor.ageGroup === "child";
  const widthScale =
    actor.build === "broad" ? 1.16 : actor.build === "slim" ? 0.9 : actor.build === "child" ? 0.85 : 1.0;

  const skinMat = new THREE.MeshStandardMaterial({
    color: actor.skinTone,
    roughness: 0.58,
    metalness: 0.04
  });
  const garmentMat = new THREE.MeshStandardMaterial({
    color: actor.garmentColor,
    roughness: 0.88,
    metalness: 0.0
  });
  const secondaryMat = new THREE.MeshStandardMaterial({
    color: actor.garmentSecondary,
    roughness: 0.9,
    metalness: 0.0
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: actor.ageGroup === "older" ? "#5d5a57" : "#1c1714",
    roughness: 0.78
  });

  // Soft grounded contact shadow underneath figure/bedding
  const shadowGeo = new THREE.CircleGeometry(actor.pose === "sleep" ? 0.95 : 0.42 * scale, 18);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x05070a,
    transparent: true,
    opacity: actor.pose === "sleep" ? 0.46 : 0.35,
    depthWrite: false
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.015;
  if (actor.pose === "sleep") {
    shadowMesh.scale.set(1.25, 0.72, 1);
  }
  root.add(shadowMesh);

  const body = new THREE.Group();
  root.add(body);

  // Proportionally accurate skull-to-body ratio for children vs adults
  const headRadius = (isChild ? 0.125 : 0.112) * (isChild ? scale * 1.18 : scale);
  const torsoH = 0.52 * scale;
  const torsoW = 0.34 * scale * widthScale;
  const torsoD = 0.21 * scale * (actor.gender === "woman" ? 0.95 : 1.0);
  const legLen = 0.78 * scale;
  const armLen = 0.56 * scale;

  // Torso
  const torsoGeo = new THREE.CapsuleGeometry(torsoW * 0.46, torsoH * 0.58, 6, 12);
  torsoGeo.scale(1.0, 1.0, torsoD / (torsoW * 0.92));
  const torso = new THREE.Mesh(torsoGeo, garmentMat);
  torso.position.y = legLen + torsoH * 0.5;
  torso.castShadow = true;
  torso.receiveShadow = true;
  body.add(torso);

  // Sari / dupatta / sweater accent sash for instant silhouette reading
  if (actor.garmentType === "sari" || actor.garmentType === "salwar_kameez") {
    const sash = new THREE.Mesh(
      new THREE.BoxGeometry(torsoW * 0.95, torsoH * 0.65, torsoD * 0.92),
      secondaryMat
    );
    sash.position.set(0.02, legLen + torsoH * 0.44, 0.01);
    sash.rotation.z = actor.garmentType === "sari" ? 0.35 : -0.05;
    body.add(sash);
  }

  // Head
  const head = new THREE.Group();
  head.position.set(0, legLen + torsoH + headRadius * 0.85, 0);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(headRadius, 14, 12), skinMat);
  skull.scale.set(0.92, 1.05, 0.96);
  skull.castShadow = true;
  head.add(skull);

  // Hair cap
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(headRadius * 1.04, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat
  );
  hair.position.set(0, headRadius * 0.08, -headRadius * 0.08);
  hair.rotation.x = -0.35;
  head.add(hair);

  if (actor.gender === "woman" && !isChild) {
    const bun = new THREE.Mesh(new THREE.SphereGeometry(headRadius * 0.42, 8, 8), hairMat);
    bun.position.set(0, -headRadius * 0.15, -headRadius * 0.92);
    head.add(bun);
  }

  // Eyes (closed lids for sleepers, expressive sclera+iris for awake leads)
  let leftEye: THREE.Mesh | undefined;
  let rightEye: THREE.Mesh | undefined;
  const eyeColor = actor.pose === "sleep" ? "#4d3528" : "#12100e";
  const eyeMat = new THREE.MeshBasicMaterial({ color: eyeColor });
  const eyeGeo = actor.pose === "sleep"
    ? new THREE.BoxGeometry(headRadius * 0.24, headRadius * 0.04, headRadius * 0.05)
    : new THREE.SphereGeometry(headRadius * 0.11, 6, 6);
  leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(headRadius * 0.34, headRadius * 0.08, headRadius * 0.88);
  rightEye.position.set(-headRadius * 0.34, headRadius * 0.08, headRadius * 0.88);
  head.add(leftEye, rightEye);

  body.add(head);

  // Limbs with shoulder/hip pivots
  const createArm = (side: 1 | -1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * (torsoW * 0.58), legLen + torsoH * 0.84, 0);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.046 * scale, armLen * 0.72, 4, 8), garmentMat);
    upper.position.y = -armLen * 0.4;
    upper.castShadow = true;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.048 * scale, 8, 6), skinMat);
    hand.position.y = -armLen * 0.86;
    pivot.add(upper, hand);
    return pivot;
  };
  const leftArm = createArm(1);
  const rightArm = createArm(-1);
  body.add(leftArm, rightArm);

  const createLeg = (side: 1 | -1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * (torsoW * 0.27), legLen, 0);
    const legMesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.062 * scale * widthScale, legLen * 0.78, 4, 8),
      secondaryMat
    );
    legMesh.position.y = -legLen * 0.46;
    legMesh.castShadow = true;
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.095 * scale, 0.07 * scale, 0.21 * scale), hairMat);
    foot.position.set(0, -legLen * 0.94, 0.05 * scale);
    pivot.add(legMesh, foot);
    return pivot;
  };
  const leftLeg = createLeg(1);
  const rightLeg = createLeg(-1);
  body.add(leftLeg, rightLeg);

  // Stage distinct sleeping poses on woven mats & quilts (with pillow/towel + sandals set aside)
  let quilt: THREE.Mesh | undefined;
  if (actor.pose === "sleep") {
    const matMesh = new THREE.Mesh(
      new THREE.BoxGeometry(isChild ? 1.15 : 1.95, 0.035, isChild ? 0.68 : 0.96),
      new THREE.MeshStandardMaterial({
        color: actor.sleepPose === "side_towel" ? "#8c704e" : actor.sleepPose === "curl_pillow" ? "#6c7b6e" : "#7e6858",
        roughness: 0.95
      })
    );
    matMesh.position.set(0, 0.02, 0);
    matMesh.receiveShadow = true;
    root.add(matMesh);

    // Folded towel / pillow under supported head
    const pillow = new THREE.Mesh(
      new THREE.BoxGeometry(isChild ? 0.28 : 0.36, 0.09, isChild ? 0.36 : 0.48),
      new THREE.MeshStandardMaterial({
        color: actor.sleepPose === "side_towel" ? "#d9cfb8" : "#d8d1ca",
        roughness: 0.92
      })
    );
    pillow.position.set(isChild ? -0.38 : -0.7, 0.08, 0);
    root.add(pillow);

    // Footwear neatly set aside next to mat
    if (!isChild) {
      const chappalMat = new THREE.MeshStandardMaterial({ color: "#3b2c22", roughness: 0.85 });
      const s1 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 0.22), chappalMat);
      const s2 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 0.22), chappalMat);
      s1.position.set(0.85, 0.02, 0.38);
      s2.position.set(0.98, 0.02, 0.34);
      root.add(s1, s2);
    }

    // Recline figure horizontally on the mat
    body.rotation.z = -Math.PI / 2;
    body.position.set(-0.78 * scale, 0.2, 0);

    switch (actor.sleepPose) {
      case "side_towel":
        body.rotation.x = 0.95; // sleeping on side, cheek on folded towel
        leftArm.rotation.x = -0.7;
        rightArm.rotation.x = -1.1;
        leftLeg.rotation.x = 0.3;
        rightLeg.rotation.x = 0.15;
        break;
      case "curl_pillow":
        body.rotation.x = -0.85;
        leftArm.rotation.x = -1.25;
        rightArm.rotation.x = -1.0;
        leftLeg.rotation.x = -0.65;
        rightLeg.rotation.x = -0.52;
        break;
      case "tuck_both_knees":
        body.rotation.x = 0.75;
        leftLeg.rotation.x = -1.05;
        rightLeg.rotation.x = -0.95;
        leftArm.rotation.x = -0.9;
        break;
      case "one_knee_bent":
        body.rotation.x = 0.15;
        leftLeg.rotation.x = -0.65;
        rightLeg.rotation.x = 0.05;
        leftArm.rotation.z = 0.22;
        break;
      case "nestle_caregiver":
        body.rotation.x = -0.6;
        leftLeg.rotation.x = -0.75;
        rightLeg.rotation.x = -0.6;
        break;
      default:
        // back_relaxed
        body.rotation.x = 0;
        leftArm.rotation.z = 0.28;
        rightArm.rotation.z = -0.28;
        break;
    }

    // Shared cotton quilt rising gently with breath
    const quiltColor = isChild ? "#6d8b80" : actor.sleepPose === "one_knee_bent" ? "#7a535d" : "#516b7d";
    quilt = new THREE.Mesh(
      new THREE.BoxGeometry(isChild ? 0.62 : 1.05, 0.18, isChild ? 0.44 : 0.62),
      new THREE.MeshStandardMaterial({ color: quiltColor, roughness: 0.94 })
    );
    quilt.position.set(isChild ? 0.14 : 0.24, 0.16, 0);
    quilt.castShadow = true;
    quilt.receiveShadow = true;
    root.add(quilt);
  } else if (actor.pose === "sit") {
    leftLeg.rotation.x = -Math.PI / 2.2;
    rightLeg.rotation.x = -Math.PI / 2.2;
    leftArm.rotation.x = -0.55;
    rightArm.rotation.x = -0.55;
    body.position.y = -0.38 * scale;
  }

  return {
    root,
    body,
    head,
    torso,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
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
    // Synchronized ribcage & quilt rise
    rig.torso.scale.z = 1 + breath * 0.08;
    if (rig.quilt) {
      rig.quilt.scale.y = 1 + breath * 0.14;
      rig.quilt.position.y = 0.16 + breath * 0.015;
    }
    return;
  }

  if (actor.injured) {
    rig.body.rotation.z = Math.PI / 2;
    rig.body.position.y = 0.18;
    return;
  }

  rig.body.rotation.z = 0;
  rig.torso.scale.z = 1 + breath * 0.03;

  // Eye gaze & subtle blink
  rig.head.rotation.y = actor.gazeYaw;
  rig.head.rotation.x = actor.gazePitch;
  if (rig.leftEye && rig.rightEye) {
    const blinking = Math.sin(timeSec * 0.9 + actor.breathPhase) > 0.992;
    rig.rightEye.scale.y = actor.expression === "wink" || blinking ? 0.15 : 1;
    rig.leftEye.scale.y = blinking ? 0.15 : 1;
  }

  if (actor.pose === "sit") {
    rig.body.position.y = -0.44;
    rig.leftLeg.rotation.x = -1.45;
    rig.rightLeg.rotation.x = -1.45;
    rig.leftArm.rotation.x = -0.65;
    rig.rightArm.rotation.x = -0.65;
  } else if (actor.pose === "walk" || actor.pose === "jog") {
    const freq = actor.pose === "jog" ? 11 : 6.2;
    const amp = actor.pose === "jog" ? 0.72 : 0.42;
    const swing = Math.sin(timeSec * freq) * amp;
    rig.body.position.y = Math.abs(Math.cos(timeSec * freq)) * 0.03;
    rig.leftLeg.rotation.x = swing;
    rig.rightLeg.rotation.x = -swing;
    rig.leftArm.rotation.x = -swing * 0.75;
    rig.rightArm.rotation.x = swing * 0.75;
  } else {
    rig.body.position.y = 0;
    rig.leftLeg.rotation.x = 0;
    rig.rightLeg.rotation.x = 0;
    rig.leftArm.rotation.x = Math.sin(timeSec * 1.4 + actor.breathPhase) * 0.04;
    rig.rightArm.rotation.x = -Math.sin(timeSec * 1.4 + actor.breathPhase) * 0.04;
  }
}
