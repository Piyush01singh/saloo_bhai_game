import type {
  ActorState,
  BuildingCollider,
  ProtectedBay,
  SpeedHump,
  TrafficVehicleState,
  Vec3,
  WildlifeState,
  WorldCellDef
} from "../../contracts";
import { createInitialJeepState } from "../../simulation";
import { buildLoopPath, sampleLane } from "./lanes";

export const NOORABAD_CELLS: readonly WorldCellDef[] = [
  {
    id: "naaz",
    label: "Naaz Cinema & Auto Stand",
    labelHi: "नाज़ सिनेमा और ऑटो स्टैंड",
    center: { x: 0, y: 0, z: 4 },
    radius: 36,
    neighbors: ["pharmacy", "bazaar", "river_forest"]
  },
  {
    id: "pharmacy",
    label: "Pharmacy Bend & Depot",
    labelHi: "दवाखाना मोड़ और डिपो",
    center: { x: 34, y: 0, z: 26 },
    radius: 40,
    neighbors: ["naaz", "garage", "studio"],
    isProtected: true
  },
  {
    id: "garage",
    label: "Raghu Motors",
    labelHi: "रघु मोटर्स",
    center: { x: 60, y: 0, z: -24 },
    radius: 32,
    neighbors: ["pharmacy", "bazaar"]
  },
  {
    id: "studio",
    label: "Noorabad Film Studio",
    labelHi: "नूराबाद फ़िल्म स्टूडियो",
    center: { x: 146, y: 0, z: 24 },
    radius: 40,
    neighbors: ["pharmacy", "bazaar", "river_forest"]
  },
  {
    id: "bazaar",
    label: "Sadar Bazaar",
    labelHi: "सदर बाज़ार",
    center: { x: 64, y: 0, z: -56 },
    radius: 56,
    neighbors: ["naaz", "garage", "studio", "river_forest"]
  },
  {
    id: "river_forest",
    label: "River Ghat & Forest Bridge",
    labelHi: "नदी घाट और जंगल पुल",
    center: { x: 96, y: 0, z: -88 },
    radius: 72,
    neighbors: ["studio", "bazaar", "naaz"]
  }
];

export interface RoadSegment {
  id: string;
  a: Vec3;
  b: Vec3;
  width: number;
  kind: "asphalt" | "market" | "forest" | "bridge" | "service" | "lane";
  route?: "market" | "forest" | "shared";
  label?: string;
}

export const NOORABAD_ROADS: readonly RoadSegment[] = [
  // Naaz exit -> Pharmacy bend -> Depot -> Studio
  { id: "r.naaz_exit", a: { x: 0, y: 0, z: -12 }, b: { x: 0, y: 0, z: 26 }, width: 10, kind: "asphalt", route: "shared" },
  { id: "r.pharmacy_bend", a: { x: 0, y: 0, z: 26 }, b: { x: 62, y: 0, z: 26 }, width: 10, kind: "asphalt", route: "shared", label: "Pharmacy Bend" },
  { id: "r.depot_to_studio", a: { x: 62, y: 0, z: 26 }, b: { x: 150, y: 0, z: 26 }, width: 9.5, kind: "service", route: "shared", label: "Studio Service Road" },

  // Depot <-> Raghu Motors
  { id: "r.depot_to_garage", a: { x: 62, y: 0, z: 26 }, b: { x: 62, y: 0, z: -56 }, width: 9, kind: "asphalt", route: "shared", label: "Raghu Motors Lane" },

  // Studio Gate Fork
  { id: "r.studio_fork", a: { x: 150, y: 0, z: 26 }, b: { x: 150, y: 0, z: -56 }, width: 9, kind: "service", route: "shared" },

  // Market Route (Sadar Bazaar)
  { id: "r.bazaar_east", a: { x: 150, y: 0, z: -56 }, b: { x: 0, y: 0, z: -56 }, width: 9.5, kind: "market", route: "market", label: "Sadar Bazaar" },
  // Signed Delivery Lane bypass around wedding procession
  { id: "r.bazaar_bypass", a: { x: 108, y: 0, z: -56 }, b: { x: 108, y: 0, z: -42 }, width: 6, kind: "lane", route: "market" },
  { id: "r.bazaar_bypass_mid", a: { x: 108, y: 0, z: -42 }, b: { x: 74, y: 0, z: -42 }, width: 6, kind: "lane", route: "market" },
  { id: "r.bazaar_bypass_exit", a: { x: 74, y: 0, z: -42 }, b: { x: 74, y: 0, z: -56 }, width: 6, kind: "lane", route: "market" },

  // Return to Naaz / Auto Stand
  // Bypass the solid rear wall of Naaz instead of sending cars through the screen.
  { id: "r.return_naaz", a: { x: 0, y: 0, z: -56 }, b: { x: 0, y: 0, z: -26 }, width: 10, kind: "asphalt", route: "shared" },
  { id: "r.cinema_turn", a: { x: 0, y: 0, z: -26 }, b: { x: -22, y: 0, z: -26 }, width: 9, kind: "asphalt", route: "shared" },
  { id: "r.cinema_lane", a: { x: -22, y: 0, z: -26 }, b: { x: -22, y: 0, z: 14 }, width: 9, kind: "asphalt", route: "shared" },
  { id: "r.cinema_bay", a: { x: -22, y: 0, z: 14 }, b: { x: 0, y: 0, z: 14 }, width: 9, kind: "asphalt", route: "shared" },

  // Forest & Riverside Bridge Route
  { id: "r.forest_east", a: { x: 150, y: 0, z: -56 }, b: { x: 150, y: 0, z: -86 }, width: 7.5, kind: "forest", route: "forest" },
  { id: "r.forest_to_bridge", a: { x: 150, y: 0, z: -86 }, b: { x: 118, y: 0, z: -86 }, width: 7.5, kind: "forest", route: "forest" },
  { id: "r.iron_bridge", a: { x: 118, y: 0, z: -86 }, b: { x: 68, y: 0, z: -86 }, width: 6.4, kind: "bridge", route: "forest", label: "Forest Iron Bridge" },
  { id: "r.bridge_to_ghat", a: { x: 68, y: 0, z: -86 }, b: { x: 0, y: 0, z: -86 }, width: 7.5, kind: "forest", route: "forest" },
  { id: "r.ghat_to_naaz", a: { x: 0, y: 0, z: -86 }, b: { x: 0, y: 0, z: -56 }, width: 8.5, kind: "asphalt", route: "forest" },

  // Connecting lane to switch routes halfway
  { id: "r.connector", a: { x: 128, y: 0, z: -56 }, b: { x: 128, y: 0, z: -86 }, width: 6.5, kind: "lane", route: "shared", label: "Connecting Lane" },
  { id: "r.connector_west", a: { x: 34, y: 0, z: -56 }, b: { x: 34, y: 0, z: -86 }, width: 6.5, kind: "lane", route: "shared", label: "West Connector" }
];

