import type { GameEvent, SimulationSnapshot } from "../contracts";
import script from "../../content/voice/lines.json";

// Original fictional lines only: no real person's voice, name or film dialogue.
export type ScenarioId = keyof typeof script;
export type VoiceSpeaker = "kabir" | "meera" | "raghu" | "rawat" | "police";
export interface VoiceLine { id: string; speaker: VoiceSpeaker; hi: string; en: string }

export const SPEAKER_NAMES: Record<VoiceSpeaker, readonly [en: string, hi: string]> = {
  kabir: ["Kabir", "कबीर"],
  meera: ["Meera", "मीरा"],
  raghu: ["Raghu", "रघु"],
  rawat: ["Vikram Rawat · Radio", "विक्रम रावत · रेडियो"],
  police: ["Police Radio", "पुलिस रेडियो"]
};

/** Each entry is one exchange: a line, optionally followed by a reply. Clip ids match tools/build-voices.py. */
export const VOICE_SCRIPT = Object.fromEntries(
  Object.entries(script).map(([cue, exchanges]) => [
    cue,
    (exchanges as string[][][]).map((lines, i) =>
      lines.map(([speaker, hi, en], j): VoiceLine => ({ id: `${cue}_${i}_${j}`, speaker: speaker as VoiceSpeaker, hi, en })))
  ])
) as Record<ScenarioId, VoiceLine[][]>;

/**
 * priority: a cue 20 or more above the current line interrupts it.
 * cooldown: seconds before the same cue may speak again.
 * stale: seconds a cue may wait for silence. After that it is dropped, because a late line is a wrong line.
 */
export const CUE_RULES: Record<ScenarioId, { priority: number; cooldown: number; stale: number }> = {
  pedestrian_accident: { priority: 100, cooldown: 0, stale: 3 },
  deer_injury: { priority: 100, cooldown: 0, stale: 3 },
  busted: { priority: 95, cooldown: 0, stale: 3 },
  escape: { priority: 90, cooldown: 0, stale: 3 },
  new_record: { priority: 90, cooldown: 0, stale: 3 },
  police_arrival: { priority: 75, cooldown: 12, stale: 3 },
  studio_rival: { priority: 75, cooldown: 60, stale: 6 },
  police_wrecked: { priority: 70, cooldown: 8, stale: 2 },
  wave_up: { priority: 78, cooldown: 10, stale: 3 },
  big_crash: { priority: 65, cooldown: 9, stale: 0.8 },
  spotted_again: { priority: 62, cooldown: 12, stale: 1.5 },
  low_health: { priority: 60, cooldown: 30, stale: 3 },
  traffic_hit: { priority: 50, cooldown: 14, stale: 0.8 },
  police_ram: { priority: 50, cooldown: 12, stale: 0.8 },
  run_start: { priority: 45, cooldown: 0, stale: 2 },
  hiding: { priority: 42, cooldown: 25, stale: 2 },
  near_miss: { priority: 40, cooldown: 12, stale: 0.7 },
  drift: { priority: 38, cooldown: 16, stale: 0.8 },
  nitro: { priority: 38, cooldown: 18, stale: 0.7 },
  prop_smash: { priority: 34, cooldown: 18, stale: 0.7 },
  entering_forest: { priority: 32, cooldown: 40, stale: 4 },
  idle: { priority: 24, cooldown: 14, stale: 1 },
  rival_taunt: { priority: 20, cooldown: 35, stale: 3 }
};

/** Quiet time left after a line before chatter (priority under 60) may start again. */
const CHATTER_GAP_SEC = 2.2;
const INTERRUPT_MARGIN = 20;

type Snap = Pick<SimulationSnapshot, "activeTimeSec" | "playerOnFoot" | "playerTransform" | "jeep" | "actors" | "wildlife" | "pursuit"> &
  { lastEvents?: readonly GameEvent[] };

export interface VoiceCue { scenario: ScenarioId; line: VoiceLine; eventAtSec: number; playAtSec: number }

