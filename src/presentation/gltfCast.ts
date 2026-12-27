import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import type { ActorState } from "../contracts";
import { addCityLight } from "./gfx/surfaces";

const MODELS = {
  kabir_hero: { file: "kabir-hero", height: 1.78, fallback: "man" },
  meera: { file: "meera", height: 1.70, fallback: "woman" },
  raghu: { file: "raghu", height: 1.80, fallback: "older" },
  commuter: { file: "commuter", height: 1.80, fallback: "man" },
  traveller: { file: "traveller", height: 1.72, fallback: "woman" }
} as const;
const FALLBACK = { man: "man-in-polo-shirt", woman: "woman-in-denim-jacket", older: "older-man-in-cardigan" };
export type CastModelKey = keyof typeof MODELS;

export interface SeatedIkTargets {
  wheelLeftWorld?: THREE.Vector3;
  wheelRightWorld?: THREE.Vector3;
  mirrorWorld?: THREE.Vector3;
  mirrorBlend?: number;
  tapOffset?: number;
  wink?: number;
  speaking?: boolean;
  /** Full body orientation for riders in a tilting vehicle. */
  rootQuat?: THREE.Quaternion;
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
  face?: THREE.Mesh;
  hipDrop: number;
  groundY: number;
  headOffset: THREE.Quaternion;
  lastTimeSec: number;
}

export function selectCastModelForActor(actor: ActorState): CastModelKey | null {
  // Keep sleeping figures & protected children on dedicated horizontal razai/mat rigs
  // so every grounded sleep pose & child proportion stays faithful without clipping.
  if (actor.pose === "sleep" || actor.ageGroup === "child") return null;
  if (actor.id === "lead.kabir") return "kabir_hero";
  if (actor.id === "lead.meera") return "meera";
  if (actor.id === "lead.raghu") return "raghu";
  return actor.gender === "woman" ? "traveller" : "commuter";
}

// Reusable scratch math objects (zero per-frame allocations)
const _gaze = new THREE.Euler();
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

const recoloredTextureCache = new Map<string, THREE.Texture>();

// Recolor only saturated red jacket texels into a small set of cached CanvasTextures (zero extra GLSL shaders!).
// Preserves skin, hair, face, jeans, and backpack while breaking up cloned red-jacket walkers.
const JACKET_PALETTE = [
  { name: "teal", r: 0.24, g: 0.54, b: 0.58 },
  { name: "ochre", r: 0.72, g: 0.56, b: 0.24 },
  { name: "indigo", r: 0.28, g: 0.36, b: 0.62 },
  { name: "olive", r: 0.38, g: 0.48, b: 0.30 }
] as const;

function getRecoloredWalkerTexture(
  key: CastModelKey,
  srcMap: THREE.Texture | null,
  actorId: string
): THREE.Texture | null {
  if (!srcMap || key !== "commuter" || typeof document === "undefined") return srcMap;
  let hash = 0;
  for (let i = 0; i < actorId.length; i++) hash = (hash * 31 + actorId.charCodeAt(i)) | 0;
  const idx = Math.abs(hash) % (JACKET_PALETTE.length + 1);
  if (idx === JACKET_PALETTE.length) return srcMap; // keep 1 in 5 in original crimson jacket
  const target = JACKET_PALETTE[idx];
  const cacheKey = `${key}:${target.name}`;
  const cached = recoloredTextureCache.get(cacheKey);
  if (cached) return cached;

  const img = srcMap.image as HTMLImageElement | HTMLCanvasElement | ImageBitmap | undefined;
  const w = img && "width" in img ? img.width : 0;
  const h = img && "height" in img ? img.height : 0;
  if (!img || w < 8 || h < 8) return srcMap;

  const scale = Math.min(1, 512 / Math.max(w, h));
  const cw = Math.max(8, Math.round(w * scale));
  const ch = Math.max(8, Math.round(h * scale));
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return srcMap;
  ctx.drawImage(img as CanvasImageSource, 0, 0, cw, ch);
  const frame = ctx.getImageData(0, 0, cw, ch);
  const d = frame.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    // Isolate vivid crimson jacket pixels only; leave warm skin tones, dark hair, jeans & pack untouched
    if (r > 70 && r > g * 2.05 && r > b * 1.95) {
      const lum = (r * 0.65 + g * 0.25 + b * 0.1) * 0.0046;
      const mix = Math.min(1, (r / Math.max(g, 1) - 2.05) * 0.75);
      d[i] = Math.min(255, Math.round(r * (1 - mix) + target.r * lum * 255 * mix));
      d[i + 1] = Math.min(255, Math.round(g * (1 - mix) + target.g * lum * 255 * mix));
      d[i + 2] = Math.min(255, Math.round(b * (1 - mix) + target.b * lum * 255 * mix));
    }
  }
  ctx.putImageData(frame, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = srcMap.flipY;
  tex.colorSpace = srcMap.colorSpace;
  tex.needsUpdate = true;
  recoloredTextureCache.set(cacheKey, tex);
  return tex;
}

