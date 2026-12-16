import { describe, expect, it } from 'vitest';
import type { AppSettings, Exercise } from '../../../../types';
import {
  buildWarmupPlateHint,
  generateWarmupPlan,
  resolveWarmupEquipment,
} from '../warmupGenerator';
import { workoutReducer } from '../workoutReducer';
import { createInitialState } from '../workoutTypes';

describe('warmupGenerator — equipment & scheme calculations', () => {
  it('generates Standard barbell ramp with empty bar when working weight >= 60 kg', () => {
    const plan = generateWarmupPlan({
      workingWeight: 100,
      scheme: 'standard',
      equipment: 'barbell',
      exerciseName: 'לחיצת חזה במוט | Bench Press',
    });

    expect(plan.equipmentKind).toBe('barbell');
    expect(plan.roundingStepKg).toBe(2.5);
    expect(plan.sets.map((s) => ({ w: s.weight, r: s.reps, pct: s.percent }))).toEqual([
      { w: 20, r: 10, pct: 20 },
      { w: 50, r: 6, pct: 50 },
      { w: 70, r: 4, pct: 70 },
      { w: 85, r: 2, pct: 85 },
    ]);
    expect(plan.sets[0]?.isEmptyBar).toBe(true);
    expect(plan.sets[0]?.plateHint?.label).toBe('מוט ריק');
    expect(plan.sets[1]?.plateHint?.label).toBe('15 ק״ג לכל צד');
    expect(plan.sets[1]?.plateHint?.platesSummary).toBe('15');
    expect(plan.sets[2]?.plateHint?.label).toBe('25 ק״ג לכל צד');
    expect(plan.sets[3]?.plateHint?.label).toBe('32.5 ק״ג לכל צד');
  });

  it('omits extra 10-rep empty bar prepend on Standard barbell when working weight < 60 kg', () => {
    const plan = generateWarmupPlan({
      workingWeight: 50,
      scheme: 'standard',
      equipment: 'barbell',
    });

    // 50% = 25, 70% = 35, 85% = 42.5 (all > 20 kg bar floor)
    expect(plan.sets.map((s) => ({ w: s.weight, r: s.reps }))).toEqual([
      { w: 25, r: 6 },
      { w: 35, r: 4 },
      { w: 42.5, r: 2 },
    ]);
  });

  it('generates Heavy 5-stage barbell ramp (40/60/75/85/92.5%)', () => {
    const plan = generateWarmupPlan({
      workingWeight: 100,
      scheme: 'heavy',
      equipment: 'barbell',
    });

    expect(plan.sets.map((s) => ({ w: s.weight, r: s.reps }))).toEqual([
      { w: 40, r: 6 },
      { w: 60, r: 4 },
      { w: 75, r: 3 },
      { w: 85, r: 2 },
      { w: 92.5, r: 1 },
    ]);
  });

  it('generates Quick 2-stage ramp (55/80%)', () => {
    const plan = generateWarmupPlan({
      workingWeight: 100,
      scheme: 'quick',
      equipment: 'barbell',
    });

    expect(plan.sets.map((s) => ({ w: s.weight, r: s.reps }))).toEqual([
      { w: 55, r: 6 },
      { w: 80, r: 3 },
    ]);
  });

  it('enforces 20 kg Olympic bar floor and returns empty sets at or below bar weight', () => {
    expect(
      generateWarmupPlan({ workingWeight: 20, scheme: 'standard', equipment: 'barbell' }).sets
    ).toEqual([]);
    expect(
      generateWarmupPlan({ workingWeight: 15, scheme: 'heavy', equipment: 'barbell' }).sets
    ).toEqual([]);

    // 25 kg barbell: falls back to empty bar (20 kg) since 85% = 21.25 -> 22.5
    const light = generateWarmupPlan({
      workingWeight: 25,
      scheme: 'quick',
      equipment: 'barbell',
    });
    expect(light.sets.every((s) => s.weight >= 20 && s.weight < 25)).toBe(true);
  });

  it('rounds dumbbells to 2 kg increments with no barbell plate hints', () => {
    const plan = generateWarmupPlan({
      workingWeight: 30,
      scheme: 'standard',
      equipment: 'dumbbell',
      exerciseName: 'לחיצת חזה במשקולות יד',
    });

    expect(plan.equipmentKind).toBe('dumbbell');
    expect(plan.roundingStepKg).toBe(2);
    // 50%=15 -> 16, 70%=21 -> 22, 85%=25.5 -> 26
    expect(plan.sets.map((s) => s.weight)).toEqual([16, 22, 26]);
    expect(plan.sets.every((s) => s.plateHint === null)).toBe(true);
  });

  it('rounds machine and cable exercises to 2.5 kg increments', () => {
    const machine = generateWarmupPlan({
      workingWeight: 80,
      scheme: 'standard',
      equipment: 'machine',
    });
    expect(machine.equipmentKind).toBe('machine');
    expect(machine.roundingStepKg).toBe(2.5);
    expect(machine.sets.map((s) => s.weight)).toEqual([40, 55, 67.5]);

    const cable = generateWarmupPlan({
      workingWeight: 50,
      scheme: 'quick',
      equipment: 'cable',
    });
    expect(cable.equipmentKind).toBe('cable');
    expect(cable.sets.map((s) => s.weight)).toEqual([27.5, 40]);
  });

  it('generates sensible bodyweight prep sets scaled to target reps', () => {
    const bw = generateWarmupPlan({
      workingWeight: 0,
      scheme: 'standard',
      equipment: 'bodyweight',
      exerciseName: 'מתח | Pull-Up',
      targetReps: 8,
    });

    expect(bw.equipmentKind).toBe('bodyweight');
    expect(bw.sets).toHaveLength(3);
    expect(bw.sets.every((s) => s.isBodyweight && s.weight === 0 && s.reps >= 2)).toBe(true);
    expect(bw.sets[0]?.cue).toBeTruthy();

    const quickBw = generateWarmupPlan({
      workingWeight: 0,
      scheme: 'quick',
      equipment: 'bodyweight',
    });
    expect(quickBw.sets).toHaveLength(2);
  });

  it('classifies equipment accurately from catalog keys and Hebrew/English names', () => {
    expect(resolveWarmupEquipment('barbell', 'Overhead Press')).toBe('barbell');
    expect(resolveWarmupEquipment(undefined, 'סקוואט במוט')).toBe('barbell');
    expect(resolveWarmupEquipment('dumbbell', 'Curl')).toBe('dumbbell');
    expect(resolveWarmupEquipment(undefined, 'כפיפת מרפקים משקולות יד')).toBe('dumbbell');
    expect(resolveWarmupEquipment('cable', 'Triceps Pushdown')).toBe('cable');
    expect(resolveWarmupEquipment('bodyweight', 'Push-Up')).toBe('bodyweight');
    expect(resolveWarmupEquipment(undefined, 'מתח', 0)).toBe('bodyweight');
  });

  it('formats barbell plate-side hints via plateCalculatorLogic', () => {
    expect(buildWarmupPlateHint(20).label).toBe('מוט ריק');
    expect(buildWarmupPlateHint(50)).toMatchObject({
      perSideKg: 15,
      label: '15 ק״ג לכל צד',
      platesSummary: '15',
    });
    expect(buildWarmupPlateHint(85)).toMatchObject({
      perSideKg: 32.5,
      label: '32.5 ק״ג לכל צד',
      platesSummary: '25 + 5 + 2.5',
    });
  });

  it('returns empty sets for non-positive or non-finite working weights on loaded equipment', () => {
    expect(
      generateWarmupPlan({ workingWeight: 0, scheme: 'standard', equipment: 'barbell' }).sets
    ).toEqual([]);
    expect(
      generateWarmupPlan({ workingWeight: Number.NaN, scheme: 'standard', equipment: 'machine' })
        .sets
    ).toEqual([]);
  });
});

