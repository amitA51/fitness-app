import { describe, expect, it } from 'vitest';
import { generateWarmupRamp } from '../warmupGenerator';

describe('generateWarmupRamp', () => {
  describe('barbell lifts', () => {
    it('returns empty array when working weight is at or below bar weight (20kg)', () => {
      expect(generateWarmupRamp({ workingWeight: 0, equipment: 'barbell' })).toEqual([]);
      expect(generateWarmupRamp({ workingWeight: 15, exerciseName: 'Bench Press' })).toEqual([]);
      expect(generateWarmupRamp({ workingWeight: 20, equipment: 'barbell' })).toEqual([]);
    });

    it('never produces a weight below 20kg for 40-60kg barbell lifts (2 sets)', () => {
      const ramp40 = generateWarmupRamp({
        workingWeight: 40,
        equipment: 'barbell',
        exerciseName: 'Bench Press',
      });
      expect(ramp40).toHaveLength(2);
      expect(ramp40.every((s) => s.weight >= 20 && s.weight < 40)).toBe(true);
      expect(ramp40.map((s) => [s.weight, s.reps])).toEqual([
        [20, 10],
        [27.5, 4],
      ]);

      const ramp50 = generateWarmupRamp({ workingWeight: 50, exerciseName: 'Squat' });
      expect(ramp50).toHaveLength(2);
      expect(ramp50.map((s) => [s.weight, s.reps])).toEqual([
        [20, 10],
        [35, 4],
      ]);

      const ramp60 = generateWarmupRamp({ workingWeight: 60, equipment: 'barbell' });
      expect(ramp60).toHaveLength(2);
      expect(ramp60.map((s) => [s.weight, s.reps])).toEqual([
        [20, 10],
        [42.5, 4],
      ]);
    });

    it('generates 3 sets for 60-100kg barbell lifts (bar -> 50%x6 -> 70%x4)', () => {
      const ramp80 = generateWarmupRamp({ workingWeight: 80, equipment: 'barbell' });
      expect(ramp80).toHaveLength(3);
      expect(ramp80.map((s) => [s.weight, s.reps])).toEqual([
        [20, 10],
        [40, 6],
        [55, 4],
      ]);

      const ramp100 = generateWarmupRamp({
        workingWeight: 100,
        exerciseName: 'לחיצת מוט',
      });
      expect(ramp100).toHaveLength(3);
      expect(ramp100.map((s) => [s.weight, s.reps])).toEqual([
        [20, 10],
        [50, 6],
        [70, 4],
      ]);
    });

    it('generates 4 sets for >100kg barbell lifts (bar -> 50%x6 -> 70%x4 -> 85%x2)', () => {
      const ramp120 = generateWarmupRamp({
        workingWeight: 120,
        equipment: 'barbell',
        exerciseName: 'Deadlift',
      });
      expect(ramp120).toHaveLength(4);
      expect(ramp120.map((s) => [s.weight, s.reps])).toEqual([
        [20, 10],
        [60, 6],
        [85, 4],
        [102.5, 2],
      ]);
    });

    it('respects custom barWeight (e.g. 15kg women bar) and 1-set empty bar for light loads', () => {
      const light = generateWarmupRamp({ workingWeight: 30, equipment: 'barbell' });
      expect(light.map((s) => [s.weight, s.reps])).toEqual([[20, 10]]);

      const customBar = generateWarmupRamp({
        workingWeight: 50,
        equipment: 'barbell',
        barWeight: 15,
      });
      expect(customBar[0]?.weight).toBe(15);
      expect(customBar.every((s) => s.weight >= 15 && s.weight < 50)).toBe(true);
    });
  });

  describe('non-barbell implements', () => {
    it('ramps dumbbells at 50%x8 -> 75%x4 snapped to the 2kg or 2.5kg rack grid', () => {
      const db24 = generateWarmupRamp({ workingWeight: 24, equipment: 'dumbbell' });
      expect(db24.map((s) => [s.weight, s.reps])).toEqual([
        [12, 8],
        [18, 4],
      ]);

      // 22.5kg uses the 2.5kg rack grid
      const db225 = generateWarmupRamp({ workingWeight: 22.5, equipment: 'dumbbell' });
      expect(db225.map((s) => [s.weight, s.reps])).toEqual([
        [12.5, 8],
        [17.5, 4],
      ]);
    });

    it('ramps machines, cables, and kettlebells onto their loading profile grids', () => {
      const machine = generateWarmupRamp({ workingWeight: 60, equipment: 'machine' });
      expect(machine.map((s) => [s.weight, s.reps])).toEqual([
        [30, 8],
        [45, 4],
      ]);

      const cable = generateWarmupRamp({ workingWeight: 40, equipment: 'cable' });
      expect(cable.map((s) => [s.weight, s.reps])).toEqual([
        [20, 8],
        [30, 4],
      ]);

      const kb = generateWarmupRamp({ workingWeight: 16, equipment: 'kettlebell' });
      expect(kb.map((s) => [s.weight, s.reps])).toEqual([
        [8, 8],
        [12, 4],
      ]);
    });

    it('returns empty array for reps-only implements (bodyweight, band, ball)', () => {
      expect(generateWarmupRamp({ workingWeight: 80, equipment: 'bodyweight' })).toEqual([]);
      expect(generateWarmupRamp({ workingWeight: 40, equipment: 'band' })).toEqual([]);
      expect(generateWarmupRamp({ workingWeight: 40, equipment: 'ball' })).toEqual([]);
    });

    it('supports repsOverride and deduplicates steps that collide after grid snap', () => {
      const lightDb = generateWarmupRamp({
        workingWeight: 4,
        equipment: 'dumbbell',
        repsOverride: 6,
      });
      // 50% = 2kg; 75% = 3kg -> snapped to 4kg (== workingWeight -> pruned)
      expect(lightDb.map((s) => [s.weight, s.reps])).toEqual([[2, 6]]);
    });
  });
});
