import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import type { ActorState } from "../contracts";

export type CastModelKey = "man" | "woman" | "older";

const MODEL_URLS: Record<CastModelKey, string> = {
  man: "./models/man-in-polo-shirt.glb",
  woman: "./models/woman-in-denim-jacket.glb",
  older: "./models/older-man-in-cardigan.glb"
};

export interface GltfHumanRig {
  isGltf: true;
  actorId: string;
  root: THREE.Group;
  modelRoot: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Partial<Record<"Idle" | "Walk" | "Run", THREE.AnimationAction>>;
  currentClip: "Idle" | "Walk" | "Run" | null;
  bones: {
    hips?: THREE.Object3D;
    spine?: THREE.Object3D;
    head?: THREE.Object3D;
    upperArmL?: THREE.Object3D;
    lowerArmL?: THREE.Object3D;
    upperArmR?: THREE.Object3D;
    lowerArmR?: THREE.Object3D;
    upperLegL?: THREE.Object3D;
    lowerLegL?: THREE.Object3D;
    upperLegR?: THREE.Object3D;
    lowerLegR?: THREE.Object3D;
  };
  baseHeight: number;
  lastTimeSec: number;
}

export function selectCastModelForActor(actor: ActorState): CastModelKey | null {
  // Keep sleeping figures & protected children on dedicated horizontal razai/mat rigs
  // so every grounded sleep pose & child proportion stays faithful without clipping.
  if (actor.pose === "sleep" || actor.ageGroup === "child") return null;
  if (actor.id === "lead.kabir") return "man";
  if (actor.id === "lead.meera") return "woman";
  if (actor.id === "lead.raghu") return "older";
  if (actor.gender === "woman") return "woman";
  if (actor.ageGroup === "older") return "older";
  return "man";
}

export class GltfCastLibrary {
  private loader = new GLTFLoader();
  private cache = new Map<CastModelKey, GLTF>();
  private loadingPromise: Promise<void> | null = null;
  private ready = false;
  private failed = false;

  isReady(): boolean {
    return this.ready;
  }

  hasModel(key: CastModelKey): boolean {
    return this.cache.has(key);
  }

  preload(): Promise<void> {
    if (this.loadingPromise) return this.loadingPromise;
    this.loadingPromise = Promise.all(
      (Object.keys(MODEL_URLS) as CastModelKey[]).map(async (key) => {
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
          this.failed = true;
        }
      })
    ).then(() => {
      this.ready = this.cache.size > 0;
      if (this.failed && this.cache.size === 0) {
        this.ready = false;
      }
    });
    return this.loadingPromise;
  }

  instantiate(actor: ActorState): GltfHumanRig | null {
    const key = selectCastModelForActor(actor);
    if (!key) return null;
    const gltf = this.cache.get(key);
    if (!gltf) return null;

    const root = new THREE.Group();
    root.name = `actor-gltf:${actor.id}`;

    const cloned = SkeletonUtils.clone(gltf.scene);
    const box = new THREE.Box3().setFromObject(cloned);
    const rawHeight = Math.max(0.5, box.max.y - box.min.y);
    const targetHeight = actor.height || 1.72;
    const scale = targetHeight / rawHeight;
    cloned.scale.setScalar(scale);
    // Ground soles accurately at y = 0
    cloned.position.y = -box.min.y * scale;
    root.add(cloned);

    const bones: GltfHumanRig["bones"] = {};
    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.frustumCulled = false;
        mesh.castShadow = actor.role === "lead";
        mesh.receiveShadow = true;
      }
      const n = obj.name;
      if (n === "Hips") bones.hips = obj;
      else if (n === "Spine") bones.spine = obj;
      else if (n === "Head") bones.head = obj;
      else if (n === "UpperArm_L") bones.upperArmL = obj;
      else if (n === "LowerArm_L") bones.lowerArmL = obj;
      else if (n === "UpperArm_R") bones.upperArmR = obj;
      else if (n === "LowerArm_R") bones.lowerArmR = obj;
      else if (n === "UpperLeg_L") bones.upperLegL = obj;
      else if (n === "LowerLeg_L") bones.lowerLegL = obj;
      else if (n === "UpperLeg_R") bones.upperLegR = obj;
      else if (n === "LowerLeg_R") bones.lowerLegR = obj;
    });

    const mixer = new THREE.AnimationMixer(cloned);
    const actions: GltfHumanRig["actions"] = {};
    for (const clip of gltf.animations) {
      if (clip.name === "Idle" || clip.name === "Walk" || clip.name === "Run") {
        const action = mixer.clipAction(clip);
        action.enabled = true;
        action.setLoop(THREE.LoopRepeat, Infinity);
        actions[clip.name] = action;
      }
    }

    const idle = actions.Idle;
    if (idle) {
      idle.play();
    }

    return {
      isGltf: true,
      actorId: actor.id,
      root,
      modelRoot: cloned,
      mixer,
      actions,
      currentClip: idle ? "Idle" : null,
      bones,
      baseHeight: targetHeight,
      lastTimeSec: 0
    };
  }
}