describe('PREPEND_WARMUP_SETS reducer action', () => {
  const mkSettings = (): AppSettings =>
    ({ workoutSettings: {}, unitSystem: 'metric' }) as unknown as AppSettings;

  const mkSet = (
    n: number,
    weight: number,
    reps: number,
    isWarmup = false,
    completedAt: string | null = null
  ) => ({
    id: `s-${n}`,
    setNumber: n,
    weight,
    reps,
    rpe: null,
    isWarmup,
    isCompleted: Boolean(completedAt),
    notes: '',
    completedAt,
  });

  const mkEx = (sets: ReturnType<typeof mkSet>[]): Exercise =>
    ({
      id: 'ex-1',
      name: 'סקוואט במוט',
      equipment: 'barbell',
      sets,
    }) as unknown as Exercise;

  it('prepends generated warmup sets with isWarmup: true and renumbers all sets', () => {
    const state = createInitialState([mkEx([mkSet(1, 100, 5), mkSet(2, 100, 5)])], 0, mkSettings());

    const next = structuredClone(state);
    workoutReducer(next, {
      type: 'PREPEND_WARMUP_SETS',
      payload: {
        sets: [
          { weight: 20, reps: 10 },
          { weight: 50, reps: 6 },
          { weight: 70, reps: 4 },
        ],
      },
    });

    const sets = next.exercises[0]!.sets!;
    expect(sets).toHaveLength(5);
    expect(sets.map((s) => s.isWarmup)).toEqual([true, true, true, false, false]);
    expect(sets.map((s) => s.weight)).toEqual([20, 50, 70, 100, 100]);
    expect(sets.map((s) => s.reps)).toEqual([10, 6, 4, 5, 5]);
    expect(sets.map((s) => s.setNumber)).toEqual([1, 2, 3, 4, 5]);
  });

  it('replaces uncompleted warmups while keeping completed warmups intact', () => {
    const state = createInitialState(
      [
        mkEx([
          mkSet(1, 20, 10, true, '2026-12-01T10:00:00Z'),
          mkSet(2, 50, 6, true, null),
          mkSet(3, 100, 5, false, null),
        ]),
      ],
      0,
      mkSettings()
    );

    const next = structuredClone(state);
    workoutReducer(next, {
      type: 'PREPEND_WARMUP_SETS',
      payload: {
        sets: [
          { weight: 55, reps: 6 },
          { weight: 80, reps: 3 },
        ],
      },
    });

    const sets = next.exercises[0]!.sets!;
    expect(sets.map((s) => s.weight)).toEqual([20, 55, 80, 100]);
    expect(sets.map((s) => s.isWarmup)).toEqual([true, true, true, false]);
    expect(sets[0]?.completedAt).toBe('2026-12-01T10:00:00Z');
    expect(sets.map((s) => s.setNumber)).toEqual([1, 2, 3, 4]);
  });
});
