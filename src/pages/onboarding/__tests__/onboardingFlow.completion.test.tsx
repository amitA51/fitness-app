/**
 * T-098 — a brand-new user must be able to FINISH onboarding, and must be able
 * to SKIP it. Both paths were once dead and 1606 tests missed it, because every
 * one of them called the wizard's functions directly. None of them clicked the
 * real button through the real component tree, which is the only way the
 * defect is reachable: React only hands a MouseEvent to `goNext` when a real
 * DOM click is dispatched at a real `onClick={goNext}`.
 *
 * So these tests drive actual clicks, and they wire `onComplete`/`onSkip` to the
 * REAL `appOnboarding` writers in the same order AppRouter does — the save
 * first, the "onboarding is done" signal second. That order is what makes the
 * assertions load-bearing: when a save throws, the done-signal must not fire,
 * exactly as `setOnboardingDone(true)` did not fire in production.
 *
 * T-141 adds the three who-are-you branches and the first-workout end screen.
 */

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { saveOnboardingData, savePartialOnboardingData } from '../../../appOnboarding';
import { getWorkoutTemplate } from '../../../services/dataService';
import { clearDatabase } from '../../../services/indexedDBCore';
import { logger } from '../../../utils/logger';
import OnboardingFlow from '../../OnboardingFlow';
import { DEFAULT_ONBOARDING, type OnboardingData } from '../types';
import { useOnboardingWizard } from '../useOnboardingWizard';

const ONBOARDING_FIELDS = Object.keys(DEFAULT_ONBOARDING).sort();

/**
 * Mirrors AppRouter's `handleOnboardingComplete` / `handleOnboardingSkip`:
 * persist, THEN record that the app would have flipped `onboardingDone`. A
 * throw in the persist step must leave `doneSignals` empty.
 */
function renderFlow() {
  const doneSignals: { path: 'complete' | 'skip'; data: OnboardingData }[] = [];

  const handleComplete = (data: OnboardingData) => {
    saveOnboardingData(data);
    doneSignals.push({ path: 'complete', data });
  };

  const handleSkip = (data: OnboardingData) => {
    savePartialOnboardingData(data);
    // AppRouter writes this flag itself on the skip path.
    localStorage.setItem('onboarding_completed', 'true');
    doneSignals.push({ path: 'skip', data });
  };

  render(<OnboardingFlow onComplete={handleComplete} onSkip={handleSkip} />);
  return { doneSignals, user: userEvent.setup() };
}

const next = () => screen.getByRole('button', { name: /^הבא/ });

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
  await clearDatabase();
});