const inForest = (p: { x: number; z: number }) => p.z <= -72 && p.x >= 20;
const inStudio = (p: { x: number; z: number }) => p.x >= 122 && p.x <= 165 && p.z >= 6 && p.z <= 40;

export class VoiceDirector {
  private waiting = new Map<ScenarioId, number>();
  private lastAt = new Map<ScenarioId, number>();
  private lastPick = new Map<ScenarioId, number>();
  private current: { priority: number; until: number } | null = null;
  private reply: { scenario: ScenarioId; line: VoiceLine; eventAtSec: number; atSec: number } | null = null;
  private quietUntil = -Infinity;
  // Edge memory
  private chaseTick = -1;
  private wasActive = false;
  private hidden = false;
  private hidingSaid = false;
  private forest = false;
  private studio = false;
  private lowHealth = false;
  private nitro = false;
  private slowSince = -1;
  private driftSince = -1;
  private tauntAt = -1;
  private injured = new Set<string>();

  constructor(private durationOf: (line: VoiceLine) => number = (l) => 0.7 + l.hi.length * 0.065) {}

  /** Clears everything tied to one run. Line rotation is kept so a retry does not repeat the same words. */
  reset(): void {
    this.waiting.clear();
    this.lastAt.clear();
    this.injured.clear();
    this.current = this.reply = null;
    this.quietUntil = -Infinity;
    this.chaseTick = this.slowSince = this.driftSince = this.tauntAt = -1;
    this.wasActive = this.hidden = this.hidingSaid = this.forest = this.studio = this.lowHealth = this.nitro = false;
  }

  request(scenario: ScenarioId, atSec: number): void {
    const last = this.lastAt.get(scenario);
    if (last !== undefined && atSec - last < CUE_RULES[scenario].cooldown) return;
    if (!this.waiting.has(scenario)) this.waiting.set(scenario, atSec);
  }

  private pick(scenario: ScenarioId): VoiceLine[] {
    const options = VOICE_SCRIPT[scenario];
    const next = ((this.lastPick.get(scenario) ?? Math.floor(Math.random() * options.length)) + 1) % options.length;
    this.lastPick.set(scenario, next);
    return options[next];
  }

  private detect(s: Snap): void {
    const now = s.activeTimeSec;
    const p = s.pursuit;
    const pos = s.playerOnFoot ? s.playerTransform.position : s.jeep.position;
    const police = p.active && p.activeServices.includes("police");

    for (const e of s.actors) {
      if (e.injured && !e.protected && !this.injured.has(e.id)) { this.injured.add(e.id); this.request("pedestrian_accident", now); }
    }
    for (const e of s.wildlife) {
      if (e.kind === "deer" && e.injured && !this.injured.has(e.id)) { this.injured.add(e.id); this.request("deer_injury", now); }
    }

    for (const e of s.lastEvents ?? []) {
      if (e.type === "VehicleImpact") {
        if (e.with === "building" && e.strength >= 0.45) this.request("big_crash", now);
        else if (e.with === "traffic" && e.strength >= 0.2) this.request("traffic_hit", now);
        else if (e.with === "police" && e.strength >= 0.2) this.request("police_ram", now);
        else if (e.with === "prop" && e.strength >= 0.1) this.request("prop_smash", now);
      } else if (e.type === "NearMiss") this.request("near_miss", now);
      else if (e.type === "PoliceWrecked") this.request("police_wrecked", now);
    }

    if (police) {
      if (p.startTick !== this.chaseTick) {
        this.chaseTick = p.startTick;
        this.hidden = this.hidingSaid = false;
        this.tauntAt = now + 28;
        this.request("police_arrival", now);
      }
      if (p.unseenSec >= 3) this.hidden = true;
      if (p.unseenSec >= 5 && !this.hidingSaid) { this.hidingSaid = true; this.request("hiding", now); }
      if (this.hidden && p.anyObserverSeesPlayer) {
        this.hidden = this.hidingSaid = false;
        this.waiting.delete("hiding");
        this.request("spotted_again", now);
      }
      if (now >= this.tauntAt) { this.tauntAt = now + 42; this.request("rival_taunt", now); }
    } else if (this.wasActive && p.lastResult === "escaped") {
      // Chase chatter that was still waiting no longer makes sense.
      this.waiting.clear();
      this.request("escape", now);
    }
    this.wasActive = police;

    const forest = inForest(pos);
    if (forest && !this.forest) this.request("entering_forest", now);
    this.forest = forest;
    if (inStudio(pos) && !this.studio) { this.studio = true; this.request("studio_rival", now); }

    if (s.playerOnFoot) { this.slowSince = this.driftSince = -1; return; }
    const j = s.jeep;
    const low = (j.damage ?? 0) >= 0.7;
    if (low && !this.lowHealth) this.request("low_health", now);
    this.lowHealth = low;
    if (j.nitroActive && !this.nitro) this.request("nitro", now);
    this.nitro = Boolean(j.nitroActive);
    if (j.drifting) {
      if (this.driftSince < 0) this.driftSince = now;
      // Speak during the drift, not after it.
      else if (now - this.driftSince >= 0.7) { this.request("drift", now); this.driftSince = Infinity; }
    } else this.driftSince = -1;
    if (police && Math.abs(j.speed) < 1.5) {
      if (this.slowSince < 0) this.slowSince = now;
      else if (now - this.slowSince >= 3.5) { this.slowSince = now; this.request("idle", now); }
    } else this.slowSince = -1;
  }

