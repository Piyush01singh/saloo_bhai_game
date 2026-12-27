import type { AudioPort, SettingsDTO, SimulationSnapshot } from "../contracts";

/**
 * Procedural Web Audio synthesizer — keeps audio completely offline (zero large downloads),
 * synchronized with pause/tab suspension, and responsive to rain, engine RPM, and interactions.
 */
export class ProceduralAudio implements AudioPort {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private ambience: GainNode | null = null;
  private tyres: GainNode | null = null;
  private siren: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private noise: AudioBuffer | null = null;
  private lastStep = 0;
  private masterLevel = 0.7;
  private ambienceLevel = 0.6;
  private unlocked = false;
  private paused = false;
  private disposed = false;

  get running(): boolean { return this.ctx?.state === "running"; }

  setLevels(settings: Pick<SettingsDTO, "volumeMaster" | "volumeAmbience">): void {
    this.masterLevel = Math.min(1, Math.max(0, settings.volumeMaster));
    this.ambienceLevel = Math.min(1, Math.max(0, settings.volumeAmbience));
    if (!this.ctx) return;
    if (this.masterGain && (this.paused || !this.masterLevel)) {
      this.masterGain.gain.setValueAtTime(0, this.ctx.currentTime);
    } else {
      this.masterGain?.gain.setTargetAtTime(this.masterLevel, this.ctx.currentTime, 0.02);
    }
    this.ambience?.gain.setTargetAtTime(this.ambienceLevel, this.ctx.currentTime, 0.02);
  }

