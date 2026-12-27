import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import type { ActorState } from "../contracts";

export type CastModelKey = "man" | "woman" | "older" | "kabir_hero";

const MODEL_URLS: Record<Exclude<CastModelKey, "kabir_hero">, string> = {
  man: "./models/man-in-polo-shirt.glb",
  woman: "./models/woman-in-denim-jacket.glb",
  older: "./models/older-man-in-cardigan.glb"
};

// Independent lazy-loaded CC0 hero model for original fictional Kabir (Grab3D, optimized 18k tris / 1.22 MB)
const HERO_KABIR_URL = "./models/kabir-hero.glb";

export interface SeatedIkTargets {
  wheelLeftWorld?: THREE.Vector3;
  wheelRightWorld?: THREE.Vector3;
  mirrorWorld?: THREE.Vector3;
  mirrorBlend?: number;
  tapOffset?: number;
}

interface SavedTransform {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
}

export interface GltfHumanRig {
  isGltf: true;
  actorId: string;
  modelKey: CastModelKey;
  root: THREE.Group;
  modelRoot: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Partial<Record<"Idle" | "Walk" | "Run", THREE.AnimationAction>>;
  currentClip: "Idle" | "Walk" | "Run" | null;
  lastPose: ActorState["pose"] | null;
  restPose: Map<THREE.Object3D, SavedTransform>;
  bones: {
    hips?: THREE.Object3D;
    spine?: THREE.Object3D;
    head?: THREE.Object3D;
    upperArmL?: THREE.Object3D;
    lowerArmL?: THREE.Object3D;
    handL?: THREE.Object3D;
    upperArmR?: THREE.Object3D;
    lowerArmR?: THREE.Object3D;
    handR?: THREE.Object3D;
    upperLegL?: THREE.Object3D;
    lowerLegL?: THREE.Object3D;
    footL?: THREE.Object3D;
    upperLegR?: THREE.Object3D;
    lowerLegR?: THREE.Object3D;
    footR?: THREE.Object3D;
  };
  baseHeight: number;
  lastTimeSec: number;
}

export function selectCastModelForActor(actor: ActorState, allowHeroKabir = false): CastModelKey | null {
  // Keep sleeping figures & protected children on dedicated horizontal razai/mat rigs
  // so every grounded sleep pose & child proportion stays faithful without clipping.
  if (actor.pose === "sleep" || actor.ageGroup === "child") return null;
  if (actor.id === "lead.kabir") return allowHeroKabir ? "kabir_hero" : "man";
  if (actor.id === "lead.meera") return "woman";
  if (actor.id === "lead.raghu") return "older";
  if (actor.gender === "woman") return "woman";
  if (actor.ageGroup === "older") return "older";
  return "man";
}

// Reusable scratch math objects (zero per-frame allocations)
const _aPos = new THREE.Vector3();
const _bPos = new THREE.Vector3();
const _cPos = new THREE.Vector3();
const _dirNow = new THREE.Vector3();
const _dirGoal = new THREE.Vector3();
const _toTarget = new THREE.Vector3();
const _poleDir = new THREE.Vector3();
const _bendAxis = new THREE.Vector3();
const _elbowWorld = new THREE.Vector3();
const _parentQuat = new THREE.Quaternion();
const _curWorldQuat = new THREE.Quaternion();
const _deltaQuat = new THREE.Quaternion();
const _newWorldQuat = new THREE.Quaternion();
const _lapL = new THREE.Vector3();
const _lapR = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _poleL = new THREE.Vector3();
const _poleR = new THREE.Vector3();
const _targetL = new THREE.Vector3();
const _targetR = new THREE.Vector3();
const _ankleL = new THREE.Vector3();
const _ankleR = new THREE.Vector3();
const _kneePole = new THREE.Vector3();

/**
 * Rotates a bone in world space so its child joint aligns cleanly toward targetWorldDir.
 * Works regardless of the GLB's rest pose (A-pose, T-pose, or I-pose)!
 */
