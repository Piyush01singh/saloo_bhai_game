/// <reference types="vite/client" />
import type { PursuitState, SimulationSnapshot } from "../contracts";

export type ScenarioId =
  | "police_arrival"
  | "studio_rival"
  | "pedestrian_accident"
  | "entering_forest"
  | "deer_injury"
  | "spotted_again"
  | "escape";

export interface ScenarioMeta {
  id: ScenarioId;
  label: string;
  labelHi: string;
  hint: string;
}

export const SCENARIO_LIST: readonly ScenarioMeta[] = [
  { id: "police_arrival", label: "Police arrival", labelHi: "पुलिस आगमन", hint: "When police join a pursuit" },
  { id: "studio_rival", label: "Studio rival chase", labelHi: "स्टूडियो प्रतिद्वंद्वी पीछा", hint: "Fictional rival boss Vikram Rawat near Old Studio" },
  { id: "pedestrian_accident", label: "Pedestrian accident", labelHi: "राहगीर हादसा", hint: "Respectful call for help" },
  { id: "entering_forest", label: "Entering forest", labelHi: "जंगल प्रवेश", hint: "Driving into the forest bridge road" },
  { id: "deer_injury", label: "Deer injury", labelHi: "हिरण घायल", hint: "Wildlife rescue alert" },
  { id: "spotted_again", label: "Spotted again", labelHi: "फिर पकड़े गए", hint: "When sightline is regained" },
  { id: "escape", label: "Escape", labelHi: "बच निकले", hint: "When pursuit clears" }
];