export const NOORABAD_SPEED_HUMPS: readonly SpeedHump[] = [
  { id: "hump.pharmacy", position: { x: 24, y: 0, z: 26 }, yaw: Math.PI / 2, width: 9.2, length: 2.2, height: 0.16 },
  { id: "hump.depot", position: { x: 54, y: 0, z: 26 }, yaw: Math.PI / 2, width: 9.2, length: 2.0, height: 0.14 },
  { id: "hump.bazaar", position: { x: 46, y: 0, z: -56 }, yaw: Math.PI / 2, width: 8.8, length: 2.0, height: 0.13 },
  { id: "hump.bridge_entry", position: { x: 122, y: 0, z: -86 }, yaw: Math.PI / 2, width: 6.8, length: 1.8, height: 0.12 }
];

/**
 * Protected recessed bays behind continuous iron rails / bollards.
 * Children are ambient only inside these bays.
 */
export const NOORABAD_PROTECTED_BAYS: readonly ProtectedBay[] = [
  {
    id: "bay.pharmacy_story",
    cellId: "pharmacy",
    bounds: { minX: 7, minY: 0, minZ: 31.2, maxX: 25, maxY: 4, maxZ: 37.5 },
    label: "Pharmacy Recessed Bay (Story Group)",
    hasRail: true,
    hasChildren: true,
    childIds: ["child.pharmacy_1"]
  },
  {
    id: "bay.pharmacy_east",
    cellId: "pharmacy",
    bounds: { minX: 28, minY: 0, minZ: 31.2, maxX: 46, maxY: 4, maxZ: 37.5 },
    label: "Pharmacy Sheltered Bay (Second Group)",
    hasRail: true,
    hasChildren: true,
    childIds: ["child.pharmacy_2"]
  }
];

