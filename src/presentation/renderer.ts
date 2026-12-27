import * as THREE from "three";
import type { SceneDef, QualityTier, RendererPort, SimulationSnapshot } from "../contracts";
import { buildHumanRig, updateHumanRig, type HumanRig } from "./humanBuilder";
import { GltfCastLibrary, updateGltfHumanRig, type GltfHumanRig } from "./gltfCast";
import { WeatherEffectsSystem, buildNightCityEnvMap, buildWetReflectionStreaks } from "./effects";
import { buildNoorabadEnvironment, type NoorabadSceneRefs } from "./sceneBuilder";
import {
  applyJeepEnvMap,
  buildJeepVisual,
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
  private weatherFx = new WeatherEffectsSystem();
  private envMapTex: THREE.Texture | null = null;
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
  private moonLight: THREE.DirectionalLight;
  private lastView = "";
  private tmpLandmark = new THREE.Vector3();
  private wheel10World = new THREE.Vector3();
  private wheel2World = new THREE.Vector3();
  private mirrorWorld = new THREE.Vector3();

  setShot(scene: SceneDef | null, elapsed: number): void {
    this.shot = scene?.cameraPreset;
    this.sceneTime = elapsed;
  }

  constructor() {
    this.scene = new THREE.Scene();
    // Slightly brighter indigo-slate night sky & lighter fog for readable faces, streets & forest while keeping contrast
    this.scene.background = new THREE.Color("#162838");
    this.scene.fog = new THREE.FogExp2("#182b3b", 0.0112);

    this.camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.25, 220);

    // Balanced moonlight + warm sodium city bounce for readable faces & dark clothes without flattening contrast
    const hemi = new THREE.HemisphereLight("#9ec4e4", "#6e5242", 1.48);
    this.scene.add(hemi);

    const moon = new THREE.DirectionalLight("#c2dcf4", 1.25);
    moon.position.set(-28, 42, 24);
    moon.castShadow = true;
    moon.shadow.mapSize.set(512, 512);
    moon.shadow.camera.near = 8;
    moon.shadow.camera.far = 110;
    const sc = 28;
    moon.shadow.camera.left = -sc;
    moon.shadow.camera.right = sc;
    moon.shadow.camera.top = sc;
    moon.shadow.camera.bottom = -sc;
    this.moonLight = moon;
    this.scene.add(moon, moon.target);

    this.env = buildNoorabadEnvironment();
    this.scene.add(this.env.root);
    this.scene.add(buildWetReflectionStreaks());
    this.scene.add(this.weatherFx.group);

    this.jeepVis = buildJeepVisual();
    this.scene.add(this.jeepVis.root);

    // Preload CC BY 4.0 Vinish rigged GLB cast asynchronously (procedural rigs act as instant fallback),
    // then independently lazy-load the CC0 high-detail Kabir hero rig on medium/high tiers.
    void this.castLib.preload().then(() => {
      if (!this.castLib.isReady()) return;
      for (const [id, rig] of this.humanRigs) {
        if (!("isGltf" in rig)) {
          this.scene.remove(rig.root);
          this.humanRigs.delete(id);
        }
      }
      if (this.currentTier !== "low") {
        void this.castLib.preloadHeroKabir().then((ok) => {
          if (!ok || this.currentTier === "low") return;
          const cur = this.humanRigs.get("lead.kabir");
          if (cur && (!("isGltf" in cur) || cur.modelKey !== "kabir_hero")) {
            this.scene.remove(cur.root);
            this.humanRigs.delete("lead.kabir");
          }
        });
      }
    });
  }

  mount(container: HTMLElement): void {
    this.container = container;
    try {
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl2");
      if (!gl) {
        this.unsupported = true;
        container.innerHTML = `<div class="compat-error"><h2>WebGL2 Required</h2><p>Reel Run — Aakhri Show requires a browser with WebGL2 support. Please update your browser or enable hardware acceleration.</p></div>`;
        return;
      }
      this.renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: false, powerPreference: "high-performance" });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5) * this.renderScale);
      this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.BasicShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.38;
      // Jeep-ONLY night-city environment map (NO global scene.environment!)
      // Gives jeep paint, chrome, mirrors & glass crisp reflections without paying IBL cost on roads/buildings/cast.
      this.envMapTex = buildNightCityEnvMap(this.renderer);
      this.scene.environment = null;
      applyJeepEnvMap(this.jeepVis, this.envMapTex);
      container.innerHTML = "";
      container.appendChild(this.renderer.domElement);
    } catch {
      this.unsupported = true;
      container.innerHTML = `<div class="compat-error"><h2>Unable to Initialize 3D Graphics</h2><p>Your device could not start WebGL2.</p></div>`;
    }
  }

  applyQuality(tier: QualityTier, renderScale: number, reducedShake: boolean): void {
    const prevTier = this.currentTier;
    this.currentTier = tier;
    this.renderScale = renderScale;
    this.reducedShake = reducedShake;
    // Cap complexity on weaker ("low") hardware by using the lighter base rig for Kabir
    if (tier === "low" && prevTier !== "low") {
      const cur = this.humanRigs.get("lead.kabir");
      if (cur && "isGltf" in cur && cur.modelKey === "kabir_hero") {
        this.scene.remove(cur.root);
        this.humanRigs.delete("lead.kabir");
      }
    } else if (tier !== "low" && prevTier === "low" && this.castLib.hasHeroKabir()) {
      const cur = this.humanRigs.get("lead.kabir");
      if (cur && (!("isGltf" in cur) || cur.modelKey !== "kabir_hero")) {
        this.scene.remove(cur.root);
        this.humanRigs.delete("lead.kabir");
      }
    }
    if (this.renderer && this.container) {
      const dprCap = tier === "high" ? 1.5 : tier === "medium" ? 1.0 : 0.85;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap) * renderScale);
      this.renderer.shadowMap.enabled = tier !== "low";
      this.moonLight.castShadow = tier !== "low";
      const mapSz = tier === "high" ? 1024 : 512;
      if (this.moonLight.shadow.mapSize.x !== mapSz) {
        this.moonLight.shadow.mapSize.set(mapSz, mapSz);
        this.moonLight.shadow.map?.dispose();
        this.moonLight.shadow.map = null;
      }
      this.resize(this.container.clientWidth || window.innerWidth, this.container.clientHeight || window.innerHeight);
    }
    this.env.setRainDensity(tier === "high" ? 1.0 : tier === "medium" ? 0.6 : 0.3);
    this.weatherFx.setQuality(tier);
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
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
  }

  render(snapshot: SimulationSnapshot, _alpha: number): void {
    if (this.unsupported || !this.renderer) return;

    const timeSec = snapshot.activeTimeSec;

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

    // Update hero jeep & compute live world-space IK rim targets (10 o'clock & 2 o'clock on steering wheel!)
    updateJeepVisual(this.jeepVis, snapshot.jeep);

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

    // Sync actors (realistic sleepers, leads, bystanders)
    const activeActorIds = new Set<string>();
    for (const actor of snapshot.actors) {
      activeActorIds.add(actor.id);
      let rig = this.humanRigs.get(actor.id);
      if (!rig) {
        rig = this.castLib.instantiate(actor, this.currentTier !== "low") ?? buildHumanRig(actor);
        this.humanRigs.set(actor.id, rig);
        this.scene.add(rig.root);
      }
      const driver = actor.seat === "driver" || actor.id === "lead.kabir" && bridge;
      rig.root.visible = (!bridge && !insert) || driver;
      if (!rig.root.visible) continue;
      const distance = Math.hypot(actor.position.x - this.camera.position.x,actor.position.z - this.camera.position.z);
      if (distance > 55 && actor.role !== "lead") { rig.root.visible = false; continue; }
      if (distance > 25 && actor.role !== "lead" && snapshot.tick % 4) continue;
      const effectiveActor = bridge ? { ...actor, pose: "sit" as const, seat: "driver" as const } : actor;
      if (bridge) {
        effectiveActor.position = { x: filmX - 0.1, y: 0.72, z: -86.46 };
        effectiveActor.yaw = -Math.PI / 2;
      }
      if ("isGltf" in rig) {
        let mirrorBlend = 0;
        let tapOffset = 0;
        if (cut && driver && t < 6.4) {
          const phase = t % 3.2;
          mirrorBlend = Math.min(1, phase * 3, Math.max(0, (1.3 - phase) * 3));
          for (const beat of [2.15, 2.55]) {
            tapOffset = Math.max(tapOffset, 0.07 * Math.max(0, 1 - Math.abs(phase - beat) * 6));
          }
          if (rig.bones.head) rig.bones.head.rotation.y = 0.28 * Math.sin(phase * 1.6);
        }
        updateGltfHumanRig(rig, effectiveActor, timeSec, {
          wheelLeftWorld: this.wheel10World,
          wheelRightWorld: this.wheel2World,
          mirrorWorld: this.mirrorWorld,
          mirrorBlend,
          tapOffset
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
    for (const [id, rig] of this.humanRigs) {
      if (!activeActorIds.has(id)) {
        this.scene.remove(rig.root);
        this.humanRigs.delete(id);
      }
    }

    // Sync traffic (empty in Phase 16 — remove any stale meshes cleanly)
    const activeTrafficIds = new Set<string>();
    for (const tv of snapshot.traffic) {
      activeTrafficIds.add(tv.id);
      let mesh = this.trafficMeshes.get(tv.id);
      if (!mesh) {
        mesh = buildTrafficMesh(tv);
        this.trafficMeshes.set(tv.id, mesh);
        this.scene.add(mesh);
      }
      mesh.position.set(tv.position.x, 0, tv.position.z);
      mesh.rotation.y = tv.yaw;
      const blink = Math.floor(timeSec * 2.5) % 2 === 0;
      const indL = mesh.getObjectByName("indL");
      const indR = mesh.getObjectByName("indR");
      if (indL) indL.visible = tv.indicator === "left" && blink;
      if (indR) indR.visible = tv.indicator === "right" && blink;
    }
    for (const [id, mesh] of this.trafficMeshes) {
      if (!activeTrafficIds.has(id)) {
        this.scene.remove(mesh);
        this.trafficMeshes.delete(id);
      }
    }

    // Sync wildlife
    for (const w of snapshot.wildlife) {
      let mesh = this.wildlifeMeshes.get(w.id);
      if (!mesh) {
        mesh = buildWildlifeMesh(w);
        this.wildlifeMeshes.set(w.id, mesh);
        this.scene.add(mesh);
      }
      mesh.position.set(w.position.x, 0, w.position.z);
      mesh.rotation.y = w.yaw;
      mesh.rotation.z = w.injured ? Math.PI / 2 : 0;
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
        this.scene.add(mesh);
      }
      mesh.position.set(u.position.x, 0, u.position.z);
      mesh.rotation.y = u.yaw + (u.sweepAngle ?? 0);
      const flash = Math.floor(timeSec * 6.5) % 2 === 0;
      const beaconL = mesh.getObjectByName("beaconL") as THREE.Mesh | undefined;
      const beaconR = mesh.getObjectByName("beaconR") as THREE.Mesh | undefined;
      if (beaconL && beaconR) {
        (beaconL.material as THREE.MeshBasicMaterial).color.setHex(flash ? 0xff2b2b : 0x3b1216);
        (beaconR.material as THREE.MeshBasicMaterial).color.setHex(flash ? 0x102244 : 0x2b8aff);
      }
      const siren = mesh.getObjectByName("siren") as THREE.Mesh | undefined;
      if (siren) {
        (siren.material as THREE.MeshBasicMaterial).color.setHex(
          u.service === "ranger" ? (flash ? 0x3ce68a : 0x164a2e) : (flash ? 0xffb340 : 0xffffff)
        );
      }
      if (u.kind === "jeep" && u.speed > 0.2) {
        mesh.children.forEach((c) => {
          if (c.name === "policeWheel") c.rotation.x += (u.speed / 0.38) * (1 / 60);
        });
      }
    }
    for (const [id, mesh] of this.pursuitMeshes) {
      if (!activeUnitIds.has(id)) {
        this.scene.remove(mesh);
        this.pursuitMeshes.delete(id);
      }
    }

    // Ambient rotating props
    this.env.ceilingFan.rotation.y = timeSec * 1.4;
    this.env.peacockVane.rotation.y = Math.sin(timeSec * 0.25) * 0.22;
    this.env.updateCinemaScreen(snapshot.cinemaScreenState);
    this.env.updateNaazLetters(snapshot.naazLettersLit);

    // Camera modes
    const jeep = snapshot.jeep;
    const focus = snapshot.playerOnFoot ? snapshot.playerTransform.position : jeep.position;
    const yaw = snapshot.playerOnFoot ? snapshot.playerTransform.yaw : jeep.yaw;
    const desiredPos = new THREE.Vector3();
    const desiredTarget = new THREE.Vector3();

    const shake = this.reducedShake ? 0 : Math.min(0.04, Math.abs(jeep.suspensionVel) * 0.015);
    const shakeY = shake * Math.sin(timeSec * 28);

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
    } else {
      // Default slightly raised rear chase view with clear near kerb (bounded orbit)
      const dist = snapshot.cameraMode === "orbit" ? 7.8 : 7.0;
      const camYaw = yaw + this.orbitYaw;
      desiredPos.set(
        jeep.position.x - Math.sin(camYaw) * dist,
        3.25 + (this.orbitPitch - 0.28) * 4.5 + shakeY,
        jeep.position.z - Math.cos(camYaw) * dist
      );
      desiredTarget.set(
        jeep.position.x + Math.sin(yaw) * 4.5,
        1.15,
        jeep.position.z + Math.cos(yaw) * 4.5
      );
    }

    // Clamp camera above ground & smooth follow
    desiredPos.y = Math.max(0.85, desiredPos.y);
    if (this.lastView !== view || this.lastCamPos.distanceTo(desiredPos) > 18) {
      this.lastCamPos.copy(desiredPos);
      this.lastCamTarget.copy(desiredTarget);
    }
    this.lastView = view;
    this.lastCamPos.lerp(desiredPos, 0.18);
    this.lastCamTarget.lerp(desiredTarget, 0.18);
    this.camera.position.copy(this.lastCamPos);
    this.camera.lookAt(this.lastCamTarget);

    // Keep tight directional shadow frustum centered on player jeep for crisp shadows at low cost
    this.tmpLandmark.set(jeep.position.x, 0, jeep.position.z);
    this.moonLight.target.position.copy(this.tmpLandmark);
    this.moonLight.position.set(jeep.position.x - 24, 38, jeep.position.z + 20);

    // Distance-cull far static district prop groups (collisions/raycasts remain authoritative in world data!)
    if (this.shot !== "balcony_reveal" && !bridge) {
      for (const cg of this.env.cullGroups) {
        const d = Math.hypot(focus.x - cg.centerX, focus.z - cg.centerZ);
        cg.group.visible = d <= cg.radius;
      }
    } else {
      for (const cg of this.env.cullGroups) cg.group.visible = true;
    }

    // Rain streaks, batched tyre spray & ground rain splash rings
    this.env.updateRain(1 / 60, snapshot.rainIntensity, this.lastCamTarget);
    this.weatherFx.update(
      1 / 60,
      snapshot.rainIntensity,
      jeep.position,
      jeep.yaw,
      jeep.speed,
      this.lastCamTarget,
      this.camera.position
    );

    this.renderer.render(this.scene, this.camera);

    const pursuitVehicles = snapshot.pursuit.units.filter((u) => u.active && u.kind === "jeep").length;
    // Lightweight stats hook for real profiling/verification
    (window as unknown as Record<string, unknown>).__REEL_RUN_STATS__ = {
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      actorsTotal: snapshot.actors.length,
      trafficTotal: snapshot.traffic.length,
      pursuitVehicles,
      vehiclesTotal: 1 + snapshot.traffic.length + pursuitVehicles
    };
  }

  dispose(): void {
    this.humanRigs.clear();
    this.trafficMeshes.clear();
    this.wildlifeMeshes.clear();
    this.pursuitMeshes.clear();
    applyJeepEnvMap(this.jeepVis, null);
    this.envMapTex?.dispose();
    this.envMapTex = null;
    this.renderer?.dispose();
    this.renderer = null;
  }
}
