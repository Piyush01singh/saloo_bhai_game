import type { SettingsDTO, SimulationSnapshot } from "../contracts";

const LOOPS = ["engine", "skid", "siren", "rain"] as const;
const SHOTS = ["horn", "start", "door", "crash_a", "crash_b", "crash_big", "glass", "wood_a", "wood_b", "tin"] as const;
const LOOP_SECONDS = { engine: 3.2, skid: 2.6, siren: 3.9, rain: 11 };
type LoopName = (typeof LOOPS)[number];
type ShotName = (typeof SHOTS)[number];
/** Engine speed at which the recorded loop plays at its natural pitch. */
const ENGINE_LOOP_RPM = 1850;

/**
 * Recorded CC0/CC-BY sounds (see CREDITS.md) over a synthesised fallback that covers slow or failed downloads.
 * Procedural Web Audio synthesizer — keeps audio completely offline (zero large downloads),
 * synchronized with pause/tab suspension, and responsive to rain, engine RPM, and interactions.
 */
export class ProceduralAudio {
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
  private engineSub: OscillatorNode | null = null;
  private skidGain: GainNode | null = null;
  private skidFilter: BiquadFilterNode | null = null;
  private nitroGain: GainNode | null = null;
  private lastCrash = -1;
  private lastCoin = -9;
  private coinStep = 0;
  private nextBeat = 0;
  private beat = 0;
  private loops = new Map<LoopName, { source: AudioBufferSourceNode; gain: GainNode }>();
  private shots = new Map<ShotName, AudioBuffer>();
  private noise: AudioBuffer | null = null;
  private lastStep = 0;
  private masterLevel = 0.7;
  private unlocked = false;
  private paused = false;
  private disposed = false;

  get running(): boolean { return this.ctx?.state === "running"; }

