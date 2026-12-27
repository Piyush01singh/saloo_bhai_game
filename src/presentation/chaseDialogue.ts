/// <reference types="vite/client" />
import type { SimulationSnapshot } from "../contracts";
import { SPEAKER_NAMES, VOICE_SCRIPT, VoiceDirector, type ScenarioId, type VoiceCue } from "./voiceDirector";
import { VoicePlayer, voiceClipSeconds } from "./voicePlayer";

export type { ScenarioId } from "./voiceDirector";

export interface ScenarioMeta {
  id: ScenarioId;
  label: string;
  labelHi: string;
}

/** Moments for which the player may load a clip of their own in the pause menu. */
export const SCENARIO_LIST: readonly ScenarioMeta[] = [
  { id: "police_arrival", label: "Police arrival", labelHi: "पुलिस आगमन" },
  { id: "studio_rival", label: "Studio rival chase", labelHi: "स्टूडियो प्रतिद्वंद्वी" },
  { id: "near_miss", label: "Near miss", labelHi: "बाल-बाल बचे" },
  { id: "drift", label: "Drift", labelHi: "ड्रिफ़्ट" },
  { id: "nitro", label: "Nitro", labelHi: "नाइट्रो" },
  { id: "big_crash", label: "Big crash", labelHi: "ज़ोरदार टक्कर" },
  { id: "police_wrecked", label: "Police car wrecked", labelHi: "पुलिस गाड़ी बंद" },
  { id: "spotted_again", label: "Spotted again", labelHi: "फिर पकड़े गए" },
  { id: "escape", label: "Escape", labelHi: "बच निकले" },
  { id: "busted", label: "Busted", labelHi: "पकड़े गए" },
  { id: "entering_forest", label: "Entering forest", labelHi: "जंगल प्रवेश" },
  { id: "pedestrian_accident", label: "Pedestrian accident", labelHi: "राहगीर हादसा" },
  { id: "deer_injury", label: "Deer injury", labelHi: "हिरण घायल" }
];

export interface DialogueLine {
  scenario: ScenarioId;
  hi: string;
  en: string;
  speaker: string;
  speakerHi: string;
  privateAudio: false;
}

