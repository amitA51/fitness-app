import {
  MUSCLE_FILTER_KEYS,
  matchesMuscleFilter,
  resolveMuscleKey,
  translateMuscle,
} from '../../constants/muscleNames';
import type { WorkoutTemplate } from '../../types';
import type { SegmentOption } from '../progress/components/SegmentedControl';
import type { TemplateViewMode } from './types';

export const springTransition = { type: 'spring' as const, stiffness: 100, damping: 20 };

export const containerVariants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.06, delayChildren: 0.1 },
  },
};

export const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  show: { opacity: 1, y: 0, transition: springTransition },
};

export const TIP_DISMISSED_KEY = 'sparkos_templates_tip_dismissed';
export const VIEW_MODE_KEY = 'sparkos_templates_view';

export const VIEW_OPTIONS: readonly SegmentOption<TemplateViewMode>[] = [
  { key: 'grid', label: 'כרטיסים' },
  { key: 'wallet', label: 'ארנק' },
];

/** Primary quick-filter muscle groups shown as 1-tap chips. */
export const QUICK_MUSCLE_KEYS = ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core'] as const;

/** Hebrew arm sub-muscles that belong under the coarse Arms ("ידיים") chip. */
const ARMS_HEBREW_MEMBERS = new Set(['ידיים', 'יד קדמית', 'יד אחורית']);

export function formatLastUsed(lastUsed: string | null): string {
  if (!lastUsed) return 'לא בוצע';
  const date = new Date(lastUsed);
  const now = new Date();
  const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return 'היום';
  if (diffDays === 1) return 'אתמול';
  if (diffDays < 7) return `לפני ${diffDays} ימים`;
  return date.toLocaleDateString('he-IL', { day: 'numeric', month: 'short' });
}

function resolveCoarseMuscleKey(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  const targetHe = translateMuscle(trimmed);
  for (const key of MUSCLE_FILTER_KEYS) {
    if (key.toLowerCase() === lower || translateMuscle(key) === targetHe) {
      return key;
    }
  }
  return null;
}

function entryMatchesMuscle(
  entry: { targetMuscle?: string; muscleGroup?: string },
  rawTarget: string,
  coarseKey: string | null,
  targetHe: string
): boolean {
  const rawKey = resolveMuscleKey(entry);
  if (!rawKey) return false;

  if (coarseKey) {
    if (matchesMuscleFilter(coarseKey, entry)) return true;
    const entryHe = translateMuscle(rawKey);
    if (entryHe === targetHe) return true;
    if (coarseKey === 'Arms' && ARMS_HEBREW_MEMBERS.has(entryHe)) return true;
    return false;
  }

  return rawKey.toLowerCase() === rawTarget.toLowerCase() || translateMuscle(rawKey) === targetHe;
}

/**
 * Matches a workout template against a muscle filter from either a URL query
 * (?muscle=חזה / ?muscle=Chest / ?muscle=יד קדמית) or a quick muscle chip.
 */
export function templateMatchesMuscle(template: WorkoutTemplate, muscleFilter: string): boolean {
  const trimmed = muscleFilter.trim();
  if (!trimmed) return true;

  const coarseKey = resolveCoarseMuscleKey(trimmed);
  const targetHe = translateMuscle(trimmed);

  const exercises = template.exercises ?? [];
  if (exercises.some((ex) => entryMatchesMuscle(ex, trimmed, coarseKey, targetHe))) {
    return true;
  }

  const muscleGroups = template.muscleGroups ?? [];
  if (
    muscleGroups.some((mg) =>
      entryMatchesMuscle({ targetMuscle: mg }, trimmed, coarseKey, targetHe)
    )
  ) {
    return true;
  }

  return false;
}

/**
 * Unique muscle groups in template order, Hebrew labels, max two shown —
 * e.g. "חזה · גב" tells the lifter what this session targets at a glance.
 * Uses a Set for O(1) deduplication.
 */
export function summarizeTemplateMuscles(template: WorkoutTemplate): string {
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const ex of template.exercises) {
    const he = translateMuscle(resolveMuscleKey(ex));
    if (he && !seen.has(he)) {
      seen.add(he);
      labels.push(he);
      if (labels.length >= 2) break;
    }
  }
  return labels.join(' · ');
}
