import type { AudioPort, SimulationSnapshot } from "../contracts";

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
  private unlocked = false;
  private paused = false;
  private disposed = false;

  unlock(): void {
    if (this.unlocked || this.disposed) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = 0.35;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Rain bed (filtered white noise)
      const bufSize = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = (Math.random() * 2 - 1) * 0.6;
      }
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
      rainGain.connect(master);
      rainSrc.start();
      this.rainGain = rainGain;

      // Soft jeep engine purr
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = 54;
      const engFilter = ctx.createBiquadFilter();
      engFilter.type = "lowpass";
      engFilter.frequency.value = 190;
      const engGain = ctx.createGain();
      engGain.gain.value = 0.0;
      osc.connect(engFilter);
      engFilter.connect(engGain);
      engGain.connect(master);
      osc.start();
      this.engineOsc = osc;
      this.engineGain = engGain;

      this.unlocked = true;
    } catch {
      // Ignore if audio API blocked
    }
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!this.ctx || !this.masterGain) return;
    const target = paused ? 0 : 0.35;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.05);
    if (paused && this.ctx.state === "running") {
      this.ctx.suspend().catch(() => undefined);
    } else if (!paused && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => undefined);
    }
  }

  update(snapshot: SimulationSnapshot): void {
    if (!this.unlocked || !this.ctx || this.paused) return;
    const now = this.ctx.currentTime;
    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(snapshot.rainIntensity * 0.14, now, 0.2);
    }
    if (this.engineOsc && this.engineGain) {
      const running = snapshot.jeep.starterReady && !snapshot.playerOnFoot;
      this.engineOsc.frequency.setTargetAtTime(
        48 + (snapshot.jeep.engineRpm / 3200) * 65,
        now,
        0.08
      );
      this.engineGain.gain.setTargetAtTime(running ? 0.075 + Math.abs(snapshot.jeep.speed) * 0.006 : 0.015, now, 0.12);
    }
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
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
    this.unlocked = false;
  }
}
