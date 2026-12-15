/**
 * T-163 — a trainee who joined a coach through an invite before onboarding.
 *
 * The invite already answered who-are-you, so the flow must not ask it again;
 * it says who they are linked to on every screen, and it ends on "המאמן שלי".
 * How many questions remain depends on whether the coach already planned
 * training (types.ts JOINED_STEPS / JOINED_PLANNED_STEPS).
 */

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { saveOnboardingData, savePartialOnboardingData } from '../../../appOnboarding';
import { hasSeenWelcome } from '../../../services/guidanceService';
import { clearDatabase } from '../../../services/indexedDBCore';
import OnboardingFlow from '../../OnboardingFlow';
import { joinedLinePrefix } from '../components/joinedCoachUtils';
import type { JoinedCoach, OnboardingData } from '../types';

function renderJoined(joinedCoach: JoinedCoach) {
  const done: { path: 'complete' | 'skip'; data: OnboardingData }[] = [];
  render(
    <OnboardingFlow
      joinedCoach={joinedCoach}
      onComplete={(data) => {
        saveOnboardingData(data);
        done.push({ path: 'complete', data });
      }}
      onSkip={(data) => {
        savePartialOnboardingData(data, joinedCoach);
        localStorage.setItem('onboarding_completed', 'true');
        done.push({ path: 'skip', data });
      }}
    />
  );
  return { done, user: userEvent.setup() };
}

const next = () => screen.getByRole('button', { name: /^הבא/ });
const PERSONA_QUESTION = 'איך תשתמשו באפליקציה?';

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState(null, '', '/');
  await clearDatabase();
});

describe('onboarding after an accepted invite', () => {
  it('skips who-are-you, names the coach on every screen, and ends on /my-coach', async () => {
    const { done, user } = renderJoined({ name: 'יעל ברק', hasPlan: false });

    // First screen is the goal, not the persona question.
    expect(await screen.findByText('מה המטרה שלכם?')).toBeInTheDocument();
    expect(screen.queryByText(PERSONA_QUESTION)).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('מחוברים ליעל ברק');

    // goals, interests, schedule, equipment: skipped with "הבא".
    for (let i = 0; i < 4; i++) await user.click(next());
    await user.type(await screen.findByLabelText('שם'), 'שי');
    await user.click(next());

    // The coach has planned nothing yet, so a first workout is still offered,
    // and the line is still there on the end screen.
    expect(await screen.findByText('האימון הראשון שלכם')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('מחוברים ליעל ברק');
    await user.click(screen.getByRole('button', { name: 'אחר כך' }));

    await waitFor(() => expect(done).toHaveLength(1));
    expect(window.location.pathname).toBe('/my-coach');
    // Recorded as a trainee with a coach, with no code left to re-send to /join.
    expect(done[0]?.data.persona).toBe('invited');
    expect(done[0]?.data.inviteCode).toBe('');
    expect(screen.queryByText(PERSONA_QUESTION)).not.toBeInTheDocument();
  });

  it('asks only the name when the coach already planned the training', async () => {
    const { done, user } = renderJoined({ name: 'יעל ברק', hasPlan: true });

    await user.type(await screen.findByLabelText('שם'), 'שי');
    expect(screen.queryByText('מה המטרה שלכם?')).not.toBeInTheDocument();
    // A one-screen flow: its only button finishes.
    await user.click(screen.getByRole('button', { name: /^סיום/ }));

    await waitFor(() => expect(done).toHaveLength(1));
    expect(window.location.pathname).toBe('/my-coach');
    expect(screen.queryByText('האימון הראשון שלכם')).not.toBeInTheDocument();
  });

  it('says "מחוברים למאמן" when the name could not be read', async () => {
    renderJoined({ name: null, hasPlan: false });
    expect(await screen.findByRole('status')).toHaveTextContent('מחוברים למאמן');
  });

  it('a skip still lands on /my-coach, without the welcome guide on top', async () => {
    const { done, user } = renderJoined({ name: 'יעל ברק', hasPlan: false });

    await user.click(await screen.findByRole('button', { name: 'דלגו' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'דלגו' }));

    await waitFor(() => expect(done).toHaveLength(1));
    expect(done[0]?.path).toBe('skip');
    expect(window.location.pathname).toBe('/my-coach');
    expect(hasSeenWelcome()).toBe(true);
  });

  it('ignores an invite code left in an older draft (the invite is already used)', async () => {
    sessionStorage.setItem(
      'onboarding_draft',
      JSON.stringify({ persona: 'invited', inviteCode: 'AB12CD' })
    );
    const { done, user } = renderJoined({ name: 'יעל ברק', hasPlan: true });

    await user.type(await screen.findByLabelText('שם'), 'שי');
    await user.click(screen.getByRole('button', { name: /^סיום/ }));

    await waitFor(() => expect(done).toHaveLength(1));
    expect(`${window.location.pathname}${window.location.search}`).toBe('/my-coach');
  });
});

describe('joinedLinePrefix', () => {
  it('attaches ל to a Hebrew name, adds a maqaf before a Latin one, and falls back', () => {
    expect(joinedLinePrefix('יעל')).toBe('מחוברים ל');
    expect(joinedLinePrefix('Dana')).toBe('מחוברים ל־');
    expect(joinedLinePrefix(null)).toBe('מחוברים למאמן');
  });
});
