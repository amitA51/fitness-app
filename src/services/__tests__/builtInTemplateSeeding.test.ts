import { beforeEach, describe, expect, it } from 'vitest';
import {
  convertBuiltInToWorkoutTemplate,
  getBuiltInWorkoutTemplateReleases,
  getBuiltInWorkoutTemplates,
} from '../../data/builtInWorkoutTemplates';
import { initializeBuiltInWorkoutTemplates } from '../dataService';
import { clearDatabase } from '../indexedDBCore';
import {
  createWorkoutTemplate,
  deleteWorkoutTemplate,
  getWorkoutTemplates,
  updateWorkoutTemplate,
} from '../templateDb';

// Built-in templates are COPIED into the user's library (fresh random id, found
// later by name). The seeder runs every time /templates opens and on the first
// "התחילו עכשיו", so it decides two things on every call: does a release this
// library has never seen reach it (it must, once), and does a template the user
// deleted or renamed come back (it must not).

const ALL_NAMES = getBuiltInWorkoutTemplates().map((t) => t.name);
const [ORIGINAL, HOME] = getBuiltInWorkoutTemplateReleases();
if (!ORIGINAL || !HOME) throw new Error('expected the original and the home release');
const HOME_NAMES = HOME.templates.map((t) => t.name);

const names = async () => (await getWorkoutTemplates()).map((t) => t.name).sort();

/** A library as it was before the home release shipped: the originals plus one of the user's own. */
const seedPreHomeLibrary = async () => {
  for (const builtin of ORIGINAL.templates) {
    const { id: _id, createdAt: _createdAt, ...rest } = convertBuiltInToWorkoutTemplate(builtin);
    await createWorkoutTemplate(rest);
  }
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
};

beforeEach(async () => {
  localStorage.clear();
  await clearDatabase();
});

describe('initializeBuiltInWorkoutTemplates', () => {
  it('seeds every built-in into an empty library', async () => {
    await initializeBuiltInWorkoutTemplates();
    expect(await names()).toEqual([...ALL_NAMES].sort());
  });

  it('delivers a new release to a library that predates it, exactly once', async () => {
    await seedPreHomeLibrary();

    await initializeBuiltInWorkoutTemplates();
    const after = await names();
    for (const name of HOME_NAMES) expect(after, name).toContain(name);
    expect(after).toContain('התבנית שלי');
    expect(after.length).toBe(ALL_NAMES.length + 1);

    await initializeBuiltInWorkoutTemplates();
    expect(await names()).toEqual(after);
  });

  it('does not resurrect a built-in the user deleted', async () => {
    await initializeBuiltInWorkoutTemplates();
    const all = await getWorkoutTemplates();
    const victims = all.filter(
      (t) => t.name === ORIGINAL.templates[0]?.name || t.name === HOME_NAMES[0]
    );
    expect(victims).toHaveLength(2);
    for (const t of victims) await deleteWorkoutTemplate(t.id);

    await initializeBuiltInWorkoutTemplates();
    const after = await names();
    expect(after.length).toBe(ALL_NAMES.length - 2);
    for (const t of victims) expect(after).not.toContain(t.name);
  });

  it('does not bring back a whole release the user deleted', async () => {
    // A gym-goer with no use for the home days deletes all six of them.
    await initializeBuiltInWorkoutTemplates();
    for (const t of await getWorkoutTemplates()) {
      if (HOME_NAMES.includes(t.name)) await deleteWorkoutTemplate(t.id);
    }

    await initializeBuiltInWorkoutTemplates();
    const after = await names();
    for (const name of HOME_NAMES) expect(after, name).not.toContain(name);
    expect(after.length).toBe(ORIGINAL.templates.length);
  });

  it('does not bring back the originals when the user deleted all of them', async () => {
    await initializeBuiltInWorkoutTemplates();
    const originalNames = ORIGINAL.templates.map((t) => t.name);
    for (const t of await getWorkoutTemplates()) {
      if (originalNames.includes(t.name)) await deleteWorkoutTemplate(t.id);
    }

    await initializeBuiltInWorkoutTemplates();
    expect(await names()).toEqual([...HOME_NAMES].sort());
  });

  it('keeps every built-in gone when the user deleted all of them and kept their own', async () => {
    // The old rule ("seed when no built-in is left") put all of them back here.
    await seedPreHomeLibrary();
    await initializeBuiltInWorkoutTemplates();
    for (const t of await getWorkoutTemplates()) {
      if (t.isBuiltin) await deleteWorkoutTemplate(t.id);
    }

    await initializeBuiltInWorkoutTemplates();
    expect(await names()).toEqual(['התבנית שלי']);
  });

  it('does not re-seed a built-in the user renamed', async () => {
    await initializeBuiltInWorkoutTemplates();
    const victim = (await getWorkoutTemplates()).find((t) => t.name === HOME_NAMES[0]);
    if (!victim) throw new Error('expected the seeded home template');
    await updateWorkoutTemplate(victim.id, { name: 'הגוף המלא שלי' });

    await initializeBuiltInWorkoutTemplates();
    const after = await names();
    expect(after).not.toContain(HOME_NAMES[0]);
    expect(after).toContain('הגוף המלא שלי');
    expect(after.length).toBe(ALL_NAMES.length);
  });

  it('inserts once when two first loads race (StrictMode, two screens mounting)', async () => {
    await Promise.all([initializeBuiltInWorkoutTemplates(), initializeBuiltInWorkoutTemplates()]);
    expect(await names()).toEqual([...ALL_NAMES].sort());
  });

  it('gives an emptied library (a sign-out wipe) the starter set again', async () => {
    await initializeBuiltInWorkoutTemplates();
    // The wipe empties IndexedDB; this module's localStorage record survives it.
    await clearDatabase();

    await initializeBuiltInWorkoutTemplates();
    expect(await names()).toEqual([...ALL_NAMES].sort());
  });
});