export const NOORABAD_BUILDINGS: readonly BuildingCollider[] = [
  // Naaz Cinema side walls (leaving central aisle/bay open!)
  { id: "b.row_west", cellId: "naaz", bounds: { minX: -42, minY: 0, minZ: -33, maxX: -30, maxY: 12, maxZ: 49 }, blocksSight: true, label: "Station Road" },
  { id: "b.row_corner", cellId: "pharmacy", bounds: { minX: -30, minY: 0, minZ: 38, maxX: 5, maxY: 11, maxZ: 48 }, blocksSight: true, label: "Tea stalls" },
  { id: "b.row_depot", cellId: "pharmacy", bounds: { minX: 17, minY: 0, minZ: 3, maxX: 51, maxY: 9, maxZ: 17 }, blocksSight: true, label: "Depot Lane" },
  { id: "b.row_east", cellId: "studio", bounds: { minX: 72, minY: 0, minZ: 4, maxX: 113, maxY: 12, maxZ: 17 }, blocksSight: true, label: "Studio Road" },
  { id: "b.naaz_west", cellId: "naaz", bounds: { minX: -14, minY: 0, minZ: -12, maxX: -6.5, maxY: 10, maxZ: 6 }, blocksSight: true, label: "Naaz Cinema West Wing" },
  { id: "b.naaz_east", cellId: "naaz", bounds: { minX: 6.5, minY: 0, minZ: -12, maxX: 14, maxY: 10, maxZ: 6 }, blocksSight: true, label: "Naaz Cinema East Wing" },
  { id: "b.naaz_back", cellId: "naaz", bounds: { minX: -14, minY: 0, minZ: -15, maxX: 14, maxY: 10, maxZ: -12.5 }, blocksSight: true, label: "Naaz Back Wall" },

  // Pharmacy building behind protected bays
  { id: "b.pharmacy", cellId: "pharmacy", bounds: { minX: 5, minY: 0, minZ: 37.6, maxX: 48, maxY: 8.5, maxZ: 48 }, blocksSight: true, label: "Pharmacy & Shops" },

  // Bus Depot Brick Wall
  { id: "b.depot_wall", cellId: "pharmacy", bounds: { minX: 54, minY: 0, minZ: 34, maxX: 96, maxY: 6.5, maxZ: 46 }, blocksSight: true, label: "City Bus Depot" },

  // Raghu Motors garage shell (open door facing +Z)
  { id: "b.garage_back", cellId: "garage", bounds: { minX: 45, minY: 0, minZ: -38, maxX: 56, maxY: 6, maxZ: -36 }, blocksSight: true, label: "Raghu Motors Rear" },
  { id: "b.garage_side", cellId: "garage", bounds: { minX: 42, minY: 0, minZ: -38, maxX: 44.5, maxY: 6, maxZ: -18 }, blocksSight: true, label: "Raghu Motors Wall" },

  // Noorabad Film Studio lot, drawn by presentation/gfx/studio.ts
  { id: "b.studio_hall", cellId: "studio", bounds: { minX: 170, minY: 0, minZ: 3, maxX: 188, maxY: 9, maxZ: 29 }, blocksSight: true, label: "Sound Stage 1" },
  { id: "b.studio_stage2", cellId: "studio", bounds: { minX: 132, minY: 0, minZ: 44, maxX: 152.5, maxY: 9, maxZ: 58 }, blocksSight: true, label: "Sound Stage 2" },
  { id: "b.studio_gate_west", cellId: "studio", bounds: { minX: 154.4, minY: 0, minZ: 38.9, maxX: 156.6, maxY: 11.5, maxZ: 41.1 }, blocksSight: true, label: "Studio Gate" },
  { id: "b.studio_gate_east", cellId: "studio", bounds: { minX: 162.4, minY: 0, minZ: 30.9, maxX: 164.6, maxY: 11.5, maxZ: 33.1 }, blocksSight: true, label: "Studio Gate" },
  { id: "b.studio_set", cellId: "studio", bounds: { minX: 157.6, minY: 0, minZ: 8, maxX: 167, maxY: 1.2, maxZ: 24 }, blocksSight: false, label: "Outdoor Set" },
  { id: "b.studio_clapper", cellId: "studio", bounds: { minX: 157.4, minY: 0, minZ: 26, maxX: 160, maxY: 3, maxZ: 28.6 }, blocksSight: false, label: "Giant Clapperboard" },
  { id: "b.studio_wall", cellId: "studio", bounds: { minX: 133, minY: 0, minZ: 35.8, maxX: 152.5, maxY: 1.2, maxZ: 36.4 }, blocksSight: false, label: "Studio Wall" },
  { id: "b.studio_van_1", cellId: "studio", bounds: { minX: 169, minY: 0, minZ: 34, maxX: 178, maxY: 3.4, maxZ: 36.6 }, blocksSight: true, label: "Vanity Van" },
  { id: "b.studio_van_2", cellId: "studio", bounds: { minX: 171, minY: 0, minZ: 52, maxX: 180, maxY: 3.4, maxZ: 54.6 }, blocksSight: true, label: "Vanity Van" },
  { id: "b.studio_water_tower", cellId: "studio", bounds: { minX: 181.6, minY: 0, minZ: 41.6, maxX: 186.4, maxY: 11, maxZ: 46.4 }, blocksSight: false, label: "Water Tower" },

  // Sadar Bazaar shop blocks (solid cover for pursuit)
  { id: "b.bazaar_north_1", cellId: "bazaar", bounds: { minX: 14, minY: 0, minZ: -74, maxX: 29, maxY: 7.5, maxZ: -64 }, blocksSight: true, label: "Sweet Shop Row" },
  { id: "b.bazaar_north_2", cellId: "bazaar", bounds: { minX: 72, minY: 0, minZ: -74, maxX: 112, maxY: 7.5, maxZ: -64 }, blocksSight: true, label: "Bazaar Arcade" },
  { id: "b.bazaar_south", cellId: "bazaar", bounds: { minX: 18, minY: 0, minZ: -34, maxX: 46, maxY: 7, maxZ: -20 }, blocksSight: true, label: "Cinema Corner Block" },

  // River pump house (solid cover)
  { id: "b.pump_house", cellId: "river_forest", bounds: { minX: 56, minY: 0, minZ: -77, maxX: 66, maxY: 6.5, maxZ: -69 }, blocksSight: true, label: "Limewashed Pump House" },

  // Survey balcony block on opposite river bank
  { id: "b.balcony_base", cellId: "river_forest", bounds: { minX: 88, minY: 0, minZ: -112, maxX: 100, maxY: 5.5, maxZ: -102 }, blocksSight: true, label: "Survey Balcony Tower" }
];

export interface TrafficLane {
  id: string;
  points: readonly Vec3[];
  loop: boolean;
}

/**
 * Left-hand traffic lane splines!
 * When travelling +Z, left is +X. When travelling +X, left is -Z.
 * When travelling -Z, left is -X. When travelling -X, left is +Z.
 */
