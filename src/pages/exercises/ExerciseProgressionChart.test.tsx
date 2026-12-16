import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { WorkoutSession } from '../../types';
import { ExerciseCueNoteCard } from './ExerciseCueNoteCard';
import { ExerciseProgressionChart } from './ExerciseProgressionChart';
import { type ExerciseHistorySummary, buildExerciseHistoryMap } from './catalogIndex';
import { getExerciseNote } from './exerciseNotesStore';
import {
  buildSparklineGeometry,
  computeProgressionDelta,
  formatSignedKgDelta,
} from './exerciseProgressionMath';

function makeWeightedHistory(overrides?: Partial<ExerciseHistorySummary>): ExerciseHistorySummary {
  return {
    bestWeighted: { weight: 80, reps: 8, e1RM: 101.3, date: '2026-10-15' },
    maxWeight: { weight: 85, reps: 5, date: '2026-10-15' },
    bestReps: null,
    bestDuration: null,
    recentSets: [],
    sessionCount: 3,
    totalSets: 9,
    progression: [
      { sessionId: 's1', date: '2026-10-01', e1RM: 93.8, bestWeight: 75, bestReps: 8 },
      { sessionId: 's2', date: '2026-10-08', e1RM: 97.5, bestWeight: 77.5, bestReps: 8 },
      { sessionId: 's3', date: '2026-10-15', e1RM: 101.3, bestWeight: 80, bestReps: 8 },
    ],
    ...overrides,
  };
}