function aimBoneToward(bone: THREE.Object3D, child: THREE.Object3D, targetWorldPos: THREE.Vector3): void {
  bone.updateWorldMatrix(true, false);
  child.updateWorldMatrix(true, false);
  bone.getWorldPosition(_aPos);
  child.getWorldPosition(_bPos);
  _dirNow.subVectors(_bPos, _aPos);
  _dirGoal.subVectors(targetWorldPos, _aPos);
  if (_dirNow.lengthSq() < 1e-6 || _dirGoal.lengthSq() < 1e-6) return;
  _dirNow.normalize();
  _dirGoal.normalize();

  _deltaQuat.setFromUnitVectors(_dirNow, _dirGoal);
  bone.getWorldQuaternion(_curWorldQuat);
  _newWorldQuat.multiplyQuaternions(_deltaQuat, _curWorldQuat);
  if (bone.parent) {
    bone.parent.getWorldQuaternion(_parentQuat);
    bone.quaternion.multiplyQuaternions(_parentQuat.invert(), _newWorldQuat);
  } else {
    bone.quaternion.copy(_newWorldQuat);
  }
  bone.updateWorldMatrix(true, true);
}

/**
 * Exact analytical world-space two-bone IK solver.
 * Measures live bone lengths (L1 = upper->lower, L2 = lower->end) and bends elbow/knee along poleDir.
 */
function solveTwoBoneIK(
  upper: THREE.Object3D,
  lower: THREE.Object3D,
  end: THREE.Object3D,
  targetWorld: THREE.Vector3,
  poleHintWorld: THREE.Vector3
): void {
  upper.updateWorldMatrix(true, false);
  lower.updateWorldMatrix(true, false);
  end.updateWorldMatrix(true, false);

  upper.getWorldPosition(_aPos);
  lower.getWorldPosition(_bPos);
  end.getWorldPosition(_cPos);

  const l1 = _bPos.distanceTo(_aPos);
  const l2 = _cPos.distanceTo(_bPos);
  if (l1 < 1e-4 || l2 < 1e-4) return;

  _toTarget.subVectors(targetWorld, _aPos);
  const rawDist = _toTarget.length();
  if (rawDist < 1e-4) return;

  // Clamp reachable distance cleanly so arms never hyper-extend or invert
  const minDist = Math.abs(l1 - l2) + 0.02;
  const maxDist = (l1 + l2) * 0.992;
  const d = Math.max(minDist, Math.min(maxDist, rawDist));
  _toTarget.divideScalar(rawDist);

  // Law of cosines: distance along target ray and perpendicular offset for elbow/knee
  const cosAngle = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
  const sinAngle = Math.sqrt(Math.max(0, 1 - cosAngle * cosAngle));

  // Project poleHint perpendicular to _toTarget
  _poleDir.copy(poleHintWorld);
  _poleDir.addScaledVector(_toTarget, -_poleDir.dot(_toTarget));
  if (_poleDir.lengthSq() < 1e-6) {
    _poleDir.crossVectors(_toTarget, _up);
    if (_poleDir.lengthSq() < 1e-6) _poleDir.set(1, 0, 0);
  }
  _poleDir.normalize();

  // Compute exact world-space elbow/knee joint position
  _elbowWorld.copy(_aPos)
    .addScaledVector(_toTarget, l1 * cosAngle)
    .addScaledVector(_poleDir, l1 * sinAngle);

  // Prevent unused lint warning for _bendAxis
  _bendAxis.set(0, 0, 0);

  aimBoneToward(upper, lower, _elbowWorld);
  aimBoneToward(lower, end, targetWorld);
}

export class GltfCastLibrary {
  private loader = new GLTFLoader();
  private cache = new Map<CastModelKey, GLTF>();
  private loadingPromise: Promise<void> | null = null;
  private heroKabirPromise: Promise<boolean> | null = null;
  private ready = false;

  isReady(): boolean {
    return this.ready;
  }

  hasHeroKabir(): boolean {
    return this.cache.has("kabir_hero");
  }

  hasModel(key: CastModelKey): boolean {
    return this.cache.has(key);
  }