export const NOORABAD_TRAFFIC_LANES: readonly TrafficLane[] = [
  {
    id: "lane.oncoming_west",
    loop: true,
    points: [
      { x: -2.3, y: 0, z: 16.3 },
      { x: -24.3, y: 0, z: 16.3 },
      { x: -24.3, y: 0, z: -28.3 },
      { x: -2.3, y: 0, z: -28.3 },
      { x: -2.3, y: 0, z: -58.3 },
      { x: 64.3, y: 0, z: -58.3 },
      { x: 64.3, y: 0, z: 28.3 },
      { x: -2.3, y: 0, z: 28.3 },
      { x: -2.3, y: 0, z: 16.3 }
    ]
  },
  // Studio road <-> Bazaar <-> Raghu Motors lane, keeps clear of the Naaz forecourt
  {
    id: "lane.outbound_east",
    loop: true,
    points: [
      { x: 64.3, y: 0, z: 23.7 },
      { x: 147, y: 0, z: 23.7 },
      { x: 147, y: 0, z: -53.7 },
      { x: 64.3, y: 0, z: -53.7 },
      { x: 64.3, y: 0, z: 23.7 }
    ]
  },
  // Forest and iron bridge loop
  {
    id: "lane.forest_loop",
    loop: true,
    points: [
      { x: 1.9, y: 0, z: -58 },
      { x: 148.3, y: 0, z: -58 },
      { x: 148.3, y: 0, z: -84.4 },
      { x: 1.9, y: 0, z: -84.4 },
      { x: 1.9, y: 0, z: -58 }
    ]
  }
];

