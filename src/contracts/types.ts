export type Lead = "kabir" | "meera" | "raghu";

export type Action =
  | "scene"
  | "inspect"
  | "drive"
  | "carry"
  | "operate"
  | "frame";

export type CameraMode = "chase" | "orbit" | "occupants" | "foot" | "viewfinder";

export type SubtitleLanguage = "hi" | "en" | "both";

export type QualityTier = "low" | "medium" | "high";

export type SeatId = "driver" | "front_passenger" | "rear_left";

export type WeatherKind = "clear" | "drizzle" | "rain" | "easing";

export type ServiceKind = "police" | "ranger";

export type ItemId =
  | "reel_six"
  | "reel_trailer"
  | "clipping"
  | "contact_print"
  | "key_17"
  | "audio_take_private"
  | "reel_a2"
  | "reel_b1"
  | "reel_b2"
  | "spanner_ring"
  | "firearm"
  | "postcard_clock";

export type ItemOwner =
  | Lead
  | "projectionist"
  | "jeep_case"
  | "jeep_dash"
  | "studio_bench"
  | "garage_table"
  | "vault_17"
  | "archive_case";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface AABB {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export interface Transform {
  position: Vec3;
  yaw: number;
}

export interface Step {
  readonly id: string;
  readonly action: Action;
  readonly preset: string;
  readonly checkpointAfter?: boolean;
}

export interface Chapter {
  readonly id: string;
  readonly arcId: string;
  readonly revision: number;
  readonly title: string;
  readonly titleHi: string;
  readonly lead: Lead;
  readonly party: readonly Lead[];
  readonly start: string;
  readonly bundle: string;
  readonly steps: readonly Step[];
  readonly unlock?: string;
  readonly requiresCompleted?: readonly string[];
}

export interface ActionPreset {
  readonly id: string;
  readonly action: Action;
  readonly label: string;
  readonly labelHi: string;
  readonly prompt: string;
  readonly promptHi: string;
  readonly zoneCenter?: Vec3;
  readonly zoneRadius?: number;
  readonly requireDriver?: Lead;
  readonly requireParty?: readonly Lead[];
  readonly requireItems?: readonly ItemId[];
  readonly requireStopped?: boolean;
  readonly requireRoute?: "any" | "market" | "forest";
  readonly grantItems?: readonly { item: ItemId; owner: ItemOwner }[];
  readonly transferItems?: readonly { item: ItemId; from?: ItemOwner; to: ItemOwner }[];
  readonly sceneId?: string;
  readonly minigame?:
    | "plate_compare"
    | "six_and_clipping"
    | "dash_sequence"
    | "trace_align"
    | "balcony_frame"
    | "vault_inspect"
    | "b2_viewer"
    | "bonnet_repair"
    | "projector_mask"
    | "two_taps_cue"
    | "postcard_align"
    | "audio_permission";
  readonly setFacts?: readonly string[];
  readonly skippable?: boolean;
  readonly destinationName?: string;
  readonly destinationNameHi?: string;
  readonly targetCell?: string;
  readonly vehicleTarget?: Transform;
  readonly playerTarget?: Transform;
  readonly weatherAfter?: WeatherKind;
}

export interface SubtitleLine {
  readonly id: string;
  readonly speaker: string;
  readonly speakerHi: string;
  readonly hi: string;
  readonly en: string;
  readonly startSec: number;
  readonly durationSec: number;
  readonly privateAudio?: boolean;
}

export interface SceneDef {
  readonly id: string;
  readonly title: string;
  readonly titleHi: string;
  readonly lines: readonly SubtitleLine[];
  readonly durationSec: number;
  readonly cameraPreset:
    | "cinema_screen_blank"
    | "film_match_cut"
    | "dash_open_closeup"
    | "balcony_reveal"
    | "river_confession"
    | "b2_screening_full"
    | "naaz_lights_out"
    | "postcard_share";
  readonly privateAudioOnly?: boolean;
}

export type GameEvent =
  | { type: "ActionDone"; run: number; step: string; attempt: number; route?: "market" | "forest" }
  | { type: "Injury"; victim: string; kind: "adult" | "deer"; source: "vehicle" | "firearm"; tick: number }
  | { type: "PursuitEnded"; result: "escaped" | "caught" | "timeout"; tick: number }
  | { type: "ChildProtectionBlocked"; entityId: string; reason: "boundary" | "vehicle" | "firearm" | "aim" }
  | { type: "ItemTransferred"; item: ItemId; to: ItemOwner }
  | { type: "ChapterUnlocked"; chapterId: string }
  | { type: "ChapterFinished"; run: number; chapter: string }
  | { type: "SceneStarted"; sceneId: string }
  | { type: "SceneEnded"; sceneId: string; skipped: boolean }
  /** strength 0..1 from the contact impulse, so sound, camera and damage all scale with the real hit. */
  | { type: "VehicleImpact"; with: "building" | "traffic" | "police" | "prop"; targetId: string; strength: number; position: Vec3; tick: number }
  | { type: "NearMiss"; targetId: string; gapM: number; tick: number }
  | { type: "DriftEnded"; seconds: number; meters: number; tick: number }
  | { type: "PoliceWrecked"; unitId: string; tick: number };

export interface Quat { x: number; y: number; z: number; w: number }

/** Knockable street object simulated as a rigid body. */
export interface PropState {
  id: string;
  kind: "cone" | "crate" | "barrel" | "barricade" | "fruit_cart" | "bin";
  position: Vec3;
  rotation: Quat;
  size: Vec3; // full extents
  knocked: boolean;
}

/** Arcade run shown on the HUD and result card. Owned by src/arcade. */
export interface ArcadeRunState {
  score: number;
  combo: number; // 1..8 multiplier
  comboTimerSec: number;
  distanceM: number;
  nearMisses: number;
  driftSec: number;
  propsHit: number;
  policeWrecked: number;
  elapsedSec: number;
  level: number;
  popups: { id: number; label: string; labelHi: string; points: number }[];
}

export type MissionCommand =
  | { type: "BeginAction"; run: number; step: Step; attempt: number }
  | { type: "RestoreSafePoint"; run: number }
  | { type: "FinishChapter"; run: number; chapter: string };

export type ActorRole =
  | "lead"
  | "adult_sleeper"
  | "adult_bystander"
  | "adult_pedestrian"
  | "child_sleeper"
  | "child_bystander"
  | "projectionist"
  | "tea_seller"
  | "procession";

export type SleepingPose =
  | "side_towel"
  | "back_relaxed"
  | "curl_pillow"
  | "one_knee_bent"
  | "nestle_caregiver"
  | "tuck_both_knees";

export interface ActorState {
  id: string;
  role: ActorRole;
  name: string;
  nameHi: string;
  protected: boolean; // true for all children; enforced before damage path
  bayId?: string;
  position: Vec3;
  yaw: number;
  velocity: Vec3;
  pose: "stand" | "walk" | "jog" | "sit" | "sleep" | "kneel" | "injure";
  sleepPose?: SleepingPose;
  breathPhase: number;
  breathRate: number;
  height: number;
  build: "slim" | "average" | "broad" | "child";
  skinTone: string;
  garmentColor: string;
  garmentSecondary: string;
  garmentType: "shirt_trousers" | "sari" | "salwar_kameez" | "sweater" | "sleepwear" | "uniform";
  gender: "man" | "woman" | "boy" | "girl";
  ageGroup: "child" | "young_adult" | "adult" | "older";
  inVehicle: boolean;
  seat?: SeatId;
  injured: boolean;
  impactVel?: Vec3;
  impactSpin?: number;
  impactTime?: number;
  gazeYaw: number;
  gazePitch: number;
  expression: "neutral" | "focused" | "warm" | "tense" | "wink" | "asleep" | "relieved";
}

export interface JeepState {
  plate: "NB 04 2711";
  position: Vec3;
  yaw: number;
  speed: number; // m/s signed (+ forward, - reverse)
  steerAngle: number; // radians (+ left, - right)
  angularVel: number;
  suspensionY: number;
  suspensionVel: number;
  pitch: number; // weight transfer + hump
  roll: number;
  throttle: number;
  brake: number;
  handbrake: number;
  headlightsOn: boolean;
  mapLampOn: boolean;
  mirrorTilted: boolean;
  mirrorNotchPressed: boolean;
  dashOpen: boolean;
  bonnetOpen: boolean;
  earthStrapTight: boolean;
  starterReady: boolean;
  plateInspected: boolean;
  chippedCornerVisible: boolean;
  rearDoorOpen: boolean;
  seats: Record<SeatId, Lead | null>;
  dryCaseHasSix: boolean;
  dryCaseHasB2: boolean;
  engineRpm: number;
  wheelSpin: number;
  braking: boolean;
  reversing: boolean;
  /** Body rotation from the physics engine; when set, the renderer uses it instead of yaw/pitch/roll. */
  rotation?: Quat;
  /** Sideways speed of the rear axle in m/s; drives skid marks, tyre smoke and screech. */
  slip?: number;
  drifting?: boolean;
  nitro?: number; // 0..1 tank
  nitroActive?: boolean;
  damage?: number; // 0..1
  wheelContact?: [boolean, boolean, boolean, boolean];
}

export interface TrafficVehicleState {
  id: string;
  kind: "rickshaw" | "scooter" | "bicycle" | "handcart" | "bus" | "milk_van" | "taxi" | "sedan" | "truck";
  laneId: string;
  progress: number;
  speed: number;
  maxSpeed: number;
  position: Vec3;
  yaw: number;
  indicator: "none" | "left" | "right";
  waiting: boolean;
  stopTimer: number;
  color: string;
  accentColor: string;
  length: number;
  width: number;
  height: number;
  rotation?: Quat;
  hit?: boolean;
}

export interface WildlifeState {
  id: string;
  kind: "deer" | "peacock";
  position: Vec3;
  yaw: number;
  targetOffset: number;
  phase: number;
  crossing: boolean;
  injured: boolean;
  rescueDispatched: boolean;
  impactVel?: Vec3;
  impactSpin?: number;
  impactTime?: number;
}

export interface ProtectedBay {
  id: string;
  cellId: string;
  bounds: AABB;
  label: string;
  hasRail: boolean;
  hasChildren: boolean;
  childIds: readonly string[];
}

export interface SpeedHump {
  id: string;
  position: Vec3;
  yaw: number;
  width: number;
  length: number;
  height: number;
}

export interface BuildingCollider {
  id: string;
  cellId: string;
  bounds: AABB;
  blocksSight: boolean;
  label?: string;
}

export interface PursuitUnitState {
  id: string;
  service: ServiceKind;
  kind: "jeep" | "patrol" | "checkpoint" | "barrier" | "searchlight" | "rescue";
  position: Vec3;
  yaw: number;
  speed: number;
  isObserver: boolean;
  sightRange: number;
  sightHalfAngleRad: number;
  canSeePlayer: boolean;
  arrestProgress: number; // 0..1
  cellId: string;
  active: boolean;
  sweepAngle?: number;
  rotation?: Quat;
  wrecked?: boolean;
}

export interface PursuitState {
  active: boolean;
  startTick: number;
  elapsedSec: number;
  deadlineSec: number; // always 180
  stars: number; // 0..5
  activeServices: ServiceKind[];
  victimIds: string[];
  anyObserverSeesPlayer: boolean;
  unseenSec: number;
  escapeThresholdSec: number; // always 15
  arrestHoldSec: number;
  units: PursuitUnitState[];
  lastResult: "none" | "escaped" | "caught" | "timeout";
}

export interface InputState {
  moveForward: number; // -1..1 (W/S or stick)
  moveRight: number; // -1..1 (D/A or stick)
  throttle: number; // 0..1
  brake: number; // 0..1
  handbrake: number; // 0..1
  steer: number; // -1 (right) .. +1 (left)
  jog: boolean;
  interactPressed: boolean;
  cameraCyclePressed: boolean;
  pausePressed: boolean;
  lookDeltaX: number;
  lookDeltaY: number;
  zoomDelta: number;
  framingHeld: boolean;
  capturePressed: boolean;
  firearmTogglePressed: boolean;
  firearmAimHeld: boolean;
  firearmFirePressed: boolean;
  firearmHolsterPressed: boolean;
  gesturePressed: boolean;
  nitro?: number; // 0..1
}

export interface StartPreset {
  readonly id: string;
  readonly cellId: string;
  readonly weather: WeatherKind;
  readonly timeLabel: string;
  readonly playerOnFoot: boolean;
  readonly playerTransform: Transform;
  readonly jeepTransform: Transform;
  readonly seats: Record<SeatId, Lead | null>;
  readonly jeepFlags?: Partial<
    Pick<
      JeepState,
      | "headlightsOn"
      | "mapLampOn"
      | "dashOpen"
      | "bonnetOpen"
      | "earthStrapTight"
      | "starterReady"
      | "plateInspected"
      | "dryCaseHasSix"
      | "dryCaseHasB2"
    >
  >;
  readonly itemOwners: Partial<Record<ItemId, ItemOwner>>;
  readonly facts?: readonly string[];
}

export interface WorldCellDef {
  readonly id: string;
  readonly label: string;
  readonly labelHi: string;
  readonly center: Vec3;
  readonly radius: number;
  readonly neighbors: readonly string[];
  readonly isInterior?: boolean;
  readonly isProtected?: boolean;
}

export interface SimulationSnapshot {
  tick: number;
  activeTimeSec: number;
  paused: boolean;
  suspended: boolean;
  weather: WeatherKind;
  rainIntensity: number;
  timeLabel: string;
  routeChoice: "none" | "market" | "forest";
  activeCellId: string;
  loadedCells: string[];
  playerLead: Lead;
  playerOnFoot: boolean;
  playerTransform: Transform;
  playerVelocity: Vec3;
  playerCarrying: ItemId | null;
  firearmEquipped: boolean;
  firearmAllowed: boolean;
  firearmBlockedReason: string | null;
  aimingAtProtected: boolean;
  aimHitTarget: { id: string; kind: "adult" | "deer" | "none"; position: Vec3 } | null;
  jeep: JeepState;
  actors: ActorState[];
  traffic: TrafficVehicleState[];
  wildlife: WildlifeState[];
  props?: PropState[];
  arcade?: ArcadeRunState | null;
  pursuit: PursuitState;
  itemOwners: Record<ItemId, ItemOwner>;
  facts: string[];
  lastEvents: GameEvent[];
  cameraMode: CameraMode;
  nearestInteractable: { id: string; label: string; labelHi: string; distance: number } | null;
  naazLettersLit: number; // 0..4 for finale
  projectorMaskWidth: number; // 0..1 (1 = full width B2)
  privateAudioUnlocked: boolean;
  cinemaScreenState: "blank" | "film_tight" | "film_dev_insert" | "credits" | "photos" | "b2_full" | "dark";
}

export interface SaveDTO {
  schemaVersion: number;
  arcId: string;
  chapterId: string;
  chapterRevision: number;
  nextStepId: string;
  completedChapters: string[];
  unlockedChapters: string[];
  facts: string[];
  checkpointId: string | null;
  playerLead: Lead;
  playerOnFoot: boolean;
  playerTransform: Transform;
  jeepTransform: Transform;
  jeepSeats: Record<SeatId, Lead | null>;
  jeepFlags: {
    dashOpen: boolean;
    earthStrapTight: boolean;
    starterReady: boolean;
    plateInspected: boolean;
    dryCaseHasSix: boolean;
    dryCaseHasB2: boolean;
  };
  itemOwners: Record<ItemId, ItemOwner>;
  weather: WeatherKind;
  timeLabel: string;
  worldSeed: number;
  routeChoice: "none" | "market" | "forest";
  savedAtIso: string;
  // Never store live renderer handles.
  [key: string]: unknown;
}

export interface SettingsDTO {
  schemaVersion: number;
  subtitleLanguage: SubtitleLanguage;
  subtitleSize: "small" | "medium" | "large";
  qualityTier: QualityTier;
  adaptiveQuality: boolean;
  reducedShake: boolean;
  motionBlur?: boolean;
  holdToFrame: boolean;
  assistedInteractions: boolean;
  volumeMaster: number;
  volumeAmbience: number;
  volumeVoice: number;
  storyVoice?: boolean;
  keyBindings: Record<string, string>;
}

export interface AssetManifestEntry {
  readonly id: string;
  readonly version: string;
  readonly kind: "cell" | "characters" | "vehicle" | "audio" | "film" | "ui";
  readonly estimatedBytes: number;
  readonly critical: boolean;
}
