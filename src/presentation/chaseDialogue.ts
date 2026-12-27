/// <reference types="vite/client" />
import type { PursuitState, SimulationSnapshot } from "../contracts";

const reactions = {
  siren: ["अरे, दो टिकट माँगे थे। पूरी बारात आ गई!", "I asked for two tickets. They sent a whole wedding procession!"],
  backup: ["रघु, तूने लोकेशन पूरे थाने को भेजी थी क्या?", "Raghu, did you send our location to the entire station?"],
  spotted: ["मीरा, कैमरा घुमा। इन्हें भी स्क्रीन टाइम चाहिए।", "Meera, turn the camera around. They want screen time too."],
  clear: ["अब कोई हॉर्न मत बजाना। दिल अभी भी भाग रहा है।", "No honking for a minute. My heart's still racing."]
} as const;
type Cue = keyof typeof reactions;

/** Edge detection uses game time so slow frames and pauses never duplicate a cue. */
export class ChaseCues {
  private start = -1;
  private backup = false;
  private hidden = false;
  private spotted = false;
  private next = 0;

  advance(p: Pick<PursuitState, "active" | "startTick" | "activeServices" | "stars" | "unseenSec" | "anyObserverSeesPlayer" | "lastResult">,
          now: number): Cue | null {
    if (!p.active || !p.activeServices.includes("police")) {
      const escaped = this.start !== -1 && !p.active && p.lastResult === "escaped";
      this.start = -1;
      return escaped ? "clear" : null;
    }
    if (this.start !== p.startTick) {
      this.start = p.startTick;
      this.backup = this.hidden = this.spotted = false;
      this.next = now + 10;
      return "siren";
    }
    if (p.unseenSec >= 3) this.hidden = true;
    const visibleAgain = this.hidden && p.anyObserverSeesPlayer;
    if (visibleAgain) this.hidden = false;
    if (now < this.next) return null;
    if (!this.spotted && visibleAgain) {
      this.spotted = true;
      this.next = now + 12;
      return "spotted";
    }
    if (!this.backup && p.stars >= 2 && p.anyObserverSeesPlayer) {
      this.backup = true;
      this.next = now + 12;
      return "backup";
    }
    return null;
  }
}

export class ChaseDialogue {
  private cues = new ChaseCues();
  private until = 0;
  private line: { hi: string; en: string; speaker: string; speakerHi: string; privateAudio: false } | null = null;
  private clip: HTMLAudioElement | null = null;
  private playing = false;
  private enabled = true;
  private selectedFile = false;
  private previewing = false;
  private refresh: (() => void) | null = null;

  constructor() {
    // Only the local development client can load the optional, git-ignored preview.
    // Never import it into Vite's production asset graph.
    if (import.meta.env.DEV && typeof location !== "undefined" && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) {
      void fetch("/police-reaction.mp3.local", { cache: "no-store" })
        .then(r => r.ok && !r.headers.get("content-type")?.includes("text/html") ? r.blob() : null)
        .then(blob => {
          if (blob && blob.size <= 2_000_000 && !this.selectedFile) this.load(blob.slice(0, blob.size, "audio/mpeg"));
        }).catch(() => {});
    }
  }

  private stop() {
    this.previewing = false;
    this.line = null;
    this.playing = false;
    this.clip?.pause();
  }

  private load(blob: Blob) {
    this.stop();
    if (this.clip) {
      this.clip.ontimeupdate = this.clip.onended = this.clip.onerror = null;
      URL.revokeObjectURL(this.clip.src);
    }
    this.clip = new Audio(URL.createObjectURL(blob));
    this.clip.ontimeupdate = () => {
      if (this.clip && this.clip.currentTime >= 8) this.stop();
    };
    this.clip.onended = () => { this.playing = false; this.previewing = false; };
    this.clip.onerror = () => { this.playing = false; this.refresh?.(); };
    this.refresh?.();
  }

  bind(root: HTMLElement) {
    const input = root.querySelector<HTMLInputElement>("#reactionFile")!;
    const status = root.querySelector<HTMLElement>("#reactionStatus")!;
    const toggle = root.querySelector<HTMLInputElement>("#reactionToggle")!;
    const preview = root.querySelector<HTMLButtonElement>("#reactionPreview")!;
    const update = () => {
      const valid = this.clip && !this.clip.error;
      status.textContent = valid ? "Local clip · this device only" : "Subtitles only";
      preview.disabled = !valid;
    };
    this.refresh = update;
    toggle.checked = this.enabled;
    toggle.onchange = () => { this.enabled = toggle.checked; this.stop(); };
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      if (!file.type.startsWith("audio/") || file.size > 2_000_000 || !file.size) {
        status.textContent = "Choose audio up to 2 MB";
        return;
      }
      this.selectedFile = true;
      this.load(file);
    };
    preview.onclick = () => {
      if (!this.clip) return;
      this.previewing = true;
      this.clip.currentTime = 0;
      void this.clip.play().catch(() => { status.textContent = "Cannot play this clip"; });
    };
    update();
  }

  update(s: SimulationSnapshot, reset: boolean, volume: number) {
    if (!s.paused) {
      this.refresh = null;
      if (this.previewing) this.stop();
    }
    if (reset || s.playerLead !== "kabir") {
      if (this.until || this.playing) {
        this.cues = new ChaseCues();
        this.until = 0;
        this.stop();
      }
      return null;
    }
    if (s.paused || s.suspended) {
      if (this.playing || (s.suspended && this.previewing)) this.stop();
      return null;
    }
    if (!s.pursuit.active && s.pursuit.lastResult !== "escaped" && this.line) this.stop();
    const cue = this.cues.advance(s.pursuit, s.activeTimeSec);
    if (cue) {
      this.stop();
      this.until = s.activeTimeSec + 4;
      const [hi, en] = reactions[cue];
      this.line = { hi, en, speaker: "Kabir", speakerHi: "कबीर", privateAudio: false };
      if (cue === "siren" && this.enabled && this.clip && !this.clip.error && volume > 0) {
        const clip = this.clip;
        clip.currentTime = 0;
        clip.volume = Math.min(1, volume);
        this.playing = true;
        const fallback = this.line;
        this.line = null;
        void clip.play().catch(() => {
          if (clip === this.clip && this.playing) {
            this.playing = false;
            this.line = fallback;
          }
        });
      }
    }
    if (this.playing && !s.pursuit.active) this.stop();
    if (this.playing || s.activeTimeSec >= this.until) return null;
    return this.line;
  }
}