describe('onboarding — a new user can get into the app', () => {
  it('answers every question, ends on the first workout, and writes onboarding_completed', async () => {
    const { doneSignals, user } = renderFlow();

    // 1 — who are you.
    await user.click(await screen.findByRole('button', { name: /מתאמן\/ת לבד/ }));
    await user.click(next());

    // 2 — goals. A card tap answers and advances in one action.
    await user.click(await screen.findByRole('button', { name: /בניית שריר/ }));

    // 3 — what you train (multi-select).
    await user.click(await screen.findByRole('button', { name: 'כוח / חדר כושר' }));
    await user.click(screen.getByRole('button', { name: 'ריצה' }));
    await user.click(next());

    // 4 — experience + days + length.
    await user.click(await screen.findByRole('button', { name: 'בינוני' }));
    await user.click(screen.getByRole('button', { name: '4' }));
    await user.click(screen.getByRole('button', { name: '45' }));
    await user.click(next());

    // 5 — where you train.
    await user.click(await screen.findByRole('button', { name: /^חדר כושר/ }));
    await user.click(next());

    // 6 — about you. The name is the flow's only gate.
    const nameField = await screen.findByLabelText('שם');
    await user.type(nameField, 'דני');
    await user.click(next());

    // End — one workout card, not a recap.
    expect(await screen.findByText('האימון הראשון שלכם')).toBeInTheDocument();
    expect(screen.getByText('חזה + כתפיים')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'אחר כך' }));

    await waitFor(() => {
      expect(localStorage.getItem('onboarding_completed')).toBe('true');
    });
    expect(doneSignals).toHaveLength(1);
    expect(doneSignals[0]?.path).toBe('complete');
    expect(window.location.pathname).toBe('/');

    const saved = JSON.parse(localStorage.getItem('onboarding_data') ?? '{}') as OnboardingData;
    expect(saved).toMatchObject({
      persona: 'solo',
      name: 'דני',
      primaryGoal: 'muscle',
      trainingInterests: ['strength', 'running'],
      experienceLevel: 'intermediate',
      daysPerWeek: 4,
      sessionMinutes: 45,
      equipment: 'gym',
    });

    // LOAD-BEARING, and the one that pins T-098 in every environment: only
    // wizard fields may reach the payload. On the broken build this saw the 36
    // own properties of a MouseEvent merged into the user's data.
    expect(Object.keys(saved).sort()).toEqual(ONBOARDING_FIELDS);
    expect(() => JSON.stringify(doneSignals[0]?.data)).not.toThrow();
  }, 15_000);

  it('"התחילו עכשיו" lands on /workout/<stored id> of the matched template', async () => {
    const { doneSignals, user } = renderFlow();

    // Skip every optional question with "הבא" — the goal screen too.
    for (let i = 0; i < 5; i++) await user.click(next());
    await user.type(await screen.findByLabelText('שם'), 'נועה');
    await user.click(next());

    await user.click(await screen.findByRole('button', { name: /התחילו עכשיו/ }));

    await waitFor(() => expect(doneSignals).toHaveLength(1));
    const path = window.location.pathname;
    expect(path.startsWith('/workout/')).toBe(true);
    // Not the built-in id: that has no stored row, and would open an empty workout.
    expect(path).not.toBe('/workout/builtin-full-body');
    const stored = await getWorkoutTemplate(decodeURIComponent(path.slice('/workout/'.length)));
    expect(stored?.name).toBe('אימון כללי');
  }, 15_000);

  it('a coach-to-be answers only the name, records coach_intent and lands on home', async () => {
    const { doneSignals, user } = renderFlow();

    await user.click(await screen.findByRole('button', { name: /אני מאמן\/ת/ }));
    await user.click(next());

    await user.type(await screen.findByLabelText('שם'), 'רון');
    // The coach flow is two screens; its last button finishes.
    await user.click(screen.getByRole('button', { name: /^סיום/ }));

    await waitFor(() => expect(doneSignals).toHaveLength(1));
    expect(localStorage.getItem('coach_intent')).toBe('true');
    expect(window.location.pathname).toBe('/');
    const profile = JSON.parse(localStorage.getItem('user_profile') ?? '{}') as Record<
      string,
      unknown
    >;
    expect(profile.name).toBe('רון');
    expect(profile).not.toHaveProperty('role');
  });

  it('an invite code finishes on /join?code=', async () => {
    const { doneSignals, user } = renderFlow();

    await user.click(await screen.findByRole('button', { name: /יש לי מאמן/ }));
    await user.type(await screen.findByLabelText('קוד ההזמנה'), 'AB12CD');
    await user.click(next());

    // goals, interests, schedule, equipment — skipped.
    for (let i = 0; i < 4; i++) await user.click(next());
    await user.type(await screen.findByLabelText('שם'), 'מאיה');
    await user.click(screen.getByRole('button', { name: /^סיום/ }));

    await waitFor(() => expect(doneSignals).toHaveLength(1));
    expect(`${window.location.pathname}${window.location.search}`).toBe('/join?code=AB12CD');
    expect(screen.queryByText('האימון הראשון שלכם')).not.toBeInTheDocument();
  }, 15_000);

  it('skips from the confirm dialog, keeps what was typed, and still routes the invite', async () => {
    const { doneSignals, user } = renderFlow();

    await user.click(await screen.findByRole('button', { name: /יש לי מאמן/ }));
    await user.type(await screen.findByLabelText('קוד ההזמנה'), 'ZZ99');

    await user.click(screen.getByRole('button', { name: 'דלגו' }));

    // "דלגו" is both the trigger and the dialog's confirm label — scope to the
    // dialog so the click lands on the confirm, not back on the trigger.
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'דלגו' }));

    await waitFor(() => {
      expect(localStorage.getItem('onboarding_completed')).toBe('true');
    });
    expect(doneSignals).toHaveLength(1);
    expect(doneSignals[0]?.path).toBe('skip');
    expect(`${window.location.pathname}${window.location.search}`).toBe('/join?code=ZZ99');

    // LOAD-BEARING: the raw draft this path saves must carry wizard fields and
    // nothing else (T-098: 36 MouseEvent properties used to be persisted here).
    const draft = JSON.parse(localStorage.getItem('onboarding_data') ?? '{}') as OnboardingData;
    expect(Object.keys(draft).sort()).toEqual(ONBOARDING_FIELDS);
    expect(draft.inviteCode).toBe('ZZ99');
  }, 15_000);

  it('skip keeps a typed name in the profile', async () => {
    const { user } = renderFlow();

    for (let i = 0; i < 5; i++) await user.click(next());
    await user.type(await screen.findByLabelText('שם'), 'דני');
    await user.click(screen.getByRole('button', { name: 'דלגו' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'דלגו' }));

    await waitFor(() => {
      const profile = JSON.parse(localStorage.getItem('user_profile') ?? '{}') as {
        name?: string;
      };
      expect(profile.name).toBe('דני');
    });
  }, 15_000);

  it('resumes a draft from an older, shorter step list without crashing', async () => {
    sessionStorage.setItem('onboarding_step', '42');
    sessionStorage.setItem('onboarding_draft', JSON.stringify({ name: 'ותיק' }));
    renderFlow();
    // Clamped to the last step (the end screen) instead of indexing past the list.
    expect(await screen.findByText('האימון הראשון שלכם')).toBeInTheDocument();
  });
});