export function createInitialActors(): ActorState[] {
  return [
    // Three Leads
    {
      id: "lead.kabir",
      role: "lead",
      name: "Kabir",
      nameHi: "कबीर",
      protected: false,
      position: { x: 0, y: 0, z: 14 },
      yaw: 0,
      velocity: { x: 0, y: 0, z: 0 },
      pose: "sit",
      breathPhase: 0,
      breathRate: 0.25,
      height: 1.76,
      build: "average",
      skinTone: "#b57d56",
      garmentColor: "#2c3f58",
      garmentSecondary: "#232a33",
      garmentType: "shirt_trousers",
      gender: "man",
      ageGroup: "young_adult",
      inVehicle: true,
      seat: "driver",
      injured: false,
      gazeYaw: 0,
      gazePitch: 0,
      expression: "focused"
    },
    {
      id: "lead.meera",
      role: "lead",
      name: "Meera",
      nameHi: "मीरा",
      protected: false,
      position: { x: -0.6, y: 0, z: 14 },
      yaw: 0,
      velocity: { x: 0, y: 0, z: 0 },
      pose: "sit",
      breathPhase: 1.1,
      breathRate: 0.27,
      height: 1.64,
      build: "slim",
      skinTone: "#c28c66",
      garmentColor: "#8c3b36",
      garmentSecondary: "#d9b98a",
      garmentType: "salwar_kameez",
      gender: "woman",
      ageGroup: "young_adult",
      inVehicle: true,
      seat: "front_passenger",
      injured: false,
      gazeYaw: 0,
      gazePitch: 0,
      expression: "warm"
    },
    {
      id: "lead.raghu",
      role: "lead",
      name: "Raghu",
      nameHi: "रघु",
      protected: false,
      position: { x: 0.4, y: 0, z: 12.8 },
      yaw: 0,
      velocity: { x: 0, y: 0, z: 0 },
      pose: "sit",
      breathPhase: 2.3,
      breathRate: 0.23,
      height: 1.72,
      build: "broad",
      skinTone: "#9a6642",
      garmentColor: "#465a49",
      garmentSecondary: "#32373b",
      garmentType: "shirt_trousers",
      gender: "man",
      ageGroup: "older",
      inVehicle: true,
      seat: "rear_left",
      injured: false,
      gazeYaw: 0,
      gazePitch: 0,
      expression: "tense"
    },

    // Pharmacy story group — recessed behind continuous iron rail (bay.pharmacy_story)
    {
      id: "sleeper.pharmacy_man_1",
      role: "adult_sleeper",
      name: "Sleeping man (checked shirt)",
      nameHi: "सोता हुआ आदमी",
      protected: false,
      bayId: "bay.pharmacy_story",
      position: { x: 11.2, y: 0.16, z: 33.4 },
      yaw: Math.PI,
      velocity: { x: 0, y: 0, z: 0 },
      pose: "sleep",
      sleepPose: "side_towel",
      breathPhase: 0.2,
      breathRate: 0.21,
      height: 1.73,
      build: "average",
      skinTone: "#9c6b47",
      garmentColor: "#4f6b85",
      garmentSecondary: "#d8d1c2",
      garmentType: "shirt_trousers",
      gender: "man",
      ageGroup: "adult",
      inVehicle: false,
      injured: false,
      gazeYaw: 0,
      gazePitch: 0,
      expression: "asleep"
    },
    {
      id: "sleeper.pharmacy_woman_1",
      role: "adult_sleeper",
      name: "Sleeping woman (blue salwar)",
      nameHi: "सोती हुई महिला",
      protected: false,
      bayId: "bay.pharmacy_story",
      position: { x: 16.5, y: 0.16, z: 33.6 },
      yaw: Math.PI * 0.96,
      velocity: { x: 0, y: 0, z: 0 },
      pose: "sleep",
      sleepPose: "curl_pillow",
      breathPhase: 1.8,
      breathRate: 0.22,
      height: 1.6,
      build: "average",
      skinTone: "#ab7752",
      garmentColor: "#2f648a",
      garmentSecondary: "#7fa7c4",
      garmentType: "salwar_kameez",
      gender: "woman",
      ageGroup: "adult",
      inVehicle: false,
      injured: false,
      gazeYaw: 0,
      gazePitch: 0,
      expression: "asleep"
    },
    {
      id: "child.pharmacy_1",
      role: "child_sleeper",
      name: "Sleeping child",
      nameHi: "सोता हुआ बच्चा",
      protected: true, // SIMULATION RULE: always protected
      bayId: "bay.pharmacy_story",
      position: { x: 17.85, y: 0.16, z: 33.9 },
      yaw: Math.PI * 0.94,
      velocity: { x: 0, y: 0, z: 0 },
      pose: "sleep",
      sleepPose: "tuck_both_knees",
      breathPhase: 2.9,
      breathRate: 0.29,
      height: 1.12,
      build: "child",
      skinTone: "#b48058",
      garmentColor: "#b87a4b",
      garmentSecondary: "#6f8c7a",
      garmentType: "sweater",
      gender: "boy",
      ageGroup: "child",
      inVehicle: false,
      injured: false,
      gazeYaw: 0,
      gazePitch: 0,
      expression: "asleep"
    },

    // Second sheltered bay — bay.pharmacy_east
    {
      id: "sleeper.pharmacy_man_2",
      role: "adult_sleeper",
      name: "Sleeping elder man",
      nameHi: "सोते हुए बुज़ुर्ग",
      protected: false,
      bayId: "bay.pharmacy_east",
      position: { x: 31.5, y: 0.16, z: 33.5 },
      yaw: Math.PI,
      velocity: { x: 0, y: 0, z: 0 },
      pose: "sleep",
      sleepPose: "back_relaxed",
      breathPhase: 0.7,
      breathRate: 0.19,
      height: 1.69,
      build: "slim",
      skinTone: "#8f603f",
      garmentColor: "#c9c3b8",
      garmentSecondary: "#7b6c5a",
      garmentType: "sleepwear",
      gender: "man",
      ageGroup: "older",
      inVehicle: false,
      injured: false,
      gazeYaw: 0,
      gazePitch: 0,
      expression: "asleep"
    },
    {
      id: "sleeper.pharmacy_woman_2",
      role: "adult_sleeper",
      name: "Sleeping woman (sari)",
      nameHi: "सोती हुई महिला (साड़ी)",
      protected: false,
      bayId: "bay.pharmacy_east",
      position: { x: 36.8, y: 0.16, z: 33.6 },
      yaw: Math.PI * 1.04,
      velocity: { x: 0, y: 0, z: 0 },
      pose: "sleep",
      sleepPose: "one_knee_bent",
      breathPhase: 3.1,
      breathRate: 0.24,
      height: 1.59,
      build: "average",
      skinTone: "#a9744f",
      garmentColor: "#8c4252",
      garmentSecondary: "#d4b06a",
      garmentType: "sari",
      gender: "woman",
      ageGroup: "adult",
      inVehicle: false,
      injured: false,
      gazeYaw: 0,
      gazePitch: 0,
      expression: "asleep"
    },
    {
      id: "child.pharmacy_2",
      role: "child_sleeper",
      name: "Sleeping child (sheltered)",
      nameHi: "सोती हुई बच्ची",
      protected: true, // SIMULATION RULE: always protected
      bayId: "bay.pharmacy_east",
      position: { x: 38.05, y: 0.16, z: 33.85 },
      yaw: Math.PI * 1.02,
      velocity: { x: 0, y: 0, z: 0 },
      pose: "sleep",
      sleepPose: "nestle_caregiver",
      breathPhase: 4.0,
      breathRate: 0.3,
      height: 1.08,
      build: "child",
      skinTone: "#b07b54",
      garmentColor: "#d18f54",
      garmentSecondary: "#5d7b93",
      garmentType: "sweater",
      gender: "girl",
      ageGroup: "child",
      inVehicle: false,
      injured: false,
      gazeYaw: 0,
      gazePitch: 0,
      expression: "asleep"
    },

    // Awake / seated bystanders (ambient density halved; projectionist, porter & 1 musician kept for story/collision)
    {
      id: "bystander.projectionist",
      role: "projectionist",
      name: "Projectionist",
      nameHi: "प्रोजेक्शनिस्ट",
      protected: false,
      position: { x: 4.2, y: 0, z: 3.5 },
      yaw: 0.3,
      velocity: { x: 0, y: 0, z: 0 },
      pose: "stand",
      breathPhase: 0.5,
      breathRate: 0.25,
      height: 1.63,
      build: "average",
      skinTone: "#a56f4a",
      garmentColor: "#546b75",
      garmentSecondary: "#d4b783",
      garmentType: "sari",
      gender: "woman",
      ageGroup: "older",
      inVehicle: false,
      injured: false,
      gazeYaw: 0,
      gazePitch: 0,
      expression: "warm"
    },

    // Unprotected adult pedestrian on road edge (for normal collision testing in Phase 3)
    {
      id: "ped.naaz_porter",
      role: "adult_pedestrian",
      name: "Handcart Porter",
      nameHi: "ठेले वाला",
      protected: false,
      position: { x: -5.2, y: 0, z: 21.5 },
      yaw: Math.PI / 2,
      velocity: { x: 0, y: 0, z: 0 },
      pose: "walk",
      breathPhase: 0.9,
      breathRate: 0.26,
      height: 1.7,
      build: "slim",
      skinTone: "#915e3d",
      garmentColor: "#5e6a4f",
      garmentSecondary: "#45423d",
      garmentType: "shirt_trousers",
      gender: "man",
      ageGroup: "adult",
      inVehicle: false,
      injured: false,
      gazeYaw: 0,
      gazePitch: 0,
      expression: "neutral"
    },
    {
      id: "ped.bazaar_dancer_1",
      role: "procession",
      name: "Wedding band musician",
      nameHi: "बैंड वाला",
      protected: false,
      position: { x: 92, y: 0, z: -56 },
      yaw: Math.PI / 2,
      velocity: { x: 0, y: 0, z: 0 },
      pose: "stand",
      breathPhase: 0.4,
      breathRate: 0.28,
      height: 1.72,
      build: "average",
      skinTone: "#a77049",
      garmentColor: "#a82d2d",
      garmentSecondary: "#e6c35c",
      garmentType: "uniform",
      gender: "man",
      ageGroup: "young_adult",
      inVehicle: false,
      injured: false,
      gazeYaw: 0,
      gazePitch: 0,
      expression: "warm"
    },
    ...createAmbientWalkers()
  ];
}

