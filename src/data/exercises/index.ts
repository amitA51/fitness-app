// ============================================================================
// Modular catalog groups
// ============================================================================
// Each module covers one training domain and is reviewable on its own. Order
// here is the order they appear in the library, so related work stays adjacent:
// strength first (upper → lower → core), then power, conditioning, and mobility.
//
// Two exports, because they shipped at different times and the seeder needs to
// tell them apart (services/exerciseDb tops a library up one RELEASE at a time,
// so a built-in the user deleted is not put back). Add new material to a new
// release rather than appending to a shipped one.

import { ACCESSORY_EXERCISES } from './accessories';
import { ATHLETIC_EXERCISES } from './athletic';
import { BAND_EXERCISES } from './bands';
import { CALISTHENICS_EXERCISES } from './calisthenics';
import { CONDITIONING_EXERCISES } from './conditioning';
import { CORE_EXERCISES } from './core';
import { FUNCTIONAL_GEAR_EXERCISES } from './functionalGear';
import { GLUTE_EXERCISES } from './glutes';
import { KETTLEBELL_EXERCISES } from './kettlebell';
import { LOWER_BODY_EXERCISES } from './lowerBody';
import { MACHINE_EXERCISES } from './machines';
import { MOBILITY_EXERCISES } from './mobility';
import { POWER_EXERCISES } from './power';
import { SPECIALTY_BAR_EXERCISES } from './specialtyBars';
import { STRETCHING_EXERCISES } from './stretching';
import type { CatalogExercise } from './types';
import { UPPER_BODY_EXERCISES } from './upperBody';

export type { CatalogExercise } from './types';

/** The modular groups as first shipped (2026-07-31, plus the 2026-10-12 cardio entries). */
export const MODULAR_EXERCISE_GROUPS: CatalogExercise[] = [
  ...UPPER_BODY_EXERCISES,
  ...LOWER_BODY_EXERCISES,
  ...CORE_EXERCISES,
  ...POWER_EXERCISES,
  ...CONDITIONING_EXERCISES,
  ...MOBILITY_EXERCISES,
];

/**
 * The 2026-10-28 expansion: the equipment families and training styles the
 * library had no entries for (kettlebell, band, Smith and machine variants,
 * specialty bars, suspension, functional gear, calisthenics, plyometrics,
 * strongman, stretching, glute work, common accessories).
 */
export const LIBRARY_EXPANSION_2026_10: CatalogExercise[] = [
  ...ACCESSORY_EXERCISES,
  ...MACHINE_EXERCISES,
  ...SPECIALTY_BAR_EXERCISES,
  ...KETTLEBELL_EXERCISES,
  ...BAND_EXERCISES,
  ...GLUTE_EXERCISES,
  ...CALISTHENICS_EXERCISES,
  ...ATHLETIC_EXERCISES,
  ...FUNCTIONAL_GEAR_EXERCISES,
  ...STRETCHING_EXERCISES,
];
