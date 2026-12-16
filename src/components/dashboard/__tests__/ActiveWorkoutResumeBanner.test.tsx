import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as routePrefetch from '../../../utils/routePrefetch';
import { ActiveWorkoutResumeBanner } from '../ActiveWorkoutResumeBanner';
import {
  ACTIVE_WORKOUT_DRAFT_KEY,
  WORKOUT_LIFECYCLE_EVENT,
  parseActiveWorkoutDraft,
  readActiveWorkoutDraft,
} from '../activeWorkoutDraftReader';

function RouteEcho() {
  const { pathname } = useLocation();
  return <div data-testid="route-echo">{pathname}</div>;
}

function renderBanner() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<ActiveWorkoutResumeBanner />} />
        <Route path="/workout" element={<RouteEcho />} />
      </Routes>
    </MemoryRouter>
  );
}

const seedDraft = (payload: Record<string, unknown>) => {
  localStorage.setItem(ACTIVE_WORKOUT_DRAFT_KEY, JSON.stringify(payload));
};

describe('activeWorkoutDraftReader', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('returns null when storage is empty, corrupt, finalized, completed, or has no exercises', () => {
    expect(readActiveWorkoutDraft()).toBeNull();
    expect(parseActiveWorkoutDraft('{not-valid-json')).toBeNull();
    expect(parseActiveWorkoutDraft('[]')).toBeNull();
    expect(
      parseActiveWorkoutDraft(
        JSON.stringify({ finalized: true, exercises: [{ id: 'e1', sets: [] }] })
      )
    ).toBeNull();
    expect(
      parseActiveWorkoutDraft(
        JSON.stringify({ _completed: true, exercises: [{ id: 'e1', sets: [] }] })
      )
    ).toBeNull();
    expect(parseActiveWorkoutDraft(JSON.stringify({ finalized: false, exercises: [] }))).toBeNull();
  });

  it('extracts name, set counts, elapsed minutes, and templateId from startTime or startTimestamp', () => {
    const now = Date.UTC(2026, 10, 15, 12, 0, 0);
    const isoStart = new Date(now - 27 * 60_000).toISOString();

    const parsed = parseActiveWorkoutDraft(
      JSON.stringify({
        name: 'Push A',
        templateId: 'tpl-push',
        finalized: false,
        startTime: isoStart,
        exercises: [
          {
            id: 'e1',
            sets: [
              { id: 's1', isCompleted: true },
              { id: 's2', completedAt: '2026-11-15T11:45:00.000Z' },
              { id: 's3', isCompleted: false, completedAt: null },
            ],
          },
          {
            id: 'e2',
            sets: [{ id: 's4', isCompleted: false }],
          },
        ],
      }),
      now
    );

    expect(parsed).toEqual({
      workoutName: 'Push A',
      exerciseCount: 2,
      completedSets: 2,
      totalSets: 4,
      startedAt: Date.parse(isoStart),
      elapsedMinutes: 27,
      templateId: 'tpl-push',
    });
  });

  it('falls back to אימון פעיל and subtracts paused duration for real WorkoutState payloads', () => {
    const now = Date.UTC(2026, 10, 15, 12, 0, 0);
    const parsed = parseActiveWorkoutDraft(
      JSON.stringify({
        finalized: false,
        startTimestamp: now - 40 * 60_000,
        totalPausedTime: 10 * 60_000,
        isPaused: false,
        exercises: [{ id: 'e1', sets: [{ completedAt: now - 5 * 60_000 }] }],
      }),
      now
    );

    expect(parsed?.workoutName).toBe('אימון פעיל');
    expect(parsed?.elapsedMinutes).toBe(30);
    expect(parsed?.completedSets).toBe(1);
    expect(parsed?.totalSets).toBe(1);
    expect(parsed?.templateId).toBeNull();
  });

  it('omits elapsedMinutes when the stored clock is stale (> 24h)', () => {
    const now = Date.UTC(2026, 10, 15, 12, 0, 0);
    const parsed = parseActiveWorkoutDraft(
      JSON.stringify({
        name: 'Legs',
        finalized: false,
        startTimestamp: now - 26 * 60 * 60 * 1000,
        exercises: [{ id: 'e1', sets: [{ isCompleted: true }] }],
      }),
      now
    );

    expect(parsed).not.toBeNull();
    expect(parsed?.elapsedMinutes).toBeNull();
  });
});