describe('ExerciseProgressionChart helpers & component', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('formats signed kg deltas cleanly', () => {
    expect(formatSignedKgDelta(7.5)).toBe('+7.5');
    expect(formatSignedKgDelta(-2.5)).toBe('-2.5');
    expect(formatSignedKgDelta(0)).toBe('0');
  });

  it('computes progression delta and clamped SVG geometry', () => {
    const history = makeWeightedHistory();
    const delta = computeProgressionDelta(history.progression);
    expect(delta).toMatchObject({
      deltaKg: 7.5,
      direction: 'up',
      signedText: '+7.5',
    });

    const geo = buildSparklineGeometry(history.progression);
    expect(geo.points).toHaveLength(3);
    expect(geo.linePath.startsWith('M ')).toBe(true);
    expect(geo.areaPath.endsWith(' Z')).toBe(true);
    expect(geo.points[0]!.y).toBeGreaterThan(geo.points[2]!.y);

    // Flat values produce centered horizontal line without NaN
    const flatGeo = buildSparklineGeometry([
      { sessionId: 'a', date: '2026-10-01', e1RM: 80, bestWeight: 80, bestReps: 1 },
      { sessionId: 'b', date: '2026-10-08', e1RM: 80, bestWeight: 80, bestReps: 1 },
    ]);
    expect(flatGeo.points[0]!.y).toBe(flatGeo.points[1]!.y);
    expect(Number.isFinite(flatGeo.points[0]!.y)).toBe(true);
  });

  it('renders 4-card Personal Best KPI strip and e1RM progression sparkline with delta pill', () => {
    render(<ExerciseProgressionChart history={makeWeightedHistory()} exerciseName="לחיצת חזה" />);

    expect(screen.getByText('משוער 1RM')).toBeInTheDocument();
    expect(screen.getByText('101')).toBeInTheDocument();
    expect(screen.getByText('שיא משקל')).toBeInTheDocument();
    expect(screen.getByText('85')).toBeInTheDocument();
    expect(screen.getByText('סט חזק ביותר')).toBeInTheDocument();
    expect(screen.getByText('80×8')).toBeInTheDocument();
    expect(screen.getByText('סה״כ סטים')).toBeInTheDocument();
    expect(screen.getByText('9')).toBeInTheDocument();

    expect(screen.getByText('מגמת 1RM משוער')).toBeInTheDocument();
    expect(screen.getByText('+7.5')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /מגמת 1RM משוער בלחיצת חזה/ })).toBeInTheDocument();
  });

  it('renders a calm single-session hint when only 1 weighted session is logged', () => {
    const singleSessionHistory = makeWeightedHistory({
      sessionCount: 1,
      totalSets: 3,
      progression: [
        { sessionId: 's1', date: '2026-10-15', e1RM: 101.3, bestWeight: 80, bestReps: 8 },
      ],
    });

    render(<ExerciseProgressionChart history={singleSessionHistory} exerciseName="לחיצת חזה" />);

    expect(screen.queryByRole('img', { name: /מגמת 1RM משוער/ })).not.toBeInTheDocument();
    expect(screen.getByText(/נרשם אימון אחד עד כה/)).toBeInTheDocument();
  });

  it('renders bodyweight fallback KPIs cleanly when no weighted sets exist', () => {
    const bodyweightHistory: ExerciseHistorySummary = {
      bestWeighted: null,
      maxWeight: null,
      bestReps: { reps: 18, date: '2026-10-15' },
      bestDuration: null,
      recentSets: [],
      sessionCount: 4,
      totalSets: 12,
      progression: [],
    };

    render(<ExerciseProgressionChart history={bodyweightHistory} exerciseName="שכיבות סמיכה" />);
    expect(screen.getByText('שיא אישי')).toBeInTheDocument();
    expect(screen.getByText('18')).toBeInTheDocument();
    expect(screen.getByText('אימונים שבוצעו')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(screen.getByText('סה״כ סטים')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
  });

  it('builds chronological e1RM progression, maxWeight, and totalSets from sessions while excluding warmups', () => {
    const sessions: WorkoutSession[] = [
      {
        id: 'sess-1',
        date: '2026-10-01',
        startTime: '2026-10-01T10:00:00.000Z',
        endTime: '2026-10-01T11:00:00.000Z',
        status: 'completed',
        templateId: null,
        notes: '',
        rating: 4,
        duration: 3600,
        totalVolume: 1500,
        caloriesBurned: null,
        createdAt: '2026-10-01T10:00:00.000Z',
        updatedAt: '2026-10-01T11:00:00.000Z',
        exercises: [
          {
            id: 'e1',
            exerciseId: 'bench',
            exerciseName: 'לחיצת חזה | Bench Press',
            targetMuscle: 'Chest',
            notes: '',
            restSeconds: 120,
            isCompleted: true,
            order: 0,
            sets: [
              {
                id: 'w1',
                setNumber: 1,
                weight: 130,
                reps: 5,
                rpe: null,
                isWarmup: true,
                isCompleted: true,
                notes: '',
                completedAt: '2026-10-01T10:05:00.000Z',
              },
              {
                id: 's1',
                setNumber: 2,
                weight: 70,
                reps: 8,
                rpe: 8,
                isWarmup: false,
                isCompleted: true,
                notes: '',
                completedAt: '2026-10-01T10:10:00.000Z',
              },
            ],
          },
        ],
      },
      {
        id: 'sess-2',
        date: '2026-10-12',
        startTime: '2026-10-12T10:00:00.000Z',
        endTime: '2026-10-12T11:00:00.000Z',
        status: 'completed',
        templateId: null,
        notes: '',
        rating: 5,
        duration: 3600,
        totalVolume: 2000,
        caloriesBurned: null,
        createdAt: '2026-10-12T10:00:00.000Z',
        updatedAt: '2026-10-12T11:00:00.000Z',
        exercises: [
          {
            id: 'e2',
            exerciseId: 'bench',
            exerciseName: 'לחיצת חזה | Bench Press',
            targetMuscle: 'Chest',
            notes: '',
            restSeconds: 120,
            isCompleted: true,
            order: 0,
            sets: [
              {
                id: 's2',
                setNumber: 1,
                weight: 85,
                reps: 5,
                rpe: 9,
                isWarmup: false,
                isCompleted: true,
                notes: '',
                completedAt: '2026-10-12T10:10:00.000Z',
              },
              {
                id: 's3',
                setNumber: 2,
                weight: 80,
                reps: 8,
                rpe: 8,
                isWarmup: false,
                isCompleted: true,
                notes: '',
                completedAt: '2026-10-12T10:15:00.000Z',
              },
            ],
          },
        ],
      },
    ];

    const historyMap = buildExerciseHistoryMap(sessions);
    const benchHistory = Array.from(historyMap.values())[0];
    expect(benchHistory).toBeDefined();
    if (!benchHistory) return;
    expect(benchHistory.totalSets).toBe(3);
    expect(benchHistory.maxWeight?.weight).toBe(85);
    expect(benchHistory.bestWeighted?.weight).toBe(80);
    expect(benchHistory.progression).toHaveLength(2);
    // Chronological oldest -> newest
    expect(benchHistory.progression[0]?.sessionId).toBe('sess-1');
    expect(benchHistory.progression[1]?.sessionId).toBe('sess-2');
    expect(benchHistory.progression[1]!.e1RM).toBeGreaterThan(benchHistory.progression[0]!.e1RM);
  });

  it('creates, persists, edits, and deletes personal cue notes inline', () => {
    const key = 'לחיצת חזה | Bench Press';
    const { unmount } = render(<ExerciseCueNoteCard exerciseKey={key} exerciseLabel="לחיצת חזה" />);

    fireEvent.click(screen.getByRole('button', { name: /הוסיפו כיוון מכונה/ }));
    const textarea = screen.getByLabelText('הערה אישית עבור לחיצת חזה');
    fireEvent.change(textarea, { target: { value: 'מושב בגובה 4 · אחיזה צרה' } });
    fireEvent.click(screen.getByRole('button', { name: 'שמירה' }));

    expect(screen.getByText('מושב בגובה 4 · אחיזה צרה')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('ההערה נשמרה');
    expect(getExerciseNote(key)?.text).toBe('מושב בגובה 4 · אחיזה צרה');

    // Persists across remount
    unmount();
    render(<ExerciseCueNoteCard exerciseKey={key} exerciseLabel="לחיצת חזה" />);
    expect(screen.getByText('מושב בגובה 4 · אחיזה צרה')).toBeInTheDocument();

    // Edit & delete
    fireEvent.click(screen.getByRole('button', { name: /עריכת הערה אישית/ }));
    fireEvent.click(screen.getByRole('button', { name: 'מחיקת ההערה האישית' }));

    expect(getExerciseNote(key)).toBeNull();
    expect(screen.getByRole('button', { name: /הוסיפו כיוון מכונה/ })).toBeInTheDocument();
  });
});