/** Latest spoken cue, for playtests that check each line against its event. */
export interface CueRecord extends DialogueLine {
  seq: number;
  clip: string;
  eventAtSec: number;
  playAtSec: number;
  /** null until playback has been tried. */
  audible: boolean | null;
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

interface ClipSlotState {
  enabled: boolean;
  clip: HTMLAudioElement | null;
  blob?: Blob;
  sourceLabel: "none" | "user" | "dev_private";
}

export class ChaseDialogue {
  private director = new VoiceDirector((line) => voiceClipSeconds(line.id) ?? 0.7 + line.hi.length * 0.065);
  private player = new VoicePlayer();
  private until = 0;
  private line: DialogueLine | null = null;
  private started = false;
  private sayTimer: ReturnType<typeof setTimeout> | null = null;
  private saying = false;
  private seq = 0;
  private lastTimeSec = 0;
  lastCue: CueRecord | null = null;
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
    // The run opens with a line the moment PLAY is pressed, so its clips are fetched on the menu.
    VoicePlayer.preload(VOICE_SCRIPT.run_start.flat().map((l) => l.id));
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
    if (this.sayTimer) clearTimeout(this.sayTimer);
    this.sayTimer = null;
    this.saying = false;
    this.player.stop();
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
   * Renders and binds the optional per-scenario clip slots inside Settings.
   */
  bind(root: HTMLElement): void {
    const container = root.querySelector<HTMLElement>("#scenarioAudioList");
    const masterToggle = root.querySelector<HTMLInputElement>("#reactionMasterToggle");
    if (!container) return;

    container.innerHTML = SCENARIO_LIST.map((sc) => `
      <div class="scenario-slot" data-scenario="${sc.id}">
        <div class="scenario-slot-head">
          <label><input type="checkbox" class="sc-toggle" data-id="${sc.id}"> <strong>${sc.label}</strong> <small lang="hi">${sc.labelHi}</small></label>
          <span class="sc-status" data-id="${sc.id}">Built-in voice</span>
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
          ? "Built-in voice"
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

  /** Test-only helper to check whether a scenario currently has a loaded clip. */
  getSlotSource(id: ScenarioId): "none" | "user" | "dev_private" {
    return this.slots.get(id)?.sourceLabel ?? "none";
  }

  /** Cues the app raises itself. Run start and results speak at once, the latter while the game is paused. */
  say(scenario: string): void {
    const exchanges = VOICE_SCRIPT[scenario as ScenarioId];
    if (!exchanges) return;
    if (scenario === "wave_up") { this.director.request(scenario, this.lastTimeSec); return; }
    this.stop();
    if (scenario === "run_start") {
      // Game time restarts with the run, so cooldowns from the last run would silence this one.
      this.director.reset();
      this.lastTimeSec = 0;
    }
    // Replies are timed by the wall clock, because game time stands still behind a result card.
    const first = this.director.force(scenario as ScenarioId, this.lastTimeSec);
    const speakThenReply = (cue: VoiceCue): void => {
      this.speak(cue, 1500);
      this.saying = true;
      const seconds = this.until - cue.playAtSec;
      this.sayTimer = setTimeout(() => {
        const reply = this.director.next(cue.playAtSec + seconds + 0.2);
        if (reply) speakThenReply(reply);
        else { this.saying = false; this.sayTimer = null; }
      }, (seconds + 0.2) * 1000);
    };
    speakThenReply(first);
  }

  private speak(cue: VoiceCue, maxDelayMs = 700): void {
    const { scenario, line } = cue;
    if (this.activeClip) { this.activeClip.pause(); this.activeClip = null; }
    this.player.stop();
    this.playing = false;
    const [speaker, speakerHi] = SPEAKER_NAMES[line.speaker];
    this.line = { scenario, hi: line.hi, en: line.en, speaker, speakerHi, privateAudio: false };
    this.until = cue.playAtSec + (voiceClipSeconds(line.id) ?? 0.7 + line.hi.length * 0.065) + 0.35;
    const record: CueRecord = {
      ...this.line, seq: ++this.seq, clip: line.id, eventAtSec: cue.eventAtSec, playAtSec: cue.playAtSec, audible: null
    };
    this.lastCue = record;
    if (!this.masterEnabled || this.volume <= 0) { record.audible = false; return; }

    const slot = this.slots.get(scenario);
    if (slot?.enabled && slot.clip && !slot.clip.error) {
      const clip = slot.clip;
      clip.currentTime = 0;
      clip.volume = this.volume;
      this.activeClip = clip;
      this.playing = true;
      record.audible = true;
      record.clip = `local:${scenario}`;
      if (Number.isFinite(clip.duration)) this.until = cue.playAtSec + Math.min(clip.duration, MAX_CLIP_SEC) + 0.35;
      this.director.holdFloor(this.until);
      void clip.play().catch(() => {
        record.audible = false;
        if (this.activeClip === clip && this.playing) {
          this.playing = false;
          this.activeClip = null;
        }
      });
      return;
    }
    if (slot && !slot.enabled) { record.audible = false; return; }
    void this.player.play(line.id, this.volume, maxDelayMs).then((ok) => { record.audible = ok; });
  }

  update(s: SimulationSnapshot, reset: boolean, volume: number): DialogueLine | null {
    this.volume = Math.min(1, Math.max(0, volume));
    if (this.activeClip) this.activeClip.volume = this.volume;
    this.player.setVolume(this.volume);
    this.lastTimeSec = s.activeTimeSec;
    if (!s.paused) {
      this.refresh = null;
      if (this.previewing) this.stop();
    }
    if (reset || s.playerLead !== "kabir") {
      if (this.started) {
        this.director.reset();
        this.until = 0;
        this.started = false;
        this.stop();
      }
      return null;
    }
    if (!this.started) {
      this.started = true;
      VoicePlayer.preload(Object.values(VOICE_SCRIPT).flat(2).map((l) => l.id));
    }
    if (this.saying) return this.line;
    if (s.paused || s.suspended) {
      if (this.playing || this.player.playing || (s.suspended && this.previewing)) this.stop();
      return null;
    }

    const cue = this.director.advance(s);
    if (cue) this.speak(cue);
    if (s.activeTimeSec >= this.until) this.line = null;
    return this.line;
  }
}
