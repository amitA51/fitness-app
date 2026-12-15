import { translateMuscle } from '../../constants/muscleNames';
import type { MuscleGroupLastTrained } from '../../hooks/fitness/insightsAggregator';
import { computeMuscleRecovery } from '../../services/analytics/muscleRecovery';
import type { TrainingLoadRecommendation } from '../../services/trainingLoadService';
import type { PersonalRecord, WorkoutSession } from '../../types';
import { displayExerciseName } from './homeStats';

export const RECOMMENDATION_SHORT_HE: Record<TrainingLoadRecommendation, string> = {
  push: 'מוכנים להעלות עומס',
  maintain: 'מוכנים לשמור על הקצב',
  deload: 'מומלץ עומס קל יותר',
  rest: 'מומלץ יום מנוחה',
};

export interface TopReadySummary {
  names: string[];
  label: string;
  score: number;
  low: boolean;
}

export interface MuscleReadinessChip {
  label: string;
  daysSince: number;
}

export function deriveTopReadySummary(
  completedSessions: readonly WorkoutSession[] | undefined
): TopReadySummary | null {
  if (!completedSessions || completedSessions.length === 0) return null;
  const muscleRecovery = computeMuscleRecovery(completedSessions as WorkoutSession[]);
  const names = muscleRecovery.readyToTrain.slice(0, 3).map((m) => m.nameHe);
  return {
    names,
    label: names.length > 0 ? `מוכנים היום: ${names.join(' · ')}` : 'מוכנות שרירים · יום התאוששות',
    score: muscleRecovery.overallScore,
    low: muscleRecovery.overallScore < 55,
  };
}

export function deriveTopPRs(allPRs: readonly PersonalRecord[]): PersonalRecord[] {
  const sorted = allPRs.slice();
  sorted.sort((a, b) => {
    const timeDiff = new Date(b.date).getTime() - new Date(a.date).getTime();
    if (timeDiff !== 0) return timeDiff;
    return b.weight - a.weight;
  });
  const seen = new Set<string>();
  const unique: PersonalRecord[] = [];
  for (const pr of sorted) {
    const key = displayExerciseName(pr.exerciseName).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(pr);
    if (unique.length >= 2) break;
  }
  return unique;
}

export function deriveMuscleReadinessLists(muscleGroups: readonly MuscleGroupLastTrained[]): {
  readyMuscles: MuscleReadinessChip[];
  recoveringMuscles: MuscleReadinessChip[];
} {
  const seenReady = new Set<string>();
  const ready: MuscleReadinessChip[] = [];
  const sortedDesc = muscleGroups.slice();
  sortedDesc.sort((a, b) => b.daysSince - a.daysSince);

  for (const mg of sortedDesc) {
    if (mg.daysSince < 3) continue;
    const label = translateMuscle(mg.muscle);
    if (label === 'קרדיו' || label === 'אחר' || seenReady.has(label)) continue;
    seenReady.add(label);
    ready.push({ label, daysSince: mg.daysSince });
    if (ready.length >= 4) break;
  }

  const seenRecovering = new Set<string>();
  const recovering: MuscleReadinessChip[] = [];
  const sortedAsc = muscleGroups.slice();
  sortedAsc.sort((a, b) => a.daysSince - b.daysSince);

  for (const mg of sortedAsc) {
    if (mg.daysSince < 0 || mg.daysSince > 1) continue;
    const label = translateMuscle(mg.muscle);
    if (label === 'קרדיו' || label === 'אחר' || seenReady.has(label) || seenRecovering.has(label)) {
      continue;
    }
    seenRecovering.add(label);
    recovering.push({ label, daysSince: mg.daysSince });
    if (recovering.length >= 4) break;
  }

  return { readyMuscles: ready, recoveringMuscles: recovering };
}
