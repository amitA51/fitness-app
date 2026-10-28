import { describe, expect, it } from 'vitest';
import { EQUIPMENT_KEYS } from '../../constants/equipmentNames';
import { EXERCISE_CATEGORIES } from '../../constants/workoutConstants';
import { getBUILT_IN_EXERCISES, getBuiltInReleases } from '../builtInExercises';

// Data-quality gate for the whole built-in catalogue. builtInExercises.test.ts
// checks the classification vocabulary; this one checks that every record is
// COMPLETE and that no two records collide, because the seeder de-duplicates by
// name and the library search matches on both halves of the bilingual name.

const NOW = '2026-01-01T00:00:00.000Z';
const catalog = getBUILT_IN_EXERCISES(NOW);
const releases = getBuiltInReleases(NOW);

const HEBREW = /[\u0590-\u05FF]/;
const LATIN = /[A-Za-z]/;
const EMOJI = /\p{Extended_Pictographic}/u;

const halves = (name: string | undefined) => {
  const [he = '', en = '', ...rest] = (name ?? '').split('|');
  return { he: he.trim(), en: en.trim(), extra: rest.length };
};

const duplicatesOf = (values: string[]) => {
  const seen = new Set<string>();
  const dupes = new Set<string>();
  for (const v of values) {
    const key = v.toLocaleLowerCase('he');
    if (seen.has(key)) dupes.add(v);
    seen.add(key);
  }
  return [...dupes];
};

const ALLOWED_CATEGORIES = Object.values(EXERCISE_CATEGORIES).filter((c) => c !== 'all');
const ALLOWED_MUSCLE_GROUPS = [
  'Chest',
  'Back',
  'Legs',
  'Shoulders',
  'Biceps',
  'Triceps',
  'Core',
  'Cardio',
];
const REQUIRED_TEXT = [
  'name',
  'muscleGroup',
  'primaryMuscle',
  'equipment',
  'category',
  'mechanic',
  'level',
  'tempo',
  'tutorialText',
  'notes',
] as const;

describe('built-in catalogue data quality', () => {
  it('covers the families a coach will look for (~320 exercises)', () => {
    expect(catalog.length).toBeGreaterThanOrEqual(300);
  });

  it('names every exercise as exactly "Hebrew | English"', () => {
    const malformed = catalog
      .map((ex) => ({ name: ex.name ?? '', ...halves(ex.name) }))
      .filter(({ he, en, extra }) => extra > 0 || !HEBREW.test(he) || !LATIN.test(en))
      .map(({ name }) => name);
    expect(malformed).toEqual([]);
  });

  it('has no duplicate name, Hebrew half, or English half', () => {
    expect(duplicatesOf(catalog.map((ex) => ex.name ?? ''))).toEqual([]);
    expect(duplicatesOf(catalog.map((ex) => halves(ex.name).he))).toEqual([]);
    expect(duplicatesOf(catalog.map((ex) => halves(ex.name).en))).toEqual([]);
  });

  it('fills every required field', () => {
    const incomplete: string[] = [];
    for (const ex of catalog) {
      const record = ex as Record<string, unknown>;
      for (const field of REQUIRED_TEXT) {
        const value = record[field];
        if (typeof value !== 'string' || value.trim() === '')
          incomplete.push(`${ex.name}: ${field}`);
      }
      // `force` is deliberately omitted only for pure conditioning work, where
      // nothing is pressed or pulled (see data/exercises/types.ts).
      if (!ex.force && ex.muscleGroup !== 'Cardio') incomplete.push(`${ex.name}: force`);
      if (!Array.isArray(ex.secondaryMuscles)) incomplete.push(`${ex.name}: secondaryMuscles`);
      if (!Number.isInteger(ex.defaultSets)) incomplete.push(`${ex.name}: defaultSets`);
      if (!Number.isInteger(ex.defaultRestTime)) incomplete.push(`${ex.name}: defaultRestTime`);
    }
    expect(incomplete).toEqual([]);
  });

  it('uses only allowed equipment, category and muscle-group values', () => {
    const invalid = catalog
      .filter(
        (ex) =>
          !(EQUIPMENT_KEYS as readonly string[]).includes(ex.equipment ?? '') ||
          !ALLOWED_CATEGORIES.includes(ex.category as (typeof ALLOWED_CATEGORIES)[number]) ||
          !ALLOWED_MUSCLE_GROUPS.includes(ex.muscleGroup ?? '')
      )
      .map((ex) => `${ex.name}: ${ex.equipment} / ${ex.category} / ${ex.muscleGroup}`);
    expect(invalid).toEqual([]);
  });

  it('contains no emoji in any text the user reads', () => {
    const withEmoji = catalog
      .filter((ex) => [ex.name, ex.notes, ex.tutorialText].some((t) => EMOJI.test(t ?? '')))
      .map((ex) => ex.name);
    expect(withEmoji).toEqual([]);
  });

  it('logs every hold and carry by time', () => {
    // A hold has no reps. `isTimed` is the mechanism the workout reducer already
    // reads (createEmptySet / createNextSet add a duration), so every hold-tempo
    // record must carry it or a plank gets logged as "0 reps".
    const untimed = catalog
      .filter((ex) => (ex.tempo === 'hold' || ex.tempo === 'isometric') && !ex.isTimed)
      .map((ex) => ex.name);
    expect(untimed).toEqual([]);
  });

  it('gives every exercise of the 2026-10 release a two-sentence how-to', () => {
    // Older entries predate the setup + cue convention; new ones must follow it.
    const latest = releases[releases.length - 1];
    expect(latest?.id).toBe('2026-10-library');
    const thin = (latest?.exercises ?? [])
      .filter((ex) => (ex.tutorialText ?? '').split('.').filter((s) => s.trim()).length < 2)
      .map((ex) => ex.name);
    expect(thin).toEqual([]);
  });
});

describe('built-in catalogue releases', () => {
  it('partitions the catalogue: every exercise in exactly one release', () => {
    const fromReleases = releases.flatMap((r) => r.exercises.map((ex) => ex.name));
    expect(fromReleases.length).toBe(catalog.length);
    expect(new Set(fromReleases).size).toBe(catalog.length);
  });

  it('never grows a shipped release', () => {
    // The seeder treats a release as delivered once any of its names is in the
    // library. Appending to a shipped release would therefore never reach
    // existing users; new material must go into a new release. These counts are
    // the ones in git history and are frozen.
    const shipped = Object.fromEntries(releases.map((r) => [r.id, r.exercises.length]));
    expect(shipped['2026-04-original']).toBe(90);
    expect(shipped['2026-07-modular']).toBe(76);
    expect(shipped['2026-10-cardio']).toBe(7);
  });
});
