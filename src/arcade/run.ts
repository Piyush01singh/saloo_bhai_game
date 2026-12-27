import type { ArcadeRunState, GameEvent } from "../contracts";

export const POINTS = { coin: 10, nearMiss: 50, driftPerMetre: 2, escapePerStar: 500, gangLost: 1000, wreck: 500 };
const POPUP_LIFE_SEC = 2;

/** What one rendered frame tells the scorer. */
export interface RunFrame {
  /** Simulated seconds covered by this frame; 0 while paused. */
  dt: number;
  x: number;
  z: number;
  onFoot: boolean;
  /** Police stars right now; 0 when nobody is after the player. */
  stars: number;
  gang: boolean;
  events: readonly GameEvent[];
}

type Popup = ArcadeRunState["popups"][number] & { age: number };

/** One drive. Everything pays, and the more people are chasing you the more it pays. */
export class ArcadeRun {
  readonly state: Omit<ArcadeRunState, "popups"> & { popups: Popup[] } = {
    score: 0,
    coins: 0,
    multiplier: 1,
    distanceM: 0,
    escapes: 0,
    elapsedSec: 0,
    popups: []
  };
  private last: { x: number; z: number } | null = null;
  private metres = 0;
  private hottest = 0;
  private nearMissAt = new Map<string, number>();
  private popupId = 0;

  popup(label: string, tone: Popup["tone"] = "good", points = 0): void {
    this.state.popups.push({ id: ++this.popupId, label, points, tone, age: 0 });
    // Two at a time is as much as anyone can read at speed.
    if (this.state.popups.length > 2) this.state.popups.shift();
  }

  private pay(base: number, label?: string): void {
    const points = Math.round(base * this.state.multiplier);
    this.state.score += points;
    if (label) this.popup(label, "good", points);
  }

  step(frame: RunFrame): void {
    const s = this.state;
    s.elapsedSec += frame.dt;
    for (const p of s.popups) p.age += frame.dt;
    s.popups = s.popups.filter((p) => p.age < POPUP_LIFE_SEC);

    // Rewards for ending a chase are paid at what it was worth, before the multiplier drops.
    for (const e of frame.events) this.event(e, frame);
    this.hottest = frame.stars > 0 ? Math.max(this.hottest, frame.stars) : 0;
    s.multiplier = 1 + frame.stars + (frame.gang ? 1 : 0);

    // Distance comes from the path actually driven; jumps (restarts) are ignored.
    const moved = this.last ? Math.hypot(frame.x - this.last.x, frame.z - this.last.z) : 0;
    this.last = { x: frame.x, z: frame.z };
    if (frame.onFoot || moved >= 8) return;
    s.distanceM += moved;
    this.metres += moved;
    const whole = Math.floor(this.metres);
    this.metres -= whole;
    this.pay(whole);
  }

  private event(e: GameEvent, frame: RunFrame): void {
    const s = this.state;
    if (e.type === "Coin") {
      s.coins++;
      this.pay(POINTS.coin);
    } else if (e.type === "Injury") {
      // The crime itself never pays.
      const what = e.kind === "deer" ? "YOU HIT A DEER!" : "YOU HIT SOMEONE!";
      this.popup(this.hottest > 0 ? "MORE POLICE COMING!" : `${what} POLICE!`, "alert");
    } else if (e.type === "PursuitEnded" && e.result !== "caught") {
      s.escapes++;
      this.pay(POINTS.escapePerStar * Math.max(1, this.hottest), "POLICE LOST!");
    } else if (e.type === "GangStarted") {
      this.popup("MOTI SETH'S GANG!", "alert");
    } else if (e.type === "GangEnded" && e.result !== "caught") {
      s.escapes++;
      this.pay(POINTS.gangLost, e.result === "wrecked" ? "GANG SMASHED!" : "GANG LOST!");
    } else if (e.type === "PoliceWrecked" || e.type === "GangWrecked") {
      this.pay(POINTS.wreck, "WRECKED!");
    } else if (e.type === "DriftEnded" && e.seconds >= 0.6) {
      this.pay(e.meters * POINTS.driftPerMetre, "DRIFT");
    } else if (e.type === "NearMiss") {
      const before = this.nearMissAt.get(e.targetId);
      if (before !== undefined && s.elapsedSec - before < 2.5) return;
      this.nearMissAt.set(e.targetId, s.elapsedSec);
      this.pay(POINTS.nearMiss, frame.stars || frame.gang ? "DODGED!" : "NEAR MISS");
    }
  }
}
