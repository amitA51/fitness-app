import { fireEvent, render, screen } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'framer-motion';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorkoutExercise, WorkoutSession, WorkoutSet } from '../../types';

// Stub the spark burst and haptics so the render is deterministic and free of side effects.
vi.mock('../../lib/gsapSparks', () => ({ fireSparks: vi.fn() }));
vi.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
vi.mock('../../utils/haptics', () => ({
  triggerHapticEffect: vi.fn(),
  vibratePattern: vi.fn(),
  triggerHaptic: vi.fn(),
}));
const mockShareOrDownload = vi.fn();
const mockCanNativeShareCard = vi.fn(() => false);
const mockRenderShareCardDataUrl = vi.fn();
vi.mock('../../utils/workoutShareCard', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../utils/workoutShareCard')>();
  return {
    ...actual,
    canNativeShareCard: () => mockCanNativeShareCard(),
    shareOrDownloadWorkoutCard: (...args: unknown[]) => mockShareOrDownload(...args),
    renderWorkoutShareCardDataUrl: (...args: unknown[]) => mockRenderShareCardDataUrl(...args),
  };
});

import WorkoutSummary from './WorkoutSummary';

const makeSet = (setNumber: number, reps: number, weight: number): WorkoutSet => ({
  id: `set-${setNumber}`,
  setNumber,
  reps,
  weight,
  rpe: null,
  isWarmup: false,
  isCompleted: true,
  notes: '',
  completedAt: new Date().toISOString(),
});

const makeExercise = (id: string, name: string, targetMuscle: string): WorkoutExercise => ({
  id,
  exerciseId: id,
  exerciseName: name,
  name,
  targetMuscle,
  sets: [makeSet(1, 8, 60), makeSet(2, 8, 60)],
  notes: '',
  restSeconds: 90,
  isCompleted: true,
  order: 0,
});

const makeSession = (exercises: WorkoutExercise[]): Partial<WorkoutSession> => ({
  id: 'test-session',
  startTime: new Date().toISOString(),
  duration: 1800,
  exercises,
});

// Single-set exercise — the n = 1 shape that exposed the "1 סטים" defect.
const makeSingleSetExercise = (id: string, name: string): WorkoutExercise => ({
  ...makeExercise(id, name, 'Chest'),
  sets: [makeSet(1, 8, 60)],
});

const renderSummary = (session: Partial<WorkoutSession>) =>
  render(
    <LazyMotion features={domAnimation}>
      <WorkoutSummary isOpen session={session} onClose={() => {}} />
    </LazyMotion>
  );

describe('WorkoutSummary — muscles-worked recap', () => {
  it('renders the muscle map for a session with tagged muscles', async () => {
    renderSummary(
      makeSession([
        makeExercise('bench', 'Bench Press', 'Chest'),
        makeExercise('squat', 'Squat', 'Legs'),
      ])
    );

    // The recap section heading is present...
    expect(await screen.findByText('שרירים שעבדו')).toBeInTheDocument();
    // ...and the MuscleMap (an aria-labelled role="img") rendered with it.
    const map = screen.getByRole('img', { name: /שריר/ });
    expect(map).toBeInTheDocument();
  });

  it('hides the recap for an untagged (e.g. cardio) session', async () => {
    renderSummary(
      makeSession([
        // Empty targetMuscle + no muscleGroup ⇒ no muscles to show.
        makeExercise('run', 'Treadmill', ''),
      ])
    );

    // Give the async summary effects a tick to settle, then assert absence.
    expect(await screen.findByText('איך היה האימון?')).toBeInTheDocument();
    expect(screen.queryByText('שרירים שעבדו')).not.toBeInTheDocument();
    expect(screen.queryByTestId('summary-muscle-volume')).not.toBeInTheDocument();
  });

  it('renders the RP muscle-volume breakdown card with working sets only, excluding warmups and cardio', async () => {
    renderSummary(
      makeSession([
        {
          ...makeExercise('bench', 'Bench Press', 'Chest'),
          sets: [
            { ...makeSet(1, 10, 40), isWarmup: true },
            makeSet(2, 8, 80),
            makeSet(3, 8, 80),
            { ...makeSet(4, 8, 80), skipped: true },
          ],
        },
        {
          ...makeExercise('fly', 'Cable Fly', 'Chest'),
          sets: [makeSet(1, 12, 20), makeSet(2, 12, 20)],
        },
        {
          ...makeExercise('squat', 'Squat', 'Legs'),
          sets: [makeSet(1, 5, 100)],
        },
        {
          ...makeExercise('run', 'Treadmill', 'Cardio'),
          trackingType: 'cardio',
          sets: [makeSet(1, 1, 0)],
        },
      ])
    );

    const card = await screen.findByTestId('summary-muscle-volume');
    expect(card).toHaveTextContent('נפח אימון לפי שריר');
    expect(card).toHaveTextContent('סטי עבודה');

    // Chest: 2 (bench working) + 2 (fly working) = 4 working sets; warmup + skipped excluded
    const chestProgress = screen.getByRole('progressbar', { name: 'חזה: 4 סטים' });
    expect(chestProgress).toHaveAttribute('value', '4');

    // Legs: 1 working set uses Hebrew singular "סט אחד"
    const legsProgress = screen.getByRole('progressbar', { name: 'רגליים: סט אחד' });
    expect(legsProgress).toHaveAttribute('value', '1');

    // Cardio is excluded from muscle working-set breakdown
    expect(screen.queryByRole('progressbar', { name: /קרדיו/ })).not.toBeInTheDocument();

    // Tabular kinetic numerals render isolated as LTR
    const numerals = card.querySelectorAll('.kinetic-number[dir="ltr"]');
    expect(Array.from(numerals).map((el) => el.textContent)).toEqual(['4', '1']);
  });
});

