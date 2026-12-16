import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'framer-motion';
import { describe, expect, it, vi } from 'vitest';
import type { WorkoutExercise, WorkoutSet } from '../../../../types';
import SummaryOverviewPanel from '../../summary/SummaryOverviewPanel';
import WorkoutOverlays, { type WorkoutOverlaysProps } from '../WorkoutOverlays';

vi.mock('../../overlays/NumpadOverlay', () => ({
  default: ({ isOpen, target }: { isOpen: boolean; target: string | null }) =>
    isOpen ? <div data-testid="mock-numpad" data-target={target ?? ''} /> : null,
}));

vi.mock('../../overlays/WorkoutSettingsOverlay', () => ({
  default: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <div data-testid="mock-workout-settings" /> : null,
}));

const makeBaseOverlayProps = (): WorkoutOverlaysProps => ({
  input: {
    numpad: { isOpen: false, target: null, value: '' },
    onNumpadInput: vi.fn(),
    onNumpadSetValue: vi.fn(),
    onNumpadDelete: vi.fn(),
    onNumpadSubmit: vi.fn(),
    onNumpadSubmitAdvance: vi.fn(),
    onNumpadClear: vi.fn(),
    onCloseNumpad: vi.fn(),
    showPlateCalc: false,
    onClosePlateCalc: vi.fn(),
    currentSetWeight: 60,
  },
  settings: {
    showSettings: false,
    workoutSettings: {},
    onCloseSettings: vi.fn(),
    onUpdateSetting: vi.fn(),
  },
  flow: {
    finishConfirm: {
      open: false,
      intent: 'finish',
      workoutStats: { completedSets: 0, totalVolume: 0, duration: '00:00', pendingSets: 0 },
      onConfirm: vi.fn(),
      onCancel: vi.fn(),
      onCooldown: vi.fn(),
      saving: false,
      saveError: null,
    },
    drawer: {
      open: false,
      exercises: [],
      currentExerciseIndex: 0,
      onReorder: vi.fn(),
      onSelectExercise: vi.fn(),
      onRemoveExercise: vi.fn(),
      onEditSet: vi.fn(),
      onDeleteSet: vi.fn(),
      onClose: vi.fn(),
    },
    pickers: {
      selectorOpen: false,
      quickFormOpen: false,
      onAddExercise: vi.fn(),
      onCloseSelector: vi.fn(),
      onOpenQuickForm: vi.fn(),
      onCloseQuickForm: vi.fn(),
    },
    flowModals: {
      goalOpen: false,
      warmupOpen: false,
      cooldownOpen: false,
      onGoalSelect: vi.fn(),
      onCloseGoal: vi.fn(),
      onWarmupComplete: vi.fn(),
      onWarmupSkip: vi.fn(),
      onCooldownComplete: vi.fn(),
      onCooldownSkip: vi.fn(),
    },
    tutorial: {
      open: false,
      exercise: null,
      onClose: vi.fn(),
    },
  },
});

const mkSet = (overrides: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: 'set-1',
  setNumber: 1,
  reps: 8,
  weight: 60,
  rpe: null,
  isWarmup: false,
  isCompleted: true,
  notes: '',
  completedAt: '2026-12-16T10:00:00Z',
  ...overrides,
});

const mkExercise = (overrides: Partial<WorkoutExercise>): WorkoutExercise => ({
  id: 'ex-1',
  exerciseId: 'ex-1',
  exerciseName: 'Bench Press',
  name: 'Bench Press',
  targetMuscle: 'Chest',
  sets: [mkSet()],
  notes: '',
  restSeconds: 90,
  isCompleted: true,
  order: 0,
  ...overrides,
});

describe('WorkoutOverlays — conditional lazy mounting', () => {
  it('mounts zero overlay nodes when all flags are closed', () => {
    const { container } = render(<WorkoutOverlays {...makeBaseOverlayProps()} />);
    expect(container.firstChild).toBeNull();
  });

  it('lazily mounts only the active input overlay slice when numpad opens', async () => {
    const props = makeBaseOverlayProps();
    props.input.numpad = { isOpen: true, target: 'weight', value: '80' };

    render(<WorkoutOverlays {...props} />);
    const numpad = await screen.findByTestId('mock-numpad');
    expect(numpad).toHaveAttribute('data-target', 'weight');
    expect(screen.queryByTestId('mock-workout-settings')).toBeNull();
  });

  it('lazily mounts settings overlay only when showSettings is true', async () => {
    const props = makeBaseOverlayProps();
    props.settings.showSettings = true;

    render(<WorkoutOverlays {...props} />);
    expect(await screen.findByTestId('mock-workout-settings')).toBeInTheDocument();
    expect(screen.queryByTestId('mock-numpad')).toBeNull();
  });
});

