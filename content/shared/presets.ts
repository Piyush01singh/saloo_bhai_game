import type { ActionPreset, AssetManifestEntry, StartPreset } from "../../src/contracts";

export const ASSET_MANIFEST: readonly AssetManifestEntry[] = [
  { id: "shared.core", version: "1.0.0", kind: "ui", estimatedBytes: 420_000, critical: true },
  { id: "shared.noorabad", version: "1.0.0", kind: "cell", estimatedBytes: 1_800_000, critical: true },
  { id: "shared.jeep", version: "1.0.0", kind: "vehicle", estimatedBytes: 620_000, critical: true },
  { id: "shared.cast", version: "1.0.0", kind: "characters", estimatedBytes: 1_200_000, critical: true },
  { id: "naaz.forest.v1", version: "1.0.0", kind: "film", estimatedBytes: 580_000, critical: false },
  { id: "naaz.dash.v1", version: "1.0.0", kind: "film", estimatedBytes: 520_000, critical: false },
  { id: "naaz.wide.v1", version: "1.0.0", kind: "film", estimatedBytes: 640_000, critical: false },
  { id: "naaz.taps.v1", version: "1.0.0", kind: "film", estimatedBytes: 720_000, critical: false },
  { id: "postcard.clock.v1", version: "1.0.0", kind: "cell", estimatedBytes: 340_000, critical: false }
];

export const START_PRESETS: readonly StartPreset[] = [
  {
    id: "naaz.stalls.2330",
    cellId: "naaz",
    weather: "rain",
    timeLabel: "11:30 PM",
    playerOnFoot: true,
    playerTransform: { position: { x: -2.2, y: 0, z: 9.8 }, yaw: 0.45 },
    jeepTransform: { position: { x: 0, y: 0, z: 12 }, yaw: 0 },
    seats: { driver: null, front_passenger: "meera", rear_left: "raghu" },
    jeepFlags: {
      headlightsOn: true,
      mapLampOn: false,
      dashOpen: false,
      bonnetOpen: false,
      earthStrapTight: true,
      starterReady: true,
      plateInspected: false,
      dryCaseHasSix: false,
      dryCaseHasB2: false
    },
    itemOwners: {
      reel_six: "studio_bench",
      reel_trailer: "studio_bench",
      clipping: "studio_bench",
      contact_print: "jeep_dash",
      key_17: "jeep_dash"
    }
  },
  {
    id: "naaz.bay.after_cut",
    cellId: "naaz",
    weather: "rain",
    timeLabel: "12:12 AM",
    playerOnFoot: false,
    playerTransform: { position: { x: 0, y: 0, z: 6 }, yaw: 0 },
    jeepTransform: { position: { x: 0, y: 0, z: 6 }, yaw: 0 },
    seats: { driver: "kabir", front_passenger: "meera", rear_left: "raghu" },
    jeepFlags: {
      headlightsOn: true,
      mapLampOn: true,
      dashOpen: false,
      bonnetOpen: false,
      earthStrapTight: true,
      starterReady: true,
      plateInspected: true,
      dryCaseHasSix: false,
      dryCaseHasB2: false
    },
    itemOwners: {
      reel_six: "projectionist",
      clipping: "kabir",
      contact_print: "jeep_dash",
      key_17: "jeep_dash"
    }
  },
  {
    id: "garage.table.ready",
    cellId: "garage",
    weather: "rain",
    timeLabel: "12:48 AM",
    playerOnFoot: false,
    playerTransform: { position: { x: 50, y: 0, z: -20 }, yaw: Math.PI },
    jeepTransform: { position: { x: 50, y: 0, z: -20 }, yaw: Math.PI },
    seats: { driver: "meera", front_passenger: "kabir", rear_left: "raghu" },
    jeepFlags: {
      headlightsOn: true,
      mapLampOn: true,
      dashOpen: true,
      bonnetOpen: false,
      earthStrapTight: true,
      starterReady: true,
      plateInspected: true,
      dryCaseHasSix: false,
      dryCaseHasB2: false
    },
    itemOwners: {
      reel_six: "projectionist",
      clipping: "kabir",
      contact_print: "meera",
      key_17: "meera",
      reel_b2: "vault_17"
    }
  },
  {
    id: "studio.roof.b2_ready",
    cellId: "studio",
    weather: "easing",
    timeLabel: "1:35 AM",
    playerOnFoot: true,
    playerTransform: { position: { x: 147.8, y: 0, z: 22.8 }, yaw: 0.4 },
    jeepTransform: { position: { x: 150, y: 0, z: 22 }, yaw: -Math.PI / 2 },
    seats: { driver: "raghu", front_passenger: "kabir", rear_left: "meera" },
    jeepFlags: {
      headlightsOn: true,
      mapLampOn: false,
      dashOpen: true,
      bonnetOpen: false,
      earthStrapTight: false,
      starterReady: false,
      plateInspected: true,
      dryCaseHasSix: false,
      dryCaseHasB2: true
    },
    itemOwners: {
      reel_six: "projectionist",
      clipping: "kabir",
      contact_print: "meera",
      key_17: "meera",
      reel_b2: "jeep_case",
      spanner_ring: "jeep_case",
      audio_take_private: "meera"
    }
  },
  {
    id: "garage.postcard.start",
    cellId: "garage",
    weather: "clear",
    timeLabel: "6:15 AM",
    playerOnFoot: true,
    playerTransform: { position: { x: 48.5, y: 0, z: -26 }, yaw: 0 },
    jeepTransform: { position: { x: 52, y: 0, z: -20 }, yaw: 0 },
    seats: { driver: "meera", front_passenger: "kabir", rear_left: null },
    jeepFlags: {
      headlightsOn: false,
      dashOpen: true,
      earthStrapTight: true,
      starterReady: true,
      plateInspected: true
    },
    itemOwners: {
      postcard_clock: "garage_table",
      reel_six: "archive_case",
      reel_b2: "archive_case"
    }
  }
];

