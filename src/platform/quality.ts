import type { QualityTier } from "../contracts";

export interface QualityState {
  tier: QualityTier;
  renderScale: number;
  avgFrameMs: number;
}

/**
 * Rolling frame-time adaptive quality controller with hysteresis.
 * Reduces render scale / rain / reflections first, preserving near sleepers, faces,
 * hands, typography, and collision fidelity.
 */
export class AdaptiveQualityManager {
  private samples: number[] = [];
  private tier: QualityTier;
  private renderScale = 1.0;
  private cooldownFrames = 0;
  private readonly maxSamples = 60;

  constructor(initialTier: QualityTier = "medium") {
    this.tier = initialTier;
    this.renderScale = initialTier === "high" ? 1.0 : initialTier === "medium" ? 0.9 : 0.75;
  }

  recordFrame(dtMs: number): QualityState | null {
    if (dtMs <= 0 || dtMs > 500) return null;
    this.samples.push(dtMs);
    if (this.samples.length > this.maxSamples) {
      this.samples.shift();
    }
    if (this.cooldownFrames > 0) {
      this.cooldownFrames -= 1;
      return null;
    }
    if (this.samples.length < 25) return null;

    const avg = this.samples.reduce((a, b) => a + b, 0) / this.samples.length;

    // Step down promptly if persistently above 34 ms (< ~29 fps)
    if (avg > 34 && this.tier !== "low") {
      this.tier = this.tier === "high" ? "medium" : "low";
      this.renderScale = this.tier === "medium" ? 0.82 : 0.68;
      this.cooldownFrames = 120;
      return { tier: this.tier, renderScale: this.renderScale, avgFrameMs: avg };
    }

    // Step up cautiously if persistently below 18 ms (> ~55 fps)
    if (avg < 18 && this.tier !== "high") {
      this.tier = this.tier === "low" ? "medium" : "high";
      this.renderScale = this.tier === "high" ? 1.0 : 0.9;
      this.cooldownFrames = 220;
      return { tier: this.tier, renderScale: this.renderScale, avgFrameMs: avg };
    }

    return null;
  }

  getState(): QualityState {
    const avg = this.samples.length
      ? this.samples.reduce((a, b) => a + b, 0) / this.samples.length
      : 16.7;
    return { tier: this.tier, renderScale: this.renderScale, avgFrameMs: avg };
  }
}