// ============================================================================
// Hebrew count agreement at n = 1.
// Hebrew keeps the noun SINGULAR for a cardinal of 1 — "דקה אחת", "סט אחד" —
// never "1 דקות" / "1 סטים". This app has shipped that defect more than once,
// so the summary's own count-plus-noun strings are pinned here.
//
// These assert the WORD only. The duration VALUE is whatever the session
// reports: 69s → one minute is arithmetically right, and nothing here recomputes
// or corrects it.
// ============================================================================
describe('WorkoutSummary — Hebrew count agreement', () => {
  it('reads "דקה אחת" for a one-minute session, never "1 דקות"', async () => {
    renderSummary({
      ...makeSession([makeSingleSetExercise('bench', 'Bench Press')]),
      // ~69 seconds — rounds to one minute.
      duration: 69,
    });

    expect(await screen.findByText(/דקה אחת/)).toBeInTheDocument();
    expect(screen.queryByText(/1 דקות/)).not.toBeInTheDocument();
  });

  it('reads "סט אחד" for a single completed set, never "1 סטים"', async () => {
    renderSummary({
      ...makeSession([makeSingleSetExercise('bench', 'Bench Press')]),
      duration: 69,
    });

    expect(await screen.findByText('סט אחד')).toBeInTheDocument();
    expect(screen.queryByText(/1 סטים/)).not.toBeInTheDocument();
  });

  it('reads "תרגיל אחד" for a single exercise, never "1 תרגילים"', async () => {
    renderSummary({
      ...makeSession([makeSingleSetExercise('bench', 'Bench Press')]),
      duration: 69,
    });

    expect(await screen.findByText(/תרגיל אחד/)).toBeInTheDocument();
    expect(screen.queryByText(/1 תרגילים/)).not.toBeInTheDocument();
  });

  it('keeps the plural for multi-minute, multi-set sessions', async () => {
    renderSummary(
      makeSession([
        makeExercise('bench', 'Bench Press', 'Chest'),
        makeExercise('squat', 'Squat', 'Legs'),
      ])
    );

    // 1800s ⇒ "30 דקות"; 2 exercises × 2 sets ⇒ "4 סטים", "2 תרגילים".
    const subtitle = await screen.findByText(/30 דקות/);
    expect(subtitle).toHaveTextContent('2 תרגילים');
    expect(subtitle).toHaveTextContent('4 סטים');
  });
});

