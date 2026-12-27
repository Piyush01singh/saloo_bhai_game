import type {
  ActionPreset,
  Chapter,
  GameEvent,
  MissionCommand,
  SaveDTO,
  Step
} from "../contracts";

export interface MissionRunnerState {
  run: number;
  attempt: number;
  chapter: Chapter | null;
  stepIndex: number;
  active: boolean;
  completedChapters: Set<string>;
  unlockedChapters: Set<string>;
  facts: Set<string>;
  lastCheckpointStepIndex: number | null;
  isReplay: boolean;
  campaignBackup: SaveDTO | null;
  finished: boolean;
  finishIssued: boolean;
}

export class MissionRunner {
  private state: MissionRunnerState = {
    run: 0,
    attempt: 0,
    chapter: null,
    stepIndex: 0,
    active: false,
    completedChapters: new Set<string>(),
    unlockedChapters: new Set<string>(["naaz.forest"]),
    facts: new Set<string>(),
    lastCheckpointStepIndex: null,
    isReplay: false,
    campaignBackup: null,
    finished: false,
    finishIssued: false
  };

  private pendingCommands: MissionCommand[] = [];

  constructor(
    private chapters: readonly Chapter[],
    private presets: readonly ActionPreset[]
  ) {}

  getChapter(id: string): Chapter | undefined {
    return this.chapters.find((c) => c.id === id);
  }

  getPreset(id: string): ActionPreset | undefined {
    return this.presets.find((p) => p.id === id);
  }

  getState(): Readonly<MissionRunnerState> {
    return this.state;
  }

  getCurrentStep(): Step | null {
    if (!this.state.chapter || this.state.finished) return null;
    return this.state.chapter.steps[this.state.stepIndex] ?? null;
  }

  getCurrentPreset(): ActionPreset | null {
    const step = this.getCurrentStep();
    if (!step) return null;
    return this.getPreset(step.preset) ?? null;
  }

  drainCommands(): MissionCommand[] {
    return this.pendingCommands.splice(0, this.pendingCommands.length);
  }

  setProgress(completed: Iterable<string>, unlocked: Iterable<string>, facts: Iterable<string>): void {
    this.state.completedChapters = new Set(completed);
    this.state.unlockedChapters = new Set(unlocked);
    if (this.state.unlockedChapters.size === 0) {
      this.state.unlockedChapters.add("naaz.forest");
    }
    this.state.facts = new Set(facts);
  }

  isChapterUnlocked(chapterId: string): boolean {
    const ch = this.getChapter(chapterId);
    if (!ch) return false;
    if (this.state.unlockedChapters.has(chapterId)) return true;
    if (ch.requiresCompleted && ch.requiresCompleted.length > 0) {
      return ch.requiresCompleted.every((req) => this.state.completedChapters.has(req));
    }
    return false;
  }

  startChapter(
    chapterId: string,
    startStepId?: string,
    options?: { replay?: boolean; campaignBackup?: SaveDTO | null }
  ): MissionCommand | null {
    const chapter = this.getChapter(chapterId);
    if (!chapter) return null;

    this.state.run += 1;
    this.state.attempt = 1;
    this.state.chapter = chapter;
    this.state.active = true;
    this.state.finished = false;
    this.state.finishIssued = false;
    this.state.isReplay = Boolean(options?.replay);
    this.state.campaignBackup = options?.campaignBackup ?? null;

    let idx = 0;
    if (startStepId) {
      const found = chapter.steps.findIndex((s) => s.id === startStepId);
      if (found >= 0) idx = found;
    }
    this.state.stepIndex = idx;
    this.state.lastCheckpointStepIndex = idx > 0 ? idx : null;

    const step = chapter.steps[idx];
    const cmd: MissionCommand = {
      type: "BeginAction",
      run: this.state.run,
      step,
      attempt: this.state.attempt
    };
    this.pendingCommands.push(cmd);
    return cmd;
  }

  unloadChapter(): void {
    // Invalidate run so late callbacks / stale events cannot advance state
    this.state.run += 1;
    this.state.active = false;
    this.state.chapter = null;
    this.pendingCommands = [];
  }