export interface FootpathWalkerSpec {
  id: string;
  axis: "x" | "z";
  fixedCoord: number;
  min: number;
  max: number;
  startPos: number;
  dir: 1 | -1;
  speed: number;
  gender: ActorState["gender"];
  ageGroup: ActorState["ageGroup"];
  height: number;
  build: ActorState["build"];
  skinTone: string;
  garmentColor: string;
  garmentSecondary: string;
  name: string;
  nameHi: string;
}

/**
 * Phase 17: Continuous bidirectional footpath walkers across ALL Noorabad blocks.
 * Zero clipping with buildings, roads, or protected sleeping bays.
 */
export const FOOTPATH_WALKER_SPECS: readonly FootpathWalkerSpec[] = [
  // Spawn / Naaz Cinema plaza (immediately visible right at spawn!)
  { id: "walker.naaz_w1", axis: "z", fixedCoord: -5.8, min: 7, max: 19, startPos: 16.5, dir: -1, speed: 1.25, gender: "woman", ageGroup: "young_adult", height: 1.63, build: "slim", skinTone: "#bf8862", garmentColor: "#9c3b4c", garmentSecondary: "#ebd09c", name: "Commuter", nameHi: "राहगीर" },
  { id: "walker.naaz_e1", axis: "z", fixedCoord: 5.9, min: 7, max: 19, startPos: 13.5, dir: 1, speed: 1.15, gender: "man", ageGroup: "older", height: 1.72, build: "average", skinTone: "#996744", garmentColor: "#5c4d3e", garmentSecondary: "#2e3136", name: "Shopkeeper", nameHi: "दुकानदार" },
  { id: "walker.naaz_front_w", axis: "x", fixedCoord: 19.6, min: -18, max: -7, startPos: -10.5, dir: -1, speed: 1.18, gender: "man", ageGroup: "young_adult", height: 1.75, build: "average", skinTone: "#ad7650", garmentColor: "#355c7d", garmentSecondary: "#252c36", name: "Student", nameHi: "छात्र" },

  // Colaba Causeway / Pharmacy Bend north footpath (strictly opposite south sleeping bays!)
  { id: "walker.colaba_1", axis: "x", fixedCoord: 19.4, min: 16, max: 52, startPos: 19, dir: 1, speed: 1.32, gender: "woman", ageGroup: "adult", height: 1.62, build: "average", skinTone: "#b57e58", garmentColor: "#2d6a62", garmentSecondary: "#e2be76", name: "Colaba shopper", nameHi: "खरीदार" },
  { id: "walker.colaba_2", axis: "x", fixedCoord: 20.3, min: 16, max: 52, startPos: 42, dir: -1, speed: 1.12, gender: "man", ageGroup: "adult", height: 1.74, build: "broad", skinTone: "#966341", garmentColor: "#c4943e", garmentSecondary: "#383530", name: "Office worker", nameHi: "कर्मचारी" },

  // Marine Drive / Depot-Studio Road (both ways, clear of protected bays!)
  { id: "walker.artdeco_n1", axis: "x", fixedCoord: 19.4, min: 70, max: 114, startPos: 76, dir: 1, speed: 1.28, gender: "man", ageGroup: "young_adult", height: 1.77, build: "slim", skinTone: "#b8825b", garmentColor: "#486b8a", garmentSecondary: "#2a2d33", name: "Evening walker", nameHi: "शाम का यात्री" },
  { id: "walker.artdeco_n2", axis: "x", fixedCoord: 20.3, min: 70, max: 114, startPos: 105, dir: -1, speed: 1.1, gender: "woman", ageGroup: "young_adult", height: 1.64, build: "slim", skinTone: "#c48d68", garmentColor: "#7a4475", garmentSecondary: "#e6d2b5", name: "Evening walker", nameHi: "शाम की यात्री" },
  { id: "walker.depot_s1", axis: "x", fixedCoord: 32.6, min: 54, max: 96, startPos: 60, dir: 1, speed: 1.22, gender: "man", ageGroup: "older", height: 1.7, build: "average", skinTone: "#8f5f3e", garmentColor: "#8a7a64", garmentSecondary: "#3b3a36", name: "Elder", nameHi: "बुज़ुर्ग" },
  { id: "walker.depot_s2", axis: "x", fixedCoord: 33.4, min: 54, max: 96, startPos: 88, dir: -1, speed: 1.18, gender: "woman", ageGroup: "adult", height: 1.61, build: "average", skinTone: "#a9734d", garmentColor: "#a64c32", garmentSecondary: "#e0c59b", name: "Local resident", nameHi: "निवासी" },

  // Raghu Motors Lane (east footpath, clear of garage & road!)
  { id: "walker.lane_1", axis: "z", fixedCoord: 67.6, min: -46, max: 14, startPos: -8, dir: 1, speed: 1.2, gender: "man", ageGroup: "adult", height: 1.73, build: "average", skinTone: "#9f6b48", garmentColor: "#465e4c", garmentSecondary: "#2e3136", name: "Mechanic", nameHi: "मिस्त्री" },
  { id: "walker.lane_2", axis: "z", fixedCoord: 68.5, min: -46, max: 14, startPos: -28, dir: -1, speed: 1.15, gender: "woman", ageGroup: "young_adult", height: 1.65, build: "slim", skinTone: "#ba835d", garmentColor: "#386b8f", garmentSecondary: "#e8d8b7", name: "Resident", nameHi: "निवासी" },

  // Sadar Bazaar north footpath (both ways!)
  { id: "walker.bazaar_1", axis: "x", fixedCoord: -61.8, min: 16, max: 110, startPos: 34, dir: 1, speed: 1.26, gender: "woman", ageGroup: "adult", height: 1.62, build: "average", skinTone: "#ac7752", garmentColor: "#b8553d", garmentSecondary: "#eed5a6", name: "Market shopper", nameHi: "खरीदार" },
  { id: "walker.bazaar_2", axis: "x", fixedCoord: -62.9, min: 16, max: 110, startPos: 86, dir: -1, speed: 1.16, gender: "man", ageGroup: "older", height: 1.71, build: "average", skinTone: "#915e3d", garmentColor: "#6e5c4a", garmentSecondary: "#32302d", name: "Vendor", nameHi: "व्यापारी" },

  // Marine Drive coastal/riverfront promenade (both ways beside sea wall!)
  { id: "walker.prom_1", axis: "x", fixedCoord: -91.2, min: 10, max: 62, startPos: 22, dir: 1, speed: 1.05, gender: "woman", ageGroup: "young_adult", height: 1.64, build: "slim", skinTone: "#bf8862", garmentColor: "#2d5d8c", garmentSecondary: "#ecd8b8", name: "Promenade stroller", nameHi: "टहलती यात्री" },
  { id: "walker.prom_2", axis: "x", fixedCoord: -92.1, min: 10, max: 62, startPos: 52, dir: -1, speed: 1.08, gender: "man", ageGroup: "adult", height: 1.76, build: "average", skinTone: "#a4704a", garmentColor: "#753542", garmentSecondary: "#2c3138", name: "Promenade stroller", nameHi: "टहलते यात्री" },

  // Station Road west footpath (both ways!)
  { id: "walker.west_1", axis: "z", fixedCoord: -27.8, min: -22, max: 32, startPos: 2, dir: 1, speed: 1.24, gender: "man", ageGroup: "young_adult", height: 1.74, build: "average", skinTone: "#a8724c", garmentColor: "#426b6e", garmentSecondary: "#2b2f36", name: "Station commuter", nameHi: "यात्री" }
];

