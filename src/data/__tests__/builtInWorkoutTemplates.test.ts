import { describe, expect, it } from 'vitest';
import { TEMPLATE_FIT, estimateTemplateMinutes } from '../../services/trainingProfile';
import { getBUILT_IN_EXERCISES } from '../builtInExercises';
import {
  getBuiltInWorkoutTemplateReleases,
  getBuiltInWorkoutTemplates,
} from '../builtInWorkoutTemplates';

// The starter templates are copied into a library by NAME and opened by name:
// the runner looks each row up in the exercise library to learn whether it is a
// hold, and resolveStoredTemplateId finds the stored copy by template name. A
// row whose name is not in the catalog opens with no how-to and no hold timer.

const catalog = getBUILT_IN_EXERCISES('2026-01-01T00:00:00.000Z');
const byName = new Map(catalog.map((ex) => [ex.name, ex]));
const templates = getBuiltInWorkoutTemplates();
const releases = getBuiltInWorkoutTemplateReleases();
const homeRelease = releases.find((r) => r.id === '2026-10-home');

/** Gear each onboarding answer has. The gym has everything. */
const GEAR: Record<string, readonly string[] | null> = {
  gym: null,
  home_full: ['dumbbell', 'bodyweight'],
  home_minimal: ['dumbbell', 'bodyweight'],
  bodyweight: ['bodyweight'],
};

describe('built-in workout templates', () => {
  it('uses only exercises that exist in the catalog, with the catalog muscle group', () => {
    const missing: string[] = [];
    const wrongGroup: string[] = [];
    for (const t of templates) {
      for (const ex of t.exercises) {
        const entry = byName.get(ex.name);
        if (!entry) missing.push(`${t.id}: ${ex.name}`);
        else if (entry.muscleGroup !== ex.muscleGroup)
          wrongGroup.push(`${t.id}: ${ex.name} ${ex.muscleGroup} != ${entry.muscleGroup}`);
      }
    }
    expect(missing).toEqual([]);
    expect(wrongGroup).toEqual([]);
  });

  it('has unique ids and unique names (stored copies are found by name)', () => {
    expect(new Set(templates.map((t) => t.id)).size).toBe(templates.length);
    expect(new Set(templates.map((t) => t.name)).size).toBe(templates.length);
  });

  it('groups every template into exactly one release, the original five first', () => {
    expect(releases.map((r) => r.id)).toEqual(['original', '2026-10-home']);
    expect(releases[0]?.templates.map((t) => t.id)).toEqual([
      'builtin-full-body',
      'builtin-chest-shoulders',
      'builtin-back-arms',
      'builtin-legs',
      'builtin-core',
    ]);
    expect(releases.flatMap((r) => r.templates).length).toBe(templates.length);
  });

  it('ships a full-body A and B for each non-gym answer, 35-50 minutes each', () => {
    const home = homeRelease?.templates ?? [];
    expect(home.map((t) => t.id)).toEqual([
      'builtin-home-full-a',
      'builtin-home-full-b',
      'builtin-home-minimal-a',
      'builtin-home-minimal-b',
      'builtin-bodyweight-a',
      'builtin-bodyweight-b',
    ]);
    for (const t of home) {
      const minutes = estimateTemplateMinutes(t);
      expect(minutes, t.id).toBeGreaterThanOrEqual(35);
      expect(minutes, t.id).toBeLessThanOrEqual(50);
      expect(TEMPLATE_FIT[t.id]?.shape, t.id).toBe('full');
    }
  });

  it('estimates day A and day B the same, so the first pick is always day A', () => {
    const minutesOf = (id: string) => {
      const t = templates.find((x) => x.id === id);
      if (!t) throw new Error(`missing ${id}`);
      return estimateTemplateMinutes(t);
    };
    for (const pair of ['home-full', 'home-minimal', 'bodyweight']) {
      expect(minutesOf(`builtin-${pair}-a`), pair).toBe(minutesOf(`builtin-${pair}-b`));
    }
  });

  it('uses only gear the equipment answer it is offered to has', () => {
    const wrongGear: string[] = [];
    for (const t of templates) {
      for (const answer of TEMPLATE_FIT[t.id]?.equipment ?? []) {
        const gear = GEAR[answer];
        if (!gear) continue;
        for (const ex of t.exercises) {
          const equipment = byName.get(ex.name)?.equipment ?? '';
          if (!gear.includes(equipment)) wrongGear.push(`${t.id} (${answer}): ${ex.name}`);
        }
      }
    }
    expect(wrongGear).toEqual([]);
  });

  it('writes a hold as seconds, and only holds are written that way', () => {
    for (const t of homeRelease?.templates ?? []) {
      for (const ex of t.exercises) {
        const entry = byName.get(ex.name);
        const isHold =
          entry?.isTimed === true ||
          (entry?.force === 'static' && ['hold', 'isometric'].includes(entry?.tempo ?? ''));
        // A hold's "reps" are its seconds (20-60); rep work stays 8-20 reps.
        if (isHold) expect(ex.targetReps, ex.name).toBeGreaterThanOrEqual(20);
        else expect(ex.targetReps, ex.name).toBeLessThanOrEqual(20);
      }
    }
  });

  it('starts the bodyweight days on rungs a beginner can do', () => {
    const bodyweight = templates.filter((t) => t.id.startsWith('builtin-bodyweight-'));
    const names = bodyweight.flatMap((t) => t.exercises.map((ex) => ex.name));
    // Hands-elevated push-ups before floor push-ups; a split squat, never a pistol.
    expect(names).toContain('שכיבות סמיכה בשיפוע חיובי | Incline Push-Up');
    expect(names).toContain('מכרע סטטי | Split Squat');
    expect(names).not.toContain('שכיבות סמיכה | Push Up');
    expect(names).not.toContain('סקוואט אקדח | Pistol Squat');
    for (const name of names) {
      expect(byName.get(name)?.level, name).toBe('beginner');
    }
  });
});
