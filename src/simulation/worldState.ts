import type {
  ActorState,
  BuildingCollider,
  GameEvent,
  InputState,
  ItemId,
  ItemOwner,
  JeepState,
  Lead,
  PropState,
  ProtectedBay,
  PursuitState,
  SpeedHump,
  TrafficVehicleState,
  Transform,
  WeatherKind,
  WildlifeState
} from "../contracts";
import { cloneVec3, segmentIntersectsAABB } from "./math";

export function createEmptyInput(): InputState {
  return {
    moveForward: 0,
    moveRight: 0,
    throttle: 0,
    brake: 0,
    handbrake: 0,
    steer: 0,
    jog: false,
    interactPressed: false,
    cameraCyclePressed: false,
    pausePressed: false,
    lookDeltaX: 0,
    lookDeltaY: 0,
    zoomDelta: 0,
    framingHeld: false,
    capturePressed: false,
    firearmTogglePressed: false,
    firearmAimHeld: false,
    firearmFirePressed: false,
    firearmHolsterPressed: false,
    gesturePressed: false
  };
}

export function createInitialJeepState(transform: Transform): JeepState {
  return {
    plate: "NB 04 2711",
    position: cloneVec3(transform.position),
    yaw: transform.yaw,
    speed: 0,
    steerAngle: 0,
    angularVel: 0,
    suspensionY: 0,
    suspensionVel: 0,
    pitch: 0,
    roll: 0,
    throttle: 0,
    brake: 0,
    handbrake: 1,
    headlightsOn: true,
    mapLampOn: false,
    mirrorTilted: true,
    mirrorNotchPressed: false,
    dashOpen: false,
    bonnetOpen: false,
    earthStrapTight: true,
    starterReady: true,
    plateInspected: false,
    chippedCornerVisible: true,
    rearDoorOpen: false,
    seats: {
      driver: "kabir",
      front_passenger: "meera",
      rear_left: "raghu"
    },
    dryCaseHasSix: false,
    dryCaseHasB2: false,
    engineRpm: 800,
    wheelSpin: 0,
    braking: false,
    reversing: false,
    nitro: 1,
    nitroActive: false,
    damage: 0
  };
}

export function createInitialPursuitState(): PursuitState {
  return {
    active: false,
    startTick: 0,
    elapsedSec: 0,
    deadlineSec: 180,
    stars: 0,
    activeServices: [],
    victimIds: [],
    anyObserverSeesPlayer: false,
    unseenSec: 0,
    escapeThresholdSec: 15,
    arrestHoldSec: 2.2,
    units: [],
    lastResult: "none"
  };
}

export function createDefaultItemOwners(): Record<ItemId, ItemOwner> {
  return {
    reel_six: "studio_bench",
    reel_trailer: "studio_bench",
    clipping: "studio_bench",
    contact_print: "jeep_dash",
    key_17: "jeep_dash",
    audio_take_private: "meera",
    reel_a2: "vault_17",
    reel_b1: "vault_17",
    reel_b2: "vault_17",
    spanner_ring: "jeep_case",
    firearm: "kabir",
    postcard_clock: "garage_table"
  };
}

export function weatherToRainIntensity(weather: WeatherKind): number {
  switch (weather) {
    case "clear":
      return 0;
    case "drizzle":
      return 0.35;
    case "rain":
      return 0.85;
    case "easing":
      return 0.25;
  }
}

export function hasSolidLineOfSight(
  from: { x: number; y: number; z: number },
  to: { x: number; y: number; z: number },
  colliders: readonly BuildingCollider[]
): boolean {
  for (const c of colliders) {
    if (!c.blocksSight) continue;
    if (segmentIntersectsAABB(from, to, c.bounds) !== null) {
      return false;
    }
  }
  return true;
}

export interface WorldQueryContext {
  colliders: readonly BuildingCollider[];
  protectedBays: readonly ProtectedBay[];
  speedHumps: readonly SpeedHump[];
}

export interface SimCoreState {
  playerLead: Lead;
  playerOnFoot: boolean;
  playerTransform: Transform;
  playerVelocity: { x: number; y: number; z: number };
  playerCarrying: ItemId | null;
  firearmEquipped: boolean;
  weather: WeatherKind;
  timeLabel: string;
  routeChoice: "none" | "market" | "forest";
  activeCellId: string;
  loadedCells: string[];
  jeep: JeepState;
  actors: ActorState[];
  traffic: TrafficVehicleState[];
  props?: PropState[];
  wildlife: WildlifeState[];
  pursuit: PursuitState;
  itemOwners: Record<ItemId, ItemOwner>;
  facts: Set<string>;
  events: GameEvent[];
  worldSeed: number;
  naazLettersLit: number;
  projectorMaskWidth: number;
  privateAudioUnlocked: boolean;
  cinemaScreenState: "blank" | "film_tight" | "film_dev_insert" | "credits" | "photos" | "b2_full" | "dark";
}