  preload(): Promise<void> {
    if (this.loadingPromise) return this.loadingPromise;
    this.loadingPromise = Promise.all(
      (Object.keys(MODEL_URLS) as Exclude<CastModelKey, "kabir_hero">[]).map(async (key) => {
        try {
          const gltf = await this.loader.loadAsync(MODEL_URLS[key]);
          gltf.scene.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              const mesh = obj as THREE.Mesh;
              mesh.frustumCulled = false;
              mesh.castShadow = true;
              mesh.receiveShadow = true;
            }
          });
          this.cache.set(key, gltf);
        } catch {
          // Keep procedural fallback if offline or missing asset
        }
      })
    ).then(() => {
      this.ready = this.cache.size > 0;
    });
    return this.loadingPromise;
  }

  /**
   * Independently lazy-loads the CC0 high-detail Kabir hero rig after initial frame/cast load.
   * Never blocks startup or low-tier hardware.
   */
  preloadHeroKabir(): Promise<boolean> {
    if (this.cache.has("kabir_hero")) return Promise.resolve(true);
    if (this.heroKabirPromise) return this.heroKabirPromise;
    this.heroKabirPromise = this.loader
      .loadAsync(HERO_KABIR_URL)
      .then((gltf) => {
        gltf.scene.traverse((obj) => {
          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            mesh.frustumCulled = false;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
          }
        });
        this.cache.set("kabir_hero", gltf);
        return true;
      })
      .catch(() => false);
    return this.heroKabirPromise;
  }

  instantiate(actor: ActorState, allowHeroKabir = false): GltfHumanRig | null {
    const key = selectCastModelForActor(actor, allowHeroKabir && this.cache.has("kabir_hero"));
    if (!key) return null;
    const gltf = this.cache.get(key);
    if (!gltf) return null;

    const root = new THREE.Group();
    root.name = `actor-gltf:${actor.id}`;

    const cloned = SkeletonUtils.clone(gltf.scene);
    const isHeroKabir = key === "kabir_hero";
    const targetHeight = actor.height || 1.72;
    let scale = 1;
    let minY = 0;
    if (isHeroKabir) {
      // Grab3D rig stores bone translations in cm under a 0.01 Armature node;
      // its true skinned standing height is 1.78 m with soles grounded at y = 0.
      scale = targetHeight / 1.78;
      minY = 0;
    } else {
      const box = new THREE.Box3().setFromObject(cloned);
      const rawHeight = Math.max(0.5, box.max.y - box.min.y);
      scale = targetHeight / rawHeight;
      minY = box.min.y;
    }
    cloned.scale.setScalar(scale);
    // Ground soles accurately at y = 0
    cloned.position.y = -minY * scale;
    root.add(cloned);

    const bones: GltfHumanRig["bones"] = {};
    const restPose = new Map<THREE.Object3D, SavedTransform>();
    const isExtra = actor.role !== "lead";

    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.frustumCulled = false;
        mesh.castShadow = actor.role === "lead";
        // Avoid low-res shadow-map self-shadowing triangle acne on the decimated hero scan
        mesh.receiveShadow = !isHeroKabir;

        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const updatedMats = mats.map((orig) => {
          if (!(orig as THREE.MeshStandardMaterial).isMeshStandardMaterial) return orig;
          const m = (orig as THREE.MeshStandardMaterial).clone();
          const mName = m.name || "";
          if (isHeroKabir) {
            // Preserve authentic Grab3D scanned PBR basecolor, normal, metallic & roughness maps!
            // Keep emissive lift gentle & soften decimated normal scale so skin/clothing shade smoothly at night.
            if (m.map) {
              m.emissiveMap = m.map;
            }
            if (m.normalMap) {
              m.normalScale.set(0.4, 0.4);
            }
            m.flatShading = false;
            m.emissive.setHex(0xffffff);
            m.emissiveIntensity = 0.22;
            m.roughness = Math.min(m.roughness, 0.85);
            m.metalness = Math.min(m.metalness, 0.04);
          } else if (mName.startsWith("Face_") || mName.startsWith("Skin_")) {
            if (m.map) {
              m.emissiveMap = m.map;
            }
            m.emissive.copy(m.color);
            m.emissiveIntensity = 0.22;
            m.roughness = Math.min(m.roughness, 0.62);
          } else if (mName.includes("Polo") || mName.includes("Jacket") || mName.includes("Shirt") || mName.includes("Cardigan") || mName.includes("Tee")) {
            if (isExtra) {
              m.map = null;
              m.color.set(actor.garmentColor);
            }
            if (m.map) {
              m.emissiveMap = m.map;
            }
            m.emissive.copy(m.color);
            m.emissiveIntensity = 0.1;
          } else if (mName.includes("Chino") || mName.includes("Jeans")) {
            if (isExtra) {
              m.map = null;
              m.color.set(actor.garmentSecondary);
            }
            if (m.map) {
              m.emissiveMap = m.map;
            }
            m.emissive.copy(m.color);
            m.emissiveIntensity = 0.1;
          }
          return m;
        });
        mesh.material = Array.isArray(mesh.material) ? updatedMats : updatedMats[0];
      }
      const n = obj.name;
      // Support BOTH Vinish bone hierarchy and Mixamo/Grab3D bone hierarchy
      const isTracked =
        n === "Hips" || n === "Spine" || n === "Spine01" || n === "Spine02" || n === "Chest" ||
        n === "Neck" || n === "neck" || n === "Head" ||
        n.startsWith("UpperArm_") || n.startsWith("LowerArm_") || n.startsWith("Hand_") ||
        n.startsWith("UpperLeg_") || n.startsWith("LowerLeg_") || n.startsWith("Foot_") ||
        n === "LeftShoulder" || n === "RightShoulder" ||
        n === "LeftArm" || n === "LeftForeArm" || n === "LeftHand" ||
        n === "RightArm" || n === "RightForeArm" || n === "RightHand" ||
        n === "LeftUpLeg" || n === "LeftLeg" || n === "LeftFoot" ||
        n === "RightUpLeg" || n === "RightLeg" || n === "RightFoot";
      if (isTracked) {
        restPose.set(obj, { pos: obj.position.clone(), quat: obj.quaternion.clone() });
      }
      if (n === "Hips") bones.hips = obj;
      else if (n === "Spine" || n === "Spine01") bones.spine ??= obj;
      else if (n === "Head") bones.head = obj;
      else if (n === "UpperArm_L" || n === "LeftArm") bones.upperArmL = obj;
      else if (n === "LowerArm_L" || n === "LeftForeArm") bones.lowerArmL = obj;
      else if (n === "Hand_L" || n === "LeftHand") bones.handL = obj;
      else if (n === "UpperArm_R" || n === "RightArm") bones.upperArmR = obj;
      else if (n === "LowerArm_R" || n === "RightForeArm") bones.lowerArmR = obj;
      else if (n === "Hand_R" || n === "RightHand") bones.handR = obj;
      else if (n === "UpperLeg_L" || n === "LeftUpLeg") bones.upperLegL = obj;
      else if (n === "LowerLeg_L" || n === "LeftLeg") bones.lowerLegL = obj;
      else if (n === "Foot_L" || n === "LeftFoot") bones.footL = obj;
      else if (n === "UpperLeg_R" || n === "RightUpLeg") bones.upperLegR = obj;
      else if (n === "LowerLeg_R" || n === "RightLeg") bones.lowerLegR = obj;
      else if (n === "Foot_R" || n === "RightFoot") bones.footR = obj;
    });

    const mixer = new THREE.AnimationMixer(cloned);
    const actions: GltfHumanRig["actions"] = {};
    for (const clip of gltf.animations) {
      const lc = clip.name.toLowerCase();
      const mapped: "Idle" | "Walk" | "Run" | null =
        lc === "idle" ? "Idle" : lc === "walk" ? "Walk" : lc === "run" ? "Run" : null;
      if (mapped) {
        const action = mixer.clipAction(clip);
        action.enabled = true;
        action.setLoop(THREE.LoopRepeat, Infinity);
        actions[mapped] = action;
      }
    }

    if (actions.Idle) {
      actions.Idle.play();
      mixer.update(0);
    }

    return {
      isGltf: true,
      actorId: actor.id,
      modelKey: key,
      root,
      modelRoot: cloned,
      mixer,
      actions,
      currentClip: actions.Idle ? "Idle" : null,
      lastPose: null,
      restPose,
      bones,
      baseHeight: targetHeight,
      lastTimeSec: 0
    };
  }
}

