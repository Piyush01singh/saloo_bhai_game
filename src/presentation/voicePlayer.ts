import manifest from "../../content/voice/manifest.json";

/** Set by ProceduralAudio once a user gesture has unlocked sound. */
export const voiceOutput: { ctx: AudioContext | null; out: AudioNode | null; duck: ((on: boolean) => void) | null } =
  { ctx: null, out: null, duck: null };

const durations = manifest as Record<string, number>;
export const hasVoiceClip = (id: string): boolean => id in durations;
export const voiceClipSeconds = (id: string): number | undefined => durations[id];

/** Plays the bundled synthetic voice clips through the game's own audio graph. */
export class VoicePlayer {
  private static cache = new Map<string, Promise<ArrayBuffer | null>>();
  private source: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;
  private token = 0;

  static preload(ids: readonly string[]): void {
    for (const id of ids) void VoicePlayer.load(id);
  }

  private static load(id: string): Promise<ArrayBuffer | null> {
    let data = VoicePlayer.cache.get(id);
    if (!data) {
      data = fetch(`./audio/voice/${id}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
      // A failed download may be retried the next time the line is needed.
      void data.then((d) => { if (!d) VoicePlayer.cache.delete(id); });
      VoicePlayer.cache.set(id, data);
    }
    return data;
  }

  /** Resolves true when the clip really started. A clip that cannot start within maxDelayMs is dropped. */
  async play(id: string, volume: number, maxDelayMs = 700): Promise<boolean> {
    this.stop();
    const token = this.token;
    const { ctx, out } = voiceOutput;
    if (!ctx || !out || volume <= 0 || !hasVoiceClip(id)) return false;
    const asked = performance.now();
    const data = await VoicePlayer.load(id);
    if (!data) return false;
    // decodeAudioData detaches its input, so decode a copy.
    const buffer = await ctx.decodeAudioData(data.slice(0)).catch(() => null);
    // The very first line comes with the click that starts sound, before the context is running.
    while (buffer && token === this.token && ctx.state !== "running" && performance.now() - asked < maxDelayMs) {
      await new Promise((r) => setTimeout(r, 25));
    }
    if (!buffer || token !== this.token || ctx.state !== "running" || performance.now() - asked > maxDelayMs) return false;
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    gain.gain.value = volume;
    source.connect(gain).connect(out);
    source.onended = () => {
      if (this.source !== source) return;
      this.source = this.gain = null;
      voiceOutput.duck?.(false);
    };
    this.source = source;
    this.gain = gain;
    voiceOutput.duck?.(true);
    source.start();
    return true;
  }

  setVolume(volume: number): void {
    if (this.gain && voiceOutput.ctx) this.gain.gain.setTargetAtTime(volume, voiceOutput.ctx.currentTime, 0.03);
  }

  get playing(): boolean { return this.source !== null; }

  stop(): void {
    this.token++;
    if (!this.source) return;
    this.source.onended = null;
    try { this.source.stop(); } catch { /* already ended */ }
    this.source = this.gain = null;
    voiceOutput.duck?.(false);
  }
}
