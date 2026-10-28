// intervalTimer — the pure clock behind the interval timer (Tabata, EMOM,
// AMRAP, for time, custom work/rest).
// ============================================================================
// Everything here is a function of (config, elapsed milliseconds). The
// component never counts setInterval ticks: it stores when it started and how
// long it was paused, and asks this module where that puts it. A phone that was
// locked for a minute therefore lands on the right round and phase the moment
// it wakes, instead of resuming a minute late.

export type IntervalMode = 'tabata' | 'emom' | 'amrap' | 'forTime' | 'custom';

export interface IntervalConfig {
  mode: IntervalMode;
  /** Work seconds per round (EMOM: the minute itself). */
  workSec: number;
  /** Rest seconds between rounds (0 for EMOM / AMRAP / for time). */
  restSec: number;
  /** Rounds (EMOM: minutes). Ignored by AMRAP and for time. */
  rounds: number;
  /** AMRAP: the time cap. For time: an optional cap (0 = open-ended). */
  capSec: number;
  /** EMOM: an optional reps target per minute (display only). */
  repsTarget?: number;
}

export type IntervalPhase = 'ready' | 'work' | 'rest' | 'done';

export interface IntervalSnapshot {
  phase: IntervalPhase;
  /** 1-based round of the current phase (always 1 for AMRAP / for time). */
  round: number;
  /** Rounds in the plan; null where the athlete counts them (AMRAP, for time). */
  totalRounds: number | null;
  /** Whole seconds left in the current phase; for an open-ended clock, seconds elapsed. */
  display: number;
  /** Whole seconds left in the phase (null when the phase has no end). */
  remaining: number | null;
  /** Seconds of the workout itself (the 3-second lead-in excluded). */
  workoutElapsed: number;
  /** The planned length of the workout, null when open-ended. */
  totalSec: number | null;
}

/** "3-2-1" lead-in before the first work interval. */
export const LEAD_IN_SEC = 3;

export const INTERVAL_PRESETS: Record<IntervalMode, IntervalConfig> = {
  tabata: { mode: 'tabata', workSec: 20, restSec: 10, rounds: 8, capSec: 0 },
  emom: { mode: 'emom', workSec: 60, restSec: 0, rounds: 10, capSec: 0 },
  amrap: { mode: 'amrap', workSec: 0, restSec: 0, rounds: 1, capSec: 12 * 60 },
  forTime: { mode: 'forTime', workSec: 0, restSec: 0, rounds: 1, capSec: 0 },
  custom: { mode: 'custom', workSec: 40, restSec: 20, rounds: 6, capSec: 0 },
};

export const INTERVAL_MODE_LABEL: Record<IntervalMode, string> = {
  tabata: 'טבטה',
  emom: 'EMOM',
  amrap: 'AMRAP',
  forTime: 'על זמן',
  custom: 'מותאם',
};

const isRoundBased = (c: IntervalConfig) =>
  c.mode === 'tabata' || c.mode === 'emom' || c.mode === 'custom';

/** Planned length in seconds (the final rest is skipped: nothing follows it). */
export const intervalTotalSec = (c: IntervalConfig): number | null => {
  if (isRoundBased(c)) {
    const rounds = Math.max(1, Math.round(c.rounds));
    const rest = c.mode === 'emom' ? 0 : Math.max(0, c.restSec);
    return rounds * Math.max(1, c.workSec) + (rounds - 1) * rest;
  }
  return c.capSec > 0 ? c.capSec : null;
};

/** Where the clock is after `elapsedMs` of running time (pauses already removed). */
export const intervalSnapshot = (c: IntervalConfig, elapsedMs: number): IntervalSnapshot => {
  const ms = Math.max(0, Number.isFinite(elapsedMs) ? elapsedMs : 0);
  const totalSec = intervalTotalSec(c);
  const roundBased = isRoundBased(c);
  const totalRounds = roundBased ? Math.max(1, Math.round(c.rounds)) : null;

  const leadInMs = LEAD_IN_SEC * 1000;
  if (ms < leadInMs) {
    const remaining = Math.ceil((leadInMs - ms) / 1000);
    return {
      phase: 'ready',
      round: 1,
      totalRounds,
      display: remaining,
      remaining,
      workoutElapsed: 0,
      totalSec,
    };
  }

  const wMs = ms - leadInMs;
  const workoutElapsed = Math.floor(wMs / 1000);

  if (totalSec !== null && wMs >= totalSec * 1000) {
    return {
      phase: 'done',
      round: totalRounds ?? 1,
      totalRounds,
      display: 0,
      remaining: 0,
      workoutElapsed: totalSec,
      totalSec,
    };
  }

  if (!roundBased) {
    // AMRAP counts down the cap; for time counts up (down when it has a cap).
    const remaining = totalSec !== null ? Math.ceil((totalSec * 1000 - wMs) / 1000) : null;
    return {
      phase: 'work',
      round: 1,
      totalRounds: null,
      display: c.mode === 'forTime' ? workoutElapsed : (remaining ?? workoutElapsed),
      remaining,
      workoutElapsed,
      totalSec,
    };
  }

  const workMs = Math.max(1, c.workSec) * 1000;
  const restMs = c.mode === 'emom' ? 0 : Math.max(0, c.restSec) * 1000;
  const cycleMs = workMs + restMs;
  const index = Math.min((totalRounds ?? 1) - 1, Math.floor(wMs / cycleMs));
  const inCycle = wMs - index * cycleMs;
  const inWork = inCycle < workMs;
  const phaseLeftMs = inWork ? workMs - inCycle : cycleMs - inCycle;
  const remaining = Math.ceil(phaseLeftMs / 1000);
  return {
    phase: inWork ? 'work' : 'rest',
    round: index + 1,
    totalRounds,
    display: remaining,
    remaining,
    workoutElapsed,
    totalSec,
  };
};

