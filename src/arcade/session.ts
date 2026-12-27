import type { ArcadeRunState } from "../contracts";
import { dailyChallenge, dateKey, missionAt, PAINTS, type Goal, type Metric } from "./missions";
import { browserStore, loadProfile, saveProfile, type KeyValueStore, type Profile } from "./profile";
import { ArcadeRun, type RunFrame } from "./run";

export const WAVE_BREAK_SEC = 4;

export interface GoalView {
  label: string;
  labelHi: string;
  progress: number;
  target: number;
  reward: number;
  done: boolean;
}

export type Outcome = "busted" | "survived" | "quit";

export interface RunResult {
  id: number;
  outcome: Outcome;
  score: number;
  best: number;
  newRecord: boolean;
  distanceM: number;
  maxCombo: number;
  nearMisses: number;
  driftSec: number;
  escapes: number;
  elapsedSec: number;
  reelsEarned: number;
  reels: number;
  multiplier: number;
  missions: GoalView[];
  daily: GoalView;
}

export interface SessionCommand {
  /** Start a new pursuit at this many stars. */
  spawnWave?: number;
  /** The running pursuit should be at least this hot. */
  minStars: number;
}

export function multiplierFor(missionsDone: number): number {
  return Math.round(Math.min(5, 1 + missionsDone * 0.1) * 10) / 10;
}

function measure(run: ArcadeRun | null, metric: Metric): number {
  if (!run) return 0;
  if (metric === "maxCombo") return run.maxCombo;
  if (metric === "escapes") return run.escapes;
  return Math.floor(run.state[metric]);
}

function view(goal: Goal, stored: number, run: ArcadeRun | null, done = false): GoalView {
  const now = measure(run, goal.metric);
  const reached = goal.scope === "total" ? stored + now : Math.max(stored, now);
  const progress = done ? goal.target : Math.min(goal.target, reached);
  return { label: goal.label, labelHi: goal.labelHi, target: goal.target, reward: goal.reward, progress, done: progress >= goal.target };
}

/** One visit's worth of Quick Chase: the live run, police waves and the saved profile. */
export class ArcadeSession {
  profile: Profile;
  run: ArcadeRun | null = null;
  private waveIn = 0;
  private announced = new Set<number>();
  private resultId = 0;

  constructor(
    private store: KeyValueStore | null = browserStore(),
    private now: () => Date = () => new Date()
  ) {
    this.profile = loadProfile(store);
  }

  get state(): ArcadeRunState | null {
    return this.run?.state ?? null;
  }

  private today(): string {
    const key = dateKey(this.now());
    if (this.profile.daily.date !== key) this.profile.daily = { date: key, progress: 0, done: false };
    return key;
  }

  missions(): GoalView[] {
    return this.profile.missions.map((m) => view(missionAt(m.index), m.progress, this.run));
  }

  daily(): GoalView {
    const key = this.today();
    return view(dailyChallenge(key), this.profile.daily.progress, this.run, this.profile.daily.done);
  }

  startRun(): void {
    this.today();
    this.run = new ArcadeRun(multiplierFor(this.profile.missionsDone));
    this.waveIn = 0;
    this.announced.clear();
    this.run.popup("BHAAGO! Lose the police", "भागो! पुलिस पीछे है");
  }

  step(frame: RunFrame): SessionCommand {
    const run = this.run;
    if (!run) return { minStars: 1 };
    run.step(frame);
    let spawnWave: number | undefined;
    if (frame.events.some((e) => e.type === "PursuitEnded" && e.result === "escaped")) {
      run.escaped();
      this.waveIn = WAVE_BREAK_SEC;
    } else if (this.waveIn > 0) {
      this.waveIn -= frame.dt;
      if (this.waveIn <= 0) {
        this.waveIn = 0;
        spawnWave = this.stars();
        run.popup(`WAVE ${run.escapes + 1}. Faster police`, `वेव ${run.escapes + 1}. तेज़ पुलिस`);
      }
    }
    this.missions().forEach((m, i) => {
      const index = this.profile.missions[i].index;
      if (m.done && !this.announced.has(index)) {
        this.announced.add(index);
        run.popup(`MISSION DONE: ${m.label}`, `मिशन पूरा: ${m.labelHi}`);
      }
    });
    return { spawnWave, minStars: this.stars() };
  }

  private stars(): number {
    const run = this.run!;
    return Math.min(5, 1 + run.escapes + Math.floor(run.state.elapsedSec / 75));
  }

  /** Banks the run. Returns null if it was already banked. */
  finish(outcome: Outcome): RunResult | null {
    const run = this.run;
    if (!run) return null;
    const p = this.profile;
    const s = run.state;
    const missions = this.missions();
    const daily = this.daily();
    const dailyNewlyDone = daily.done && !p.daily.done;
    let reelsEarned = Math.floor(s.score / 250) + run.escapes * 20;

    missions.forEach((m, i) => {
      if (m.done) {
        reelsEarned += m.reward;
        p.missionsDone++;
        p.missions[i] = { index: Math.max(...p.missions.map((x) => x.index)) + 1, progress: 0 };
      } else {
        p.missions[i].progress = m.progress;
      }
    });
    if (dailyNewlyDone) reelsEarned += daily.reward;
    p.daily = { date: p.daily.date, progress: daily.progress, done: daily.done };

    const newRecord = p.bestScore > 0 && s.score > p.bestScore;
    p.bestScore = Math.max(p.bestScore, s.score);
    p.bestDistanceM = Math.max(p.bestDistanceM, Math.floor(s.distanceM));
    p.reels += reelsEarned;
    p.runs++;
    saveProfile(this.store, p);

    const result: RunResult = {
      id: ++this.resultId,
      outcome,
      score: s.score,
      best: p.bestScore,
      newRecord,
      distanceM: Math.floor(s.distanceM),
      maxCombo: run.maxCombo,
      nearMisses: s.nearMisses,
      driftSec: s.driftSec,
      escapes: run.escapes,
      elapsedSec: s.elapsedSec,
      reelsEarned,
      reels: p.reels,
      multiplier: multiplierFor(p.missionsDone),
      missions,
      daily
    };
    this.run = null;
    return result;
  }

  /** Buys the paint if needed and affordable, then wears it. */
  choosePaint(id: string): boolean {
    const paint = PAINTS.find((x) => x.id === id);
    if (!paint) return false;
    const p = this.profile;
    if (!p.paints.includes(id)) {
      if (p.reels < paint.price) return false;
      p.reels -= paint.price;
      p.paints.push(id);
    }
    p.paint = id;
    saveProfile(this.store, p);
    return true;
  }
}