function createAmbientWalkers(): ActorState[] {
  return FOOTPATH_WALKER_SPECS.map((s, idx) => {
    const pos = s.axis === "x"
      ? { x: s.startPos, y: 0.14, z: s.fixedCoord }
      : { x: s.fixedCoord, y: 0.14, z: s.startPos };
    const yaw = s.axis === "x"
      ? (s.dir > 0 ? Math.PI / 2 : -Math.PI / 2)
      : (s.dir > 0 ? 0 : Math.PI);
    return {
      id: s.id,
      role: "adult_pedestrian",
      name: s.name,
      nameHi: s.nameHi,
      protected: false,
      position: pos,
      yaw,
      velocity: { x: 0, y: 0, z: 0 },
      pose: "walk",
      breathPhase: idx * 0.7,
      breathRate: 0.25 + (idx % 3) * 0.02,
      height: s.height,
      build: s.build,
      skinTone: s.skinTone,
      garmentColor: s.garmentColor,
      garmentSecondary: s.garmentSecondary,
      garmentType: s.gender === "woman" ? "salwar_kameez" : "shirt_trousers",
      gender: s.gender,
      ageGroup: s.ageGroup,
      inVehicle: false,
      injured: false,
      gazeYaw: 0,
      gazePitch: 0,
      expression: "neutral"
    };
  });
}

type TrafficKind = TrafficVehicleState["kind"];

const TRAFFIC_KINDS: Record<string, { length: number; width: number; height: number; maxSpeed: number; color: string; accentColor: string }> = {
  rickshaw: { length: 2.6, width: 1.4, height: 1.75, maxSpeed: 6.5, color: "#1f6b45", accentColor: "#f2c12e" },
  taxi: { length: 3.9, width: 1.65, height: 1.55, maxSpeed: 9.5, color: "#1c1c1e", accentColor: "#f2c12e" },
  sedan: { length: 4.2, width: 1.7, height: 1.45, maxSpeed: 10, color: "#8d99a6", accentColor: "#2b2f36" },
  scooter: { length: 1.8, width: 0.7, height: 1.55, maxSpeed: 8.5, color: "#b23a3a", accentColor: "#d9d4c7" },
  bus: { length: 8.6, width: 2.4, height: 2.9, maxSpeed: 7, color: "#a63d2f", accentColor: "#e8d9b0" },
  milk_van: { length: 4.6, width: 1.9, height: 2.1, maxSpeed: 7.5, color: "#e8ecef", accentColor: "#2f6fb0" },
  truck: { length: 6.4, width: 2.3, height: 2.8, maxSpeed: 6.5, color: "#c4762b", accentColor: "#2d6a62" }
};