/** Running time of a pausable clock, in ms, from timestamps only. */
export interface IntervalClock {
  startedAt: number;
  /** Total ms spent paused before the current pause. */
  pausedMs: number;
  /** When the current pause began, or null while running. */
  pausedAt: number | null;
}

export const clockElapsedMs = (clock: IntervalClock, now: number): number =>
  Math.max(0, (clock.pausedAt ?? now) - clock.startedAt - clock.pausedMs);

export const pauseClock = (clock: IntervalClock, now: number): IntervalClock =>
  clock.pausedAt === null ? { ...clock, pausedAt: now } : clock;

export const resumeClock = (clock: IntervalClock, now: number): IntervalClock =>
  clock.pausedAt === null
    ? clock
    : { ...clock, pausedMs: clock.pausedMs + (now - clock.pausedAt), pausedAt: null };

/**
 * The cue the clock owes at this snapshot, if any: a short tick on the last
 * three seconds of a phase, a long tone when a phase begins. `key` is unique
 * per cue so a caller re-rendering 4×/second plays each one once — and a clock
 * that jumped forward (backgrounded) plays only the cue for where it landed.
 */
export const intervalCue = (
  s: IntervalSnapshot
): { kind: 'tick' | 'go' | 'end'; key: string } | null => {
  if (s.phase === 'done') return { kind: 'end', key: 'done' };
  if (s.remaining !== null && s.remaining >= 1 && s.remaining <= 3) {
    return { kind: 'tick', key: `${s.phase}-${s.round}-${s.remaining}` };
  }
  if (s.phase === 'work' || s.phase === 'rest') {
    return { kind: 'go', key: `${s.phase}-${s.round}` };
  }
  return null;
};

/** One-line description, e.g. "טבטה 8 × 20/10", "AMRAP 12 דק׳", "EMOM 10 דק׳ · 12 חזרות". */
export const intervalLabel = (c: IntervalConfig): string => {
  const name = INTERVAL_MODE_LABEL[c.mode];
  const min = (sec: number) => `${Math.round(sec / 60)} דק׳`;
  switch (c.mode) {
    case 'tabata':
    case 'custom':
      return `${name} ${c.rounds} × ${c.workSec}/${c.restSec}`;
    case 'emom':
      return `${name} ${min(c.rounds * 60)}${c.repsTarget ? ` · ${c.repsTarget} חזרות` : ''}`;
    case 'amrap':
      return `${name} ${min(c.capSec)}`;
    case 'forTime':
      return c.capSec > 0 ? `${name} · תקרה ${min(c.capSec)}` : name;
  }
};

export interface IntervalResult {
  config: IntervalConfig;
  /** Seconds actually worked (lead-in and pauses excluded). */
  durationSec: number;
  /** Rounds completed: planned rounds reached, or the athlete's own count. */
  rounds: number;
}

/** Hebrew count of rounds: "סבב אחד", "5 סבבים". */
export const roundsText = (n: number): string => (n === 1 ? 'סבב אחד' : `${n} סבבים`);

/** The workout entry a finished block becomes (see LOG_INTERVAL_RESULT). */
export const intervalResultEntry = (
  r: IntervalResult
): { name: string; durationSec: number; note: string } => ({
  name: intervalLabel(r.config),
  durationSec: Math.max(0, Math.round(r.durationSec)),
  note: roundsText(Math.max(0, Math.round(r.rounds))),
});

/**
 * Rounds a block that ends at `s` has completed. Round-based modes count the
 * rounds whose work interval finished; AMRAP / for time use the athlete's count.
 */
export const completedRounds = (s: IntervalSnapshot, athleteCount: number): number => {
  if (s.totalRounds === null) return Math.max(0, athleteCount);
  if (s.phase === 'done') return s.totalRounds;
  if (s.phase === 'ready') return 0;
  return s.phase === 'rest' ? s.round : s.round - 1;
};
