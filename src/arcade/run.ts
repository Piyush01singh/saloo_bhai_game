import type { ArcadeRunState, GameEvent } from "../contracts";

export const MAX_COMBO = 8;
export const COMBO_HOLD_SEC = 4.5;
const COMBO_STEP_SEC = 1.6;
const INJURY_PENALTY = 500;
const POPUP_LIFE_SEC = 1.6;

/** What one rendered frame tells the scorer. Built from the simulation snapshot. */
export interface RunFrame {
  /** Simulated seconds covered by this frame; 0 while paused. */
  dt: number;
  speed: number;
  x: number;
  z: number;
  onFoot: boolean;
  steerAngle: number;
  handbrake: number;
  slip?: number;
  /** Undefined until the physics model reports drifts itself; then DriftEnded events are trusted. */
  drifting?: boolean;
  events: readonly GameEvent[];
}

type Popup = ArcadeRunState["popups"][number] & { age: number };

export class ArcadeRun {
  readonly state: Omit<ArcadeRunState, "popups"> & { popups: Popup[] } = {
    score: 0,
    combo: 1,
    comboTimerSec: 0,
    distanceM: 0,
    nearMisses: 0,
    driftSec: 0,
    propsHit: 0,
    policeWrecked: 0,
    elapsedSec: 0,
    level: 1,
    popups: []
  };
  maxCombo = 1;
  escapes = 0;
  private last: { x: number; z: number } | null = null;
  private metres = 0;
  private drift = { sec: 0, metres: 0, grace: 0 };
  private nearMissAt = new Map<string, number>();
  private popupId = 0;

  constructor(readonly multiplier = 1) {}

  popup(label: string, labelHi: string, points = 0): void {
    this.state.popups.push({ id: ++this.popupId, label, labelHi, points, age: 0 });
    if (this.state.popups.length > 4) this.state.popups.shift();
  }

  /** Points for a stunt: paid at the current combo, then the combo grows. */
  private stunt(base: number, label: string, labelHi: string, comboStep = 1): void {
    const s = this.state;
    const points = Math.round(base * s.combo * this.multiplier);
    s.score += points;
    this.popup(label, labelHi, points);
    s.combo = Math.min(MAX_COMBO, s.combo + comboStep);
    s.comboTimerSec = COMBO_HOLD_SEC;
    this.maxCombo = Math.max(this.maxCombo, s.combo);
  }

  breakCombo(): void {
    this.state.combo = 1;
    this.state.comboTimerSec = 0;
  }

  /** Police shaken off: the big payout, and the next wave counts as a new level. */
  escaped(): void {
    this.escapes++;
    const points = Math.round(2000 * this.escapes * this.multiplier);
    this.state.score += points;
    this.popup("BACH NIKLE!", "बच निकले!", points);
  }

  private endDrift(): void {
    const { sec, metres } = this.drift;
    this.drift = { sec: 0, metres: 0, grace: 0 };
    if (sec >= 0.6) this.awardDrift(sec, metres);
  }

  private awardDrift(seconds: number, metres: number): void {
    this.state.driftSec += seconds;
    this.stunt(Math.round(metres * 5 + seconds * 30), "DRIFT", "ड्रिफ़्ट");
  }

  step(frame: RunFrame): void {
    const s = this.state;
    const { dt } = frame;
    s.elapsedSec += dt;
    s.level = 1 + Math.floor(s.elapsedSec / 30) + this.escapes;
    for (const p of s.popups) p.age += dt;
    s.popups = s.popups.filter((p) => p.age < POPUP_LIFE_SEC);

    // Distance comes from the path actually driven; jumps (teleports, restarts) are ignored.
    const moved = this.last ? Math.hypot(frame.x - this.last.x, frame.z - this.last.z) : 0;
    this.last = { x: frame.x, z: frame.z };
    const driven = !frame.onFoot && moved < 8 ? moved : 0;
    s.distanceM += driven;
    this.metres += driven;
    if (this.metres >= 1) {
      const whole = Math.floor(this.metres);
      this.metres -= whole;
      s.score += Math.round(whole * this.multiplier);
    }

    if (s.combo > 1 && dt > 0) {
      s.comboTimerSec -= dt;
      if (s.comboTimerSec <= 0) {
        s.combo -= 1;
        s.comboTimerSec = s.combo > 1 ? COMBO_STEP_SEC : 0;
      }
    }

    const hurt = new Set<string>();
    for (const e of frame.events) if (e.type === "Injury") hurt.add(e.victim);

    for (const e of frame.events) {
      if (e.type === "NearMiss") {
        const before = this.nearMissAt.get(e.targetId);
        if (hurt.has(e.targetId) || (before !== undefined && s.elapsedSec - before < 2.5)) continue;
        this.nearMissAt.set(e.targetId, s.elapsedSec);
        s.nearMisses++;
        this.stunt(150, "NEAR MISS", "बाल-बाल बचे");
      } else if (e.type === "DriftEnded") {
        if (e.seconds >= 0.6) this.awardDrift(e.seconds, e.meters);
      } else if (e.type === "PoliceWrecked") {
        s.policeWrecked++;
        this.stunt(1000, "POLICE WRECKED", "पुलिस जीप ठोकी", 2);
      } else if (e.type === "VehicleImpact") {
        if (hurt.has(e.targetId)) continue;
        if (e.with === "prop") {
          s.propsHit++;
          const points = Math.round(30 * s.combo * this.multiplier);
          s.score += points;
          this.popup("SMASH", "धड़ाम", points);
        } else if (e.with !== "police" && e.strength >= 0.35) {
          if (s.combo > 1) this.popup("CRASH! COMBO LOST", "टक्कर! कॉम्बो टूटा");
          this.breakCombo();
          this.drift = { sec: 0, metres: 0, grace: 0 };
        }
      }
    }

    // Hurting a person or an animal only ever costs: applied last so nothing in this frame pays for it.
    for (let i = 0; i < hurt.size; i++) {
      const lost = Math.min(s.score, INJURY_PENALTY);
      s.score -= lost;
      this.breakCombo();
      this.drift = { sec: 0, metres: 0, grace: 0 };
      this.popup("SOMEONE IS HURT", "किसी को चोट लगी", -lost);
    }

    if (frame.drifting === undefined && dt > 0 && hurt.size === 0) {
      const sliding = !frame.onFoot && Math.abs(frame.speed) > 6 &&
        ((frame.handbrake > 0.5 && Math.abs(frame.steerAngle) > 0.08) || Math.abs(frame.slip ?? 0) > 3);
      if (sliding) {
        this.drift.sec += dt;
        this.drift.metres += driven;
        this.drift.grace = 0.25;
      } else if (this.drift.sec > 0) {
        this.drift.grace -= dt;
        if (this.drift.grace <= 0) this.endDrift();
      }
    }
  }
}