export function updateGltfHumanRig(rig: GltfHumanRig, actor: ActorState, timeSec: number): void {
  const dt = Math.max(0, Math.min(0.1, timeSec - rig.lastTimeSec));
  rig.lastTimeSec = timeSec;

  rig.root.position.set(actor.position.x, actor.position.y, actor.position.z);
  rig.root.rotation.y = actor.yaw;

  // Determine animation clip
  const desiredClip: "Idle" | "Walk" | "Run" =
    actor.pose === "jog" ? "Run" : actor.pose === "walk" ? "Walk" : "Idle";

  if (rig.currentClip !== desiredClip) {
    const prev = rig.currentClip ? rig.actions[rig.currentClip] : undefined;
    const next = rig.actions[desiredClip] ?? rig.actions.Idle;
    if (next) {
      next.reset().setEffectiveWeight(1).play();
      if (prev && prev !== next) {
        prev.crossFadeTo(next, 0.22, false);
      }
      rig.currentClip = desiredClip;
    }
  }

  // Advance mixer for natural breathing, idle sway, walking, and jogging
  rig.mixer.update(actor.pose === "sit" ? dt * 0.45 : dt);

  const b = rig.bones;
  if (actor.injured) {
    rig.modelRoot.rotation.set(0, 0, Math.PI / 2);
    rig.modelRoot.position.y = 0.16;
    return;
  }

  rig.modelRoot.rotation.set(0, 0, 0);

  if (actor.pose === "sit") {
    // Ground hips cleanly onto jeep seat cushion with heads & shoulders clearly visible above the dash
    rig.modelRoot.position.y = actor.seat === "rear_left" ? -0.78 : actor.seat === "front_passenger" ? -0.72 : -0.74;
    rig.modelRoot.position.z = actor.seat === "rear_left" ? -0.06 : -0.03;

    if (b.upperLegL) { b.upperLegL.rotation.set(-1.46, 0, 0.05); }
    if (b.upperLegR) { b.upperLegR.rotation.set(-1.46, 0, -0.05); }
    if (b.lowerLegL) { b.lowerLegL.rotation.set(1.36, 0, 0); }
    if (b.lowerLegR) { b.lowerLegR.rotation.set(1.36, 0, 0); }

    if (actor.seat === "driver") {
      // Hands raised forward gripping the steering wheel rim naturally
      if (b.upperArmL) b.upperArmL.rotation.set(-1.12, 0.14, -0.36);
      if (b.lowerArmL) b.lowerArmL.rotation.set(-0.38, 0, 0);
      if (b.upperArmR) b.upperArmR.rotation.set(-1.12, -0.14, 0.36);
      if (b.lowerArmR) b.lowerArmR.rotation.set(-0.38, 0, 0);
    } else {
      // Relaxed passenger pose resting arms comfortably on lap / knees
      if (b.upperArmL) b.upperArmL.rotation.set(-0.68, 0.1, -0.28);
      if (b.lowerArmL) b.lowerArmL.rotation.set(-0.68, 0, 0);
      if (b.upperArmR) b.upperArmR.rotation.set(-0.68, -0.1, 0.28);
      if (b.lowerArmR) b.lowerArmR.rotation.set(-0.68, 0, 0);
    }

    if (b.head) {
      b.head.rotation.y = actor.gazeYaw + Math.sin(timeSec * 0.85 + actor.breathPhase) * 0.07;
      b.head.rotation.x = actor.gazePitch;
    }
  } else {
    rig.modelRoot.position.y = 0;
    rig.modelRoot.position.z = 0;
    if (b.head) {
      b.head.rotation.y = actor.gazeYaw * 0.6;
      b.head.rotation.x = actor.gazePitch * 0.5;
    }
  }
}
