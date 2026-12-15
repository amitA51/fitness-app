// Pure accuracy scoring & grade label helpers for CameraReviewCard.
import {
  type FormGrade,
  type SetFormRepInput,
  computeExerciseFormTrend,
  computeSetFormScore,
} from '../../services/formCheck/formScore';
import type { FormCheckEntry } from '../../services/formCheck/history';
import type { ExerciseReview } from '../../services/formCheck/workoutReview';

export function gradeFromScore(score: number): FormGrade {
  if (score >= 90) return 'elite';
  if (score >= 70) return 'solid';
  return 'work';
}

export const GRADE_LABEL_HE: Record<FormGrade, string> = {
  elite: 'נקייה',
  solid: 'יציבה',
  work: 'לשיפור',
};

/**
 * Compute deterministic 0–100 Form Accuracy Score for one filmed exercise's
 * working sets in this workout. Returns null when technique was not judged
 * (e.g., count-only angle or all reps unclear).
 */
export function exerciseAccuracyScore(
  review: ExerciseReview,
  entries: readonly FormCheckEntry[]
): { readonly score: number; readonly grade: FormGrade } | null {
  const working = entries.filter((e) => !e.warmup && e.judged !== false);
  if (working.length === 0) return null;

  if (!review.hold) {
    const repInputs: SetFormRepInput[] = [];
    for (const e of working) {
      const repFaults = e.repFaults;
      const repCount = repFaults?.length ?? 0;
      if (repFaults && repCount > 0) {
        let remainingUnclear = Math.max(0, e.unclear ?? 0);
        const unclearFlags = new Array<boolean>(repCount).fill(false);
        for (let i = repCount - 1; i >= 0 && remainingUnclear > 0; i--) {
          if ((repFaults[i]?.length ?? 0) === 0) {
            unclearFlags[i] = true;
            remainingUnclear -= 1;
          }
        }
        const repS = e.repS;
        const repSLen = repS?.length ?? 0;
        let sIdx = 0;
        for (let i = 0; i < repCount; i++) {
          const faults = repFaults[i] ?? [];
          const isUnclear = unclearFlags[i] === true;
          const durationS = !isUnclear && repS && sIdx < repSLen ? (repS[sIdx++] ?? 0) : 0;
          repInputs.push({ faults, durationS, unclear: isUnclear, judged: true });
        }
      } else if (e.reps > 0 && e.faults.length === 0) {
        for (let i = 0; i < e.reps; i++) {
          repInputs.push({ faults: [], durationS: 0, unclear: false, judged: true });
        }
      }
    }
    if (repInputs.length > 0) {
      const res = computeSetFormScore(repInputs);
      if (res.score !== null && res.grade !== null) {
        return { score: res.score, grade: res.grade };
      }
    }
  }

  const trend = computeExerciseFormTrend(working);
  if (trend.averageScore !== null) {
    return { score: trend.averageScore, grade: gradeFromScore(trend.averageScore) };
  }

  if (!review.hold && review.judgedReps > 0) {
    const pct = Math.round((review.cleanReps / review.judgedReps) * 100);
    return { score: pct, grade: gradeFromScore(pct) };
  }

  return null;
}