  // Call directly from a gesture. A graph may exist while its context is interrupted.
  unlock(): void {
    if (this.disposed) return;
    if (this.ctx && this.ctx.state !== "closed") {
      if (!this.paused && !this.running) void this.ctx.resume().catch(() => undefined);
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.paused ? 0 : this.masterLevel;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -9;
      limiter.knee.value = 5;
      limiter.ratio.value = 12;
      master.connect(limiter).connect(ctx.destination);
      this.ambience = ctx.createGain();
      this.ambience.gain.value = this.ambienceLevel;
      this.ambience.connect(master);
      this.masterGain = master;

      // Rain bed (filtered white noise)
      const bufSize = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = (Math.random() * 2 - 1) * 0.6;
      }
      this.noise = buf;
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = buf;
      rainSrc.loop = true;

      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = "bandpass";
      rainFilter.frequency.value = 1400;
      rainFilter.Q.value = 0.6;

      const rainGain = ctx.createGain();
      rainGain.gain.value = 0.0;
      rainSrc.connect(rainFilter);
      rainFilter.connect(rainGain);
      rainGain.connect(this.ambience);
      rainSrc.start();
      this.rainGain = rainGain;

      const road = ctx.createBiquadFilter();
      road.type = "lowpass";
      road.frequency.value = 670;
      this.tyres = ctx.createGain();
      this.tyres.gain.value = 0;
      rainSrc.connect(road).connect(this.tyres).connect(this.ambience);

      this.siren = ctx.createOscillator();
      this.sirenGain = ctx.createGain();
      this.sirenGain.gain.value = 0;
      this.siren.connect(this.sirenGain).connect(master);
      this.siren.start();

      // Firing pulses plus harmonics that survive small phone speakers.
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = 54;
      const engFilter = ctx.createBiquadFilter();
      engFilter.type = "lowpass";
      engFilter.frequency.value = 360;
      this.engineFilter = engFilter;
      const engGain = ctx.createGain();
      engGain.gain.value = 0.0;
      osc.connect(engFilter);
      engFilter.connect(engGain);
      engGain.connect(master);
      osc.start();
      this.engineOsc = osc;
      this.engineGain = engGain;

      this.unlocked = true;
      if (!this.paused && ctx.state !== "running") void ctx.resume().catch(() => undefined);
    } catch {
      void this.ctx?.close().catch(() => undefined);
      this.ctx = null;
      this.unlocked = false;
    }
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    if (paused || !this.masterLevel) this.masterGain.gain.setValueAtTime(0, ctx.currentTime);
    else this.masterGain.gain.setTargetAtTime(this.masterLevel, ctx.currentTime, 0.03);
    if (paused) {
      void ctx.suspend().catch(() => undefined);
    } else {
      // Also queue resume if suspend() is still pending during a fast toggle.
      void ctx.resume().catch(() => undefined);
    }
  }

  update(snapshot: SimulationSnapshot, menu = false): void {
    if (!this.unlocked || !this.ctx || this.paused) return;
    const now = this.ctx.currentTime;
    const jeep = snapshot.jeep;
    const driving = !menu && !snapshot.playerOnFoot && jeep.starterReady;
    const speed = driving ? Math.min(1, Math.abs(jeep.speed) / 16.5) : 0;
    this.rainGain?.gain.setTargetAtTime(0.065 + snapshot.rainIntensity * 0.34, now, 0.2);
    this.tyres?.gain.setTargetAtTime(speed * (0.33 + snapshot.rainIntensity * 0.24), now, 0.1);
    this.engineOsc?.frequency.setTargetAtTime(43 + jeep.engineRpm * 0.024, now, 0.06);
    this.engineFilter?.frequency.setTargetAtTime(280 + 480 * jeep.throttle + speed * 180, now, 0.08);
    this.engineGain?.gain.setTargetAtTime(driving ? 0.13 + speed * 0.06 + jeep.throttle * 0.07 : 0, now, 0.09);

    let distance = Infinity;
    if (!menu && snapshot.pursuit.active) {
      const player = snapshot.playerTransform.position;
      for (const unit of snapshot.pursuit.units) {
        if (!unit.active || unit.kind !== "jeep") continue;
        distance = Math.min(distance, Math.hypot(player.x - unit.position.x, player.z - unit.position.z));
      }
    }
    this.siren?.frequency.setTargetAtTime(800 + 230 * Math.sin(now * 5), now, 0.04);
    this.sirenGain?.gain.setTargetAtTime(0.12 / (1 + distance / 17), now, 0.15);

    if (menu || !snapshot.playerOnFoot) return;
    const pace = Math.hypot(snapshot.playerVelocity.x, snapshot.playerVelocity.z);
    if (pace > 0.35 && snapshot.activeTimeSec - this.lastStep > Math.max(0.24, 0.85 / pace)) {
      this.lastStep = snapshot.activeTimeSec;
      this.footstep(snapshot.rainIntensity);
    }
  }

  private footstep(wet: number): void {
    if (!this.ctx || !this.noise || !this.masterGain) return;
    const ctx = this.ctx, now = ctx.currentTime;
    const heel = ctx.createBufferSource();
    heel.buffer = this.noise;
    const surface = ctx.createBiquadFilter();
    surface.type = "lowpass";
    surface.frequency.value = 850 + wet * 1600;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.6, now);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.14 + wet * 0.07);
    heel.connect(surface).connect(env).connect(this.masterGain);
    heel.start(now, Math.random(), 0.24);
    this.tone(95 + Math.random() * 18, 0.1, "sine", 0.21);
  }

  private tone(freq: number, dur: number, type: OscillatorType = "triangle", gainAmt = 0.22): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || this.paused) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainAmt, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  playHorn(short = true): void {
    this.tone(392, short ? 0.14 : 0.35, "sawtooth", 0.08);
    this.tone(494, short ? 0.14 : 0.35, "sawtooth", 0.06);
  }

  playTap(): void {
    this.tone(240, 0.07, "triangle", 0.32);
    this.tone(110, 0.09, "sine", 0.25);
  }

  playLatch(): void {
    this.tone(560, 0.06, "square", 0.14);
    setTimeout(() => this.tone(280, 0.09, "triangle", 0.2), 55);
  }

  playShutter(): void {
    this.tone(1200, 0.04, "square", 0.1);
  }

  playMirrorDetent(): void {
    this.tone(720, 0.05, "triangle", 0.16);
  }

  playProjectorStart(): void {
    this.tone(160, 0.35, "sawtooth", 0.09);
  }

  playStarterClick(): void {
    this.tone(880, 0.035, "square", 0.18);
  }

  playEngineStart(): void {
    this.tone(90, 0.4, "sawtooth", 0.16);
    setTimeout(() => this.tone(130, 0.28, "sawtooth", 0.1), 160);
  }

  playSpanner(): void {
    this.tone(1420, 0.12, "sine", 0.14);
    setTimeout(() => this.tone(1180, 0.1, "sine", 0.1), 70);
  }

  dispose(): void {
    this.disposed = true;
    try {
      void this.ctx?.close().catch(() => undefined);
    } catch {
      // ignore
    }
    this.ctx = null;
    this.unlocked = false;
  }
}
