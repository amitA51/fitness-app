import { beforeEach, describe, expect, it } from 'vitest';
import {
  COACH_INTENT_KEY,
  postOnboardingDestination,
  saveOnboardingData,
  savePartialOnboardingData,
} from '../../../appOnboarding';
import { hasSeenWelcome } from '../../../services/guidanceService';
import { readAthleteProfile } from '../../../services/intelligence/profile';
import { getTrainingInterests, leadsWithCardio } from '../../../services/trainingProfile';
import type { OnboardingData } from '../types';
import {
  COACH_STEPS,
  DEFAULT_ONBOARDING,
  INVITED_STEPS,
  JOINED_PLANNED_STEPS,
  JOINED_STEPS,
  STEPS,
  stepsFor,
} from '../types';

// The onboarding logic: which steps each who-are-you answer walks, where a
// finished wizard lands, and — the rule from types.ts — that every answer is
// READ by something. Each "effect" test below names the consumer.

const base = (overrides: Partial<OnboardingData>): OnboardingData => ({
  ...DEFAULT_ONBOARDING,
  ...overrides,
});

beforeEach(() => {
  localStorage.clear();
});

describe('postOnboardingDestination', () => {
  it('lands on home for a solo trainee, a coach-to-be, or an unanswered persona', () => {
    expect(postOnboardingDestination(base({}))).toBe('/');
    expect(postOnboardingDestination(base({ persona: 'solo' }))).toBe('/');
    expect(postOnboardingDestination(base({ persona: 'coach' }))).toBe('/');
  });

  it('sends an invite code to /join?code= (the param JoinPage reads)', () => {
    expect(postOnboardingDestination(base({ persona: 'invited', inviteCode: ' AB12CD ' }))).toBe(
      '/join?code=AB12CD'
    );
  });

  it('continues as a trainee when "יש לי מאמן" has no code yet', () => {
    expect(postOnboardingDestination(base({ persona: 'invited', inviteCode: '  ' }))).toBe('/');
  });

  it('ignores a code left behind after switching back to solo', () => {
    expect(postOnboardingDestination(base({ persona: 'solo', inviteCode: 'AB12CD' }))).toBe('/');
  });
});

describe('the step lists', () => {
  it('trainee: six questions, then the first workout', () => {
    expect(STEPS.map((s) => s.id)).toEqual([
      'who',
      'goals',
      'interests',
      'schedule',
      'equipment',
      'about',
      'first-workout',
    ]);
    expect(stepsFor(base({}))).toBe(STEPS);
    expect(stepsFor(base({ persona: 'invited', inviteCode: '' }))).toBe(STEPS);
  });

  it('coach-to-be: who-are-you and the name only', () => {
    expect(COACH_STEPS.map((s) => s.id)).toEqual(['who', 'about']);
    expect(stepsFor(base({ persona: 'coach' }))).toBe(COACH_STEPS);
  });

  it('invite code: the questions, no first-workout screen (the coach sets the program)', () => {
    expect(stepsFor(base({ persona: 'invited', inviteCode: 'X1' }))).toBe(INVITED_STEPS);
    expect(INVITED_STEPS.map((s) => s.id)).not.toContain('first-workout');
  });

  it('has no welcome screen that collects nothing, no recap and no role step', () => {
    const ids: string[] = STEPS.map((s) => s.id);
    expect(ids).not.toContain('welcome');
    expect(ids).not.toContain('complete');
    expect(ids).not.toContain('role');
  });

  it('joined a coach who planned nothing: no who-are-you, the rest ends on a first workout', () => {
    const joined = { name: 'יעל', hasPlan: false };
    expect(stepsFor(base({}), joined)).toBe(JOINED_STEPS);
    expect(JOINED_STEPS.map((s) => s.id)).toEqual([
      'goals',
      'interests',
      'schedule',
      'equipment',
      'about',
      'first-workout',
    ]);
    // The joined answer wins over whatever the draft says.
    expect(stepsFor(base({ persona: 'coach' }), joined)).toBe(JOINED_STEPS);
  });

  it('joined a coach who already planned training: the name only', () => {
    expect(stepsFor(base({}), { name: null, hasPlan: true })).toBe(JOINED_PLANNED_STEPS);
    expect(JOINED_PLANNED_STEPS.map((s) => s.id)).toEqual(['about']);
  });
});

describe('postOnboardingDestination for a joined trainee', () => {
  it('lands on /my-coach, never on /join with an already used code', () => {
    const joined = { name: 'יעל', hasPlan: false };
    expect(postOnboardingDestination(base({}), joined)).toBe('/my-coach');
    expect(
      postOnboardingDestination(base({ persona: 'invited', inviteCode: 'AB12CD' }), joined)
    ).toBe('/my-coach');
  });

  it('a joined skip suppresses the welcome guide (it lands on /my-coach, not home)', () => {
    savePartialOnboardingData(base({}), { name: 'יעל', hasPlan: false });
    expect(hasSeenWelcome()).toBe(true);
  });
});

describe('each answer changes something', () => {
  it('coach persona writes coach_intent=true and never a role', () => {
    saveOnboardingData(base({ persona: 'coach', name: 'רון' }));
    expect(localStorage.getItem(COACH_INTENT_KEY)).toBe('true');
    const profile = JSON.parse(localStorage.getItem('user_profile') ?? '{}') as Record<
      string,
      unknown
    >;
    expect(profile).not.toHaveProperty('role');
    expect(COACH_INTENT_KEY).toBe('coach_intent');
  });

  it('coach_intent is written on the skip path too', () => {
    savePartialOnboardingData(base({ persona: 'coach' }));
    expect(localStorage.getItem('coach_intent')).toBe('true');
  });

  it('a trainee answer on a re-run clears an earlier coach_intent; unanswered leaves it', () => {
    localStorage.setItem('coach_intent', 'true');
    saveOnboardingData(base({ persona: '' }));
    expect(localStorage.getItem('coach_intent')).toBe('true');
    saveOnboardingData(base({ persona: 'solo' }));
    expect(localStorage.getItem('coach_intent')).toBeNull();
  });

  it('what-you-train reaches the home row order', () => {
    saveOnboardingData(base({ trainingInterests: ['running'] }));
    expect(leadsWithCardio(getTrainingInterests())).toBe(true);
    saveOnboardingData(base({ trainingInterests: ['strength', 'running'] }));
    expect(leadsWithCardio(getTrainingInterests())).toBe(false);
  });

  it('where-you-train reaches normalizeProfile as EquipmentAccess', () => {
    saveOnboardingData(base({ equipment: 'bodyweight' }));
    expect(readAthleteProfile().equipment).toBe('bodyweight');
  });

  it('experience and goal reach the athlete profile', () => {
    saveOnboardingData(base({ experienceLevel: 'beginner', primaryGoal: 'muscle' }));
    const p = readAthleteProfile();
    expect(p.experienceLevel).toBe('beginner');
    expect(p.primaryGoal).toBe('muscle');
  });
});

describe('the welcome guide after onboarding', () => {
  it('a finished onboarding counts as having seen it (it covered the first workout)', () => {
    expect(hasSeenWelcome()).toBe(false);
    saveOnboardingData(base({ persona: 'solo', name: 'רון' }));
    expect(hasSeenWelcome()).toBe(true);
  });

  it('a skip that lands on /join suppresses it; a plain skip to home keeps it', () => {
    savePartialOnboardingData(base({ persona: 'solo' }));
    expect(hasSeenWelcome()).toBe(false);
    savePartialOnboardingData(base({ persona: 'invited', inviteCode: 'AB12CD' }));
    expect(hasSeenWelcome()).toBe(true);
  });
});
