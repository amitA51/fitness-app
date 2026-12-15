// ============================================================================
// SPARKOS FITNESS - Data Service (Centralized Data Access)
// ============================================================================
// This service re-exports functions from workoutDb for compatibility
// with components that import from dataService

import { readJsonStorage, writeJsonStorage } from '../utils/safeJson';
import {
  convertBuiltInToWorkoutTemplate,
  createWorkoutTemplate,
  getBuiltInWorkoutTemplateReleases,
  getWorkoutTemplateCount,
  getWorkoutTemplates,
} from './workoutDb';

export {
  getWorkoutTemplates,
  getWorkoutTemplate,
  createWorkoutTemplate,
  updateWorkoutTemplate,
  deleteWorkoutTemplate,
  loadWorkoutFromTemplate,
  getPersonalExercises,
  getPersonalExercise,
  createPersonalExercise,
  updatePersonalExercise,
  deletePersonalExercise,
  incrementExerciseUse,
  removeDuplicateExercises,
  saveBodyWeight,
  getBodyWeightHistory,
  getLatestBodyWeight,
  getBuiltInWorkoutTemplates,
  convertBuiltInToWorkoutTemplate,
} from './workoutDb';

export {
  getWorkoutSessions,
  getAllWorkoutSessions,
  saveWorkoutSession,
  deleteWorkoutSession,
} from './workoutDb';

/**
 * Release ids of the built-in templates already offered to this library.
 * Needed on top of the name check because a template release is small: a
 * gym-goer who deletes all six home days leaves no name of that release behind,
 * and the name check alone would then deliver it again on the next load.
 */
const OFFERED_TEMPLATE_RELEASES_KEY = 'builtin_template_releases_v1';

const readOfferedReleases = (): Set<string> => {
  const stored = readJsonStorage<unknown>(OFFERED_TEMPLATE_RELEASES_KEY, []);
  return new Set(Array.isArray(stored) ? stored.filter((v) => typeof v === 'string') : []);
};

// A failed write (storage full or blocked) leaves the name check, which still
// keeps a deleted template gone while any name of its release remains.
const writeOfferedReleases = (ids: Iterable<string>): void => {
  writeJsonStorage(OFFERED_TEMPLATE_RELEASES_KEY, [...ids]);
};

/**
 * Shared in-flight pass. Two first loads (StrictMode's double effect, the
 * templates screen and onboarding's start button) used to each see an empty
 * library and each insert the whole set, so every template appeared twice.
 */
let templateSeedingPass: Promise<void> | null = null;

const seedBuiltInTemplateReleases = async (): Promise<void> => {
  // A store with no row at all (a new device, a sign-out or "delete my data"
  // wipe, which clears IndexedDB but not this record) is a fresh library.
  const fresh = (await getWorkoutTemplateCount()) === 0;
  const offered = fresh ? new Set<string>() : readOfferedReleases();
  const existingNames = fresh
    ? new Set<string>()
    : new Set((await getWorkoutTemplates()).map((t) => t.name));

  for (const release of getBuiltInWorkoutTemplateReleases()) {
    if (offered.has(release.id)) continue;
    offered.add(release.id);
    // Any name of the release present = delivered before this record existed;
    // whatever is missing from it the user deleted or renamed.
    if (release.templates.some((t) => existingNames.has(t.name))) continue;

    for (const builtin of release.templates) {
      const template = convertBuiltInToWorkoutTemplate(builtin);
      await createWorkoutTemplate({
        name: template.name,
        description: template.description,
        exercises: template.exercises,
        muscleGroups: template.muscleGroups,
        lastUsed: null,
        timesUsed: 0,
        isFavorite: false,
        isBuiltin: true,
        updatedAt: new Date().toISOString(),
      });
    }
  }
  writeOfferedReleases(offered);
};

/**
 * Top the library up with the built-in templates it has not been offered yet,
 * one RELEASE at a time (data/builtInWorkoutTemplates), the way exerciseDb
 * tops up exercises: an existing user receives a new release once, and a
 * template the user deleted or renamed is not put back. Safe to call on every
 * load; concurrent calls share one pass.
 */
export const initializeBuiltInWorkoutTemplates = (): Promise<void> => {
  if (!templateSeedingPass) {
    templateSeedingPass = seedBuiltInTemplateReleases().finally(() => {
      templateSeedingPass = null;
    });
  }
  return templateSeedingPass;
};

// Re-export types for convenience
export type {
  WorkoutSession,
  WorkoutTemplate,
  PersonalExercise,
} from '../types';
