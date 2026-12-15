import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as plateauDetector from '../../../../services/intelligence/plateauDetector';
import * as trainingLoadService from '../../../../services/trainingLoadService';
import type { WorkoutSession } from '../../../../types';
import {
  ProgressAnalysisContext,
  type ProgressAnalysisContextValue,
} from '../../progressAnalysisContext';
import type { ExerciseProgress } from '../../types';
import { ExerciseDetail } from '../ExerciseDetail';

const SESSIONS: WorkoutSession[] = [
  {
    id: 's1',
    date: '2026-04-01',
    startTime: '2026-04-01T10:00:00.000Z',
    endTime: '2026-04-01T11:00:00.000Z',
    exercises: [
      {
        id: 'e1',
        exerciseId: 'bench',
        exerciseName: 'לחיצת חזה | Bench Press',
        targetMuscle: 'Chest',
        sets: [
          {
            id: 'set1',
            setNumber: 1,
            reps: 5,
            weight: 80,
            rpe: 8.5,
            isWarmup: false,
            isCompleted: true,
            notes: '',
            completedAt: '2026-04-01T10:15:00.000Z',
          },
        ],
        notes: '',
        restSeconds: 120,
        isCompleted: true,
        order: 0,
      },
    ],
    duration: 3600,
    status: 'completed',
    templateId: null,
    notes: '',
    rating: null,
    totalVolume: 400,
    caloriesBurned: null,
    createdAt: '2026-04-01T10:00:00.000Z',
    updatedAt: '2026-04-01T11:00:00.000Z',
  },
];

const STALLED_PROGRESS: ExerciseProgress = {
  exerciseName: 'לחיצת חזה | Bench Press',
  points: [
    { date: '2026-04-01', e1RM: 93, topWeight: 80, topReps: 5, workingSets: 3, volume: 1200 },
    { date: '2026-04-10', e1RM: 93, topWeight: 80, topReps: 5, workingSets: 3, volume: 1200 },
    { date: '2026-04-20', e1RM: 93, topWeight: 80, topReps: 5, workingSets: 3, volume: 1200 },
    { date: '2026-05-01', e1RM: 93, topWeight: 80, topReps: 5, workingSets: 3, volume: 1200 },
  ],
  currentE1RM: 93,
  latestTopWeight: 80,
  latestTopReps: 5,
  deltaE1RM: 0,
  deltaPct: 0,
  status: 'stable',
  lastTrainedDate: '2026-05-01',
  daysSinceLast: 2,
  sessionCount: 4,
};

const PRECOMPUTED_LOAD = trainingLoadService.calculateTrainingLoad(SESSIONS, []);
const PRECOMPUTED_PLATEAU = plateauDetector.detectPlateausAndDeload(SESSIONS, PRECOMPUTED_LOAD);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ExerciseDetail', () => {
  it('uses precomputed trainingLoad and plateauReport props without rescanning sessions', () => {
    const loadSpy = vi.spyOn(trainingLoadService, 'calculateTrainingLoad');
    const plateauSpy = vi.spyOn(plateauDetector, 'detectPlateausAndDeload');

    render(
      <MemoryRouter>
        <ExerciseDetail
          progress={STALLED_PROGRESS}
          sessions={SESSIONS}
          onBack={vi.fn()}
          trainingLoad={PRECOMPUTED_LOAD}
          plateauReport={PRECOMPUTED_PLATEAU}
        />
      </MemoryRouter>
    );

    expect(loadSpy).not.toHaveBeenCalled();
    expect(plateauSpy).not.toHaveBeenCalled();
    expect(screen.getByText('לחיצת חזה')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /איך לשבור את הפלאטו/ })).toBeInTheDocument();
  });

  it('consumes precomputed ProgressAnalysisContext when rendered inside ProgressPage', () => {
    const loadSpy = vi.spyOn(trainingLoadService, 'calculateTrainingLoad');
    const plateauSpy = vi.spyOn(plateauDetector, 'detectPlateausAndDeload');

    const ctxValue: ProgressAnalysisContextValue = {
      sessions: SESSIONS,
      trainingLoad: PRECOMPUTED_LOAD,
      plateauReport: PRECOMPUTED_PLATEAU,
    };

    render(
      <MemoryRouter>
        <ProgressAnalysisContext.Provider value={ctxValue}>
          <ExerciseDetail progress={STALLED_PROGRESS} sessions={SESSIONS} onBack={vi.fn()} />
        </ProgressAnalysisContext.Provider>
      </MemoryRouter>
    );

    expect(loadSpy).not.toHaveBeenCalled();
    expect(plateauSpy).not.toHaveBeenCalled();
    const e1rmNodes = screen.getAllByText('93');
    expect(e1rmNodes.length).toBeGreaterThan(0);
    for (const node of e1rmNodes) {
      expect(node).toHaveAttribute('dir', 'ltr');
      expect(node).toHaveClass('kinetic-number');
    }
  });

  it('falls back safely when rendered standalone without precomputed props or context', () => {
    const onBack = vi.fn();
    render(
      <MemoryRouter>
        <ExerciseDetail progress={STALLED_PROGRESS} sessions={SESSIONS} onBack={onBack} />
      </MemoryRouter>
    );

    expect(screen.getByText('לחיצת חזה')).toBeInTheDocument();
    const topSetNodes = screen.getAllByText('80×5');
    expect(topSetNodes.length).toBeGreaterThan(0);
    for (const node of topSetNodes) {
      expect(node).toHaveAttribute('dir', 'ltr');
      expect(node).toHaveClass('kinetic-number');
    }

    fireEvent.click(screen.getByRole('button', { name: 'חזרה לרשימת התרגילים' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