export class GltfCastLibrary {
  private loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private cache = new Map<CastModelKey, { gltf: GLTF; scanned: boolean }>();
  private failed = new Set<CastModelKey>();
  private requests = new Map<string, Promise<GLTF>>();

  hasModel(key: CastModelKey): boolean {
    return this.cache.has(key);
  }

  isFailed(key: CastModelKey): boolean {
    return this.failed.has(key);
  }

  private load(file: string): Promise<GLTF> {
    const pending = this.requests.get(file);
    if (pending) return pending;
    const request = this.loader.loadAsync(`./models/${file}.glb`);
    this.requests.set(file, request);
    return request;
  }

  /** Just the driver, for the home-page backdrop. */
  async preloadHero(): Promise<void> {
    try {
      const gltf = await this.load(MODELS.kabir_hero.file);
      this.cache.set("kabir_hero", { gltf, scanned: true });
    } catch {
      this.requests.delete(MODELS.kabir_hero.file);
    }
  }

  async preload(onReady: (key: CastModelKey) => void): Promise<void> {
    const loadModel = async (key: CastModelKey) => {
      const model = MODELS[key];
      try {
        this.cache.set(key, { gltf: await this.load(model.file), scanned: true });
      } catch {
        try {
          this.cache.set(key, { gltf: await this.load(FALLBACK[model.fallback]), scanned: false });
        } catch {
          this.failed.add(key);
          onReady(key);
          return; // Keep the procedural rig if both files fail.
        }
      }
      onReady(key);
    };
    await Promise.all([loadModel("kabir_hero"), loadModel("meera"), loadModel("raghu")]);
    await Promise.all([loadModel("commuter"), loadModel("traveller")]);
  }

