import { describe, expect, it } from 'vitest';
import { getBUILT_IN_EXERCISES } from '../builtInExercises';
import { SEARCH_ALIAS_KEYS, searchAliasesFor } from '../exercises/searchAliases';

const catalog = getBUILT_IN_EXERCISES('2026-01-01T00:00:00.000Z');

/** The same normalisation ExerciseLibraryTab applies, over name + aliases. */
const normalize = (value: string) => value.trim().toLocaleLowerCase('he');
const searchable = (name: string) => normalize([name, ...searchAliasesFor(name)].join(' '));
const find = (query: string) =>
  catalog.filter((ex) => searchable(ex.name ?? '').includes(normalize(query)));

describe('exercise search aliases', () => {
  it('finds the gym-floor terms a trainee types', () => {
    // Words from the brief plus common transliterations. Every one must reach at
    // least one exercise once the aliases are part of the searchable text.
    const queries = [
      'סקוואט',
      'דדליפט',
      'פולי',
      'מקבילים',
      'מתח',
      'בנץ׳',
      "בנץ'",
      'לג פרס',
      'בייספס',
      'טרייספס',
      'דיפס',
      'קטלבל',
      'סמית׳',
      'TRX',
      "היפ ת'ראסט",
      'בולגרי',
      'פלנק',
    ];
    const misses = queries.filter((q) => find(q).length === 0);
    expect(misses).toEqual([]);
  });

  it('matches a name across geresh and apostrophe spellings', () => {
    expect(searchAliasesFor('קפיצות ג׳ק | Jumping Jacks')).toContain("קפיצות ג'ק | Jumping Jacks");
    expect(searchAliasesFor("היפ ת'ראסט | Hip Thrust")).toContain('היפ ת׳ראסט | Hip Thrust');
  });

  it('returns nothing extra for user-created, empty, and Object.prototype names', () => {
    expect(searchAliasesFor('התרגיל שלי')).toEqual([]);
    expect(searchAliasesFor('')).toEqual([]);
    expect(searchAliasesFor(undefined)).toEqual([]);
    expect(searchAliasesFor('toString')).toEqual([]);
    expect(searchAliasesFor('constructor')).toEqual([]);
    expect(searchAliasesFor('__proto__')).toEqual([]);
  });

  it('keys every alias on an exercise that exists', () => {
    // An alias keyed on a misspelled English name silently does nothing.
    const english = new Set(
      catalog.map((ex) => (ex.name ?? '').slice((ex.name ?? '').lastIndexOf('|') + 1).trim())
    );
    expect(SEARCH_ALIAS_KEYS.filter((name) => !english.has(name))).toEqual([]);
  });
});
