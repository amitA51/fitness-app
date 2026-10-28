import { describe, expect, it } from 'vitest';
import {
  INTERVAL_PRESETS,
  LEAD_IN_SEC,
  clockElapsedMs,
  completedRounds,
  intervalCue,
  intervalLabel,
  intervalResultEntry,
  intervalSnapshot,
  intervalTotalSec,
  pauseClock,
  resumeClock,
} from '../intervalTimer';

const sec = (s: number) => (LEAD_IN_SEC + s) * 1000;
const tabata = INTERVAL_PRESETS.tabata;

describe('intervalTimer — pure clock', () => {
  it('opens with a 3-2-1 lead-in before round 1', () => {
    expect(intervalSnapshot(tabata, 0)).toMatchObject({ phase: 'ready', display: 3 });
    expect(intervalSnapshot(tabata, 2500)).toMatchObject({ phase: 'ready', display: 1 });
    expect(intervalSnapshot(tabata, sec(0))).toMatchObject({
      phase: 'work',
      round: 1,
      display: 20,
    });
  });

  it('Tabata defaults to 8 × 20/10 and skips the final rest (3:50)', () => {
    expect(intervalTotalSec(tabata)).toBe(8 * 20 + 7 * 10);
    expect(intervalLabel(tabata)).toBe('טבטה 8 × 20/10');
  });

  it('flips work → rest → next round exactly on the boundaries', () => {
    expect(intervalSnapshot(tabata, sec(19.9))).toMatchObject({
      phase: 'work',
      round: 1,
      display: 1,
    });
    expect(intervalSnapshot(tabata, sec(20))).toMatchObject({
      phase: 'rest',
      round: 1,
      display: 10,
    });
    expect(intervalSnapshot(tabata, sec(29.9))).toMatchObject({ phase: 'rest', round: 1 });
    expect(intervalSnapshot(tabata, sec(30))).toMatchObject({
      phase: 'work',
      round: 2,
      display: 20,
    });
    // Last round has no rest after it: it ends the block.
    expect(intervalSnapshot(tabata, sec(229.9))).toMatchObject({ phase: 'work', round: 8 });
    expect(intervalSnapshot(tabata, sec(230))).toMatchObject({ phase: 'done', round: 8 });
  });

  it('lands on the right round after the phone was backgrounded (one big jump)', () => {
    // 95 s into the workout: 3 full cycles (90 s) + 5 s of round 4's work.
    const s = intervalSnapshot(tabata, sec(95));
    expect(s).toMatchObject({ phase: 'work', round: 4, display: 15, workoutElapsed: 95 });
    // Far past the end — done, not a negative countdown.
    expect(intervalSnapshot(tabata, sec(10_000))).toMatchObject({ phase: 'done', display: 0 });
  });

  it('EMOM runs one work interval per minute, no rest', () => {
    const emom = { ...INTERVAL_PRESETS.emom, rounds: 5 };
    expect(intervalTotalSec(emom)).toBe(300);
    expect(intervalSnapshot(emom, sec(59))).toMatchObject({ phase: 'work', round: 1, display: 1 });
    expect(intervalSnapshot(emom, sec(60))).toMatchObject({ phase: 'work', round: 2, display: 60 });
    expect(intervalLabel({ ...emom, repsTarget: 12 })).toBe('EMOM 5 דק׳ · 12 חזרות');
  });

  it('AMRAP counts the cap down and has no planned rounds', () => {
    const amrap = INTERVAL_PRESETS.amrap;
    expect(intervalSnapshot(amrap, sec(60))).toMatchObject({
      phase: 'work',
      totalRounds: null,
      display: 11 * 60,
    });
    expect(intervalSnapshot(amrap, sec(12 * 60))).toMatchObject({ phase: 'done' });
  });

  it('for time counts up and never ends on its own without a cap', () => {
    const ft = INTERVAL_PRESETS.forTime;
    expect(intervalTotalSec(ft)).toBeNull();
    expect(intervalSnapshot(ft, sec(125))).toMatchObject({
      phase: 'work',
      display: 125,
      remaining: null,
    });
    expect(intervalSnapshot({ ...ft, capSec: 600 }, sec(600))).toMatchObject({ phase: 'done' });
  });

  it('custom work/rest/rounds', () => {
    const c = { ...INTERVAL_PRESETS.custom, workSec: 45, restSec: 15, rounds: 3 };
    expect(intervalTotalSec(c)).toBe(3 * 45 + 2 * 15);
    expect(intervalSnapshot(c, sec(50))).toMatchObject({ phase: 'rest', round: 1, display: 10 });
  });
});

describe('intervalTimer — pause / resume from timestamps', () => {
  it('excludes paused time, however long the pause', () => {
    let clock = { startedAt: 1000, pausedMs: 0, pausedAt: null as number | null };
    expect(clockElapsedMs(clock, 11_000)).toBe(10_000);
    clock = pauseClock(clock, 11_000);
    // Frozen while paused, even an hour later.
    expect(clockElapsedMs(clock, 3_611_000)).toBe(10_000);
    clock = resumeClock(clock, 3_611_000);
    expect(clockElapsedMs(clock, 3_616_000)).toBe(15_000);
    // Pausing twice / resuming twice is harmless.
    expect(pauseClock(pauseClock(clock, 1), 2).pausedAt).toBe(1);
    expect(resumeClock(clock, 5)).toBe(clock);
  });
});

describe('intervalTimer — cues', () => {
  it('ticks on the last 3 seconds and sounds once when a phase begins', () => {
    expect(intervalCue(intervalSnapshot(tabata, 0))).toEqual({ kind: 'tick', key: 'ready-1-3' });
    expect(intervalCue(intervalSnapshot(tabata, sec(0.2)))).toEqual({ kind: 'go', key: 'work-1' });
    expect(intervalCue(intervalSnapshot(tabata, sec(5)))).toEqual({ kind: 'go', key: 'work-1' });
    expect(intervalCue(intervalSnapshot(tabata, sec(17.5)))).toEqual({
      kind: 'tick',
      key: 'work-1-3',
    });
    expect(intervalCue(intervalSnapshot(tabata, sec(230)))).toEqual({ kind: 'end', key: 'done' });
  });

  it('an open-ended clock has no countdown ticks', () => {
    const s = intervalSnapshot(INTERVAL_PRESETS.forTime, sec(2));
    expect(intervalCue(s)).toEqual({ kind: 'go', key: 'work-1' });
  });
});

describe('intervalTimer — result', () => {
  it('counts completed rounds of a round-based block', () => {
    expect(completedRounds(intervalSnapshot(tabata, sec(25)), 0)).toBe(1); // in rest of round 1
    expect(completedRounds(intervalSnapshot(tabata, sec(35)), 0)).toBe(1); // in work of round 2
    expect(completedRounds(intervalSnapshot(tabata, sec(230)), 0)).toBe(8);
    expect(completedRounds(intervalSnapshot(tabata, 500), 0)).toBe(0);
  });

  it('uses the athlete count for AMRAP and for time', () => {
    expect(completedRounds(intervalSnapshot(INTERVAL_PRESETS.amrap, sec(100)), 6)).toBe(6);
  });

  it('becomes a named, noted workout entry', () => {
    expect(intervalResultEntry({ config: tabata, durationSec: 230, rounds: 8 })).toEqual({
      name: 'טבטה 8 × 20/10',
      durationSec: 230,
      note: '8 סבבים',
    });
    expect(
      intervalResultEntry({ config: INTERVAL_PRESETS.amrap, durationSec: 720, rounds: 1 }).note
    ).toBe('סבב אחד');
  });
});
