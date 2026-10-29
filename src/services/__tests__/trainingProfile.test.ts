import { beforeEach, describe, expect, it } from 'vitest';
import { getBuiltInWorkoutTemplates } from '../../data/builtInWorkoutTemplates';
import { weeklyTarget } from '../../utils/trainingWeek';
import {
  type FirstWorkoutAnswers,
  TEMPLATE_FIT,
  estimateTemplateMinutes,
  getDeclaredDaysPerWeek,
  getTrainingInterests,
  leadsWithCardio,
  normalizeTrainingProfile,
  pickFirstWorkout,
} from '../trainingProfile';

const TEMPLATES = getBuiltInWorkoutTemplates();

const answers = (overrides: Partial<FirstWorkoutAnswers> = {}): FirstWorkoutAnswers => ({
  primaryGoal: '',
  experienceLevel: '',
  equipment: '',
  daysPerWeek: '',
  sessionMinutes: '',
  trainingInterests: [],
  ...overrides,
});

const pickedId = (a: FirstWorkoutAnswers): string | null => {
  const pick = pickFirstWorkout(a, TEMPLATES);
  return pick?.kind === 'template' ? pick.builtinId : null;
};

describe('normalizeTrainingProfile', () => {
  it('keeps known interests only, deduped, in chip order', () => {
    const p = normalizeTrainingProfile({
      trainingInterests: ['yoga', 'running', 'bogus', 'running', 7, 'strength'],
    });
    expect(p.interests).toEqual(['strength', 'running', 'yoga']);
  });

  it('accepts only the offered day and length options', () => {
    expect(normalizeTrainingProfile({ daysPerWeek: 4, sessionMinutes: 45 })).toMatchObject({
      daysPerWeek: 4,
      sessionMinutes: 45,
    });
    expect(normalizeTrainingProfile({ daysPerWeek: 9, sessionMinutes: '45' })).toMatchObject({
      daysPerWeek: null,
      sessionMinutes: null,
    });
  });

  it('treats a missing or garbage payload as unanswered', () => {
    expect(normalizeTrainingProfile(null)).toEqual({
      interests: [],
      daysPerWeek: null,
      sessionMinutes: null,
    });
    expect(normalizeTrainingProfile({ trainingInterests: 'running' }).interests).toEqual([]);
  });
});

describe('reading the stored answers (onboarding_data)', () => {
  beforeEach(() => localStorage.clear());

  it('getTrainingInterests and getDeclaredDaysPerWeek read what onboarding saved', () => {
    localStorage.setItem(
      'onboarding_data',
      JSON.stringify({ trainingInterests: ['running', 'cycling'], daysPerWeek: 3 })
    );
    expect(getTrainingInterests()).toEqual(['running', 'cycling']);
    expect(getDeclaredDaysPerWeek()).toBe(3);
  });

  it('returns unanswered for a corrupt payload instead of throwing', () => {
    localStorage.setItem('onboarding_data', '{not json');
    expect(getTrainingInterests()).toEqual([]);
    expect(getDeclaredDaysPerWeek()).toBeNull();
  });

  it('days per week is shaped for weeklyTarget: a declared number becomes the target', () => {
    localStorage.setItem('onboarding_data', JSON.stringify({ daysPerWeek: 4 }));
    expect(weeklyTarget([], getDeclaredDaysPerWeek())).toBe(4);
    // Unanswered keeps the honest "no denominator" result for a new user.
    localStorage.setItem('onboarding_data', JSON.stringify({}));
    expect(weeklyTarget([], getDeclaredDaysPerWeek())).toBeNull();
  });
});

describe('leadsWithCardio (home row order)', () => {
  it('leads with cardio when the user runs/walks/rides/swims and does no strength', () => {
    expect(leadsWithCardio(['running'])).toBe(true);
    expect(leadsWithCardio(['walking', 'yoga'])).toBe(true);
    expect(leadsWithCardio(['swimming'])).toBe(true);
  });

  it('keeps strength first when strength was picked, or nothing was answered', () => {
    expect(leadsWithCardio(['strength', 'running'])).toBe(false);
    expect(leadsWithCardio([])).toBe(false);
    // Yoga / HIIT / ball games are not the running row's audience.
    expect(leadsWithCardio(['yoga', 'hiit', 'ball'])).toBe(false);
  });
});

describe('estimateTemplateMinutes', () => {
  it('uses the template editor formula (45s per set + rest + 1 min per exercise)', () => {
    const fullBody = TEMPLATES.find((t) => t.id === 'builtin-full-body');
    expect(fullBody).toBeDefined();
    // 24 sets × 45s + 1500s rest + 7 × 60s = 3000s.
    expect(estimateTemplateMinutes(fullBody as (typeof TEMPLATES)[number])).toBe(50);
    const core = TEMPLATES.find((t) => t.id === 'builtin-core');
    expect(estimateTemplateMinutes(core as (typeof TEMPLATES)[number])).toBe(30);
  });
});