/**
 * Deliberately re-commits the ORIGINAL mistake against the hardened hook. The
 * call-site fix removes the instance; this covers the defect. Delete the guard
 * in `useOnboardingWizard` and this test fails.
 *
 * Note the shape: a DIRECT `onClick={goNext}` does not compile, because
 * `goNext`'s parameter is not a MouseEvent. The defect can only exist by
 * laundering `goNext` through a prop typed `() => void` — which erases the
 * parameter and makes both hops legal — and that is precisely what the old
 * WelcomeStep did. So this reproduces the real smuggling route.
 */
function BadlyWiredStep({ onNext }: { onNext: () => void }) {
  return (
    <button type="button" onClick={onNext}>
      המשך
    </button>
  );
}

function BadlyWiredWizard({ onComplete }: { onComplete: (data: OnboardingData) => void }) {
  const { goNext, stepId, activeSteps } = useOnboardingWizard(onComplete);
  return (
    <div>
      <span data-testid="step">{stepId}</span>
      <span data-testid="count">{activeSteps.length}</span>
      <BadlyWiredStep onNext={goNext} />
    </div>
  );
}

describe('useOnboardingWizard — goNext refuses a non-data argument', () => {
  it('drops the MouseEvent instead of merging it, and still advances', async () => {
    const user = userEvent.setup();
    const errorSpy = vi.spyOn(logger.ui, 'error').mockImplementation(() => {});
    const payloads: OnboardingData[] = [];

    render(<BadlyWiredWizard onComplete={(data) => payloads.push(data)} />);
    const badButton = screen.getByRole('button');
    const steps = Number(screen.getByTestId('count').textContent);

    // Walk every step to the finish with the badly wired button.
    for (let i = 0; i < steps; i++) await user.click(badButton);

    // Navigation still works: refusing the argument must not trap the user,
    // which is the whole failure being fixed.
    expect(payloads).toHaveLength(1);

    // The event never reached the data, so the payload is still serialisable.
    expect(() => JSON.stringify(payloads[0])).not.toThrow();
    expect(Object.keys(payloads[0] ?? {}).sort()).toEqual(ONBOARDING_FIELDS);

    // Refused loudly, not swallowed.
    expect(errorSpy).toHaveBeenCalled();
    expect(errorSpy.mock.calls[0]?.[0]).toMatch(/non-data argument/);
  });
});