// ============================================================================
// Header and tiles show the same totals.
// T-162 saw header "2 סטים · 40 ק״ג" over tiles "20 ק״ג" / "סטים 1". Both read
// the same computeStats() result; the screenshot caught the tiles' count-up
// mid-roll (the aria snapshot of the same screen read 40 / 2). With motion
// reduced the count-up snaps, so these pin the settled numbers: completed
// working sets only — a warm-up set counts neither as a set nor as volume.
// ============================================================================
describe('WorkoutSummary — header and tiles agree', () => {
  const sessionWithWarmup = () =>
    makeSession([
      {
        ...makeExercise('bench', 'Bench Press', 'Chest'),
        sets: [{ ...makeSet(1, 10, 20), isWarmup: true }, makeSet(2, 8, 60), makeSet(3, 8, 60)],
      },
      makeSingleSetExercise('fly', 'Cable Fly'),
    ]);

  it('counts completed working sets and their volume in the header', async () => {
    renderSummary(sessionWithWarmup());

    const header = await screen.findByText(
      (_, el) => el?.tagName === 'P' && /תרגילים/.test(el.textContent ?? '')
    );
    // 2 + 1 working sets; the 10 × 20 warm-up is not counted.
    expect(header.textContent).toContain('3 סטים');
    // 60×8 + 60×8 + 60×8 = 1,440 kg; the warm-up would have made it 1,640.
    expect(header.textContent).toMatch(/1,?440\s+ק״ג/);
  });

  it('shows the rep total instead of a dash for a bodyweight session', async () => {
    renderSummary(
      makeSession([
        { ...makeExercise('squat', 'Squat', 'Legs'), sets: [makeSet(1, 8, 0), makeSet(2, 8, 0)] },
      ])
    );

    const header = await screen.findByText(
      (_, el) => el?.tagName === 'P' && /סטים/.test(el.textContent ?? '')
    );
    expect(header.textContent).toContain('16 חזרות');
    expect(header.textContent).not.toContain('—');
  });

  it('shows the same set count and volume on the tiles', async () => {
    renderSummary(sessionWithWarmup());

    const setsLabel = await screen.findByText('סטים', { selector: 'div' });
    expect(setsLabel.previousElementSibling?.textContent).toBe('3');
    // The volume number (hero or tile, depending on whether PRs were earned).
    expect(screen.getAllByText(/^1,?440$/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/^1,?640$/)).toBeNull();
  });
});

describe('WorkoutSummary — share / download card action on desktop & mobile', () => {
  afterEach(() => {
    mockShareOrDownload.mockReset();
    mockCanNativeShareCard.mockReset().mockReturnValue(false);
    mockRenderShareCardDataUrl.mockReset();
    vi.unstubAllGlobals();
  });

  it('always shows "שתפו כרטיס" even when navigator.share is unavailable and confirms PNG save', async () => {
    mockShareOrDownload.mockResolvedValueOnce('downloaded');
    renderSummary(makeSession([makeExercise('bench', 'Bench Press', 'Chest')]));

    const shareBtn = await screen.findByRole('button', { name: /כרטיס אימון/ });
    expect(shareBtn).toBeInTheDocument();
    expect(shareBtn).toHaveTextContent('שתפו כרטיס');

    fireEvent.click(shareBtn);

    expect(await screen.findByText('כרטיס האימון נשמר כתמונה')).toBeInTheDocument();
    expect(mockShareOrDownload).toHaveBeenCalledTimes(1);
    const passedStats = mockShareOrDownload.mock.calls[0]?.[0] as {
      totalVolume: number;
      exerciseCount: number;
      muscles: string[];
      topLift: { exerciseName: string; weight: number; reps: number };
    };
    expect(passedStats.totalVolume).toBe(960);
    expect(passedStats.exerciseCount).toBe(1);
    expect(passedStats.muscles).toContain('Chest');
    expect(passedStats.topLift).toEqual({ exerciseName: 'Bench Press', weight: 60, reps: 8 });
  });

  it('lazily renders live 4:5 Obsidian share-card preview when expanded and falls back cleanly if unavailable', async () => {
    mockRenderShareCardDataUrl.mockResolvedValueOnce('data:image/png;base64,iVBORw0KGgo=');
    renderSummary(makeSession([makeExercise('bench', 'Bench Press', 'Chest')]));

    // Lazy: never renders canvas while collapsed
    expect(mockRenderShareCardDataUrl).not.toHaveBeenCalled();

    const toggle = await screen.findByTestId('share-card-preview-toggle');
    fireEvent.click(toggle);

    const previewImg = await screen.findByTestId('share-card-preview-image');
    expect(previewImg).toHaveAttribute('src', 'data:image/png;base64,iVBORw0KGgo=');
    expect(mockRenderShareCardDataUrl).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('summary-kpi-tray')).toBeInTheDocument();

    // Collapse & re-open with null result -> shows friendly fallback
    fireEvent.click(toggle);
    mockRenderShareCardDataUrl.mockResolvedValueOnce(null);
    fireEvent.click(toggle);
    expect(await screen.findByTestId('share-card-preview-error')).toBeInTheDocument();
  });
});