  instantiate(actor: ActorState): GltfHumanRig | null {
    const key = selectCastModelForActor(actor);
    if (!key) return null;
    const entry = this.cache.get(key);
    if (!entry) return null;
    const { gltf, scanned } = entry;
    let face: THREE.Mesh | undefined;

    const root = new THREE.Group();
    root.name = `actor-gltf:${actor.id}`;

    const cloned = SkeletonUtils.clone(gltf.scene);
    const targetHeight = actor.height || 1.72;
    let scale = 1;
    let minY = 0;
    if (scanned) {
      // Grab3D rig stores bone translations in cm under a 0.01 Armature node;
      // use the original bind dimensions before mesh quantization.
      scale = targetHeight / MODELS[key].height;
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
        if (mesh.morphTargetDictionary?.jawOpen !== undefined) face = mesh;
        mesh.frustumCulled = false;
        mesh.castShadow = actor.role === "lead";
        // Avoid low-res shadow-map self-shadowing triangle acne on the decimated hero scan
        mesh.receiveShadow = !scanned;

        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const updatedMats = mats.map((orig) => {
          if (!(orig as THREE.MeshStandardMaterial).isMeshStandardMaterial) return orig;
          const src = orig as THREE.MeshStandardMaterial;
          const mName = src.name || "";

          // Phase 24 & 26: Non-lead scanned street walkers use lightweight MeshLambertMaterial
          // with cached jacket-recolored CanvasTextures (zero extra GLSL shaders, no cloned red-jacket crowd).
          if (scanned && isExtra) {
            const walkerMap = getRecoloredWalkerTexture(key, src.map ?? null, actor.id);
            const tint = key === "commuter"
              ? new THREE.Color("#ffffff")
              : new THREE.Color("#ffffff").lerp(new THREE.Color(actor.garmentColor), 0.22);
            const lambert = new THREE.MeshLambertMaterial({
              map: walkerMap,
              color: tint,
              emissive: new THREE.Color("#ffffff"),
              emissiveMap: walkerMap,
              emissiveIntensity: 0.07
            });
            lambert.name = mName || `${key}_walker`;
            addCityLight(lambert, 1.2);
            return lambert;
          }

          const m = src.clone();
          if (scanned) {
            // Hero leads keep full PBR MeshStandardMaterial (basecolor, normal, roughness, facial morphs)!
            if (m.map) {
              m.emissiveMap = m.map;
            }
            if (m.normalMap) {
              m.normalScale.set(0.4, 0.4);
            }
            m.flatShading = false;
            m.emissive.setHex(0xffffff);
            m.emissiveIntensity = 0.07;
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
          addCityLight(m, 1.2);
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

    return {
      isGltf: true,
      actorId: actor.id,
      modelKey: key,
      root,
      modelRoot: cloned,
      mixer,
      actions,
      currentClip: null,
      lastPose: null,
      restPose,
      bones,
      face,
      hipDrop: bones.hips ? 0.115 - bones.hips.getWorldPosition(_aPos).y : -0.76,
      groundY: -minY * scale,
      headOffset: new THREE.Quaternion(),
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

  const wasSeated = rig.lastPose === "sit";
  const first = rig.lastPose === null;
  rig.lastPose = actor.pose;
  rig.root.position.set(actor.position.x, actor.position.y, actor.position.z);
  if (ikTargets?.rootQuat) rig.root.quaternion.copy(ikTargets.rootQuat);
  else rig.root.rotation.set(0, actor.yaw, 0);
  const b = rig.bones;

  // Remove last frame's additive gaze even when the mixer skips an unchanged track.
  if (b.head) b.head.quaternion.multiply(rig.headOffset.invert());
  rig.headOffset.identity();
  const weights = rig.face?.morphTargetInfluences;
  const targets = rig.face?.morphTargetDictionary;
  if (weights && targets) {
    const phase = (timeSec + actor.breathPhase * 0.43) % 4.7;
    const blink = Math.max(0, 1 - Math.abs(phase - 2.6) / 0.095);
    weights[targets.blinkLeft] = blink;
    weights[targets.blinkRight] = Math.max(blink, ikTargets?.wink ?? 0);
    const jaw = ikTargets?.speaking ? 0.46 + 0.28 * Math.sin(timeSec * 27) + 0.2 * Math.sin(timeSec * 13) : 0;
    weights[targets.jawOpen] = THREE.MathUtils.damp(weights[targets.jawOpen], jaw, 24, dt);
  }

  if (actor.injured) {
    // Realistic knockback tumble -> grounded side-rest animation (never snaps straight through floor)
    const tImp = actor.impactTime ?? 1.2;
    const fallBlend = Math.min(1, tImp / 0.48);
    const easeFall = 1 - Math.pow(1 - fallBlend, 2);
    const spinRoll = actor.impactVel
      ? (actor.impactSpin ?? 2.4) * Math.min(tImp, 0.7) * 0.85
      : 0;
    rig.mixer.stopAllAction();
    rig.currentClip = null;
    resetRigToRestPose(rig);
    rig.modelRoot.rotation.set(
      -0.35 * (1 - easeFall),
      spinRoll * 0.45,
      easeFall * (Math.PI / 2)
    );
    rig.modelRoot.position.set(0, Math.max(0.14, 0.14 + (1 - easeFall) * 0.25), 0);
    // Natural splayed limbs on impact & rest
    if (b.upperArmL) b.upperArmL.rotateZ(-0.55 * easeFall);
    if (b.upperArmR) b.upperArmR.rotateZ(0.45 * easeFall);
    if (b.lowerLegL) b.lowerLegL.rotateX(0.32 * easeFall);
    if (b.lowerLegR) b.lowerLegR.rotateX(-0.18 * easeFall);
    return;
  }

  rig.modelRoot.rotation.set(0, 0, 0);

  if (actor.pose === "sit") {
    if (!wasSeated) {
      rig.mixer.stopAllAction();
      rig.currentClip = null;
    }
    resetRigToRestPose(rig);
    rig.modelRoot.position.set(0, rig.hipDrop, -0.02);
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

    // Subtle natural torso breathing & head gaze anticipation
    const breath = Math.sin(timeSec * 1.45 + actor.breathPhase);
    if (b.spine) {
      b.spine.rotateX(breath * 0.018 + actor.gazePitch * 0.25);
      b.spine.rotateZ(Math.sin(timeSec * 0.72 + actor.breathPhase) * 0.012);
    }
    if (b.head) {
      const seatBias = actor.seat === "front_passenger" ? -0.10 : actor.seat === "rear_left" ? 0.14 : 0;
      b.head.rotateY(actor.gazeYaw + seatBias + Math.sin(timeSec * 0.85 + actor.breathPhase) * 0.075 + (ikTargets?.mirrorBlend ?? 0) * 0.24);
      b.head.rotateX(actor.gazePitch + breath * 0.016);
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
        // Passengers: relaxed, slightly staggered hand placement in their own lap inside the jeep
        const hipOrigin = b.hips ?? rig.root;
        hipOrigin.getWorldPosition(_aPos);
        const reach = actor.seat === "front_passenger" ? 0.30 : 0.25;
        const spread = actor.seat === "front_passenger" ? 0.11 : 0.09;
        _lapL.copy(_aPos).addScaledVector(_fwd, reach).addScaledVector(_right, -spread).addScaledVector(_up, 0.08 + breath * 0.008);
        _lapR.copy(_aPos).addScaledVector(_fwd, reach - 0.02).addScaledVector(_right, spread).addScaledVector(_up, 0.075 - breath * 0.006);
        _targetL.copy(_lapL);
        _targetR.copy(_lapR);
      }

      solveTwoBoneIK(b.upperArmL, b.lowerArmL, b.handL, _targetL, _poleL);
      solveTwoBoneIK(b.upperArmR, b.lowerArmR, b.handR, _targetR, _poleR);
    }
    return;
  }

  rig.modelRoot.position.set(0, rig.groundY, 0);
  const desired = actor.pose === "jog" ? "Run" : actor.pose === "walk" ? "Walk" : "Idle";
  const next = rig.actions[desired] ?? rig.actions.Idle;
  if (next && rig.currentClip !== desired) {
    const prev = rig.currentClip ? rig.actions[rig.currentClip] : undefined;
    if (wasSeated || first) {
      rig.mixer.stopAllAction();
      resetRigToRestPose(rig);
    }
    next.reset().setEffectiveWeight(1).play();
    if (prev && prev !== next) prev.crossFadeTo(next, 0.18, false);
    if (first) next.time = actor.breathPhase % next.getClip().duration;
    rig.currentClip = desired;
  }
  if (next && desired !== "Idle") {
    const speed = Math.hypot(actor.velocity.x, actor.velocity.z);
    const forward = actor.velocity.x * Math.sin(actor.yaw) + actor.velocity.z * Math.cos(actor.yaw);
    const pace = speed > 0 ? THREE.MathUtils.clamp(speed / (desired === "Run" ? 4.3 : 1.65), 0.55, 1.75) : 1;
    next.timeScale = forward < -0.1 ? -pace : pace;
  }
  rig.mixer.update(dt);
  if (b.head) {
    const idleLook = desired === "Idle" ? Math.sin(timeSec * 0.6 + actor.breathPhase) * 0.11 : Math.sin(timeSec * 0.9 + actor.breathPhase) * 0.04;
    rig.headOffset.setFromEuler(_gaze.set(actor.gazePitch * 0.35, actor.gazeYaw * 0.45 + idleLook, 0));
    b.head.quaternion.multiply(rig.headOffset);
  }
}
