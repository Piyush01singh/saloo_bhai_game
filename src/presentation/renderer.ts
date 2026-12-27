import * as THREE from "three";
import { JEEP_SEAT_OFFSETS } from "../systems/actors";
import { GpuTimer } from "../platform/gpuTimer";
import type { SceneDef, QualityTier, RendererPort, SimulationSnapshot } from "../contracts";
import { jeepObstructsView } from "../systems/actors";
import { buildHumanRig, updateHumanRig, type HumanRig } from "./humanBuilder";
import { GltfCastLibrary, selectCastModelForActor, updateGltfHumanRig, type GltfHumanRig } from "./gltfCast";
import { buildContactShadows, EffectsSystem } from "./effects";
import { CameraRig, firstSolidHit } from "./gfx/cameraRig";
import { REFLECT_LAYER } from "./gfx/common";
import { FOG_COLOR, FOG_DENSITY, installHeightFog } from "./gfx/fog";
import { LampLightPool } from "./gfx/lamps";
import { MENU_SPOT, MenuStage } from "./gfx/menu";
import { VehicleFxPool } from "./gfx/vehicleKit";
import { PostPipeline } from "./gfx/post";
import { PropRenderer } from "./gfx/props";
import { GroundReflection } from "./gfx/reflection";
import { buildSkyEnvironment, createSkyDome, createSkyline, MOON_DIR } from "./gfx/sky";
import { loadSurfaceTextures, worldUniforms } from "./gfx/surfaces";
import { buildNoorabadEnvironment, type NoorabadSceneRefs } from "./sceneBuilder";
import {
  buildJeepVisual,
  setJeepVisualPaint,
  buildPursuitUnitMesh,
  buildTrafficMesh,
  buildWildlifeMesh,
  updateJeepVisual,
  type JeepVisual
} from "./vehicleBuilder";

export class NoorabadRenderer implements RendererPort {
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private env: NoorabadSceneRefs;
  private jeepVis: JeepVisual;
  private castLib = new GltfCastLibrary();
  private contactShadows = buildContactShadows();
  private contactMatrix = new THREE.Matrix4();
  private fx = new EffectsSystem();
  private seenInjuredEntities = new Set<string>();
  private envMapTex: THREE.Texture | null = null;
  private post: PostPipeline | null = null;
  private reflection = new GroundReflection();
  private rig = new CameraRig();
  private sky = createSkyDome();
  private skyline = createSkyline();
  private lampPool: LampLightPool;
  private propRenderer = new PropRenderer();
  private vehicleFx = new VehicleFxPool();
  private menu: MenuStage;
  private menuDriver: GltfHumanRig | null = null;
  private menuHeroRequested = false;
  private menuActive = false;
  private actorGroup = new THREE.Group();
  private dynamicGroup = new THREE.Group();
  private focusPoint = new THREE.Vector3();
  private desiredPos = new THREE.Vector3();
  private desiredTarget = new THREE.Vector3();
  private anchor = new THREE.Vector3();
  private jeepQuat = new THREE.Quaternion();
  private vehicleLift = 0;
  private swing = 0;
  private boom = new THREE.Vector3();
  private probe = new THREE.Vector3();
  private humanRigs = new Map<string, HumanRig | GltfHumanRig>();
  private trafficMeshes = new Map<string, THREE.Group>();
  private wildlifeMeshes = new Map<string, THREE.Group>();
  private pursuitMeshes = new Map<string, THREE.Group>();
  private container: HTMLElement | null = null;
  private orbitYaw = 0;
  private orbitPitch = 0.28;
  private lastCamPos = new THREE.Vector3(0, 4.2, 4.5);
  private lastCamTarget = new THREE.Vector3(0, 1.1, 14);
  private renderScale = 1.0;
  private currentTier: QualityTier = "medium";
  private reducedShake = false;
  private unsupported = false;
  private shot: SceneDef["cameraPreset"] | undefined;
  private sceneTime = 0;
  private lastFrameTime = 0;
  private speaker = "";
  private pendingRigs = new Map<string, ReturnType<typeof selectCastModelForActor>>();
  private moonLight: THREE.DirectionalLight;
  private lastView = "";
  private physicsBackend: "rapier" | "fallback" = "fallback";
  private castStreamingStarted = false;
  private upgradeQueue = new Set<string>();
  private gpuTimer: GpuTimer | null = null;
  /** Measured cost of the last frame; null until the GPU has reported one. */
  workMs: number | null = null;
  private camFwd = new THREE.Vector3();
  private wheel10World = new THREE.Vector3();
  private wheel2World = new THREE.Vector3();
  private seatWorld = new THREE.Vector3();
  private mirrorWorld = new THREE.Vector3();

  setPhysicsBackend(backend: "rapier" | "fallback"): void {
    this.physicsBackend = backend;
  }

  ensureCastLoaded(): void {
    if (this.castStreamingStarted) return;
    this.castStreamingStarted = true;
    // Stream leads first, then shared street walkers; stagger GLB rig creation 1/frame in render().
    void this.castLib.preload((key) => {
      for (const [id, pending] of this.pendingRigs) {
        if (pending !== key) continue;
        this.upgradeQueue.add(id);
      }
    });
  }

  setShot(scene: SceneDef | null, elapsed: number, speaker = ""): void {
    this.shot = scene?.cameraPreset;
    this.sceneTime = elapsed;
    this.speaker = speaker;
  }