function resetRigToRestPose(rig: GltfHumanRig): void {
  for (const [obj, saved] of rig.restPose) {
    obj.position.copy(saved.pos);
    obj.quaternion.copy(saved.quat);
  }
}

export function updateGltfHumanRig(
  rig: GltfHumanRig,
  actor: ActorState,
  timeSec: number,
  ikTargets?: SeatedIkTargets
): void {
  const dt = Math.max(0, Math.min(0.1, timeSec - rig.lastTimeSec));
  rig.lastTimeSec = timeSec;

  const poseChanged = rig.lastPose !== actor.pose;
  rig.lastPose = actor.pose;

  rig.root.position.set(actor.position.x, actor.position.y, actor.position.z);
  rig.root.rotation.set(0, actor.yaw, 0);

  // Reset ALL bones back to rest when leaving sit/injure so ZERO kneeling/splayed rotations ever persist!
  if (poseChanged) {
    resetRigToRestPose(rig);
  }

  const desiredClip: "Idle" | "Walk" | "Run" =
    actor.pose === "jog" ? "Run" : actor.pose === "walk" ? "Walk" : "Idle";

  if (rig.currentClip !== desiredClip || poseChanged) {
    const prev = rig.currentClip ? rig.actions[rig.currentClip] : undefined;
    const next = rig.actions[desiredClip] ?? rig.actions.Idle;
    if (next) {
      if (poseChanged && actor.pose !== "sit") {
        // Hard clean cut from seated to standing so Idle immediately plants both feet flat!
        rig.mixer.stopAllAction();
        next.reset().setEffectiveWeight(1).play();
        rig.mixer.update(0);
      } else {
        next.reset().setEffectiveWeight(1).play();
        if (prev && prev !== next) {
          prev.crossFadeTo(next, 0.2, false);
        }
      }
      rig.currentClip = desiredClip;
    } else if (desiredClip === "Idle") {
      // Models without an Idle clip (e.g. Grab3D hero Kabir) hold clean grounded A-pose with breathing
      rig.mixer.stopAllAction();
      resetRigToRestPose(rig);
      rig.currentClip = "Idle";
    }
  }

  const b = rig.bones;

  if (actor.injured) {
    rig.modelRoot.rotation.set(0, 0, Math.PI / 2);
    rig.modelRoot.position.set(0, 0.16, 0);
    return;
  }

  rig.modelRoot.rotation.set(0, 0, 0);

  if (actor.pose === "sit") {
    // Ground hips cleanly onto seat cushion; reset legs/arms from rest first so IK solves from clean state!
    resetRigToRestPose(rig);
    const hipDrop = rig.modelKey === "kabir_hero"
      ? -0.86
      : actor.seat === "rear_left"
      ? -0.78
      : -0.72;
    rig.modelRoot.position.set(0, hipDrop, -0.02);
    rig.root.updateMatrixWorld(true);

    _fwd.set(Math.sin(actor.yaw), 0, Math.cos(actor.yaw));
    _right.set(-Math.cos(actor.yaw), 0, Math.sin(actor.yaw));

    // Seated legs via 2-bone IK to footwell positions ahead of seat (never sticking outside jeep!)
    if (b.upperLegL && b.lowerLegL && b.footL && b.upperLegR && b.lowerLegR && b.footR) {
      _kneePole.copy(_fwd).multiplyScalar(0.9).addScaledVector(_up, 0.65);
      b.upperLegL.getWorldPosition(_aPos);
      _ankleL.copy(_aPos).addScaledVector(_fwd, 0.34).addScaledVector(_up, -0.44);
      solveTwoBoneIK(b.upperLegL, b.lowerLegL, b.footL, _ankleL, _kneePole);

      b.upperLegR.getWorldPosition(_aPos);
      _ankleR.copy(_aPos).addScaledVector(_fwd, 0.34).addScaledVector(_up, -0.44);
      solveTwoBoneIK(b.upperLegR, b.lowerLegR, b.footR, _ankleR, _kneePole);
    }

    // Subtle natural torso lean/head gaze
    if (b.head) {
      b.head.rotation.y = actor.gazeYaw + Math.sin(timeSec * 0.85 + actor.breathPhase) * 0.06;
      b.head.rotation.x = actor.gazePitch;
    }

    // Arms via exact world-space 2-bone IK!
    if (b.upperArmL && b.lowerArmL && b.handL && b.upperArmR && b.lowerArmR && b.handR) {
      // Natural elbow poles: down, slightly back, and slightly outward so elbows stay inside jeep tub
      _poleL.copy(_up).multiplyScalar(-0.85).addScaledVector(_fwd, -0.45).addScaledVector(_right, -0.25);
      _poleR.copy(_up).multiplyScalar(-0.85).addScaledVector(_fwd, -0.45).addScaledVector(_right, 0.25);

      if (actor.seat === "driver" && ikTargets?.wheelLeftWorld && ikTargets?.wheelRightWorld) {
        _targetL.copy(ikTargets.wheelLeftWorld);
        _targetR.copy(ikTargets.wheelRightWorld);

        // Signature mirror-adjust gesture blends left hand smoothly to the rearview mirror!
        if (ikTargets.mirrorWorld && ikTargets.mirrorBlend && ikTargets.mirrorBlend > 0.001) {
          _targetL.lerp(ikTargets.mirrorWorld, ikTargets.mirrorBlend);
        }
        // Two-taps beat dips right hand slightly downward on the wheel rim
        if (ikTargets.tapOffset) {
          _targetR.y -= ikTargets.tapOffset;
        }
      } else {
        // Passengers: rest hands comfortably in their own lap inside the jeep!
        const hipOrigin = b.hips ?? rig.root;
        hipOrigin.getWorldPosition(_aPos);
        _lapL.copy(_aPos).addScaledVector(_fwd, 0.28).addScaledVector(_right, -0.10).addScaledVector(_up, 0.08);
        _lapR.copy(_aPos).addScaledVector(_fwd, 0.28).addScaledVector(_right, 0.10).addScaledVector(_up, 0.08);
        _targetL.copy(_lapL);
        _targetR.copy(_lapR);
      }

      solveTwoBoneIK(b.upperArmL, b.lowerArmL, b.handL, _targetL, _poleL);
      solveTwoBoneIK(b.upperArmR, b.lowerArmR, b.handR, _targetR, _poleR);
    }
    return;
  }

  // On foot: grounded at y = 0, full skeletal animation clip driving Idle / Walk / Run!
  rig.modelRoot.position.set(0, 0, 0);
  if (desiredClip === "Idle" && !rig.actions.Idle) {
    // Natural relaxed idle arms + gentle breathing for hero rig without an Idle clip
    resetRigToRestPose(rig);
    if (b.upperArmL && b.lowerArmL && b.upperArmR && b.lowerArmR) {
      b.hips?.getWorldPosition(_aPos);
      _fwd.set(Math.sin(actor.yaw), 0, Math.cos(actor.yaw));
      _right.set(-Math.cos(actor.yaw), 0, Math.sin(actor.yaw));
      // Relaxed arms alongside hips
      if (b.handL && b.handR) {
        _targetL.copy(_aPos).addScaledVector(_right, -0.26).addScaledVector(_fwd, 0.04).addScaledVector(_up, -0.10);
        _targetR.copy(_aPos).addScaledVector(_right, 0.26).addScaledVector(_fwd, 0.04).addScaledVector(_up, -0.10);
        _poleL.copy(_right).multiplyScalar(-0.6).addScaledVector(_fwd, -0.4);
        _poleR.copy(_right).multiplyScalar(0.6).addScaledVector(_fwd, -0.4);
        solveTwoBoneIK(b.upperArmL, b.lowerArmL, b.handL, _targetL, _poleL);
        solveTwoBoneIK(b.upperArmR, b.lowerArmR, b.handR, _targetR, _poleR);
      }
    }
    if (b.spine) {
      b.spine.rotation.x += Math.sin(timeSec * 1.6 + actor.breathPhase) * 0.018;
    }
  } else {
    rig.mixer.update(dt);
  }

  // Idle clip has NO tracks for LowerLeg/Foot — keep them explicitly locked to rest pose
  // so knees never stay bent or soles lifted after exiting the jeep!
  if (desiredClip === "Idle") {
    for (const limb of [b.lowerLegL, b.lowerLegR, b.footL, b.footR]) {
      if (!limb) continue;
      const saved = rig.restPose.get(limb);
      if (saved) limb.quaternion.copy(saved.quat);
    }
  }

  if (b.head) {
    b.head.rotation.y += actor.gazeYaw * 0.45;
    b.head.rotation.x += actor.gazePitch * 0.35;
  }
}