// Original fictional masala-cinema lines written for Kabir & fictional rival Vikram Rawat.
// Zero real-world criminal names/threats, zero celebrity voice cloning, zero copyrighted movie quotes.
export const SCENARIO_LINES: Record<ScenarioId, readonly (readonly [string, string])[]> = {
  police_arrival: [
    ["अरे, दो टिकट माँगे थे। पूरी बारात आ गई!", "I asked for two tickets. They sent a whole wedding procession!"],
    ["रघु, पीछे देख — नीली-लाल बत्ती अपने ही नाम की लग रही है।", "Raghu, look back — those red and blue lights have our name on them."],
    ["सीट बेल्ट बाँध लो, मीरा। आज सीधा मोड़ नहीं मिलने वाला।", "Hold tight, Meera. We aren't getting an easy turn tonight."],
    ["चाय ठंडी होने से पहले निकलना होगा — पीछे से सीटी बज गई।", "We have to move before the chai cools — sirens are right behind us."],
    ["वादा किया था शो पूरा होगा, तो आज स्टीयरिंग मेरा हाथ नहीं छोड़ेगा।", "I promised this reel finishes tonight, so my hands aren't leaving this wheel."],
    ["नूराबाद की सड़कें छोटी हैं, पर हौसला पूरा सिनेमास्कोप है!", "Noorabad's lanes are narrow, but our courage is pure CinemaScope!"]
  ],
  studio_rival: [
    ["विक्रम रावत — रेडियो पर: ओल्ड स्टूडियो की रील मेरी है, जीप यहीं रोक लो!", "Vikram Rawat (radio): That Old Studio reel belongs to me — pull the jeep over now!"],
    ["कबीर: रावत, परदा मेरे बाप ने भी उठाया था — असली प्रिंट ऐसे नहीं छीन पाओगे।", "Kabir: Rawat, my father lit that screen first — you're not stealing the original print."],
    ["विक्रम रावत — रेडियो पर: हर गेट बंद है, इस बार शहर से बाहर नहीं जाओगे।", "Vikram Rawat (radio): Every gate's watched — you won't take this print past the studio."],
    ["कबीर: स्क्रिप्ट लिखना बंद करो रावत — आज क्लाइमैक्स सड़क पर होगा!", "Kabir: Stop writing the script, Rawat — tonight's climax happens on the road!"]
  ],
  pedestrian_accident: [
    ["रुकिए, पहले मदद बुलाओ! किसी को चोट लगी है — एम्बुलेंस चाहिए।", "Stop, call for help first! Someone is hurt — get an ambulance here."],
    ["ध्यान से! तुरंत डॉक्टर और पुलिस को खबर दो, इंसान सबसे पहले है।", "Careful! Call medical help right away — people come first."],
    ["गाड़ी धीमी करो! उन्हें सुरक्षित किनारे पर सहारा और इलाज मिलना चाहिए।", "Slow down! They need help and medical care right now."],
    ["आपातकालीन सेवा को तुरंत लोकेशन भेजो — हम यहीं रुकते हैं।", "Send our location to emergency services immediately — stop and help."]
  ],
  entering_forest: [
    ["हेडलाइट तेज़ रखो, आगे जंगल और नदी का संकरा पुल है।", "Keep the headlamps bright — forest cover and the narrow bridge ahead."],
    ["यहाँ हवा ठंडी हो गई है। सड़क के किनारे जानवर हो सकते हैं, धीरे चलो।", "The air just turned colder. Watch the edges for wildlife, take it slow."],
    ["अब शहर पीछे छूट गया। मीरा, पुल के आगे नज़र रखना।", "The city's behind us now. Meera, keep eyes on the bridge ahead."],
    ["पीले रिफ्लेक्टर देखो — यही जंगल वाला मोड़ है, रफ़्तार कम रखो।", "Follow the amber reflectors — that's the forest bend, ease off the throttle."]
  ],
  deer_injury: [
    ["रुकिए — हिरण घायल है! तुरंत वन विभाग रेस्क्यू को रेडियो भेजो।", "Stop — the deer is injured! Radio wildlife rescue right away."],
    ["ध्यान रखो, उसे डराओ मत। वन रेंजर को बुलाओ ताकि समय पर इलाज मिले।", "Stay calm, don't startle it. Call forest rescue so it gets treated."],
    ["बहुत बुरा हुआ। गाड़ी दूर रोको और रेस्क्यू टीम को लोकेशन बताओ।", "That's bad. Pull back and send our location to the rescue team."],
    ["हॉर्न बंद करो, रोशनी नीची रखो — वन रेस्क्यू टीम रास्ते में है।", "Cut the horn and dim the lamps — wildlife rescue is on the way."]
  ],
  spotted_again: [
    ["मीरा, कैमरा घुमा। उन्होंने फिर से रास्ता देख लिया।", "Meera, watch the mirror. They spotted us again."],
    ["छुपना अधूरा रहा — अगली गली से मोड़ लेना पड़ेगा!", "That cover didn't hold — we need the next side lane!"],
    ["सायरन फिर पास आ रहा है, रघु। रफ़्तार संभालो।", "Lights are closing in again, Raghu. Hold the line."],
    ["बाएँ लेन से सीधा निकलो, नज़र की लाइन तोड़नी होगी।", "Keep left and break straight through — we need to lose sightline."],
    ["एक बार रास्ता तय कर लिया, तो अब पीछे मुड़कर नहीं देखना!", "Once we pick the road, we don't look back — keep it steady!"]
  ],
  escape: [
    ["अब कोई हॉर्न मत बजाना। दिल अभी भी भाग रहा है।", "No honking for a minute. My heart's still racing."],
    ["आखिर सायरन पीछे रह गया। थोड़ी साँस ले लो सब।", "The siren finally faded. Everyone catch your breath."],
    ["पीछा छूटा। अब सीधे रहकर अपना काम पूरा करते हैं।", "We're clear. Let's stay calm and finish this carefully."],
    ["नीली बत्ती गुम हो गई। चलो, सुरक्षित रास्ते से आगे बढ़ते हैं।", "The beacons are gone. Let's take the safe road from here."],
    ["नाज़ सिनेमा में शो ज़रूर चलेगा — असली हीरो कभी रास्ता नहीं छोड़ता।", "The show goes on at Naaz Cinema — we bring this reel home safe."]
  ]
};

export interface DialogueLine {
  scenario: ScenarioId;
  hi: string;
  en: string;
  speaker: string;
  speakerHi: string;
  privateAudio: false;
}

const CLIP_DB_NAME = "reel_run_local_clips";
const CLIP_STORE = "clips";
const MAX_CLIP_BYTES = 2_000_000;
const MAX_CLIP_SEC = 8;

