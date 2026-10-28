import { beforeEach, describe, expect, it } from 'vitest';
import { getWorkoutTemplate, getWorkoutTemplates } from '../../../services/dataService';
import { clearDatabase } from '../../../services/indexedDBCore';
import { createWorkoutTemplate } from '../../../services/templateDb';
import { resolveStoredTemplateId, routeForPick } from '../firstWorkout';

// The end screen's "התחילו עכשיו" must open a workout that actually has the
// template's exercises in it. Built-ins are stored under a fresh random id, so
// routing to the built-in id ('builtin-full-body') would open an empty workout.

beforeEach(async () => {
  localStorage.clear();
  // The DB module caches its connection; drop it so every test starts empty.
  await clearDatabase();
});

describe('resolveStoredTemplateId', () => {
  it('seeds an empty library and returns the STORED id of the matched built-in', async () => {
    const id = await resolveStoredTemplateId({ name: 'אימון כללי' });

    expect(id).toBeTruthy();
    expect(id).not.toBe('builtin-full-body');
    const stored = await getWorkoutTemplate(id as string);
    expect(stored?.name).toBe('אימון כללי');
    expect(stored?.exercises.length).toBe(7);
  });

  it('is idempotent: a second call seeds nothing and returns the same id', async () => {
    const first = await resolveStoredTemplateId({ name: 'רגליים' });
    const countAfterFirst = (await getWorkoutTemplates()).length;
    const second = await resolveStoredTemplateId({ name: 'רגליים' });

    expect(second).toBe(first);
    expect((await getWorkoutTemplates()).length).toBe(countAfterFirst);
  });

  it('does not top up a returning user library that already has templates', async () => {
    await createWorkoutTemplate({
      name: 'התבנית שלי',
      description: '',
      exercises: [],
      muscleGroups: [],
      lastUsed: null,
      timesUsed: 0,
      isFavorite: false,
      updatedAt: new Date().toISOString(),
    });

    expect(await resolveStoredTemplateId({ name: 'אימון כללי' })).toBeNull();
    expect((await getWorkoutTemplates()).map((t) => t.name)).toEqual(['התבנית שלי']);
  });
});

describe('routeForPick', () => {
  it('opens the live tracker for a cardio pick', async () => {
    expect(await routeForPick({ kind: 'cardio', activity: 'run' })).toBe(
      '/cardio/live?activity=run'
    );
  });

  it('opens /workout/<stored id> for a template pick', async () => {
    const route = await routeForPick({
      kind: 'template',
      builtinId: 'builtin-core',
      name: 'בטן + ליבה',
      exerciseCount: 6,
      minutes: 30,
    });
    const id = route.replace('/workout/', '');
    expect(route.startsWith('/workout/')).toBe(true);
    expect((await getWorkoutTemplate(decodeURIComponent(id)))?.name).toBe('בטן + ליבה');
  });

  it('falls back to home when the template cannot be found', async () => {
    await createWorkoutTemplate({
      name: 'משהו אחר',
      description: '',
      exercises: [],
      muscleGroups: [],
      lastUsed: null,
      timesUsed: 0,
      isFavorite: false,
      updatedAt: new Date().toISOString(),
    });
    expect(
      await routeForPick({
        kind: 'template',
        builtinId: 'builtin-legs',
        name: 'רגליים',
        exerciseCount: 7,
        minutes: 48,
      })
    ).toBe('/');
  });
});
