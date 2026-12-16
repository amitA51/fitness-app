import { describe, expect, it } from 'vitest';
import type { WorkoutTemplate } from '../../../../types';
import {
  createInitialPreWorkoutState,
  pickNextRotationTemplateIndex,
  preWorkoutReducer,
} from '../preWorkoutHelpers';

const NOW = Date.parse('2026-10-20T12:00:00.000Z');
const hoursAgo = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString();
const daysAgo = (days: number) => new Date(NOW - days * 86_400_000).toISOString();

function makeTemplate(id: string, overrides: Partial<WorkoutTemplate> = {}): WorkoutTemplate {
  return {
    id,
    name: id,
    description: '',
    createdAt: '2026-10-01T00:00:00.000Z',
    updatedAt: '2026-10-01T00:00:00.000Z',
    lastUsed: null,
    timesUsed: 0,
    isFavorite: false,
    exercises: [
      {
        id: `${id}-ex-1`,
        exerciseId: 'bench',
        exerciseName: 'לחיצת חזה',
        targetMuscle: 'Chest',
        targetSets: 3,
        targetReps: 8,
        targetWeight: null,
        restSeconds: 90,
        order: 0,
        notes: '',
      },
    ],
    ...overrides,
  };
}

describe('pickNextRotationTemplateIndex', () => {
  it('returns 0 when fewer than 2 templates are provided', () => {
    expect(pickNextRotationTemplateIndex([], NOW)).toBe(0);
    expect(pickNextRotationTemplateIndex([makeTemplate('solo')], NOW)).toBe(0);
  });

  it('returns 0 when none of the templates have been used yet', () => {
    const templates = [makeTemplate('push'), makeTemplate('pull'), makeTemplate('legs')];
    expect(pickNextRotationTemplateIndex(templates, NOW)).toBe(0);
  });

  it('picks a never-used template before repeating one that was already done', () => {
    const templates = [
      makeTemplate('push', { lastUsed: hoursAgo(2), timesUsed: 1 }),
      makeTemplate('pull', { lastUsed: null, timesUsed: 0 }),
      makeTemplate('legs', { lastUsed: null, timesUsed: 0 }),
    ];
    expect(pickNextRotationTemplateIndex(templates, NOW)).toBe(1);
  });

  it('picks the template with the oldest lastUsed when all templates have been used', () => {
    const templates = [
      makeTemplate('push', { lastUsed: hoursAgo(3), timesUsed: 4 }),
      makeTemplate('pull', { lastUsed: daysAgo(2), timesUsed: 4 }),
      makeTemplate('legs', { lastUsed: daysAgo(5), timesUsed: 3 }),
    ];
    expect(pickNextRotationTemplateIndex(templates, NOW)).toBe(2);
  });

  it('rotates within favorites when 2 or more templates are starred', () => {
    const templates = [
      makeTemplate('push', { isFavorite: true, lastUsed: hoursAgo(4), timesUsed: 5 }),
      makeTemplate('pull', { isFavorite: true, lastUsed: daysAgo(3), timesUsed: 5 }),
      makeTemplate('starter-core', { isFavorite: false, lastUsed: null, timesUsed: 0 }),
    ];
    expect(pickNextRotationTemplateIndex(templates, NOW)).toBe(1);
  });

  it('skips empty draft templates when playable templates exist', () => {
    const templates = [
      makeTemplate('push', { lastUsed: hoursAgo(2) }),
      makeTemplate('pull', { lastUsed: daysAgo(2) }),
      makeTemplate('empty-draft', { lastUsed: null, exercises: [] }),
    ];
    expect(pickNextRotationTemplateIndex(templates, NOW)).toBe(1);
  });

  it('handles templates with invalid lastUsed strings gracefully', () => {
    const templates = [
      makeTemplate('broken-date', { lastUsed: 'not-a-date' }),
      makeTemplate('push', { lastUsed: hoursAgo(2) }),
    ];
    expect(pickNextRotationTemplateIndex(templates, NOW)).toBe(0);
  });
});

describe('preWorkoutReducer HYDRATE_HISTORY smart rotation', () => {
  it('auto-selects and marks the next-in-rotation template when 2+ templates hydrate', () => {
    const initial = createInitialPreWorkoutState();
    const templates = [
      makeTemplate('push', { lastUsed: hoursAgo(1) }),
      makeTemplate('pull', { lastUsed: daysAgo(4) }),
    ];

    const hydrated = preWorkoutReducer(initial, {
      type: 'HYDRATE_HISTORY',
      templates,
      recentMuscles: [],
      lastWorkout: null,
      cardioBaselines: { run: null, ride: null, walk: null },
      workoutStreak: 0,
      bodyWeightKg: null,
    });

    expect(hydrated.selectedTemplateIdx).toBe(1);
    expect(hydrated.recommendedTemplateIdx).toBe(1);
  });

  it('leaves recommendedTemplateIdx null when only 1 template hydrates', () => {
    const initial = createInitialPreWorkoutState();
    const hydrated = preWorkoutReducer(initial, {
      type: 'HYDRATE_HISTORY',
      templates: [makeTemplate('only')],
      recentMuscles: [],
      lastWorkout: null,
      cardioBaselines: { run: null, ride: null, walk: null },
      workoutStreak: 0,
      bodyWeightKg: null,
    });

    expect(hydrated.selectedTemplateIdx).toBe(0);
    expect(hydrated.recommendedTemplateIdx).toBeNull();
  });
});