  constructor() {
    installHeightFog();
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY);
    this.camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.25, 300);

    // Cool overcast skylight above, warm street bounce below; the lamps do the rest.
    const hemi = new THREE.HemisphereLight("#7f9ccc", "#5a4436", 0.95);
    hemi.layers.enable(REFLECT_LAYER);
    this.scene.add(hemi);

    const moon = new THREE.DirectionalLight("#a9c4f0", 0.95);
    moon.layers.enable(REFLECT_LAYER);
    moon.castShadow = true;
    moon.shadow.normalBias = 0.035;
    moon.shadow.bias = -0.0002;
    moon.shadow.radius = 2;
    moon.shadow.mapSize.set(1024, 1024);
    moon.shadow.camera.near = 4;
    moon.shadow.camera.far = 90;
    const sc = 24;
    moon.shadow.camera.left = -sc;
    moon.shadow.camera.right = sc;
    moon.shadow.camera.top = sc;
    moon.shadow.camera.bottom = -sc;
    this.moonLight = moon;
    this.scene.add(moon, moon.target);

    this.env = buildNoorabadEnvironment();
    this.lampPool = new LampLightPool(this.env.lamps);
    this.menu = new MenuStage();
    this.scene.add(this.env.root, this.sky, this.skyline, ...this.lampPool.lights);
    this.dynamicGroup.add(this.propRenderer.group, this.vehicleFx.group);
    this.scene.add(this.actorGroup, this.dynamicGroup, this.menu.group);
    this.scene.add(this.fx.group, this.contactShadows);

    this.jeepVis = buildJeepVisual();
    this.scene.add(this.jeepVis.root);
    // Cast streaming is deferred until gameplay starts via ensureCastLoaded() (zero pre-Play GLB transfer!)
  }

  mount(container: HTMLElement): void {
    this.container = container;
    try {
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl2", { antialias: false, powerPreference: "high-performance" });
      if (!gl) {
        this.unsupported = true;
        container.innerHTML = `<div class="compat-error"><h2>WebGL2 Required</h2><p>Reel Run — Aakhri Show requires a browser with WebGL2 support. Please update your browser or enable hardware acceleration.</p></div>`;
        return;
      }
      this.renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: false, powerPreference: "high-performance" });
      this.gpuTimer = new GpuTimer(gl);
      this.renderer.info.autoReset = false;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.0) * this.renderScale);
      this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
      this.envMapTex = buildSkyEnvironment(this.renderer);
      this.scene.environment = this.envMapTex;
      this.scene.environmentIntensity = 1.0;
      this.post = new PostPipeline(this.renderer);
      loadSurfaceTextures(Math.min(8, this.renderer.capabilities.getMaxAnisotropy()));
      container.innerHTML = "";
      container.appendChild(this.renderer.domElement);
      this.applyQuality(this.currentTier, this.renderScale, this.reducedShake);
    } catch {
      this.unsupported = true;
      container.innerHTML = `<div class="compat-error"><h2>Unable to Initialize 3D Graphics</h2><p>Your device could not start WebGL2.</p></div>`;
    }
  }

  /** Compiles every shader while the menu is up, so the first gameplay frame does not freeze. */
  async prewarm(): Promise<void> {
    const renderer = this.renderer;
    if (!renderer || !this.post) return;
    // Vehicles that only appear later share these programs.
    const sample = buildPursuitUnitMesh({
      id: "prewarm", service: "police", kind: "jeep", position: { x: 0, y: 0, z: 0 }, yaw: 0, speed: 0, isObserver: false,
      sightRange: 0, sightHalfAngleRad: 0, canSeePlayer: false, arrestProgress: 0, cellId: "naaz", active: true
    });
    this.scene.add(sample);
    // Programs depend on the render target's colour space, so compile against the real one.
    renderer.setRenderTarget(this.post.target);
    const compiled = renderer.compileAsync(this.scene, this.camera).catch(() => undefined);
    renderer.setRenderTarget(null);
    await compiled;
    this.scene.remove(sample);
    await this.post.prewarm();
  }

  applyQuality(tier: QualityTier, renderScale: number, reducedShake: boolean): void {
    this.currentTier = tier;
    this.renderScale = renderScale;
    this.reducedShake = reducedShake;
    this.env.setTier(tier);
    this.fx.setQuality(tier);
    if (!this.renderer || !this.post) return;
    const dprCap = tier === "high" ? 1.0 : tier === "medium" ? 0.9 : 0.85;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap) * renderScale);
    // Shadows stay compiled into every shader; lower tiers only shrink or freeze the map.
    const shadow = this.moonLight.shadow;
    const mapSize = tier === "low" ? 256 : 1024;
    if (shadow.mapSize.x !== mapSize) {
      shadow.mapSize.set(mapSize, mapSize);
      shadow.map?.dispose();
      shadow.map = null;
    }
    shadow.intensity = tier === "low" ? 0 : 0.85;
    this.post.setQuality(tier);
    this.reflection.setScale(tier === "high" ? 0.34 : tier === "medium" ? 0.25 : 0);
    if (this.container) this.resize(this.container.clientWidth || window.innerWidth, this.container.clientHeight || window.innerHeight);
  }

  /** Garage paint for the player's jeep; null restores the factory red. */
  setJeepPaint(hex: string | null): void {
    setJeepVisualPaint(this.jeepVis, hex);
  }

  addOrbitDelta(dx: number, dy: number): void {
    this.orbitYaw = Math.max(-1.4, Math.min(1.4, this.orbitYaw - dx * 0.005));
    this.orbitPitch = Math.max(0.08, Math.min(0.85, this.orbitPitch + dy * 0.004));
  }

  resetOrbit(): void {
    this.orbitYaw = 0;
    this.orbitPitch = 0.28;
  }

  resize(width: number, height: number): void {
    if (!this.renderer || width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    const buffer = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.post?.setSize(buffer.x, buffer.y);
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
  }

  render(snapshot: SimulationSnapshot, _alpha: number): void {
    if (this.unsupported || !this.renderer) return;
    this.leaveMenu();

    const timeSec = snapshot.activeTimeSec;
    const dt = THREE.MathUtils.clamp(timeSec - this.lastFrameTime, 0, 0.1);
    this.lastFrameTime = timeSec;

    const t = this.sceneTime;
    const opening = this.shot === "cinema_screen_blank";
    const bridge = opening && t < 4.2;
    const cut = this.shot === "film_match_cut";
    const insert = cut && t >= 3.2 && t < 7.2;
    const occupantView = cut || this.shot === "river_confession";
    const film = bridge || insert || (this.shot === "b2_screening_full" && t > 4 && t < 14);
    const filmX = 115 - t*5;
    const view = bridge ? "bridge" : opening ? t < 7 ? "screen" : "jeep" :
      insert ? "insert" : this.shot ?? snapshot.cameraMode;
    if (this.lastView !== view) {
      this.renderer.domElement.style.filter = film ? "grayscale(1) sepia(.24) contrast(1.16)" : "";
    }

    const profT0 = performance.now();
    // Update hero jeep & compute live world-space IK rim targets (10 o'clock & 2 o'clock on steering wheel!)
    updateJeepVisual(this.jeepVis, snapshot.jeep, timeSec);
    this.rig.addEvents(snapshot.lastEvents);
    for (const event of snapshot.lastEvents) {
      if (event.type !== "VehicleImpact") continue;
      this.fx.impact(event.position.x, event.position.y + 0.7, event.position.z, event.strength, event.with !== "prop");
    }

    if (bridge) {
      this.jeepVis.root.position.set(filmX, 0, -86);
      this.jeepVis.root.rotation.y = -Math.PI / 2;
    }
    if (cut) {
      this.jeepVis.mirror.rotation.z = 0.24 * Math.max(0, 1 - (t % 3.2) * 1.6);
      if (insert && t > 5.65) this.jeepVis.dashPanel.rotation.x = Math.min(1.3, (t - 5.65) * 4);
    }
    this.jeepVis.root.updateMatrixWorld(true);
    // Steering wheel TorusGeometry lies in its local XY plane (radius 0.18).
    // In jeep-local coords: +X is left (10 o'clock), -X is right (2 o'clock), +Y is top!
    this.wheel10World.set(0.156, 0.09, 0);
    this.wheel2World.set(-0.156, 0.09, 0);
    this.jeepVis.steeringWheel.localToWorld(this.wheel10World);
    this.jeepVis.steeringWheel.localToWorld(this.wheel2World);
    this.jeepVis.mirror.getWorldPosition(this.mirrorWorld);

    // Sync actors (leads always prioritized as GLBs with zero procedural swap; close sidewalk walkers readable!)
    const activeActorIds = new Set<string>();
    let visibleCast = 0;
    let visibleExtras = 0;
    let gltfCreatedThisFrame = 0;
    this.contactShadows.count = 0;
    const maxDistance = this.currentTier === "low" ? 20 : this.currentTier === "medium" ? 32 : 48;
    const maxVisibleExtras = this.currentTier === "low" ? 2 : this.currentTier === "medium" ? 5 : 8;
    this.camera.getWorldDirection(this.camFwd);

    // Pre-sort actor references by distance to camera so leads and nearest walkers always claim visible slots
    const sortedActors = snapshot.actors.slice().sort((a, b) => {
      if (a.role === "lead" && b.role !== "lead") return -1;
      if (b.role === "lead" && a.role !== "lead") return 1;
      const da = (a.position.x - this.camera.position.x) ** 2 + (a.position.z - this.camera.position.z) ** 2;
      const db = (b.position.x - this.camera.position.x) ** 2 + (b.position.z - this.camera.position.z) ** 2;
      return da - db;
    });

    for (const actor of sortedActors) {
      activeActorIds.add(actor.id);
      let rig = this.humanRigs.get(actor.id);
      const dx = actor.position.x - this.camera.position.x;
      const dz = actor.position.z - this.camera.position.z;
      const distance = Math.hypot(dx, dz);

      if (actor.role !== "lead") {
        // Cull distant actors, actors directly behind the camera, and excess distant walkers
        const invD = distance > 0.01 ? 1 / distance : 0;
        const behindCam = distance > 8 && (dx * this.camFwd.x + dz * this.camFwd.z) * invD < -0.22;
        if (distance > maxDistance || behindCam || visibleExtras >= maxVisibleExtras) {
          if (rig) rig.root.visible = false;
          continue;
        }
        visibleExtras++;
      }

      // Stagger fallback->GLB upgrades to at most 1 per frame, clearing queue ONLY after upgrade succeeds!
      if (rig && this.upgradeQueue.has(actor.id) && gltfCreatedThisFrame < 1) {
        const upKey = selectCastModelForActor(actor);
        if (upKey && this.castLib.hasModel(upKey)) {
          const upgraded = this.castLib.instantiate(actor);
          if (upgraded) {
            this.upgradeQueue.delete(actor.id);
            this.pendingRigs.delete(actor.id);
            this.actorGroup.remove(rig.root);
            rig = upgraded;
            this.humanRigs.set(actor.id, rig);
            this.actorGroup.add(rig.root);
            gltfCreatedThisFrame++;
          }
        } else if (upKey && this.castLib.isFailed(upKey)) {
          this.upgradeQueue.delete(actor.id);
          this.pendingRigs.delete(actor.id);
        }
      }

      const newlyVisible = !rig?.root.visible;
      if (!rig) {
        const key = selectCastModelForActor(actor);
        if (key && gltfCreatedThisFrame < 1 && this.castLib.hasModel(key)) {
          const gltfRig = this.castLib.instantiate(actor);
          if (gltfRig) {
            rig = gltfRig;
            gltfCreatedThisFrame++;
          }
        }
        // Only spawn procedural fallback for non-GLB actors (children/sleepers) or confirmed download failure.
        // Avoids visible procedural-to-GLB lead swap and ~25-mesh fallback draw-call spikes!
        if (!rig && (!key || this.castLib.isFailed(key))) {
          rig = buildHumanRig(actor);
        }
        if (!rig) continue;
        this.humanRigs.set(actor.id, rig);
        this.actorGroup.add(rig.root);
      }
      const driver = actor.seat === "driver" || actor.id === "lead.kabir" && bridge;
      rig.root.visible = (!bridge && !insert) || driver;
      if (!rig.root.visible) continue;
      if ("isGltf" in rig) {
        visibleCast++;
        if (actor.injured && !actor.protected && actor.impactTime !== undefined) {
          if (!this.seenInjuredEntities.has(actor.id)) {
            this.seenInjuredEntities.add(actor.id);
            this.fx.dust(actor.position.x, 0.3, actor.position.z);
          }
        } else if (!actor.injured) {
          this.seenInjuredEntities.delete(actor.id);
        }
        if (!bridge && actor.pose !== "sit" && this.contactShadows.count < this.contactShadows.instanceMatrix.count) {
          const pos = actor.position;
          this.contactMatrix.makeTranslation(pos.x, Math.max(0.059, pos.y + 0.008), pos.z);
          this.contactShadows.setMatrixAt(this.contactShadows.count++, this.contactMatrix);
        }
      }
      // Throttle distant non-lead animation updates while keeping close-ups & leads smooth every frame
      if (!newlyVisible && actor.role !== "lead") {
        if (this.currentTier === "low" && distance > 10 && snapshot.tick % 4) continue;
        if (distance > 18 && snapshot.tick % 4) continue;
        if (distance > 12 && snapshot.tick % 2) continue;
      }
      let effectiveActor = actor;
      const seated = bridge || (actor.pose === "sit" && actor.inVehicle);
      if (seated) {
        // Seats are fixed in the jeep's own frame, so riders follow suspension, pitch and roll.
        const seat = bridge ? "driver" : actor.seat ?? "driver";
        const offset = JEEP_SEAT_OFFSETS[seat];
        this.seatWorld.set(offset.x, offset.y, offset.z);
        this.jeepVis.chassis.localToWorld(this.seatWorld);
        effectiveActor = { ...actor, position: this.seatWorld, pose: "sit", seat, yaw: bridge ? -Math.PI / 2 : actor.yaw };
      }
      if ("isGltf" in rig) {
        let mirrorBlend = 0;
        let tapOffset = 0;
        let wink = 0;
        if (cut && driver && t < 6.4) {
          const phase = t % 3.2;
          mirrorBlend = Math.min(1, phase * 3, Math.max(0, (1.3 - phase) * 3));
          for (const beat of [2.15, 2.55]) {
            tapOffset = Math.max(tapOffset, 0.07 * Math.max(0, 1 - Math.abs(phase - beat) * 6));
          }
          wink = Math.min(1, Math.max(0, (0.20 - Math.abs(phase - 1.26)) / 0.09));
        }
        updateGltfHumanRig(rig, effectiveActor, timeSec, {
          wheelLeftWorld: this.wheel10World,
          wheelRightWorld: this.wheel2World,
          mirrorWorld: this.mirrorWorld,
          mirrorBlend,
          tapOffset,
          wink,
          speaking: actor.role === "lead" && this.speaker === actor.name,
          rootQuat: seated ? this.jeepVis.chassis.getWorldQuaternion(this.jeepQuat) : undefined
        });
      } else {
        updateHumanRig(rig, effectiveActor, timeSec);
        if (cut && driver && t < 6.4) {
          const phase = t % 3.2;
          const reach = Math.min(1, phase * 3, Math.max(0, (1.3 - phase) * 3));
          rig.leftArm.rotation.x -= 1.43 * reach;
          rig.leftArm.rotation.z = 0.86 * reach;
          rig.head.rotation.y = 0.27 * Math.sin(phase * 1.6);
          if (phase > 1.1 && phase < 1.43 && rig.rightEye) rig.rightEye.visible = true;
          for (const beat of [2.15, 2.55]) rig.rightArm.rotation.x -= 0.32 * Math.max(0, 1 - Math.abs(phase - beat) * 6);
        }
      }
    }
    const profActorsDone = performance.now();
    this.contactShadows.instanceMatrix.needsUpdate = true;
    for (const [id, rig] of this.humanRigs) {
      if (!activeActorIds.has(id)) {
        this.actorGroup.remove(rig.root);
        this.humanRigs.delete(id);
        this.pendingRigs.delete(id);
      }
    }

    // Sync traffic, removing stale meshes
    const activeTrafficIds = new Set<string>();
    this.vehicleFx.begin();
    for (const tv of snapshot.traffic) {
      activeTrafficIds.add(tv.id);
      let mesh = this.trafficMeshes.get(tv.id);
      if (!mesh) {
        mesh = buildTrafficMesh(tv);
        this.trafficMeshes.set(tv.id, mesh);
        this.dynamicGroup.add(mesh);
      }
      if (tv.rotation) {
        mesh.position.set(tv.position.x, tv.position.y, tv.position.z);
        mesh.quaternion.set(tv.rotation.x, tv.rotation.y, tv.rotation.z, tv.rotation.w).normalize();
      } else {
        mesh.position.set(tv.position.x, 0, tv.position.z);
        mesh.rotation.set(0, tv.yaw, 0);
      }
      const blink = Math.floor(timeSec * 2.5) % 2 === 0;
      const indL = mesh.getObjectByName("indL");
      const indR = mesh.getObjectByName("indR");
      if (indL) indL.visible = tv.indicator === "left" && blink;
      if (indR) indR.visible = tv.indicator === "right" && blink;
      // Lost in the fog: skip it. Only near vehicles are worth a place in the shadow map.
      const range = Math.hypot(tv.position.x - this.lastCamPos.x, tv.position.z - this.lastCamPos.z);
      mesh.visible = range < 120;
      mesh.children[0].castShadow = range < 30;
      if (mesh.visible) this.vehicleFx.add(mesh);
    }
    this.vehicleFx.end();
    for (const [id, mesh] of this.trafficMeshes) {
      if (!activeTrafficIds.has(id)) {
        this.dynamicGroup.remove(mesh);
        this.trafficMeshes.delete(id);
      }
    }

    // Sync wildlife (articulated Chital deer diagonal quadruped gait + realistic hit tumble/splay!)
    for (const w of snapshot.wildlife) {
      let mesh = this.wildlifeMeshes.get(w.id);
      if (!mesh) {
        mesh = buildWildlifeMesh(w);
        this.wildlifeMeshes.set(w.id, mesh);
        this.dynamicGroup.add(mesh);
      }
      mesh.position.set(w.position.x, w.position.y, w.position.z);
      mesh.rotation.y = w.yaw;
      if (w.kind === "deer") {
        if (w.injured) {
          if (!this.seenInjuredEntities.has(w.id)) {
            this.seenInjuredEntities.add(w.id);
            this.fx.dust(w.position.x, 0.3, w.position.z);
          }
        } else {
          this.seenInjuredEntities.delete(w.id);
        }
        const bodyRig = mesh.getObjectByName("deerBodyRig");
        const neck = mesh.getObjectByName("deerNeck");
        const legFL = mesh.getObjectByName("legFL");
        const legFR = mesh.getObjectByName("legFR");
        const legBL = mesh.getObjectByName("legBL");
        const legBR = mesh.getObjectByName("legBR");
        const legFLL = mesh.getObjectByName("legFLLower");
        const legFRL = mesh.getObjectByName("legFRLower");
        const legBLL = mesh.getObjectByName("legBLLower");
        const legBRL = mesh.getObjectByName("legBRLower");

        if (w.injured) {
          const tImp = w.impactTime ?? 1.2;
          const easeFall = 1 - Math.pow(1 - Math.min(1, tImp / 0.45), 2);
          mesh.rotation.z = easeFall * (Math.PI / 2);
          mesh.rotation.x = w.impactVel ? (1 - easeFall) * 0.45 : 0;
          if (bodyRig) bodyRig.position.y = Math.max(-0.55, -0.46 * easeFall);
          if (neck) neck.rotation.x = 0.85 * easeFall;
          if (legFL) legFL.rotation.x = -0.55 * easeFall;
          if (legFR) legFR.rotation.x = 0.42 * easeFall;
          if (legBL) legBL.rotation.x = 0.58 * easeFall;
          if (legBR) legBR.rotation.x = -0.4 * easeFall;
        } else {
          mesh.rotation.z = 0;
          mesh.rotation.x = 0;
          // Graceful Chital diagonal quadruped gait (FL+BR in phase, FR+BL opposite)
          const stride = w.crossing ? Math.sin(w.phase * 3.1) : Math.sin(w.phase * 0.5) * 0.04;
          const opp = -stride;
          if (bodyRig) bodyRig.position.y = Math.abs(stride) * 0.032;
          if (neck) neck.rotation.x = 0.46 + (w.crossing ? Math.sin(w.phase * 3.1) * 0.05 : Math.sin(w.phase * 0.7) * 0.14);
          if (legFL) legFL.rotation.x = stride * 0.46;
          if (legBR) legBR.rotation.x = stride * 0.44;
          if (legFR) legFR.rotation.x = opp * 0.46;
          if (legBL) legBL.rotation.x = opp * 0.44;
          if (legFLL) legFLL.rotation.x = Math.max(0, -stride) * 0.5;
          if (legFRL) legFRL.rotation.x = Math.max(0, -opp) * 0.5;
          if (legBLL) legBLL.rotation.x = Math.max(0, stride) * 0.45;
          if (legBRL) legBRL.rotation.x = Math.max(0, opp) * 0.45;
          if (this.contactShadows.count < this.contactShadows.instanceMatrix.count) {
            this.contactMatrix.makeTranslation(w.position.x, 0.059, w.position.z);
            this.contactShadows.setMatrixAt(this.contactShadows.count++, this.contactMatrix);
          }
        }
      } else {
        mesh.rotation.z = w.injured ? Math.PI / 2 : 0;
      }
    }

    // Sync pursuit units
    const activeUnitIds = new Set<string>();
    for (const u of snapshot.pursuit.units) {
      if (!u.active) continue;
      activeUnitIds.add(u.id);
      let mesh = this.pursuitMeshes.get(u.id);
      if (!mesh) {
        mesh = buildPursuitUnitMesh(u);
        this.pursuitMeshes.set(u.id, mesh);
        this.dynamicGroup.add(mesh);
      }
      if (u.rotation) {
        mesh.position.set(u.position.x, u.position.y, u.position.z);
        mesh.quaternion.set(u.rotation.x, u.rotation.y, u.rotation.z, u.rotation.w).normalize();
      } else {
        mesh.position.set(u.position.x, 0, u.position.z);
        mesh.rotation.set(0, u.yaw + (u.sweepAngle ?? 0), 0);
      }
      const flash = Math.floor(timeSec * 6.5) % 2 === 0;
      const beaconL = mesh.getObjectByName("beaconL") as THREE.Mesh | undefined;
      const beaconR = mesh.getObjectByName("beaconR") as THREE.Mesh | undefined;
      if (beaconL && beaconR) {
        (beaconL.material as THREE.MeshBasicMaterial).color.setHex(flash ? 0xff2b2b : 0x3b1216).multiplyScalar(flash ? 7 : 1);
        (beaconR.material as THREE.MeshBasicMaterial).color.setHex(flash ? 0x102244 : 0x2b8aff).multiplyScalar(flash ? 1 : 7);
        const poolL = mesh.getObjectByName("beaconLPool");
        const poolR = mesh.getObjectByName("beaconRPool");
        if (poolL) poolL.visible = flash && !u.wrecked;
        if (poolR) poolR.visible = !flash && !u.wrecked;
      }
      const siren = mesh.getObjectByName("siren") as THREE.Mesh | undefined;
      if (siren) {
        (siren.material as THREE.MeshBasicMaterial).color.setHex(
          u.service === "ranger" ? (flash ? 0x3ce68a : 0x164a2e) : (flash ? 0xffb340 : 0xffffff)
        );
      }
      if (u.kind === "jeep" && u.speed > 0.2) {
        mesh.children.forEach((c) => {
          if (c.name === "policeWheel") c.rotation.x += (u.speed / 0.38) * dt;
        });
      }
    }
    for (const [id, mesh] of this.pursuitMeshes) {
      if (!activeUnitIds.has(id)) {
        this.dynamicGroup.remove(mesh);
        this.pursuitMeshes.delete(id);
      }
    }

    this.propRenderer.update(snapshot.props);

    // Ambient rotating props
    this.env.ceilingFan.rotation.y = timeSec * 1.4;
    this.env.peacockVane.rotation.y = Math.sin(timeSec * 0.25) * 0.22;
    this.env.updateCinemaScreen(snapshot.cinemaScreenState);
    this.env.updateNaazLetters(snapshot.naazLettersLit);

    // Camera modes
    const jeep = snapshot.jeep;
    const focus = snapshot.playerOnFoot ? snapshot.playerTransform.position : jeep.position;
    const yaw = snapshot.playerOnFoot ? snapshot.playerTransform.yaw : jeep.yaw;
    const desiredPos = this.desiredPos;
    const desiredTarget = this.desiredTarget;
    let chasing = false;

    if (bridge) {
      desiredPos.set(80+t*1.6,1.38,-87.6);
      desiredTarget.set(filmX,1,-86);
    } else if (opening && t < 7) {
      desiredPos.set(0,1.9,2-t*.45);
      desiredTarget.set(0,3.6,-12);
    } else if (opening || this.shot === "naaz_lights_out" || (this.shot === "b2_screening_full" && t >= 14)) {
      desiredPos.set(-4,1.55,21);
      desiredTarget.set(0,3.55,5);
    } else if (this.shot === "balcony_reveal") {
      desiredPos.set(93,7.4,-101);
      desiredTarget.set(90,1.6,-86);
    } else if (occupantView || snapshot.cameraMode === "occupants" && !snapshot.playerOnFoot) {
      // Front-facing view of occupants (Kabir, Meera, mirror & dashboard seam!)
      desiredPos.set(
        jeep.position.x + Math.sin(jeep.yaw) * 1.94,
        1.46 + jeep.suspensionY,
        jeep.position.z + Math.cos(jeep.yaw) * 1.94
      );
      desiredTarget.set(
        jeep.position.x + Math.sin(jeep.yaw) * -0.1,
        1.54 + jeep.suspensionY,
        jeep.position.z + Math.cos(jeep.yaw) * -0.1
      );
    } else if (snapshot.cameraMode === "viewfinder") {
      // Meera's viewfinder over-shoulder / elevated framing
      desiredPos.set(
        focus.x + Math.sin(yaw) * 0.65,
        1.58,
        focus.z + Math.cos(yaw) * 0.65
      );
      desiredTarget.set(
        focus.x + Math.sin(yaw + this.orbitYaw) * 18,
        1.7 + (this.orbitPitch - 0.28) * 10,
        focus.z + Math.cos(yaw + this.orbitYaw) * 18
      );
    } else if (snapshot.playerOnFoot || snapshot.cameraMode === "foot") {
      const dist = 4.6;
      const camYaw = yaw + this.orbitYaw;
      desiredPos.set(
        focus.x - Math.sin(camYaw) * dist,
        2.35 + (this.orbitPitch - 0.28) * 3,
        focus.z - Math.cos(camYaw) * dist
      );
      desiredTarget.set(focus.x, 1.25, focus.z);
      if (jeepObstructsView(desiredTarget, desiredPos, jeep)) {
        // Lift over the side rail while turning around a parked vehicle.
        desiredPos.y = 5.2;
        desiredTarget.y = 1.55;
        desiredPos.x = THREE.MathUtils.lerp(focus.x, desiredPos.x, 0.65);
        desiredPos.z = THREE.MathUtils.lerp(focus.z, desiredPos.z, 0.65);
      }
    } else {
      chasing = true;
      this.rig.chase(jeep, dt, this.orbitYaw, this.orbitPitch, snapshot.cameraMode === "orbit", desiredPos, desiredTarget);
    }

    // Clamp camera above ground & smooth follow
    desiredPos.y = Math.max(0.85, desiredPos.y);
    if (this.lastView !== view || this.lastCamPos.distanceTo(desiredPos) > 18) {
      this.lastCamPos.copy(desiredPos);
      this.lastCamTarget.copy(desiredTarget);
    }
    this.lastView = view;
    const follow = 1 - Math.pow(0.82, dt * 60);
    this.lastCamPos.lerp(desiredPos, chasing ? 1 - Math.pow(0.78, dt * 60) : follow);
    this.lastCamTarget.lerp(desiredTarget, follow);
    this.camera.position.copy(this.lastCamPos);
    // Keep a clear line to the jeep. Scripted shots are placed by hand.
    if (chasing || snapshot.playerOnFoot) this.avoidWalls(focus.x, focus.z, dt);
    // Ride up over any vehicle that has tucked in between the lens and the jeep.
    let blocked = 0;
    if (chasing) {
      const ax = this.camera.position.x;
      const az = this.camera.position.z;
      const dx = jeep.position.x - ax;
      const dz = jeep.position.z - az;
      const span = dx * dx + dz * dz || 1;
      for (const list of [snapshot.pursuit.units, snapshot.traffic]) {
        for (const v of list) {
          const t = THREE.MathUtils.clamp(((v.position.x - ax) * dx + (v.position.z - az) * dz) / span, 0, 1);
          if (t > 0.72) continue;
          const gap = Math.hypot(ax + dx * t - v.position.x, az + dz * t - v.position.z);
          blocked = Math.max(blocked, THREE.MathUtils.clamp((3.4 - gap) / 1.4, 0, 1));
        }
      }
    }
    this.vehicleLift += (blocked - this.vehicleLift) * (1 - Math.exp(-dt * (blocked > this.vehicleLift ? 9 : 2.5)));
    this.camera.position.y += this.vehicleLift * 2.1;
    this.camera.lookAt(this.lastCamTarget);
    this.rig.update(this.camera, jeep, dt, chasing, this.reducedShake);
    this.rig.shake(this.camera, jeep, timeSec, this.reducedShake);

    // Distance-cull far static district prop groups (collisions/raycasts remain authoritative in world data!)
    if (this.shot !== "balcony_reveal" && !bridge) {
      for (const cg of this.env.cullGroups) {
        const d = Math.hypot(focus.x - cg.centerX, focus.z - cg.centerZ);
        cg.group.visible = d <= cg.radius;
      }
    } else {
      for (const cg of this.env.cullGroups) cg.group.visible = true;
    }

    this.fx.update(dt, this.camera.position, snapshot.rainIntensity, {
      x: jeep.position.x,
      z: jeep.position.z,
      yaw: jeep.yaw,
      speed: jeep.speed,
      slip: jeep.slip ?? (jeep.handbrake > 0.5 && Math.abs(jeep.speed) > 5 ? 3 : 0),
      drifting: jeep.drifting ?? false,
      damage: jeep.damage ?? 0
    });
    this.lampPool.update(focus.x, focus.z, dt);
    this.drawFrame(timeSec, snapshot.rainIntensity, focus, this.rig.blur, 0, profT0, profActorsDone);

    const pursuitVehicles = snapshot.pursuit.units.filter((u) => u.active && u.kind === "jeep").length;
    // Lightweight stats hook for real profiling/verification
    (window as unknown as Record<string, unknown>).__REEL_RUN_STATS__ = {
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      actorsTotal: snapshot.actors.length,
      cast: visibleCast,
      trafficTotal: snapshot.traffic.length,
      pursuitVehicles,
      vehiclesTotal: 1 + snapshot.traffic.length + pursuitVehicles,
      physicsBackend: this.physicsBackend,
      tier: this.currentTier,
      renderScale: this.renderScale,
      gpuMs: this.gpuTimer?.lastMs == null ? null : Number(this.gpuTimer.lastMs.toFixed(2)),
      cpuMs: Number((performance.now() - profT0).toFixed(2))
    };
  }

  private drawFrame(
    timeSec: number,
    rainIntensity: number,
    focus: { x: number; z: number },
    blur: number,
    leftShade: number,
    profT0: number,
    profActorsDone: number
  ): void {
    const renderer = this.renderer!;
    const post = this.post!;
    worldUniforms.uTime.value = timeSec % 3600;
    worldUniforms.uRain.value = rainIntensity;
    this.sky.material.uniforms.uTime.value = timeSec % 3600;
    this.skyline.position.set(this.camera.position.x, 0, this.camera.position.z);

    // Move the shadow box in whole texels so edges do not crawl.
    const texel = 48 / this.moonLight.shadow.mapSize.x;
    this.focusPoint.set(Math.round(focus.x / texel) * texel, 0, Math.round(focus.z / texel) * texel);
    this.moonLight.target.position.copy(this.focusPoint);
    this.moonLight.position.copy(this.focusPoint).addScaledVector(MOON_DIR, 45);
    this.moonLight.shadow.autoUpdate = this.currentTier !== "low" || !this.moonLight.shadow.map;

    const profRenderStart = performance.now();
    renderer.info.reset();
    this.gpuTimer?.begin();
    const size = post.target;
    this.reflection.render(renderer, this.scene, this.camera, size.width, size.height);
    post.render(this.scene, this.camera, { timeSec, blur, leftShade, exposure: 1.35 });
    this.gpuTimer?.end();
    const profEnd = performance.now();
    const gpuMs = this.gpuTimer?.lastMs ?? null;
    this.workMs = gpuMs === null ? null : Math.max(gpuMs, profEnd - profT0);
    const store = window as unknown as Record<string, Record<string, number>>;
    const prev = store.__REEL_RUN_PROF__;
    const totalMs = Number((profEnd - profT0).toFixed(2));
    const glMs = Number((profEnd - profRenderStart).toFixed(2));
    if (!prev || totalMs > (prev.worstTotalMs ?? 0)) {
      store.__REEL_RUN_PROF__ = {
        worstTotalMs: totalMs,
        worstActorsMs: Number((profActorsDone - profT0).toFixed(2)),
        worstFxMs: Number((profRenderStart - profActorsDone).toFixed(2)),
        worstGlRenderMs: glMs,
        lastTotalMs: totalMs,
        lastGlRenderMs: glMs
      };
    } else {
      prev.lastTotalMs = totalMs;
      prev.lastGlRenderMs = glMs;
    }
  }

  /**
   * If a wall is behind the jeep, swing the camera round it to the clearest side. Only what is left
   * over is taken up by moving closer, and the lens never climbs high enough to meet a canopy.
   */
  private avoidWalls(x: number, z: number, dt: number): void {
    const anchor = this.anchor.set(x, 1.7, z);
    const offset = this.boom.copy(this.camera.position).sub(anchor);
    const clearance = (angle: number) => {
      this.probe.copy(offset).applyAxisAngle(THREE.Object3D.DEFAULT_UP, angle).add(anchor);
      return firstSolidHit(anchor, this.probe, this.env.solids, 0.9);
    };
    let want = 0;
    if (clearance(0) < 0.8) {
      let best = -Infinity;
      for (const angle of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.6, -2.6]) {
        // Prefer small swings, and the side already chosen, so the view does not flip about.
        const score = Math.min(0.85, clearance(angle)) - Math.abs(angle) * 0.07 - Math.abs(angle - this.swing) * 0.05;
        if (score > best) {
          best = score;
          want = angle;
        }
      }
    }
    this.swing += (want - this.swing) * (1 - Math.exp(-dt * 3.5));
    const hit = clearance(this.swing);
    this.camera.position.copy(this.probe);
    if (hit < 1) {
      this.camera.position.lerpVectors(anchor, this.probe, Math.max(0.3, hit - 0.03));
      this.camera.position.y = Math.min(3.2, this.camera.position.y + (1 - hit) * 0.9);
    }
  }

  private leaveMenu(): void {
    if (!this.menuActive) return;
    this.menuActive = false;
    this.menu.group.visible = false;
    if (this.menuDriver) this.menuDriver.root.visible = false;
    this.actorGroup.visible = this.dynamicGroup.visible = this.contactShadows.visible = true;
    this.camera.clearViewOffset();
    this.rig.reset();
    this.swing = this.vehicleLift = 0;
    this.lastView = "";
  }

  /**
   * Cinematic home-page backdrop: the hero jeep waiting on a wet neon street in the rain.
   * Safe to call before any character model has arrived.
   */
  renderMenu(timeSec: number, dt: number): void {
    if (this.unsupported || !this.renderer || !this.post) return;
    const profT0 = performance.now();
    if (!this.menuActive) {
      this.menuActive = true;
      this.menu.group.visible = true;
      this.actorGroup.visible = this.dynamicGroup.visible = this.contactShadows.visible = false;
      for (const cg of this.env.cullGroups) cg.group.visible = true;
      this.renderer.domElement.style.filter = "";
      this.camera.fov = 46;
      this.camera.updateProjectionMatrix();
    }
    // Keep the jeep in the right half; the left stays calm for the title and buttons.
    const w = this.post.target.width;
    const h = this.post.target.height;
    this.camera.setViewOffset(w, h, -w * (this.camera.aspect > 1.1 ? 0.2 : 0), 0, w, h);

    updateJeepVisual(this.jeepVis, {
      plate: "NB 04 2711",
      position: { x: MENU_SPOT.x, y: 0, z: MENU_SPOT.z }, yaw: MENU_SPOT.yaw, speed: 0, steerAngle: 0.32, angularVel: 0,
      suspensionY: Math.sin(timeSec * 31) * 0.0025, suspensionVel: 0, pitch: 0, roll: 0, throttle: 0, brake: 0, handbrake: 1,
      headlightsOn: true, mapLampOn: false, mirrorTilted: false, mirrorNotchPressed: false, dashOpen: false, bonnetOpen: false,
      earthStrapTight: true, starterReady: true, plateInspected: false, chippedCornerVisible: true, rearDoorOpen: false,
      seats: { driver: "kabir", front_passenger: null, rear_left: null }, dryCaseHasSix: false, dryCaseHasB2: false,
      engineRpm: 800, wheelSpin: 0, braking: false, reversing: false
    }, timeSec);
    this.jeepVis.root.updateMatrixWorld(true);
    this.updateMenuDriver(timeSec);
    this.menu.update(timeSec);
    this.menu.camera(timeSec, this.desiredPos, this.desiredTarget);
    this.camera.position.copy(this.desiredPos);
    this.camera.lookAt(this.desiredTarget);
    this.fx.update(dt, this.camera.position, 0.75, null);
    this.lampPool.update(MENU_SPOT.x, MENU_SPOT.z, dt);
    this.drawFrame(timeSec, 0.75, MENU_SPOT, 0, 0.68, profT0, profT0);
  }

  private updateMenuDriver(timeSec: number): void {
    if (!this.menuHeroRequested) {
      this.menuHeroRequested = true;
      void this.castLib.preloadHero();
    }
    const offset = JEEP_SEAT_OFFSETS.driver;
    this.seatWorld.set(offset.x, offset.y, offset.z);
    this.jeepVis.chassis.localToWorld(this.seatWorld);
    const actor = this.menu.driver(this.seatWorld, timeSec);
    if (!this.menuDriver && this.castLib.hasModel("kabir_hero")) {
      this.menuDriver = this.castLib.instantiate(actor);
      if (this.menuDriver) this.scene.add(this.menuDriver.root);
    }
    if (!this.menuDriver) return;
    this.menuDriver.root.visible = true;
    this.wheel10World.set(0.156, 0.09, 0);
    this.wheel2World.set(-0.156, 0.09, 0);
    this.jeepVis.steeringWheel.localToWorld(this.wheel10World);
    this.jeepVis.steeringWheel.localToWorld(this.wheel2World);
    updateGltfHumanRig(this.menuDriver, actor, timeSec, { wheelLeftWorld: this.wheel10World, wheelRightWorld: this.wheel2World });
  }

  dispose(): void {
    this.contactShadows.geometry.dispose();
    this.contactShadows.material.map?.dispose();
    this.contactShadows.material.dispose();
    this.contactShadows.dispose();
    this.humanRigs.clear();
    this.trafficMeshes.clear();
    this.wildlifeMeshes.clear();
    this.pursuitMeshes.clear();
    this.post?.dispose();
    this.post = null;
    this.reflection.dispose();
    this.scene.environment = null;
    this.envMapTex?.dispose();
    this.envMapTex = null;
    this.renderer?.dispose();
    this.renderer = null;
  }
}
