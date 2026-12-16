import { describe, expect, it, vi } from 'vitest';
import { getBUILT_IN_EXERCISES } from '../../data/builtInExercises';
import type { WorkoutTemplate } from '../../types';
import {
  STARTER_TEMPLATE_PACKS,
  addStarterPackToTemplates,
  buildStarterWorkoutPayload,
  computeMuscleCoverage,
  computePackMuscleCoverage,
  countExistingPackWorkouts,
} from './starterTemplatePacks';

describe('starterTemplatePacks', () => {
  const catalog = getBUILT_IN_EXERCISES('2026-01-01T00:00:00.000Z');
  const catalogByName = new Map(catalog.map((item) => [item.name, item]));

  it('exposes the 5 curated splits with valid metadata and unique ids/names', () => {
    expect(STARTER_TEMPLATE_PACKS).toHaveLength(5);

    const packIds = new Set<string>();
    const workoutIds = new Set<string>();
    const workoutNames = new Set<string>();
    const allowedDifficulties = new Set(['מתחילים', 'בינוני', 'מתקדם']);

    for (const pack of STARTER_TEMPLATE_PACKS) {
      expect(packIds.has(pack.id)).toBe(false);
      packIds.add(pack.id);

      expect(pack.title.trim().length).toBeGreaterThan(0);
      expect(pack.tagline.trim().length).toBeGreaterThan(0);
      expect(allowedDifficulties.has(pack.difficultyLabel)).toBe(true);
      expect(pack.daysPerWeek).toBeGreaterThanOrEqual(2);
      expect(pack.estimatedMinutesPerSession).toBeGreaterThanOrEqual(30);
      expect(pack.workouts).toHaveLength(pack.daysPerWeek);

      for (const workout of pack.workouts) {
        expect(workoutIds.has(workout.id)).toBe(false);
        workoutIds.add(workout.id);

        expect(workoutNames.has(workout.name)).toBe(false);
        workoutNames.add(workout.name);

        expect(workout.exercises.length).toBeGreaterThanOrEqual(3);
        expect(workout.estimatedMinutes).toBeGreaterThanOrEqual(30);
      }
    }
  });

  it('references only real built-in catalog exercises with matching muscle groups', () => {
    for (const pack of STARTER_TEMPLATE_PACKS) {
      for (const workout of pack.workouts) {
        for (const exercise of workout.exercises) {
          const catalogEntry = catalogByName.get(exercise.exerciseName);
          expect(
            catalogEntry,
            `Missing built-in exercise "${exercise.exerciseName}" in pack "${pack.id}"`
          ).toBeDefined();
          expect(catalogEntry?.muscleGroup).toBe(exercise.targetMuscle);
          expect(exercise.targetSets).toBeGreaterThanOrEqual(1);
          expect(exercise.targetReps).toBeGreaterThanOrEqual(1);
          expect(exercise.restSeconds).toBeGreaterThanOrEqual(30);
        }
      }
    }
  });

  it('uses only dumbbell and bodyweight exercises in the home dumbbell pack', () => {
    const homePack = STARTER_TEMPLATE_PACKS.find((p) => p.id === 'pack-home-dumbbells-3d');
    expect(homePack).toBeDefined();
    const allowedEquipment = new Set(['dumbbell', 'bodyweight']);

    for (const workout of homePack!.workouts) {
      for (const exercise of workout.exercises) {
        const entry = catalogByName.get(exercise.exerciseName);
        expect(
          allowedEquipment.has(entry?.equipment ?? ''),
          `Unexpected equipment "${entry?.equipment}" for "${exercise.exerciseName}"`
        ).toBe(true);
      }
    }
  });

  it('computes muscle coverage for both English catalog keys and Hebrew muscle labels', () => {
    const coverage = computeMuscleCoverage([
      { targetMuscle: 'Chest' },
      { targetMuscle: 'חזה' },
      { targetMuscle: 'Biceps' },
      { targetMuscle: 'יד אחורית' },
      { targetMuscle: 'ליבה' },
      { targetMuscle: 'Cardio' },
    ]);

    const byKey = new Map(coverage.map((c) => [c.key, c]));
    expect(byKey.get('Chest')).toMatchObject({ label: 'חזה', exerciseCount: 2, covered: true });
    expect(byKey.get('Arms')).toMatchObject({ label: 'ידיים', exerciseCount: 2, covered: true });
    expect(byKey.get('Core')).toMatchObject({ label: 'בטן', exerciseCount: 1, covered: true });
    expect(byKey.get('Cardio')).toMatchObject({ label: 'קרדיו', exerciseCount: 1, covered: true });
    expect(byKey.get('Legs')).toMatchObject({ label: 'רגליים', exerciseCount: 0, covered: false });
  });

  it('computes aggregate muscle coverage across a full starter pack', () => {
    const pplPack = STARTER_TEMPLATE_PACKS[0]!;
    const coverage = computePackMuscleCoverage(pplPack);
    expect(coverage.every((c) => c.covered)).toBe(true);

    const strengthPack = STARTER_TEMPLATE_PACKS.find((p) => p.id === 'pack-strength-5x5')!;
    const strengthCoverage = computePackMuscleCoverage(strengthPack);
    const byKey = new Map(strengthCoverage.map((c) => [c.key, c]));
    expect(byKey.get('Legs')?.covered).toBe(true);
    expect(byKey.get('Chest')?.covered).toBe(true);
    expect(byKey.get('Back')?.covered).toBe(true);
    expect(byKey.get('Shoulders')?.covered).toBe(true);
    expect(byKey.get('Core')?.covered).toBe(false);
  });

  it('builds a valid WorkoutTemplate payload and skips duplicate names safely on insert', async () => {
    const pplPack = STARTER_TEMPLATE_PACKS[0]!;
    const firstWorkout = pplPack.workouts[0]!;
    const payload = buildStarterWorkoutPayload(pplPack, firstWorkout);

    expect(payload.name).toBe(firstWorkout.name);
    expect(payload.exercises).toHaveLength(firstWorkout.exercises.length);
    expect(payload.exercises[0]?.sets).toHaveLength(firstWorkout.exercises[0]!.targetSets);
    expect(payload.muscleGroups?.length).toBeGreaterThan(0);

    const existing: Pick<WorkoutTemplate, 'name'>[] = [{ name: `  ${firstWorkout.name}  ` }];
    expect(countExistingPackWorkouts(pplPack, existing)).toBe(1);

    const createMock = vi.fn(
      async (data: Omit<WorkoutTemplate, 'id' | 'createdAt'>): Promise<WorkoutTemplate> => ({
        ...data,
        id: `created-${data.name}`,
        createdAt: '2026-12-16T00:00:00.000Z',
      })
    );

    const result = await addStarterPackToTemplates(pplPack, existing, createMock);
    expect(result.skippedCount).toBe(1);
    expect(result.created).toHaveLength(pplPack.workouts.length - 1);
    expect(createMock).toHaveBeenCalledTimes(pplPack.workouts.length - 1);
  });
});