export const ACTION_PRESETS: readonly ActionPreset[] = [
  // === Chapter 01 · The Forest Shortcut ===
  {
    id: "film.blankAtBridge",
    action: "scene",
    label: "11:30 PM · The House Goes Quiet",
    labelHi: "रात 11:30 · पर्दा सफ़ेद हो गया",
    prompt: "Watch the final reel break at the third girder",
    promptHi: "तीसरे गर्डर पर आख़िरी रील टूटते देखें",
    sceneId: "scene.blank_at_bridge",
    skippable: true
  },
  {
    id: "jeep.comparePlate",
    action: "inspect",
    label: "Inspect Plate NB 04 2711",
    labelHi: "नंबर प्लेट NB 04 2711 जाँचें",
    prompt: "Walk to the jeep front and compare the chipped corner",
    promptHi: "जीप के आगे जाकर टूटा कोना मिलाएँ",
    zoneCenter: { x: 0, y: 0, z: 12 },
    zoneRadius: 6.5,
    minigame: "plate_compare",
    setFacts: ["plate_matched"],
    destinationName: "Red Jeep (NB 04 2711)",
    destinationNameHi: "लाल जीप (NB 04 2711)"
  },
  {
    id: "party.toStudio",
    action: "drive",
    label: "Drive to the Old Studio",
    labelHi: "पुराने स्टूडियो तक चलाएँ",
    prompt: "Keep left past the pharmacy bend & bus depot to the Old Studio",
    promptHi: "दवाखाना मोड़ और डिपो से बाएँ रखकर पुराने स्टूडियो चलें",
    zoneCenter: { x: 150, y: 0, z: 24 },
    zoneRadius: 14,
    requireDriver: "kabir",
    requireParty: ["kabir", "meera", "raghu"],
    requireStopped: true,
    weatherAfter: "rain",
    destinationName: "Old Studio Cutting Room",
    destinationNameHi: "पुराना स्टूडियो कटिंग रूम"
  },
  {
    id: "bench.findSixAndClipping",
    action: "inspect",
    label: "Inspect Rewind Bench",
    labelHi: "रिवाइंड बेंच जाँचें",
    prompt: "Find Reel Six and the folded newspaper clipping",
    promptHi: "रील 6 और मुड़ी हुई अख़बार की कतरन खोजें",
    zoneCenter: { x: 154, y: 0, z: 24 },
    zoneRadius: 12,
    minigame: "six_and_clipping",
    grantItems: [
      { item: "clipping", owner: "kabir" },
      { item: "reel_six", owner: "kabir" }
    ],
    setFacts: ["found_six", "found_clipping"],
    destinationName: "Rewind Bench",
    destinationNameHi: "रिवाइंड बेंच"
  },
  {
    id: "jeep.secureSixAndBoard",
    action: "carry",
    label: "Strap Six & Board",
    labelHi: "रील 6 बाँधें और बैठें",
    prompt: "Secure Reel Six in the dry case behind Meera's seat",
    promptHi: "मीरा की सीट के पीछे सूखे केस में रील 6 सुरक्षित करें",
    zoneCenter: { x: 150, y: 0, z: 24 },
    zoneRadius: 14,
    transferItems: [{ item: "reel_six", to: "jeep_case" }],
    setFacts: ["six_strapped"],
    destinationName: "Jeep Dry Case",
    destinationNameHi: "जीप का सूखा केस"
  },
  {
    id: "party.toNaazWithSix",
    action: "drive",
    label: "Return to Naaz Cinema",
    labelHi: "नाज़ सिनेमा लौटें",
    prompt: "Take Sadar Bazaar or the Forest Bridge back to Naaz (connecting lane lets you switch)",
    promptHi: "सदर बाज़ार या जंगल पुल से नाज़ लौटें",
    zoneCenter: { x: 0, y: 0, z: 8 },
    zoneRadius: 14,
    requireDriver: "kabir",
    requireParty: ["kabir", "meera", "raghu"],
    requireItems: ["reel_six"],
    requireStopped: true,
    requireRoute: "any",
    destinationName: "Naaz Covered Bay",
    destinationNameHi: "नाज़ का कवर्ड बे"
  },
  {
    id: "bay.giveSix",
    action: "carry",
    label: "Hand Six to Projectionist",
    labelHi: "प्रोजेक्शनिस्ट को रील 6 दें",
    prompt: "Deliver Reel Six at the rear doors of Naaz",
    promptHi: "नाज़ के पिछले दरवाज़े पर रील 6 सौंपें",
    zoneCenter: { x: 0, y: 0, z: 6 },
    zoneRadius: 12,
    transferItems: [{ item: "reel_six", to: "projectionist" }],
    setFacts: ["six_delivered"],
    destinationName: "Naaz Rear Doors",
    destinationNameHi: "नाज़ के पिछले दरवाज़े"
  },
  {
    id: "film.matchAndRepeatLine",
    action: "scene",
    label: "The Match Cut",
    labelHi: "मैच कट",
    prompt: "Two fingers on the mirror, a wink, two taps on the wheel",
    promptHi: "शीशे पर दो उँगलियाँ, आँख का इशारा, स्टीयरिंग पर दो थपकी",
    sceneId: "scene.match_cut",
    skippable: true,
    setFacts: ["saw_dev_insert", "dash_seam_spotted"]
  },

  // === Chapter 02 · Inside the Dashboard ===
  {
    id: "dash.takeTwo",
    action: "operate",
    label: "Open the Concealed Panel",
    labelHi: "छुपा हुआ डैशबोर्ड खोलें",
    prompt: "Press the worn mirror notch, wink at Meera, then tap the wheel twice",
    promptHi: "शीशे के खाँचे को दबाएँ, इशारा करें, फिर स्टीयरिंग पर दो थपकी दें",
    minigame: "dash_sequence",
    grantItems: [
      { item: "contact_print", owner: "jeep_dash" },
      { item: "key_17", owner: "jeep_dash" }
    ],
    setFacts: ["dash_opened", "found_contact_print", "found_key_17"]
  },
  {
    id: "party.toGarage",
    action: "drive",
    label: "Drive to Raghu Motors",
    labelHi: "रघु मोटर्स चलें",
    prompt: "Keep left past the tea seller to Raghu Motors beside the depot",
    promptHi: "चाय वाले के पास से बाएँ रखकर रघु मोटर्स चलें",
    zoneCenter: { x: 52, y: 0, z: -22 },
    zoneRadius: 14,
    requireDriver: "kabir",
    requireParty: ["kabir", "meera", "raghu"],
    requireStopped: true,
    destinationName: "Raghu Motors",
    destinationNameHi: "रघु मोटर्स"
  },
  {
    id: "garage.traceAlign",
    action: "frame",
    label: "Align Clipping & Contact Print",
    labelHi: "कतरन और फ़ोटो मिलाएँ",
    prompt: "Match the third girder finial and striped canopy on the tracing table",
    promptHi: "ट्रेसिंग टेबल पर तीसरे गर्डर का कोना और छतरी मिलाएँ",
    zoneCenter: { x: 50, y: 0, z: -26 },
    zoneRadius: 14,
    minigame: "trace_align",
    setFacts: ["overlook_identified", "raghu_admitted"]
  },
  {
    id: "garage.handKeyToMeera",
    action: "carry",
    label: "Give Key 17 & Print to Meera",
    labelHi: "मीरा को चाबी 17 और फ़ोटो दें",
    prompt: "Transfer brass key 17 and the contact print to Meera",
    promptHi: "पीतल की चाबी 17 और कॉन्टैक्ट प्रिंट मीरा को सौंपें",
    transferItems: [
      { item: "key_17", to: "meera" },
      { item: "contact_print", to: "meera" }
    ],
    setFacts: ["meera_has_key_17"]
  },

  // === Chapter 03 · The Wide Shot ===
  {
    id: "ride.toBalcony",
    action: "scene",
    label: "Ride to River Ghat",
    labelHi: "नदी घाट की सवारी",
    prompt: "Ride with Kabir and Raghu to the survey balcony steps",
    promptHi: "कबीर और रघु के साथ सर्वे बालकनी चलें",
    sceneId: "scene.balcony_arrival",
    skippable: true
  },
  {
    id: "balcony.matchView",
    action: "frame",
    label: "Match the Bridge Sightline",
    labelHi: "पुल का एंगल मिलाएँ",
    prompt: "Line up the peacock weather vane inside the third girder (UNIT B · POSITION 2)",
    promptHi: "तीसरे गर्डर के भीतर मोर वाली घूमने वाली चिड़िया मिलाएँ",
    minigame: "balcony_frame",
    setFacts: ["unit_b_pos_2_found"]
  },
  {
    id: "river.recordPrivateAudio",
    action: "scene",
    label: "Ask Before Recording",
    labelHi: "रिकॉर्डिंग से पहले अनुमति",
    prompt: "Record Raghu's private account — audio only, never played publicly",
    promptHi: "रघु की निजी आवाज़ रिकॉर्ड करें — यह कभी सार्वजनिक नहीं बजेगी",
    sceneId: "scene.river_confession",
    skippable: true,
    setFacts: ["private_audio_recorded"]
  },
  {
    id: "vault.openAndFindB2",
    action: "inspect",
    label: "Open Locker 17",
    labelHi: "लॉकर 17 खोलें",
    prompt: "Inspect rolls A2, B1 and B2 — select the peacock viewing print B2",
    promptHi: "A2, B1 और B2 रील जाँचें — मोर निशान वाली B2 चुनें",
    minigame: "vault_inspect",
    setFacts: ["vault_17_open", "b2_identified"]
  },
  {
    id: "viewer.inspectB2",
    action: "operate",
    label: "Inspect B2 Frame by Frame",
    labelHi: "B2 फ़्रेम-दर-फ़्रेम जाँचें",
    prompt: "Mark the cable snag first, then the steering turn toward the stall",
    promptHi: "पहले केबल फँसना, फिर स्टॉल की ओर मोड़ चिह्नित करें",
    minigame: "b2_viewer",
    setFacts: ["b2_marked_full_width"]
  },
  {
    id: "studio.handB2ToRaghu",
    action: "carry",
    label: "Hand B2 to Raghu",
    labelHi: "रघु को B2 सौंपें",
    prompt: "Give the rewound B2 print case to Raghu under the studio roof",
    promptHi: "स्टूडियो की छत के नीचे B2 का पैडेड केस रघु को दें",
    transferItems: [{ item: "reel_b2", to: "raghu" }],
    setFacts: ["raghu_holds_b2"]
  },

  // === Chapter 04 · Two Taps ===
  {
    id: "jeep.fixEarthStrap",
    action: "operate",
    label: "Repair the Earth Strap",
    labelHi: "अर्थ स्ट्रैप ठीक करें",
    prompt: "Inspect the belt & loose braided earth strap, tighten with ring spanner",
    promptHi: "रिंग स्पैनर से ढीला अर्थ स्ट्रैप कसें",
    minigame: "bonnet_repair",
    setFacts: ["jeep_repaired"]
  },
  {
    id: "raghu.driveB2ToNaaz",
    action: "drive",
    label: "Drive B2 Back to Naaz",
    labelHi: "B2 लेकर नाज़ लौटें",
    prompt: "Take either market or forest road back to Naaz (rain easing)",
    promptHi: "बाज़ार या जंगल के रास्ते नाज़ सिनेमा लौटें",
    zoneCenter: { x: 0, y: 0, z: 8 },
    zoneRadius: 14,
    requireDriver: "raghu",
    requireParty: ["raghu", "kabir", "meera"],
    requireItems: ["reel_b2"],
    requireStopped: true,
    requireRoute: "any",
    weatherAfter: "easing",
    destinationName: "Naaz Covered Bay",
    destinationNameHi: "नाज़ का कवर्ड बे"
  },
  {
    id: "booth.widenMask",
    action: "frame",
    label: "Widen Projector Mask",
    labelHi: "प्रोजेक्टर मास्क चौड़ा करें",
    prompt: "Widen the mask until both corner marks of B2 are visible",
    promptHi: "दोनों कोनों के निशान दिखने तक मास्क चौड़ा करें",
    minigame: "projector_mask",
    setFacts: ["mask_widened_full"]
  },
  {
    id: "stalls.twoTapsCue",
    action: "operate",
    label: "Two Taps Cue",
    labelHi: "दो थपकी का इशारा",
    prompt: "Tap twice on the wooden seat arm to cue the B2 screening",
    promptHi: "B2 दिखाने के लिए सीट की हत्थे पर दो बार थपकी दें",
    minigame: "two_taps_cue",
    setFacts: ["screening_cued"]
  },
  {
    id: "film.b2RevealAndOutro",
    action: "scene",
    label: "After the Oranges",
    labelHi: "संतरों के बाद",
    prompt: "Watch the full-width B2 print and the last few feet of film",
    promptHi: "पूरी चौड़ाई वाली B2 और आख़िरी कुछ फ़ीट फ़िल्म देखें",
    sceneId: "scene.b2_reveal",
    skippable: true,
    transferItems: [
      { item: "reel_b2", to: "archive_case" },
      { item: "reel_six", to: "archive_case" }
    ],
    setFacts: ["arc_naaz_complete"]
  },

  // === Future Arc Fixture (Section 10 · The Monsoon Postcard) ===
  {
    id: "postcard.collect",
    action: "inspect",
    label: "Inspect Depot Clock Postcard",
    labelHi: "डिपो घड़ी का पोस्टकार्ड देखें",
    prompt: "Study the two reference anchors on the postcard",
    promptHi: "पोस्टकार्ड के दो निशान देखें",
    minigame: "plate_compare",
    grantItems: [{ item: "postcard_clock", owner: "meera" }],
    setFacts: ["postcard_collected"]
  },
  {
    id: "postcard.reachDepot",
    action: "drive",
    label: "Drive to Depot Bay",
    labelHi: "डिपो बे तक चलाएँ",
    prompt: "Meera drives Kabir to the bus depot clock bay",
    promptHi: "मीरा कबीर के साथ डिपो घड़ी तक चलती है",
    zoneCenter: { x: 56, y: 0, z: 24 },
    zoneRadius: 16,
    requireDriver: "meera",
    requireParty: ["meera", "kabir"],
    requireStopped: true,
    destinationName: "Bus Depot Clock Bay",
    destinationNameHi: "बस डिपो घड़ी"
  },
  {
    id: "postcard.compose",
    action: "frame",
    label: "Align Clock Arch & Water Tank",
    labelHi: "घड़ी मेहराब और पानी की टंकी मिलाएँ",
    prompt: "Frame the old depot clock arch using the balcony framing tool",
    promptHi: "फ़्रेमिंग टूल से घड़ी मेहराब मिलाएँ",
    minigame: "postcard_align",
    setFacts: ["postcard_composed"]
  },
  {
    id: "postcard.share",
    action: "scene",
    label: "Share for the Exhibition",
    labelHi: "प्रदर्शनी के लिए साझा करें",
    prompt: "Send the matched still for the neighbourhood exhibition",
    promptHi: "मोहल्ला प्रदर्शनी के लिए तस्वीर भेजें",
    sceneId: "scene.postcard_share",
    skippable: true,
    setFacts: ["postcard_complete"]
  }
];
