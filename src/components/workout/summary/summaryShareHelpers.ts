import { translateMuscle } from '../../../constants/muscleNames';
import type { WorkoutSession } from '../../../types';
import { HE_NOUNS, pluralizeHe } from '../../../utils/pluralizeHe';
import { formatDuration } from '../../../utils/workoutFormatters';
import type { WorkoutShareStats } from '../../../utils/workoutShareCard';
import type { ComputedSummaryStats } from './workoutSummaryStats';

export function extractWorkedMuscles(exercises: WorkoutSession['exercises'] | undefined): string[] {
  const set = new Set<string>();
  for (const ex of exercises ?? []) {
    const muscle = ex.targetMuscle || ex.muscleGroup || '';
    if (muscle.length > 0) set.add(muscle);
  }
  return Array.from(set);
}

export function buildShareCardTitle(
  workedMuscles: string[],
  cardioHero: ComputedSummaryStats['cardioHero']
): string {
  const translated = new Set<string>();
  for (const muscle of workedMuscles) {
    const label = translateMuscle(muscle);
    if (label && label !== 'אחר') translated.add(label);
  }
  if (translated.size > 0) return Array.from(translated).slice(0, 2).join(' + ');
  if (cardioHero) return 'אימון אירובי';
  return 'אימון כוח';
}

export function buildSummaryShareText(
  stats: ComputedSummaryStats,
  prsCount: number,
  streakMilestone: number | null,
  topLift: WorkoutShareStats['topLift']
): string {
  const liftReceipt =
    stats.totalVolume > 0
      ? ` · ${stats.totalVolume.toLocaleString()} ק״ג · ${pluralizeHe(stats.totalSets, HE_NOUNS.set)}`
      : '';
  const receipt = `אימון · ${formatDuration(stats.durationSec)}${liftReceipt}${
    stats.cardioReceipt ? ` · ${stats.cardioReceipt}` : ''
  }`;

  let headline: string | null = null;
  if (prsCount > 0) {
    headline = `${prsCount} ${prsCount === 1 ? 'שיא חדש' : 'שיאים חדשים'}`;
  } else if (streakMilestone !== null) {
    headline = `${streakMilestone} ימי אימון ברצף`;
  } else if (topLift) {
    headline = `${topLift.exerciseName} · ${topLift.weight} ק״ג × ${topLift.reps}`;
  }

  return headline ? `${headline}\n${receipt}` : receipt;
}
