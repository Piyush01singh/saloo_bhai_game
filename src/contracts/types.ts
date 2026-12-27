export type Lead = "kabir" | "meera" | "raghu";

export type CameraMode = "chase" | "orbit" | "foot";

export type QualityTier = "low" | "medium" | "high";

export type SeatId = "driver" | "front_passenger" | "rear_left";

export type WeatherKind = "clear" | "drizzle" | "rain" | "easing";

export type ServiceKind = "police" | "ranger" | "gang";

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

export type GameEvent =
  /** Someone was run over. This is the crime that brings the police. */
  | { type: "Injury"; victim: string; kind: "adult" | "deer"; tick: number }
  | { type: "PursuitEnded"; result: "escaped" | "caught" | "timeout"; tick: number }
  | { type: "GangStarted"; tick: number }
  | { type: "GangEnded"; result: "lost" | "wrecked" | "caught"; tick: number }
  | { type: "GangWrecked"; unitId: string; tick: number }
  | { type: "Coin"; tick: number }
  | { type: "ChildProtectionBlocked"; entityId: string; reason: "boundary" | "vehicle" }
  /** strength 0..1 from the contact impulse, so sound, camera and damage all scale with the real hit. */
  | { type: "VehicleImpact"; with: "building" | "traffic" | "police" | "gang" | "prop"; targetId: string; strength: number; position: Vec3; tick: number }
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

/** A spinning coin on the road. Taken coins come back after a while. */
export interface CoinState {
  x: number;
  z: number;
  /** Seconds until it returns; 0 while it can be picked up. */
  awaySec: number;
}

/** The score of the current drive, shown on the HUD and result card. Owned by src/arcade. */
export interface ArcadeRunState {
  score: number;
  coins: number;
  /** 1 in calm traffic; rises with police stars and the gang on your tail. */
  multiplier: number;
  distanceM: number;
  escapes: number;
  elapsedSec: number;
  popups: { id: number; label: string; points: number; tone: "good" | "alert" }[];
}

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
  injuredSec?: number;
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
  injuredSec?: number;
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

/** The studio don and his men. They always know where you are; the only way out is speed or a wreck. */
export interface GangState {
  active: boolean;
  elapsedSec: number;
  /** Seconds the player has been out of reach. */
  lostSec: number;
  /** Seconds before passing the studio provokes them again. */
  cooldownSec: number;
  units: PursuitUnitState[];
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
  hornPressed: boolean;
  lookDeltaX: number;
  lookDeltaY: number;
  nitro?: number; // 0..1
}

export interface SimulationSnapshot {
  tick: number;
  activeTimeSec: number;
  paused: boolean;
  suspended: boolean;
  weather: WeatherKind;
  rainIntensity: number;
  playerLead: Lead;
  playerOnFoot: boolean;
  playerTransform: Transform;
  playerVelocity: Vec3;
  jeep: JeepState;
  actors: ActorState[];
  traffic: TrafficVehicleState[];
  wildlife: WildlifeState[];
  props?: PropState[];
  coins?: readonly CoinState[];
  arcade: ArcadeRunState | null;
  pursuit: PursuitState;
  gang: GangState;
  lastEvents: GameEvent[];
  cameraMode: CameraMode;
}

export interface SettingsDTO {
  volume: number;
  qualityTier: QualityTier;
  adaptiveQuality: boolean;
  reducedShake: boolean;
}
