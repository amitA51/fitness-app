import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorkoutExercise, WorkoutSession, WorkoutSet } from '../../../types';
import { buildCardioSession } from '../../../utils/cardio/session';
import { DashboardBentoPair } from '../DashboardBentoPair';
import {
  computeCardioDistanceDeltaPct,
  computeDashboardBentoMetrics,
  countCompletedWorkingSets,
} from '../dashboardBentoMetrics';

// Fixed Wednesday inside a Sunday-based week (Sun 2026-05-10 .. Sat 2026-05-16)
const WED = new Date(2026, 4, 13, 12, 0, 0, 0);

const makeSet = (overrides: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: `set-${Math.random().toString(36).slice(2, 7)}`,
  setNumber: 1,
  reps: 10,
  weight: 50,
  rpe: 7,
  isWarmup: false,
  isCompleted: true,
  notes: '',
  completedAt: WED.toISOString(),
  ...overrides,
});

const makeStrengthSession = (
  id: string,
  start: Date,
  sets: WorkoutSet[],
  storedTotalVolume = 99999
): WorkoutSession => {
  const ex: WorkoutExercise = {
    id: `ex-${id}`,
    exerciseId: 'bench',
    exerciseName: 'לחיצת חזה | Bench Press',
    targetMuscle: 'חזה',
    sets,
    notes: '',
    restSeconds: 90,
    isCompleted: true,
    order: 0,
  };
  return {
    id,
    date: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`,
    startTime: start.toISOString(),
    endTime: new Date(start.getTime() + 3600_000).toISOString(),
    exercises: [ex],
    duration: 3600,
    status: 'completed',
    templateId: null,
    notes: '',
    rating: null,
    totalVolume: storedTotalVolume,
    caloriesBurned: null,
    createdAt: start.toISOString(),
    updatedAt: start.toISOString(),
  };
};

describe('DashboardBentoPair calculations', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('computes weekly volume from completed non-warmup sets and ignores stale stored totalVolume', () => {
    const s = makeStrengthSession(
      's1',
      WED,
      [
        makeSet({ weight: 60, reps: 10, isWarmup: true, isCompleted: true }), // excluded: warmup
        makeSet({ weight: 100, reps: 5, isCompleted: true, skipped: true }), // excluded: skipped
        makeSet({ weight: 100, reps: 5, isCompleted: false, completedAt: null }), // excluded: incomplete
        makeSet({ weight: 80, reps: 5, isCompleted: true }), // 400 kg
        makeSet({ weight: 90, reps: 5, isCompleted: true }), // 450 kg
      ],
      99999 // stale/wrong stored totalVolume must be ignored
    );

    expect(countCompletedWorkingSets(s)).toBe(2);
    const metrics = computeDashboardBentoMetrics([s], WED);
    expect(metrics.weekVolumeKg).toBe(850);
    expect(metrics.weekSets).toBe(2);
  });

  it('excludes cardio sets from working set count', () => {
    const run = buildCardioSession({
      activity: 'run',
      startTime: WED.toISOString(),
      durationSec: 1800,
      distanceKm: 5,
    });
    expect(countCompletedWorkingSets(run)).toBe(0);
    const metrics = computeDashboardBentoMetrics([run], WED);
    expect(metrics.weekSets).toBe(0);
    expect(metrics.activeDays14).toBe(1);
  });

  it('computes cardio distance delta strictly from km vs previous week', () => {
    const lastWeekRun = buildCardioSession({
      activity: 'run',
      startTime: new Date(2026, 4, 5, 8, 0, 0, 0).toISOString(), // Tuesday last week
      durationSec: 2400,
      distanceKm: 8,
    });
    const thisWeekRun = buildCardioSession({
      activity: 'run',
      startTime: new Date(2026, 4, 12, 8, 0, 0, 0).toISOString(), // Tuesday this week
      durationSec: 3000,
      distanceKm: 10,
    });

    expect(computeCardioDistanceDeltaPct([lastWeekRun, thisWeekRun], WED)).toBe(25);
    expect(computeCardioDistanceDeltaPct([thisWeekRun], WED)).toBeNull();
  });

  it('never displays a strength-volume delta on the cardio km card', () => {
    vi.useFakeTimers();
    vi.setSystemTime(WED);

    const lastWeekRun = buildCardioSession({
      activity: 'run',
      startTime: new Date(2026, 4, 5, 8, 0, 0, 0).toISOString(),
      durationSec: 2400,
      distanceKm: 8,
    });
    const thisWeekRun = buildCardioSession({
      activity: 'run',
      startTime: new Date(2026, 4, 12, 8, 0, 0, 0).toISOString(),
      durationSec: 3000,
      distanceKm: 10,
    });

    const { rerender } = render(
      <DashboardBentoPair
        sessions={[lastWeekRun, thisWeekRun]}
        volumeDeltaPct={-42}
        weekDistanceKm={10}
        cardioFirst
        onOpenStrength={vi.fn()}
        onOpenHistory={vi.fn()}
      />
    );

    expect(screen.getByText('מרחק השבוע')).toBeInTheDocument();
    expect(screen.getByText('+25%')).toBeInTheDocument();
    expect(screen.queryByText('-42%')).not.toBeInTheDocument();

    // Without prior-week cardio, omit delta instead of falling back to strength volumeDeltaPct
    rerender(
      <DashboardBentoPair
        sessions={[thisWeekRun]}
        volumeDeltaPct={-42}
        weekDistanceKm={10}
        cardioFirst
        onOpenStrength={vi.fn()}
        onOpenHistory={vi.fn()}
      />
    );

    expect(screen.queryByText('-42%')).not.toBeInTheDocument();
    expect(screen.getByText('מגמת אירובי אחרונה')).toBeInTheDocument();
  });
});