  retryCurrentStep(): MissionCommand | null {
    if (!this.state.chapter || !this.state.active) return null;
    const step = this.getCurrentStep();
    if (!step) return null;
    this.state.attempt += 1;
    const cmd: MissionCommand = {
      type: "BeginAction",
      run: this.state.run,
      step,
      attempt: this.state.attempt
    };
    this.pendingCommands.push(cmd);
    return cmd;
  }

  /**
   * Processes a typed GameEvent against the current run/step/attempt.
   * Returns newly emitted MissionCommands and whether progression occurred.
   */
  handleEvent(event: GameEvent, pursuitActive: boolean): { advanced: boolean; unlocked?: string; finished?: boolean } {
    if (!this.state.active || !this.state.chapter) {
      return { advanced: false };
    }

    if (event.type === "PursuitEnded" && (event.result === "caught" || event.result === "timeout")) {
      // Invalidate active run and restore safe checkpoint
      this.state.run += 1;
      const restoreIdx = this.state.lastCheckpointStepIndex ?? 0;
      this.state.stepIndex = restoreIdx;
      this.state.attempt = 1;
      this.pendingCommands.push({ type: "RestoreSafePoint", run: this.state.run });
      const step = this.state.chapter.steps[restoreIdx];
      this.pendingCommands.push({
        type: "BeginAction",
        run: this.state.run,
        step,
        attempt: this.state.attempt
      });
      return { advanced: false };
    }

    if (event.type !== "ActionDone") {
      return { advanced: false };
    }

    // Strict run/step/attempt guard against stale events!
    const currentStep = this.getCurrentStep();
    if (!currentStep) return { advanced: false };
    if (event.run !== this.state.run) return { advanced: false };
    if (event.attempt !== this.state.attempt) return { advanced: false };
    if (event.step !== currentStep.id) return { advanced: false };

    // Pursuit strictly blocks step progression, checkpoints, and chapter completion!
    if (pursuitActive) return { advanced: false };

    const preset = this.getPreset(currentStep.preset);
    if (preset?.setFacts) {
      for (const f of preset.setFacts) {
        this.state.facts.add(f);
      }
    }

    const nextIdx = this.state.stepIndex + 1;
    if (currentStep.checkpointAfter && nextIdx < this.state.chapter.steps.length) {
      this.state.lastCheckpointStepIndex = nextIdx;
    }

    if (nextIdx >= this.state.chapter.steps.length) {
      // Emit FinishChapter EXACTLY ONCE
      if (this.state.finishIssued) return { advanced: false };
      this.state.finishIssued = true;
      this.state.finished = true;

      let unlocked: string | undefined;
      if (!this.state.isReplay) {
        this.state.completedChapters.add(this.state.chapter.id);
        if (this.state.chapter.unlock && !this.state.unlockedChapters.has(this.state.chapter.unlock)) {
          this.state.unlockedChapters.add(this.state.chapter.unlock);
          unlocked = this.state.chapter.unlock;
        }
        // Check cross-arc conditional unlocks (e.g., postcard.clock after naaz.taps)
        for (const ch of this.chapters) {
          if (
            ch.requiresCompleted &&
            ch.requiresCompleted.length > 0 &&
            ch.requiresCompleted.every((req) => this.state.completedChapters.has(req)) &&
            !this.state.unlockedChapters.has(ch.id)
          ) {
            this.state.unlockedChapters.add(ch.id);
          }
        }
      }

      this.pendingCommands.push({
        type: "FinishChapter",
        run: this.state.run,
        chapter: this.state.chapter.id
      });
      return { advanced: true, unlocked, finished: true };
    }

    this.state.stepIndex = nextIdx;
    this.state.attempt += 1;
    const nextStep = this.state.chapter.steps[nextIdx];
    this.pendingCommands.push({
      type: "BeginAction",
      run: this.state.run,
      step: nextStep,
      attempt: this.state.attempt
    });
    return { advanced: true };
  }

  getSafeNextStepId(): string {
    if (!this.state.chapter) return "";
    const idx = this.state.lastCheckpointStepIndex ?? this.state.stepIndex;
    return this.state.chapter.steps[idx]?.id ?? this.state.chapter.steps[0].id;
  }

  exitReplay(): SaveDTO | null {
    const backup = this.state.campaignBackup;
    this.state.isReplay = false;
    this.state.campaignBackup = null;
    if (backup) {
      this.setProgress(backup.completedChapters, backup.unlockedChapters, backup.facts);
    }
    return backup;
  }
}
