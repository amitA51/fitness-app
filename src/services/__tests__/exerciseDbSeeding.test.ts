import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getPersonalExercises } from '../exerciseDb';
import { clearDatabase } from '../indexedDBCore';

beforeEach(async () => {
  localStorage.clear();
  await clearDatabase();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('exerciseDb seeding (fresh / empty storage)', () => {
  it('seeds a non-empty built-in library on a completely empty DB', async () => {
    // First-load path: store is empty, so getPersonalExercises must seed the
    // built-ins and resolve a populated list (guards the blank-list race).
    const exercises = await getPersonalExercises();

    expect(exercises.length).toBeGreaterThan(0);
    expect(exercises.every((ex) => typeof ex.id === 'string' && ex.id.length > 0)).toBe(true);
  });

  it('resolves the same already-seeded list on the second call (no duplicate seeding)', async () => {
    const first = await getPersonalExercises();
    const second = await getPersonalExercises();

    expect(second.length).toBe(first.length);
  });

  it('does not duplicate built-ins when first calls race (StrictMode / concurrent mounts)', async () => {
    // Reproduces the live bug: two concurrent first calls both see an empty
    // store, both compute the full missing-built-ins list, and both insert —
    // every exercise then appears twice in the selector.
    await Promise.all([getPersonalExercises(), getPersonalExercises()]);

    const exercises = await getPersonalExercises();
    const names = exercises.map((e) => e.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('self-heals pre-existing unused duplicate built-ins on load', async () => {
    // Users hit by the old double-seed have two unused copies of every
    // built-in persisted. A later load should collapse them back to one.
    const first = await getPersonalExercises();
    const seededCount = first.length;

    // Simulate the legacy double-seed: persist an extra copy of one. Note the
    // seeder stamps lastUsed on built-ins, so real duplicates carry a lastUsed
    // timestamp — only useCount distinguishes a copy that was actually trained.
    const victim = first[0];
    if (!victim) throw new Error('expected seeded exercises');
    const { dbPut, STORES } = await import('../indexedDBCore');
    await dbPut(STORES.PERSONAL_EXERCISES, {
      ...victim,
      id: 'legacy-duplicate-copy',
      useCount: 0,
      lastUsed: new Date().toISOString(),
    });

    const healed = await getPersonalExercises();
    expect(healed.length).toBe(seededCount);
    expect(healed.filter((e) => e.name === victim.name).length).toBe(1);
  });

  it('still seeds when crypto.randomUUID is unavailable (non-secure context)', async () => {
    // Reproduces the fresh-only bug: over plain HTTP (e.g. a LAN IP) the
    // browser does not expose crypto.randomUUID, so the seeding branch used to
    // throw a synchronous TypeError, rejecting the promise the selector awaits
    // and leaving the screen stuck behind the modal blur.
    const cryptoObj = globalThis.crypto as Crypto & { randomUUID?: unknown };
    const hadOwn = Object.prototype.hasOwnProperty.call(cryptoObj, 'randomUUID');
    Object.defineProperty(cryptoObj, 'randomUUID', {
      value: undefined,
      configurable: true,
      writable: true,
    });

    try {
      const exercises = await getPersonalExercises();
      expect(exercises.length).toBeGreaterThan(0);
      expect(exercises.every((ex) => typeof ex.id === 'string' && ex.id.length > 0)).toBe(true);
    } finally {
      // Restore the inherited (prototype) implementation for other tests.
      Reflect.deleteProperty(cryptoObj, 'randomUUID');
      if (hadOwn) {
        Object.defineProperty(cryptoObj, 'randomUUID', {
          value: () => '00000000-0000-4000-8000-000000000000',
          configurable: true,
          writable: true,
        });
      }
    }
  });
});

// ----------------------------------------------------------------------------
// Top-up of EXISTING libraries
// ----------------------------------------------------------------------------
// Seeding runs on every library load, so a new catalog release reaches users
// who already have a library. It is decided per release: a release with none of
// its names in the store is inserted whole; a release with any name present was
// already delivered, so whatever is missing from it was deleted or renamed by the
// user and must stay gone.

const catalogNames = async () => {
  const { getBuiltInReleases } = await import('../../data/builtInExercises');
  return getBuiltInReleases('2026-01-01T00:00:00.000Z');
};

describe('exerciseDb seeding (top-up of an existing library)', () => {
  it('seeds the whole catalogue into an empty library', async () => {
    const releases = await catalogNames();
    const total = releases.reduce((sum, r) => sum + r.exercises.length, 0);

    const exercises = await getPersonalExercises();
    expect(exercises.length).toBe(total);
  });

  it('delivers a new release to a library that predates it, exactly once', async () => {
    const releases = await catalogNames();
    const latest = releases[releases.length - 1];
    if (!latest) throw new Error('expected at least one release');
    const latestNames = new Set(latest.exercises.map((ex) => ex.name));

    // Build a library as it looked before the newest release shipped: seed,
    // then remove every exercise of that release, plus add one custom exercise.
    const { dbDelete, dbPut, STORES } = await import('../indexedDBCore');
    const seeded = await getPersonalExercises();
    await Promise.all(
      seeded
        .filter((ex) => latestNames.has(ex.name))
        .map((ex) => dbDelete(STORES.PERSONAL_EXERCISES, ex.id))
    );
    await dbPut(STORES.PERSONAL_EXERCISES, {
      id: 'custom-1',
      name: 'התרגיל שלי',
      createdAt: '2026-01-01T00:00:00.000Z',
      useCount: 3,
    });
    const legacyCount = seeded.length - latest.exercises.length + 1;

    const toppedUp = await getPersonalExercises();
    expect(toppedUp.length).toBe(legacyCount + latest.exercises.length);
    expect(latest.exercises.every((ex) => toppedUp.some((e) => e.name === ex.name))).toBe(true);
    expect(toppedUp.some((e) => e.id === 'custom-1')).toBe(true);

    // Second run: the release is now present, so nothing is inserted again.
    const again = await getPersonalExercises();
    expect(again.length).toBe(toppedUp.length);
    const names = again.map((e) => e.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('does not resurrect a built-in the user deleted', async () => {
    const releases = await catalogNames();
    const seeded = await getPersonalExercises();
    // One victim from the oldest release and one from the newest, so both the
    // legacy rule and the new release are covered.
    const oldest = releases[0]?.exercises[0]?.name;
    const newest = releases[releases.length - 1]?.exercises[0]?.name;
    const victims = seeded.filter((ex) => ex.name === oldest || ex.name === newest);
    expect(victims).toHaveLength(2);

    // Local effect of deletePersonalExercise: a hard delete of the row.
    const { dbDelete, STORES } = await import('../indexedDBCore');
    await Promise.all(victims.map((ex) => dbDelete(STORES.PERSONAL_EXERCISES, ex.id)));

    const reloaded = await getPersonalExercises();
    expect(reloaded.length).toBe(seeded.length - 2);
    expect(reloaded.some((ex) => ex.name === oldest || ex.name === newest)).toBe(false);
  });

  it('does not re-seed a built-in the user renamed', async () => {
    const seeded = await getPersonalExercises();
    const victim = seeded[0];
    if (!victim) throw new Error('expected seeded exercises');
    const originalName = victim.name;

    // Local effect of updatePersonalExercise: the same row, new name.
    const { dbPut, STORES } = await import('../indexedDBCore');
    await dbPut(STORES.PERSONAL_EXERCISES, { ...victim, name: 'השם שבחרתי' });

    const reloaded = await getPersonalExercises();
    expect(reloaded.length).toBe(seeded.length);
    expect(reloaded.some((ex) => ex.name === originalName)).toBe(false);
    expect(reloaded.find((ex) => ex.id === victim.id)?.name).toBe('השם שבחרתי');
  });
});