describe('SummaryOverviewPanel — RP working-set aggregation', () => {
  it('aggregates working sets per canonical Hebrew muscle (merging Core+Abs), excludes warmups/cardio, and sorts descending', () => {
    render(
      <LazyMotion features={domAnimation}>
        <SummaryOverviewPanel
          panelId="panel-overview"
          labelledById="tab-overview"
          reduced={true}
          stats={{
            totalVolume: 960,
            totalSets: 5,
            totalReps: 40,
            duration: 30,
            durationSec: 1800,
            exerciseCount: 3,
            exerciseStats: [],
            cardioReceipt: '',
            cardioHero: null,
          }}
          prsCount={0}
          prExercises={new Set()}
          session={{
            startTime: '2026-12-16T09:30:00Z',
            endTime: '2026-12-16T10:00:00Z',
            exercises: [
              mkExercise({
                id: '1',
                targetMuscle: 'Chest',
                sets: [
                  mkSet({ id: 'w1', isWarmup: true }),
                  mkSet({ id: 's1' }),
                  mkSet({ id: 's2' }),
                  mkSet({ id: 's3', isCompleted: false, completedAt: null }),
                ],
              }),
              mkExercise({
                id: '2',
                targetMuscle: 'Core',
                sets: [mkSet({ id: 'c1' })],
              }),
              mkExercise({
                id: '3',
                targetMuscle: 'Abs',
                sets: [mkSet({ id: 'c2' }), mkSet({ id: 'c3' })],
              }),
              mkExercise({
                id: '4',
                targetMuscle: 'Cardio',
                trackingType: 'cardio',
                sets: [mkSet({ id: 'r1' })],
              }),
            ],
          }}
          comparison={null}
          statsStartDelay={0}
          exercisesStartDelay={0}
          xp={0}
          level={1}
          intoLevel={0}
          levelSpan={100}
          workoutRating={null}
          onRateWorkout={vi.fn()}
          workedMuscles={['Chest', 'Core', 'Abs']}
          shareStats={{
            totalVolume: 960,
            totalSets: 5,
            durationSec: 1800,
            prsCount: 0,
            title: 'חזה + בטן',
            exerciseCount: 3,
            topLift: null,
            muscles: ['Chest', 'Core', 'Abs'],
          }}
          isSharingCard={false}
          onShareCard={vi.fn()}
          onDownloadedFeedback={vi.fn()}
        />
      </LazyMotion>
    );

    const card = screen.getByTestId('summary-muscle-volume');
    expect(screen.getByRole('progressbar', { name: 'בטן: 3 סטים' })).toHaveAttribute('value', '3');
    expect(screen.getByRole('progressbar', { name: 'חזה: 2 סטים' })).toHaveAttribute('value', '2');
    expect(screen.queryByRole('progressbar', { name: /קרדיו/ })).toBeNull();

    // Sorted descending: Core+Abs (3) appears before Chest (2)
    const numerals = card.querySelectorAll('.kinetic-number[dir="ltr"]');
    expect(Array.from(numerals).map((el) => el.textContent)).toEqual(['3', '2']);
  });
});

describe('workout-micro.css — design-engineering motion guardrails', () => {
  const cssPath = join(__dirname, '..', '..', 'components', 'workout-micro.css');
  const css = readFileSync(cssPath, 'utf8');
  const cssWithoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');

  it('never uses transition: all and standardizes on cubic-bezier(0.23, 1, 0.32, 1)', () => {
    expect(cssWithoutComments).not.toMatch(/transition\s*:\s*all\b/i);
    expect(cssWithoutComments).not.toContain('cubic-bezier(0.16, 1, 0.3, 1)');
    expect(cssWithoutComments).toContain('cubic-bezier(0.23, 1, 0.32, 1)');
  });

  it('provides tactile scale(0.97) active feedback and preserves reduced-motion rules', () => {
    expect(cssWithoutComments).toContain('transform: scale(0.97);');
    expect(cssWithoutComments).toContain('@media (prefers-reduced-motion: reduce)');
    expect(cssWithoutComments).toContain('html.reduce-motion');
    expect(cssWithoutComments).toContain('html.a11y-reduce-motion');
  });
});
