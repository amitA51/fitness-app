import type { BuiltInWorkoutTemplate } from '../../data/builtInWorkoutTemplates';
import { initializeBuiltInWorkoutTemplates } from '../../services/dataService';
import { getWorkoutTemplates } from '../../services/templateDb';
import type { FirstWorkoutAnswers, FirstWorkoutPick } from '../../services/trainingProfile';
import type { OnboardingData } from './types';

/** The matcher's input, read straight off the wizard data. */
export function answersFrom(data: OnboardingData): FirstWorkoutAnswers {
  return {
    primaryGoal: data.primaryGoal,
    experienceLevel: data.experienceLevel,
    equipment: data.equipment,
    daysPerWeek: data.daysPerWeek,
    sessionMinutes: data.sessionMinutes,
    trainingInterests: data.trainingInterests,
  };
}

/** How long the start button may wait on IndexedDB before falling back to home. */
const RESOLVE_WAIT_MS = 3000;

/**
 * The STORED id of a built-in template. Built-ins are copied into the user's
 * library with a fresh random id (dataService.initializeBuiltInWorkoutTemplates
 * → createWorkoutTemplate), and only when /templates is first opened — so on a
 * first run `/workout/builtin-full-body` would open an EMPTY workout. This
 * seeds the library exactly as the templates screen does and finds the copy by
 * name. The seeder tops a library up one release at a time and never brings
 * back a template the user deleted or renamed, so it runs every time: a
 * returning user who re-runs onboarding and answers "at home" gets the home
 * days instead of landing on home with nothing to start. null = not found
 * (the user deleted that one); the caller falls back to home.
 */
export async function resolveStoredTemplateId(
  builtin: Pick<BuiltInWorkoutTemplate, 'name'>
): Promise<string | null> {
  await initializeBuiltInWorkoutTemplates();
  const all = await getWorkoutTemplates();
  const copy =
    all.find((t) => t.isBuiltin && t.name === builtin.name) ??
    all.find((t) => t.name === builtin.name);
  return copy?.id ?? null;
}

/**
 * The route "התחילו עכשיו" opens for a pick. Never rejects and never hangs: a
 * failed or slow template lookup lands on home, which still has the guided
 * first-run surface.
 */
export async function routeForPick(pick: FirstWorkoutPick): Promise<string> {
  if (pick.kind === 'cardio') return `/cardio/live?activity=${pick.activity}`;
  try {
    const id = await Promise.race([
      resolveStoredTemplateId(pick),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), RESOLVE_WAIT_MS)),
    ]);
    return id ? `/workout/${encodeURIComponent(id)}` : '/';
  } catch {
    return '/';
  }
}