describe('pickFirstWorkout', () => {
  it('declares an equipment fit for every built-in template', () => {
    for (const t of TEMPLATES) expect(TEMPLATE_FIT[t.id], t.id).toBeDefined();
  });

  it('starts a cardio-only user on their first cardio activity', () => {
    expect(pickFirstWorkout(answers({ trainingInterests: ['running'] }), TEMPLATES)).toEqual({
      kind: 'cardio',
      activity: 'run',
    });
    expect(
      pickFirstWorkout(answers({ trainingInterests: ['walking', 'cycling'] }), TEMPLATES)
    ).toEqual({ kind: 'cardio', activity: 'walk' });
  });

  it('gives a strength template when strength is among the interests', () => {
    const pick = pickFirstWorkout(
      answers({ trainingInterests: ['strength', 'running'] }),
      TEMPLATES
    );
    expect(pick?.kind).toBe('template');
  });

  it('returns a full card: name, exercise count and minutes', () => {
    expect(pickFirstWorkout(answers(), TEMPLATES)).toEqual({
      kind: 'template',
      builtinId: 'builtin-full-body',
      name: 'אימון כללי',
      exerciseCount: 7,
      minutes: 50,
    });
  });

  it('beginners and 2–3 days a week get the full body day', () => {
    expect(pickedId(answers({ experienceLevel: 'beginner', daysPerWeek: 5 }))).toBe(
      'builtin-full-body'
    );
    expect(
      pickedId(answers({ experienceLevel: 'advanced', daysPerWeek: 3, primaryGoal: 'muscle' }))
    ).toBe('builtin-full-body');
  });

  it('4+ days with a muscle or strength goal gets a split day matched to the goal', () => {
    const split = { experienceLevel: 'intermediate', daysPerWeek: 4, equipment: 'gym' } as const;
    expect(pickedId(answers({ ...split, primaryGoal: 'muscle' }))).toBe('builtin-chest-shoulders');
    expect(pickedId(answers({ ...split, primaryGoal: 'strength', sessionMinutes: 60 }))).toBe(
      'builtin-legs'
    );
  });

  it('never offers a gym template to a home or bodyweight trainee', () => {
    expect(pickedId(answers({ equipment: 'bodyweight', primaryGoal: 'muscle' }))).toBe(
      'builtin-bodyweight-a'
    );
    expect(pickedId(answers({ equipment: 'home_minimal', experienceLevel: 'beginner' }))).toBe(
      'builtin-home-minimal-a'
    );
    expect(pickedId(answers({ equipment: 'home_full', experienceLevel: 'beginner' }))).toBe(
      'builtin-home-full-a'
    );
  });

  it('gives each equipment answer its own full-body day A at 2, 3 and 4 days a week', () => {
    // The day-A per answer; the gym at 4 days with a muscle goal is the one
    // case that becomes a split day.
    const expected = {
      gym: ['builtin-full-body', 'builtin-full-body', 'builtin-chest-shoulders'],
      home_full: ['builtin-home-full-a', 'builtin-home-full-a', 'builtin-home-full-a'],
      home_minimal: ['builtin-home-minimal-a', 'builtin-home-minimal-a', 'builtin-home-minimal-a'],
      bodyweight: ['builtin-bodyweight-a', 'builtin-bodyweight-a', 'builtin-bodyweight-a'],
    } as const;
    for (const equipment of ['gym', 'home_full', 'home_minimal', 'bodyweight'] as const) {
      const got = [2, 3, 4].map((daysPerWeek) =>
        pickedId(
          answers({
            equipment,
            daysPerWeek,
            primaryGoal: 'muscle',
            experienceLevel: 'intermediate',
            sessionMinutes: 45,
            trainingInterests: ['strength'],
          })
        )
      );
      expect(got, equipment).toEqual(expected[equipment]);
    }
  });

  it('keeps a home trainee on a full-body day whatever the session length', () => {
    for (const sessionMinutes of [30, 45, 60, 75] as const) {
      for (const equipment of ['home_full', 'home_minimal', 'bodyweight'] as const) {
        const id = pickedId(answers({ equipment, sessionMinutes, daysPerWeek: 3 }));
        expect(TEMPLATE_FIT[id ?? '']?.shape, `${equipment} ${sessionMinutes}`).toBe('full');
        expect(TEMPLATE_FIT[id ?? '']?.equipment).toContain(equipment);
      }
    }
  });

  it('a skipped equipment question keeps the gym pool it always had', () => {
    expect(pickedId(answers({ sessionMinutes: 45 }))).toBe('builtin-full-body');
    expect(pickedId(answers({ sessionMinutes: 30, experienceLevel: 'beginner' }))).toBe(
      'builtin-full-body'
    );
  });

  it('a short session does not turn a gym day into an abs-only day', () => {
    expect(
      pickedId(answers({ equipment: 'gym', sessionMinutes: 30, experienceLevel: 'beginner' }))
    ).toBe('builtin-full-body');
  });

  it('session length breaks ties between days of the right kind', () => {
    // Muscle 4 days: chest+shoulders (41 min) is the goal pick; with 45 min it
    // still fits better than back+arms (46) or legs (48).
    expect(
      pickedId(
        answers({
          primaryGoal: 'muscle',
          experienceLevel: 'advanced',
          daysPerWeek: 5,
          sessionMinutes: 45,
        })
      )
    ).toBe('builtin-chest-shoulders');
  });

  it('a yoga / pilates user without strength or HIIT gets the core day', () => {
    expect(pickedId(answers({ trainingInterests: ['yoga'] }))).toBe('builtin-core');
    expect(pickedId(answers({ trainingInterests: ['yoga', 'strength'] }))).toBe(
      'builtin-full-body'
    );
  });

  it('returns null when there is nothing to pick from', () => {
    expect(pickFirstWorkout(answers(), [])).toBeNull();
  });
});