/** [lane, kinds, fraction of the lap where the first vehicle starts] */
const TRAFFIC_PLAN: readonly (readonly [string, readonly TrafficKind[], number])[] = [
  ["lane.oncoming_west", ["rickshaw", "taxi", "scooter", "milk_van"], 0.18],
  ["lane.outbound_east", ["bus", "taxi", "rickshaw", "sedan"], 0.05],
  ["lane.forest_loop", ["truck", "scooter", "sedan", "rickshaw", "taxi"], 0.11]
];

/** Start points used by chapters, free drive and quick chase: nothing spawns on top of them. */
const SPAWN_KEEP_CLEAR: readonly (readonly [number, number])[] = [
  [0, 12], [0, 6], [34, 26], [16, 25], [150, 22], [50, -20], [52, -20], [48.5, -26], [135, -84], [92, -56]
];

export function createInitialTraffic(): TrafficVehicleState[] {
  const out: TrafficVehicleState[] = [];
  for (const [laneId, kinds, start] of TRAFFIC_PLAN) {
    const path = buildLoopPath(NOORABAD_TRAFFIC_LANES.find((l) => l.id === laneId)!.points);
    kinds.forEach((kind, i) => {
      const spec = TRAFFIC_KINDS[kind];
      let d = path.length * ((start + i / kinds.length) % 1);
      for (let tries = 0; tries < 200; tries++, d += 3) {
        const p = sampleLane(path, d);
        const blocked =
          SPAWN_KEEP_CLEAR.some(([x, z]) => Math.hypot(p.x - x, p.z - z) < 14) ||
          out.some((o) => Math.hypot(p.x - o.position.x, p.z - o.position.z) < (spec.length + o.length) / 2 + 4);
        if (!blocked) break;
      }
      const p = sampleLane(path, d);
      out.push({
        id: `traffic.${kind}_${out.length + 1}`,
        kind,
        laneId,
        progress: (((d / path.length) % 1) + 1) % 1,
        speed: 0,
        position: { x: p.x, y: 0, z: p.z },
        yaw: p.yaw,
        indicator: "none",
        waiting: false,
        stopTimer: 0,
        ...spec
      });
    });
  }
  return out;
}

export function createInitialWildlife(): WildlifeState[] {
  return [
    {
      id: "wildlife.deer_1",
      kind: "deer",
      position: { x: 135, y: 0, z: -83.5 },
      yaw: Math.PI,
      targetOffset: -1,
      phase: 0.3,
      crossing: true,
      injured: false,
      rescueDispatched: false
    },
    {
      id: "wildlife.deer_2",
      kind: "deer",
      position: { x: 52, y: 0, z: -88.2 },
      yaw: 0,
      targetOffset: 1,
      phase: 1.8,
      crossing: false,
      injured: false,
      rescueDispatched: false
    },
    {
      id: "wildlife.peacock_1",
      kind: "peacock",
      position: { x: 126, y: 0, z: -85.4 },
      yaw: 0,
      targetOffset: 1,
      phase: 0.9,
      crossing: true,
      injured: false,
      rescueDispatched: false
    }
  ];
}

export function createDefaultJeep() {
  return createInitialJeepState({ position: { x: 0, y: 0, z: 12 }, yaw: 0 });
}

export function findNearestCell(pos: Vec3): WorldCellDef {
  let best = NOORABAD_CELLS[0];
  let bestDist = Infinity;
  for (const cell of NOORABAD_CELLS) {
    const d = Math.hypot(pos.x - cell.center.x, pos.z - cell.center.z);
    if (d < bestDist) {
      bestDist = d;
      best = cell;
    }
  }
  return best;
}

export function getLoadedCellsForPosition(pos: Vec3, velocity: Vec3): string[] {
  // Prefetch next cells using velocity + road connections (including both branches at the fork)
  const active = findNearestCell(pos);
  const loaded = new Set<string>([active.id]);
  for (const n of active.neighbors) {
    loaded.add(n);
  }
  const ahead = { x: pos.x + velocity.x * 2.5, y: 0, z: pos.z + velocity.z * 2.5 };
  const predicted = findNearestCell(ahead);
  loaded.add(predicted.id);
  for (const n of predicted.neighbors) {
    loaded.add(n);
  }
  // Always keep naaz & pharmacy resident as low-detail/critical anchor
  loaded.add("naaz");
  loaded.add("pharmacy");
  return Array.from(loaded);
}

export function isPositionOnRoad(pos: Vec3): { onRoad: boolean; kind: RoadSegment["kind"] | "offroad"; route: "market" | "forest" | "shared" | "none" } {
  for (const r of NOORABAD_ROADS) {
    const abx = r.b.x - r.a.x;
    const abz = r.b.z - r.a.z;
    const ab2 = abx * abx + abz * abz;
    if (ab2 < 1e-6) continue;
    const t = Math.max(0, Math.min(1, ((pos.x - r.a.x) * abx + (pos.z - r.a.z) * abz) / ab2));
    const px = r.a.x + abx * t;
    const pz = r.a.z + abz * t;
    const d = Math.hypot(pos.x - px, pos.z - pz);
    if (d <= r.width * 0.55) {
      return { onRoad: true, kind: r.kind, route: r.route ?? "shared" };
    }
  }
  return { onRoad: false, kind: "offroad", route: "none" };
}