describe('ActiveWorkoutResumeBanner', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders nothing (0 extra DOM) when no active workout draft exists', () => {
    const { container } = renderBanner();
    expect(container.firstChild).toBeNull();
    expect(screen.queryByTestId('active-workout-resume-banner')).toBeNull();
  });

  it('renders live status, <bdi> name, LTR kinetic stats, and navigates to /workout on tap', () => {
    seedDraft({
      name: 'Upper Body A',
      finalized: false,
      startTime: new Date(Date.now() - 18 * 60_000).toISOString(),
      exercises: [
        {
          id: 'ex-1',
          sets: [
            { id: 's1', isCompleted: true },
            { id: 's2', isCompleted: true },
            { id: 's3', isCompleted: false },
          ],
        },
      ],
    });

    renderBanner();

    const banner = screen.getByTestId('active-workout-resume-banner');
    expect(banner).toBeInTheDocument();
    expect(screen.getByText('אימון פעיל כרגע')).toBeInTheDocument();

    const nameEl = screen.getByText('Upper Body A');
    expect(nameEl.tagName.toLowerCase()).toBe('bdi');

    const setRatio = screen.getByText('2/3');
    expect(setRatio).toHaveAttribute('dir', 'ltr');
    expect(setRatio.className).toContain('kinetic-number');

    const mins = screen.getByText('18');
    expect(mins).toHaveAttribute('dir', 'ltr');
    expect(mins.className).toContain('kinetic-number');

    const resumeBtn = screen.getByRole('button', { name: /חזרה לאימון/ });
    const playSvg = resumeBtn.querySelector('svg');
    expect(playSvg).not.toBeNull();
    expect(playSvg?.getAttribute('class') ?? '').not.toContain('rtl:-scale-x-100');

    fireEvent.click(resumeBtn);
    expect(screen.getByTestId('route-echo')).toHaveTextContent('/workout');
  });

  it('prefetches /workout on hover, touchStart, and focus', () => {
    const prefetchSpy = vi.spyOn(routePrefetch, 'prefetchRoute').mockImplementation(() => {});
    seedDraft({
      name: 'Pull B',
      finalized: false,
      exercises: [{ id: 'ex-1', sets: [{ id: 's1', isCompleted: false }] }],
    });

    renderBanner();
    const resumeBtn = screen.getByRole('button', { name: /חזרה לאימון/ });

    fireEvent.mouseEnter(resumeBtn);
    fireEvent.touchStart(resumeBtn);
    fireEvent.focus(resumeBtn);

    expect(prefetchSpy).toHaveBeenCalledTimes(3);
    expect(prefetchSpy).toHaveBeenCalledWith('/workout');
  });

  it('reacts live to sparkos:workout-lifecycle and storage events', () => {
    renderBanner();
    expect(screen.queryByTestId('active-workout-resume-banner')).toBeNull();

    act(() => {
      seedDraft({
        name: 'Full Body',
        finalized: false,
        exercises: [{ id: 'ex-1', sets: [{ id: 's1', isCompleted: true }] }],
      });
      window.dispatchEvent(
        new CustomEvent(WORKOUT_LIFECYCLE_EVENT, { detail: { phase: 'start', active: true } })
      );
    });

    expect(screen.getByTestId('active-workout-resume-banner')).toBeInTheDocument();
    expect(screen.getByText('Full Body')).toBeInTheDocument();

    act(() => {
      localStorage.removeItem(ACTIVE_WORKOUT_DRAFT_KEY);
      window.dispatchEvent(
        new StorageEvent('storage', { key: ACTIVE_WORKOUT_DRAFT_KEY, newValue: null })
      );
    });

    expect(screen.queryByTestId('active-workout-resume-banner')).toBeNull();
  });
});