  advance(s: Snap): VoiceCue | null {
    this.detect(s);
    return this.next(s.activeTimeSec);
  }

  /** Chooses what to say now, or null to leave the current state alone. */
  next(now: number): VoiceCue | null {
    let best: ScenarioId | null = null;
    for (const [cue, at] of this.waiting) {
      if (now - at > CUE_RULES[cue].stale) { this.waiting.delete(cue); continue; }
      if (!best || CUE_RULES[cue].priority > CUE_RULES[best].priority) best = cue;
    }
    const speaking = this.current !== null && (now < this.current.until || this.reply !== null);
    if (best) {
      const { priority } = CUE_RULES[best];
      const allowed = speaking
        ? priority >= this.current!.priority + INTERRUPT_MARGIN
        : priority >= 60 || now >= this.quietUntil;
      if (allowed) {
        const eventAtSec = this.waiting.get(best)!;
        this.waiting.delete(best);
        this.lastAt.set(best, now);
        const lines = this.pick(best);
        return this.start(best, lines[0], lines[1], eventAtSec, now);
      }
    }
    if (this.reply && now >= this.reply.atSec) {
      const { scenario, line, eventAtSec } = this.reply;
      return this.start(scenario, line, undefined, eventAtSec, now);
    }
    if (this.current && !speaking) this.current = null;
    return null;
  }

  private start(scenario: ScenarioId, line: VoiceLine, reply: VoiceLine | undefined, eventAtSec: number, now: number): VoiceCue {
    const until = now + this.durationOf(line);
    this.current = { priority: CUE_RULES[scenario].priority, until };
    this.reply = reply ? { scenario, line: reply, eventAtSec, atSec: until + 0.18 } : null;
    this.quietUntil = until + CHATTER_GAP_SEC;
    return { scenario, line, eventAtSec, playAtSec: now };
  }

  /** Says a cue now, whatever is being said. */
  force(scenario: ScenarioId, now: number): VoiceCue {
    this.waiting.delete(scenario);
    this.lastAt.set(scenario, now);
    const lines = this.pick(scenario);
    return this.start(scenario, lines[0], lines[1], now, now);
  }

  /** One clip stands in for the whole exchange: keep the floor until it ends and drop the reply. */
  holdFloor(untilSec: number): void {
    if (this.current) this.current.until = untilSec;
    this.reply = null;
    this.quietUntil = untilSec + CHATTER_GAP_SEC;
  }

  /** True while a line or its pending reply holds the floor. */
  isSpeaking(now: number): boolean {
    return this.current !== null && (now < this.current.until || this.reply !== null);
  }
}