async function openClipDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return null;
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(CLIP_DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(CLIP_STORE)) {
          req.result.createObjectStore(CLIP_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function persistClip(id: ScenarioId, blob: Blob | null, enabled: boolean): Promise<void> {
  const db = await openClipDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(CLIP_STORE, "readwrite");
      const store = tx.objectStore(CLIP_STORE);
      if (blob) store.put({ blob, enabled }, id);
      else store.put({ blob: null, enabled }, id);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); resolve(); };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function loadPersistedClip(id: ScenarioId): Promise<{ blob: Blob | null; enabled: boolean } | null> {
  const db = await openClipDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(CLIP_STORE, "readonly");
      const req = tx.objectStore(CLIP_STORE).get(id);
      req.onsuccess = () => {
        db.close();
        const val = req.result as { blob?: Blob | null; enabled?: boolean } | undefined;
        resolve(val ? { blob: val.blob ?? null, enabled: val.enabled !== false } : null);
      };
      req.onerror = () => { db.close(); resolve(null); };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

function isInsideForestZone(pos?: { x: number; z: number }): boolean {
  if (!pos) return false;
  return pos.z <= -72 && pos.x >= 20;
}

function isInsideStudioZone(pos?: { x: number; z: number }): boolean {
  if (!pos) return false;
  return pos.x >= 122 && pos.x <= 165 && pos.z >= 6 && pos.z <= 40;
}

/**
 * Pure deterministic edge detector for all 7 chase & world scenarios.
 * Priority: immediate incidents (pedestrian_accident / deer_injury) override police siren & rival radio.
 * Cooldowns & game-time gating keep dialogue clean across slow frames and pauses.
 */
export class ChaseCues {
  private start = -1;
  private policeAnnounced = false;
  private hidden = false;
  private inForest = false;
  private studioAnnounced = false;
  private announcedInjuredActors = new Set<string>();
  private announcedInjuredDeer = new Set<string>();
  private lastLineIndex = new Map<ScenarioId, number>();
  private nextCooldownAt = 0;

  reset(): void {
    this.start = -1;
    this.policeAnnounced = false;
    this.hidden = false;
    this.inForest = false;
    this.studioAnnounced = false;
    this.announcedInjuredActors.clear();
    this.announcedInjuredDeer.clear();
    this.nextCooldownAt = 0;
  }

  pickLine(scenario: ScenarioId): readonly [string, string] {
    const options = SCENARIO_LINES[scenario];
    if (options.length === 1) return options[0];
    const prev = this.lastLineIndex.get(scenario) ?? -1;
    const nextIdx = (prev + 1) % options.length;
    this.lastLineIndex.set(scenario, nextIdx);
    return options[nextIdx];
  }

  advance(
    p: Pick<PursuitState, "active" | "startTick" | "activeServices" | "stars" | "unseenSec" | "anyObserverSeesPlayer" | "lastResult">,
    now: number,
    context?: {
      playerPos?: { x: number; z: number };
      injuredActorIds?: readonly string[];
      injuredDeerIds?: readonly string[];
    }
  ): ScenarioId | null {
    // 1. Highest priority: immediate newly injured pedestrian or deer (overrides siren & cooldown!)
    if (context?.injuredActorIds) {
      for (const id of context.injuredActorIds) {
        if (!this.announcedInjuredActors.has(id)) {
          this.announcedInjuredActors.add(id);
          if (p.active && p.activeServices.includes("police")) {
            this.start = p.startTick;
            this.policeAnnounced = true;
          }
          this.nextCooldownAt = now + 8;
          return "pedestrian_accident";
        }
      }
    }
    if (context?.injuredDeerIds) {
      for (const id of context.injuredDeerIds) {
        if (!this.announcedInjuredDeer.has(id)) {
          this.announcedInjuredDeer.add(id);
          if (p.active && p.activeServices.includes("police")) {
            this.start = p.startTick;
            this.policeAnnounced = true;
          }
          this.nextCooldownAt = now + 8;
          return "deer_injury";
        }
      }
    }

    // 2. Old Studio / Film Industry District rival chase edge (fictional Vikram Rawat)
    if (isInsideStudioZone(context?.playerPos) && !this.studioAnnounced) {
      this.studioAnnounced = true;
      if (p.active && p.activeServices.includes("police")) {
        this.start = p.startTick;
        this.policeAnnounced = true;
      }
      this.nextCooldownAt = now + 9;
      return "studio_rival";
    }

    // 3. Escape transition when active chase ends in escape
    if (!p.active || !p.activeServices.includes("police")) {
      const escaped = this.start !== -1 && !p.active && p.lastResult === "escaped";
      if (!p.active) {
        this.start = -1;
        this.policeAnnounced = false;
        this.hidden = false;
      }
      if (escaped) {
        this.nextCooldownAt = now + 6;
        return "escape";
      }
    } else {
      // 3. Police arrival edge when a new pursuit starts or police join
      if (this.start !== p.startTick) {
        this.start = p.startTick;
        this.policeAnnounced = false;
        this.hidden = false;
      }
      if (!this.policeAnnounced) {
        this.policeAnnounced = true;
        this.nextCooldownAt = now + 10;
        return "police_arrival";
      }

      // 4. Spotted again after losing sight for >= 3s
      if (p.unseenSec >= 3) this.hidden = true;
      const visibleAgain = this.hidden && p.anyObserverSeesPlayer;
      if (visibleAgain) {
        this.hidden = false;
        if (now >= this.nextCooldownAt) {
          this.nextCooldownAt = now + 10;
          return "spotted_again";
        }
      }
    }

    // 5. Entering the forest road zone (works in Story, Free Drive & Quick Chase)
    const nowInForest = isInsideForestZone(context?.playerPos);
    if (nowInForest && !this.inForest && now >= this.nextCooldownAt) {
      this.inForest = true;
      this.nextCooldownAt = now + 10;
      return "entering_forest";
    }
    if (!nowInForest) {
      this.inForest = false;
    }

    return null;
  }
}

interface ClipSlotState {
  enabled: boolean;
  clip: HTMLAudioElement | null;
  blob?: Blob;
  sourceLabel: "none" | "user" | "dev_private";
}

export class ChaseDialogue {
  private cues = new ChaseCues();
  private until = 0;
  private line: DialogueLine | null = null;
  private slots = new Map<ScenarioId, ClipSlotState>();
  private activeClip: HTMLAudioElement | null = null;
  private playing = false;
  private previewing = false;
  private volume = 1;
  private masterEnabled = true;
  private refresh: (() => void) | null = null;

  constructor() {
    for (const sc of SCENARIO_LIST) {
      this.slots.set(sc.id, { enabled: true, clip: null, sourceLabel: "none" });
    }
    void this.hydrateSlots();
  }

  private async hydrateSlots(): Promise<void> {
    let policeUserChosen = false;
    for (const sc of SCENARIO_LIST) {
      const saved = await loadPersistedClip(sc.id);
      if (saved) {
        const slot = this.slots.get(sc.id)!;
        slot.enabled = saved.enabled;
        if (saved.blob) {
          this.loadClipIntoSlot(sc.id, saved.blob, "user", false);
          if (sc.id === "police_arrival") policeUserChosen = true;
        }
      }
    }
    // Preserve git-ignored DEV local clip strictly for police_arrival ONLY!
    // Never imported into Vite's production asset graph.
    if (
      !policeUserChosen &&
      import.meta.env.DEV &&
      typeof location !== "undefined" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)
    ) {
      void fetch("/police-reaction.mp3.local", { cache: "no-store" })
        .then((r) => (r.ok && !r.headers.get("content-type")?.includes("text/html") ? r.blob() : null))
        .then((blob) => {
          const policeSlot = this.slots.get("police_arrival")!;
          if (blob && blob.size > 0 && blob.size <= MAX_CLIP_BYTES && policeSlot.sourceLabel === "none") {
            this.loadClipIntoSlot("police_arrival", blob.slice(0, blob.size, "audio/mpeg"), "dev_private", false);
          }
        })
        .catch(() => {});
    }
  }

  private stop(): void {
    this.previewing = false;
    this.line = null;
    this.playing = false;
    if (this.activeClip) {
      this.activeClip.pause();
      this.activeClip = null;
    }
  }

  private clearSlotClip(id: ScenarioId, persist = true): void {
    const slot = this.slots.get(id)!;
    if (this.activeClip && this.activeClip === slot.clip) this.stop();
    if (slot.clip) {
      slot.clip.ontimeupdate = slot.clip.onended = slot.clip.onerror = null;
      if (slot.clip.src) URL.revokeObjectURL(slot.clip.src);
      slot.clip = null;
      slot.blob = undefined;
    }
    slot.sourceLabel = "none";
    if (persist) void persistClip(id, null, slot.enabled);
    this.refresh?.();
  }

  private loadClipIntoSlot(
    id: ScenarioId,
    blob: Blob,
    source: "user" | "dev_private",
    persist = true
  ): void {
    this.clearSlotClip(id, false);
    const slot = this.slots.get(id)!;
    const audio = new Audio(URL.createObjectURL(blob));
    audio.ontimeupdate = () => {
      if (audio.currentTime >= MAX_CLIP_SEC && this.activeClip === audio) this.stop();
    };
    audio.onended = () => {
      if (this.activeClip === audio) {
        this.playing = false;
        this.previewing = false;
        this.activeClip = null;
      }
    };
    audio.onerror = () => {
      if (this.activeClip === audio) {
        this.playing = false;
        this.activeClip = null;
      }
      this.refresh?.();
    };
    slot.clip = audio;
    if (source === "user") slot.blob = blob;
    slot.sourceLabel = source;
    if (persist && source === "user") void persistClip(id, blob, slot.enabled);
    this.refresh?.();
  }

  /**
   * Renders & binds all 6 per-scenario local audio recording slots inside Settings.
   */
  bind(root: HTMLElement): void {
    const container = root.querySelector<HTMLElement>("#scenarioAudioList");
    const masterToggle = root.querySelector<HTMLInputElement>("#reactionMasterToggle");
    if (!container) return;

    container.innerHTML = SCENARIO_LIST.map((sc) => `
      <div class="scenario-slot" data-scenario="${sc.id}">
        <div class="scenario-slot-head">
          <label><input type="checkbox" class="sc-toggle" data-id="${sc.id}"> <strong>${sc.label}</strong> <small lang="hi">${sc.labelHi}</small></label>
          <span class="sc-status" data-id="${sc.id}">Subtitles only</span>
        </div>
        <div class="scenario-slot-controls">
          <input type="file" class="sc-file" data-id="${sc.id}" aria-label="Choose local clip for ${sc.label}" accept="audio/*">
          <button type="button" class="btn sc-preview" data-id="${sc.id}">Preview</button>
          <button type="button" class="btn sc-clear" data-id="${sc.id}">Clear</button>
        </div>
      </div>
    `).join("");

    const updateUI = () => {
      if (masterToggle) masterToggle.checked = this.masterEnabled;
      for (const sc of SCENARIO_LIST) {
        const slot = this.slots.get(sc.id)!;
        const toggle = container.querySelector<HTMLInputElement>(`.sc-toggle[data-id="${sc.id}"]`)!;
        const status = container.querySelector<HTMLElement>(`.sc-status[data-id="${sc.id}"]`)!;
        const preview = container.querySelector<HTMLButtonElement>(`.sc-preview[data-id="${sc.id}"]`)!;
        const clearBtn = container.querySelector<HTMLButtonElement>(`.sc-clear[data-id="${sc.id}"]`)!;
        const valid = Boolean(slot.clip && !slot.clip.error);
        toggle.checked = slot.enabled;
        preview.disabled = !valid;
        clearBtn.disabled = !valid;
        status.textContent = !valid
          ? "Subtitles only"
          : slot.sourceLabel === "dev_private"
          ? "Local dev clip (police only)"
          : "Saved on this device";
      }
    };
    this.refresh = updateUI;

    if (masterToggle) {
      masterToggle.onchange = () => {
        this.masterEnabled = masterToggle.checked;
        if (!this.masterEnabled) this.stop();
      };
    }

    for (const sc of SCENARIO_LIST) {
      const toggle = container.querySelector<HTMLInputElement>(`.sc-toggle[data-id="${sc.id}"]`)!;
      const fileInput = container.querySelector<HTMLInputElement>(`.sc-file[data-id="${sc.id}"]`)!;
      const preview = container.querySelector<HTMLButtonElement>(`.sc-preview[data-id="${sc.id}"]`)!;
      const clearBtn = container.querySelector<HTMLButtonElement>(`.sc-clear[data-id="${sc.id}"]`)!;
      const status = container.querySelector<HTMLElement>(`.sc-status[data-id="${sc.id}"]`)!;

      toggle.onchange = () => {
        const slot = this.slots.get(sc.id)!;
        slot.enabled = toggle.checked;
        if (!slot.enabled && this.activeClip === slot.clip) this.stop();
        void persistClip(sc.id, slot.blob ?? null, slot.enabled);
      };
      fileInput.onchange = () => {
        const file = fileInput.files?.[0];
        if (!file) return;
        if (!file.type.startsWith("audio/") || file.size > MAX_CLIP_BYTES || !file.size) {
          status.textContent = "Choose audio up to 2 MB";
          return;
        }
        this.loadClipIntoSlot(sc.id, file, "user", true);
      };
      preview.onclick = () => {
        const slot = this.slots.get(sc.id)!;
        if (!slot.clip) return;
        this.stop();
        this.previewing = true;
        this.activeClip = slot.clip;
        slot.clip.currentTime = 0;
        slot.clip.volume = this.volume;
        void slot.clip.play().catch(() => {
          status.textContent = "Cannot play this clip";
        });
      };
      clearBtn.onclick = () => {
        this.clearSlotClip(sc.id, true);
      };
    }
    updateUI();
  }

  /**
   * Test-only / programmatic helper to check whether a scenario currently has a loaded clip.
   */
  getSlotSource(id: ScenarioId): "none" | "user" | "dev_private" {
    return this.slots.get(id)?.sourceLabel ?? "none";
  }

  hasActiveClip(): boolean {
    return this.playing;
  }

  update(s: SimulationSnapshot, reset: boolean, volume: number): DialogueLine | null {
    this.volume = Math.min(1, Math.max(0, volume));
    if (this.activeClip) this.activeClip.volume = this.volume;
    if (!s.paused) {
      this.refresh = null;
      if (this.previewing) this.stop();
    }
    if (reset || s.playerLead !== "kabir") {
      if (this.until || this.playing || this.line) {
        this.cues.reset();
        this.until = 0;
        this.stop();
      }
      return null;
    }
    if (s.paused || s.suspended) {
      if (this.playing || (s.suspended && this.previewing)) this.stop();
      return null;
    }

    const playerPos = s.playerOnFoot ? s.playerTransform.position : s.jeep.position;
    const injuredActorIds = s.actors
      .filter((a) => a.injured && !a.protected)
      .map((a) => a.id);
    const injuredDeerIds = s.wildlife
      .filter((w) => w.kind === "deer" && w.injured)
      .map((w) => w.id);

    const scenario = this.cues.advance(s.pursuit, s.activeTimeSec, {
      playerPos,
      injuredActorIds,
      injuredDeerIds
    });

    if (scenario) {
      this.stop();
      this.until = s.activeTimeSec + 4.5;
      const [hi, en] = this.cues.pickLine(scenario);
      this.line = {
        scenario,
        hi,
        en,
        speaker: scenario === "studio_rival" ? "Studio Radio" : "Kabir",
        speakerHi: scenario === "studio_rival" ? "स्टूडियो रेडियो" : "कबीर",
        privateAudio: false
      };

      const slot = this.slots.get(scenario)!;
      if (this.masterEnabled && slot.enabled && slot.clip && !slot.clip.error && volume > 0) {
        const clip = slot.clip;
        clip.currentTime = 0;
        clip.volume = Math.min(1, volume);
        this.activeClip = clip;
        this.playing = true;
        void clip.play().catch(() => {
          if (this.activeClip === clip && this.playing) {
            this.playing = false;
            this.activeClip = null;
          }
        });
      }
    }

    if (s.activeTimeSec >= this.until) {
      if (!this.playing) this.line = null;
      return null;
    }
    return this.line;
  }
}
