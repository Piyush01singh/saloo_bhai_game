export const FIXED_DT = 1 / 60;
export const MAX_FRAME_DT = 0.1;

export class FixedClock {
  private accumulator = 0;
  private tick = 0;
  private activeTimeSec = 0;
  private paused = false;
  private suspended = false;

  getTick(): number {
    return this.tick;
  }

  getActiveTimeSec(): number {
    return this.activeTimeSec;
  }

  isPaused(): boolean {
    return this.paused;
  }

  isSuspended(): boolean {
    return this.suspended;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.accumulator = 0;
    }
  }

  setSuspended(suspended: boolean): void {
    this.suspended = suspended;
    if (suspended) {
      this.accumulator = 0;
    }
  }

  /**
   * Advances the fixed-step accumulator by real frame delta seconds.
   * Returns the number of fixed simulation ticks to run (0 when paused/suspended).
   */
  advance(realDtSec: number): number {
    if (this.paused || this.suspended) {
      return 0;
    }
    const clamped = Math.max(0, Math.min(realDtSec, MAX_FRAME_DT));
    this.accumulator += clamped;
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < 6) {
      this.accumulator -= FIXED_DT;
      this.tick += 1;
      this.activeTimeSec += FIXED_DT;
      steps += 1;
    }
    return steps;
  }

  /**
   * Manually step one fixed tick (used by deterministic tests and simulations).
   */
  stepOnce(): void {
    if (this.paused || this.suspended) return;
    this.tick += 1;
    this.activeTimeSec += FIXED_DT;
  }

  getAlpha(): number {
    return Math.max(0, Math.min(1, this.accumulator / FIXED_DT));
  }

  reset(tick = 0, activeTimeSec = 0): void {
    this.tick = tick;
    this.activeTimeSec = activeTimeSec;
    this.accumulator = 0;
  }
}
