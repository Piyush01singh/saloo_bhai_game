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
  private readonly maxSamples = 90;

  constructor(initialTier: QualityTier = "high") {
    this.tier = initialTier;
    this.renderScale = initialTier === "high" ? 1.0 : initialTier === "medium" ? 0.85 : 0.72;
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
    if (this.samples.length < 45) return null;

    const avg = this.samples.reduce((a, b) => a + b, 0) / this.samples.length;

    // Step down if persistently above 38 ms (< ~26 fps)
    if (avg > 38 && this.tier !== "low") {
      this.tier = this.tier === "high" ? "medium" : "low";
      this.renderScale = this.tier === "medium" ? 0.85 : 0.72;
      this.cooldownFrames = 180;
      return { tier: this.tier, renderScale: this.renderScale, avgFrameMs: avg };
    }

    // Step up cautiously if persistently below 18 ms (> ~55 fps)
    if (avg < 18 && this.tier !== "high") {
      this.tier = this.tier === "low" ? "medium" : "high";
      this.renderScale = this.tier === "high" ? 1.0 : 0.85;
      this.cooldownFrames = 240;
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
