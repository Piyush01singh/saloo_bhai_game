import type { Chapter } from "../../../src/contracts";

export const NAAZ_CHAPTERS: readonly Chapter[] = [
  {
    id: "naaz.forest",
    arcId: "naaz",
    revision: 1,
    title: "01 · The Forest Shortcut",
    titleHi: "01 · जंगल का शॉर्टकट",
    lead: "kabir",
    party: ["meera", "raghu"],
    start: "naaz.stalls.2330",
    bundle: "naaz.forest.v1",
    steps: [
      { id: "blank", action: "scene", preset: "film.blankAtBridge" },
      { id: "plate", action: "inspect", preset: "jeep.comparePlate" },
      { id: "out", action: "drive", preset: "party.toStudio" },
      { id: "six", action: "inspect", preset: "bench.findSixAndClipping" },
      { id: "strap", action: "carry", preset: "jeep.secureSixAndBoard", checkpointAfter: true },
      { id: "back", action: "drive", preset: "party.toNaazWithSix" },
      { id: "deliver", action: "carry", preset: "bay.giveSix" },
      { id: "cut", action: "scene", preset: "film.matchAndRepeatLine" }
    ],
    unlock: "naaz.dash"
  },
  {
    id: "naaz.dash",
    arcId: "naaz",
    revision: 1,
    title: "02 · Inside the Dashboard",
    titleHi: "02 · डैशबोर्ड के अंदर",
    lead: "kabir",
    party: ["meera", "raghu"],
    start: "naaz.bay.after_cut",
    bundle: "naaz.dash.v1",
    steps: [
      { id: "take_two", action: "operate", preset: "dash.takeTwo" },
      { id: "to_garage", action: "drive", preset: "party.toGarage", checkpointAfter: true },
      { id: "align", action: "frame", preset: "garage.traceAlign" },
      { id: "handoff", action: "carry", preset: "garage.handKeyToMeera" }
    ],
    unlock: "naaz.wide"
  },
  {
    id: "naaz.wide",
    arcId: "naaz",
    revision: 1,
    title: "03 · The Wide Shot",
    titleHi: "03 · वाइड शॉट",
    lead: "meera",
    party: ["kabir", "raghu"],
    start: "garage.table.ready",
    bundle: "naaz.wide.v1",
    steps: [
      { id: "ride", action: "scene", preset: "ride.toBalcony" },
      { id: "sightline", action: "frame", preset: "balcony.matchView" },
      { id: "confession", action: "scene", preset: "river.recordPrivateAudio" },
      { id: "vault", action: "inspect", preset: "vault.openAndFindB2", checkpointAfter: true },
      { id: "viewer", action: "operate", preset: "viewer.inspectB2" },
      { id: "handoff_b2", action: "carry", preset: "studio.handB2ToRaghu" }
    ],
    unlock: "naaz.taps"
  },
  {
    id: "naaz.taps",
    arcId: "naaz",
    revision: 1,
    title: "04 · Two Taps",
    titleHi: "04 · दो थपकी",
    lead: "raghu",
    party: ["kabir", "meera"],
    start: "studio.roof.b2_ready",
    bundle: "naaz.taps.v1",
    steps: [
      { id: "repair", action: "operate", preset: "jeep.fixEarthStrap" },
      { id: "return_naaz", action: "drive", preset: "raghu.driveB2ToNaaz", checkpointAfter: true },
      { id: "mask", action: "frame", preset: "booth.widenMask" },
      { id: "cue", action: "operate", preset: "stalls.twoTapsCue" },
      { id: "screening", action: "scene", preset: "film.b2RevealAndOutro" }
    ]
  }
];