  setLevels(settings: Pick<SettingsDTO, "volume">): void {
    this.masterLevel = Math.min(1, Math.max(0, settings.volume));
    if (!this.ctx) return;
    if (this.masterGain && (this.paused || !this.masterLevel)) {
      this.masterGain.gain.setValueAtTime(0, this.ctx.currentTime);
    } else {
      this.masterGain?.gain.setTargetAtTime(this.masterLevel, this.ctx.currentTime, 0.02);
    }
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
      limiter.connect(ctx.destination);
      master.connect(limiter);
      this.ambience = ctx.createGain();
      this.ambience.gain.value = 0.6;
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
      // Half-order pulse gives the low four-cylinder throb that a single oscillator lacks.
      const sub = ctx.createOscillator();
      sub.type = "square";
      sub.frequency.value = 27;
      sub.connect(engFilter);
      sub.start();
      this.engineSub = sub;
      this.engineOsc = osc;

      const skidFilter = ctx.createBiquadFilter();
      skidFilter.type = "bandpass";
      skidFilter.frequency.value = 1150;
      skidFilter.Q.value = 5;
      this.skidGain = ctx.createGain();
      this.skidGain.gain.value = 0;
      rainSrc.connect(skidFilter).connect(this.skidGain).connect(master);
      this.skidFilter = skidFilter;

      const nitroFilter = ctx.createBiquadFilter();
      nitroFilter.type = "highpass";
      nitroFilter.frequency.value = 1900;
      this.nitroGain = ctx.createGain();
      this.nitroGain.gain.value = 0;
      rainSrc.connect(nitroFilter).connect(this.nitroGain).connect(master);
      this.engineGain = engGain;

      this.unlocked = true;
      void this.loadSamples(ctx, master);
      if (!this.paused && ctx.state !== "running") void ctx.resume().catch(() => undefined);
    } catch {
      void this.ctx?.close().catch(() => undefined);
      this.ctx = null;
      this.unlocked = false;
    }
  }

  private async loadSamples(ctx: AudioContext, master: AudioNode): Promise<void> {
    if (typeof fetch === "undefined" || typeof ctx.decodeAudioData !== "function") return;
    const load = async (name: string) => {
      const res = await fetch(`./audio/sfx/${name}.mp3`);
      if (!res.ok) throw new Error(name);
      return ctx.decodeAudioData(await res.arrayBuffer());
    };
    await Promise.all([
      ...LOOPS.map(async (name) => {
        const buffer = await load(name).catch(() => null);
        if (!buffer || this.disposed) return;
        const source = ctx.createBufferSource();
        const gain = ctx.createGain();
        source.buffer = buffer;
        source.loop = true;
        // Files repeat their first 0.4 s at the end, so looping inside that overlap hides MP3 padding.
        source.loopStart = 0.15;
        source.loopEnd = 0.15 + LOOP_SECONDS[name];
        gain.gain.value = 0;
        source.connect(gain).connect(name === "rain" ? this.ambience ?? master : master);
        source.start();
        this.loops.set(name, { source, gain });
      }),
      ...SHOTS.map(async (name) => {
        const buffer = await load(name).catch(() => null);
        if (buffer) this.shots.set(name, buffer);
      })
    ]);
  }

  /** Sets a recorded loop's level. Returns false while it is not loaded, so the synth can stand in. */
  private loopLevel(name: LoopName, level: number, now: number, ramp: number, rate = 1): boolean {
    const loop = this.loops.get(name);
    if (!loop) return false;
    loop.gain.gain.setTargetAtTime(level, now, ramp);
    loop.source.playbackRate.setTargetAtTime(rate, now, 0.05);
    return true;
  }

  private shot(name: ShotName, level: number, rate = 1): boolean {
    const buffer = this.shots.get(name);
    if (!buffer || !this.ctx || !this.masterGain || this.paused) return false;
    const source = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    gain.gain.value = level;
    source.connect(gain).connect(this.masterGain);
    source.start();
    return true;
  }

  /** A soft stop lets the crash ring out under the result card instead of cutting dead. */
  setPaused(paused: boolean, soft = false): void {
    this.paused = paused;
    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    if (paused && soft) this.masterGain.gain.setTargetAtTime(0, ctx.currentTime, 0.18);
    else if (paused || !this.masterLevel) this.masterGain.gain.setValueAtTime(0, ctx.currentTime);
    else this.masterGain.gain.setTargetAtTime(this.masterLevel, ctx.currentTime, 0.03);
    if (paused && !soft) void ctx.suspend().catch(() => undefined);
    // Also queue resume if suspend() is still pending during a fast toggle.
    else void ctx.resume().catch(() => undefined);
  }

  update(snapshot: SimulationSnapshot, menu = false): void {
    if (!this.unlocked || !this.ctx || this.paused) return;
    const now = this.ctx.currentTime;
    const jeep = snapshot.jeep;
    const driving = !menu && !snapshot.playerOnFoot && jeep.starterReady;
    const speed = driving ? Math.min(1, Math.abs(jeep.speed) / 27) : 0;
    const rain = this.loopLevel("rain", 0.05 + snapshot.rainIntensity * 0.5, now, 0.3);
    this.rainGain?.gain.setTargetAtTime(rain ? 0 : 0.065 + snapshot.rainIntensity * 0.34, now, 0.2);
    this.tyres?.gain.setTargetAtTime(speed * (0.33 + snapshot.rainIntensity * 0.24), now, 0.1);
    this.engineOsc?.frequency.setTargetAtTime(43 + jeep.engineRpm * 0.024, now, 0.06);
    this.engineSub?.frequency.setTargetAtTime((43 + jeep.engineRpm * 0.024) / 2, now, 0.06);
    // Only real sideways tyre motion squeals; wet roads hiss lower and softer.
    const slip = driving && Math.abs(jeep.speed) > 2 ? Math.min(1, Math.max(0, (Math.abs(jeep.slip ?? 0) - 1.6) / 6)) : 0;
    const skid = this.loopLevel("skid", slip * (0.5 - snapshot.rainIntensity * 0.2), now, slip > 0 ? 0.05 : 0.12, 0.88 + slip * 0.2);
    this.skidGain?.gain.setTargetAtTime(slip * (skid ? 0.12 : 0.62 - snapshot.rainIntensity * 0.25), now, slip > 0 ? 0.04 : 0.12);
    this.skidFilter?.frequency.setTargetAtTime(1150 - snapshot.rainIntensity * 260 + slip * 380, now, 0.08);
    this.nitroGain?.gain.setTargetAtTime(driving && jeep.nitroActive ? 0.3 : 0, now, 0.08);
    if (!menu) {
      for (const e of snapshot.lastEvents ?? []) {
        if (e.type === "VehicleImpact") this.crash(e.strength, e.with === "prop");
        else if (e.type === "NearMiss") this.whoosh();
        else if (e.type === "Coin") this.coin();
        else if (e.type === "GangStarted") this.gangSting();
      }
    }
    this.engineFilter?.frequency.setTargetAtTime(280 + 480 * jeep.throttle + speed * 180, now, 0.08);
    const load = 0.13 + speed * 0.06 + jeep.throttle * 0.07;
    const engine = this.loopLevel("engine", driving ? load * 2.4 : 0, now, 0.08,
      Math.min(2.9, Math.max(0.45, jeep.engineRpm / ENGINE_LOOP_RPM)));
    // The synth stays quietly under the recording and adds load growl.
    this.engineGain?.gain.setTargetAtTime(driving ? load * (engine ? 0.3 : 1) : 0, now, 0.09);

    let distance = Infinity;
    if (!menu && snapshot.pursuit.active) {
      const player = snapshot.playerTransform.position;
      for (const unit of snapshot.pursuit.units) {
        if (!unit.active || unit.kind !== "jeep") continue;
        distance = Math.min(distance, Math.hypot(player.x - unit.position.x, player.z - unit.position.z));
      }
    }
    this.siren?.frequency.setTargetAtTime(800 + 230 * Math.sin(now * 5), now, 0.04);
    const siren = this.loopLevel("siren", 0.34 / (1 + (distance / 15) ** 1.4), now, 0.15);
    this.sirenGain?.gain.setTargetAtTime(siren ? 0 : 0.12 / (1 + distance / 17), now, 0.15);

    if (!menu && snapshot.gang.active) this.gangTheme(now);
    else this.nextBeat = 0;

    if (menu || !snapshot.playerOnFoot) return;
    const pace = Math.hypot(snapshot.playerVelocity.x, snapshot.playerVelocity.z);
    if (pace > 0.35 && snapshot.activeTimeSec - this.lastStep > Math.max(0.24, 0.85 / pace)) {
      this.lastStep = snapshot.activeTimeSec;
      this.footstep(snapshot.rainIntensity);
    }
  }

  private burst(type: BiquadFilterType, from: number, to: number, level: number, seconds: number, delay = 0): void {
    if (!this.ctx || !this.noise || !this.masterGain || this.paused) return;
    const at = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + seconds);
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(level, at);
    env.gain.exponentialRampToValueAtTime(0.001, at + seconds);
    src.connect(filter).connect(env).connect(this.masterGain);
    src.start(at, Math.random(), seconds + 0.05);
  }

  /** Thud, sheet metal and debris, all scaled by the contact impulse. */
  private crash(strength: number, light: boolean): void {
    if (!this.ctx || strength <= 0.03) return;
    const now = this.ctx.currentTime;
    if (now - this.lastCrash < 0.09) return;
    this.lastCrash = now;
    const s = Math.min(1, strength);
    const vary = 0.9 + Math.random() * 0.2;
    if (light) {
      const names = ["wood_a", "wood_b", "tin"] as const;
      if (this.shot(names[Math.floor(Math.random() * names.length)], 0.3 + s * 0.6, vary)) return;
    } else if (this.shot(s > 0.6 ? "crash_big" : Math.random() < 0.5 ? "crash_a" : "crash_b", 0.3 + s * 0.8, vary)) {
      if (s > 0.55) this.shot("glass", s * 0.5, vary);
      this.tone(62 - s * 16, 0.2 + s * 0.22, "sine", 0.3 + s * 0.5);
      return;
    }
    this.burst("lowpass", light ? 1500 : 620 + s * 900, light ? 300 : 90, 0.35 + s * 1.1, 0.16 + s * 0.3);
    if (light) { this.tone(190 + Math.random() * 90, 0.09, "triangle", 0.12 + s * 0.2); return; }
    this.tone(62 - s * 16, 0.2 + s * 0.22, "sine", 0.3 + s * 0.5);
    if (s > 0.3) for (const f of [317, 523, 811]) this.tone(f * (0.94 + Math.random() * 0.12), 0.1 + s * 0.24, "square", 0.03 * s);
    if (s > 0.55) this.burst("highpass", 5200, 2600, 0.4 * s, 0.6, 0.05);
  }

  private whoosh(): void {
    this.burst("bandpass", 420, 1900, 0.75, 0.32);
  }

  /** Rising notes while coins come in quick succession. */
  private coin(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.coinStep = now - this.lastCoin < 0.9 ? Math.min(7, this.coinStep + 1) : 0;
    this.lastCoin = now;
    const note = 988 * 2 ** ([0, 2, 4, 5, 7, 9, 11, 12][this.coinStep] / 12);
    this.tone(note, 0.09, "square", 0.05);
    this.tone(note * 1.335, 0.2, "sine", 0.13, 0.06);
  }

  private gangSting(): void {
    for (const [i, f] of [73.4, 77.8, 69.3].entries()) this.tone(f, 0.7, "sawtooth", 0.2, i * 0.24);
    this.burst("lowpass", 900, 80, 0.8, 0.7);
  }

  /** The don's theme: a low plucked riff over dhol-like hits, scheduled a little ahead of the clock. */
  private gangTheme(now: number): void {
    const step = 0.165;
    if (this.nextBeat < now - 0.5) {
      this.nextBeat = now + 0.9;
      this.beat = 0;
    }
    while (this.nextBeat < now + 0.12) {
      const at = this.nextBeat - now;
      const i = this.beat++ % 16;
      const semis = [0, -1, 0, 3, 0, -1, 1, -1, 0, -1, 0, 5, 4, 1, 0, -1][i];
      this.tone(110 * 2 ** (semis / 12), 0.15, "sawtooth", i % 4 === 0 ? 0.11 : 0.07, at);
      if ([0, 3, 6, 8, 11, 14].includes(i)) this.tone(i % 8 === 0 ? 62 : 82, 0.2, "sine", 0.34, at);
      if (i % 4 === 2) this.burst("highpass", 3800, 2600, 0.1, 0.06, at);
      this.nextBeat += step;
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

  private tone(freq: number, dur: number, type: OscillatorType = "triangle", gainAmt = 0.22, delay = 0): void {
    if (!this.unlocked || !this.ctx || !this.masterGain || this.paused) return;
    const now = this.ctx.currentTime + delay;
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
    if (this.shot("horn", 0.55)) return;
    this.tone(392, short ? 0.22 : 0.5, "sawtooth", 0.1);
    this.tone(494, short ? 0.22 : 0.5, "sawtooth", 0.08);
  }

  playLatch(): void {
    this.tone(560, 0.06, "square", 0.14);
    setTimeout(() => this.tone(280, 0.09, "triangle", 0.2), 55);
  }

  playEngineStart(): void {
    if (this.shot("start", 0.6)) return;
    this.tone(90, 0.4, "sawtooth", 0.16);
    setTimeout(() => this.tone(130, 0.28, "sawtooth", 0.1), 160);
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
