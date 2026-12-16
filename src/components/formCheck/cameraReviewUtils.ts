// Pure accuracy scoring, grade labels, and report-card builders for CameraReviewCard.
import type { SetBarPathSummary } from '../../services/formCheck/barPath';
import type { FormReportCardData } from '../../services/formCheck/formReportCard';
import {
  type FormGrade,
  type SetFormRepInput,
  computeExerciseFormTrend,
  computeSetFormScore,
} from '../../services/formCheck/formScore';
import type { FormCheckEntry } from '../../services/formCheck/history';
import { estimateRirFromSlowdown } from '../../services/formCheck/report';
import { RULE } from '../../services/formCheck/rules';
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

/** Latest working entry's bar-path trajectory summary for one filmed exercise, or null. */
export function latestBarPathOf(entries: readonly FormCheckEntry[]): SetBarPathSummary | null {
  for (let i = entries.length - 1; i >= 0; i--) {
    const bp = entries[i]?.barPath;
    if (bp && bp.firstRep.points.length >= 2) return bp;
  }
  return null;
}

/** Build shareable 4:5 Obsidian Form Report Card payload from a workout exercise review. */
export function buildReviewReportCardData(
  review: ExerciseReview,
  entries: readonly FormCheckEntry[],
  accuracy: { readonly score: number; readonly grade: FormGrade } | null
): FormReportCardData {
  const working = entries.filter((e) => !e.warmup);
  const latest = working[working.length - 1];
  const repSAll = working.flatMap((e) => e.repS ?? []).filter((s) => Number.isFinite(s) && s > 0);
  const tempoAvgS =
    repSAll.length > 0
      ? Math.round((repSAll.reduce((a, b) => a + b, 0) / repSAll.length) * 100) / 100
      : null;

  const rir = review.lastTempo
    ? estimateRirFromSlowdown(Math.max(0, Math.round(review.lastTempo.slowdown * 100)))
    : null;

  const topFault = review.faults[0];
  let takeawayHe: string;
  if (topFault) {
    const rule = RULE[topFault.id];
    takeawayHe = `${rule.name} — ${rule.cue}`;
  } else if (accuracy && accuracy.score >= 90) {
    takeawayHe = 'טכניקה נקייה ויציבה לאורך כל הסטים';
  } else if (accuracy) {
    takeawayHe = 'שמרו על קצב אחיד ושליטה מלאה בטווח התנועה';
  } else {
    takeawayHe = 'נספר מהזווית שצולמה — צלמו מהצד או מלפנים לבדיקת טכניקה מלאה';
  }

  const totalReps = review.hold ? 0 : review.amounts.reduce((a, b) => a + b, 0);
  const holdSeconds = review.hold ? review.amounts.reduce((a, b) => a + b, 0) : 0;

  return {
    exerciseName: review.exercise,
    score: accuracy?.score ?? null,
    ...(review.judgedReps > 0
      ? { cleanReps: review.cleanReps, judgedReps: review.judgedReps }
      : {}),
    ...(totalReps > 0 ? { totalReps } : {}),
    ...(holdSeconds > 0 ? { holdSeconds } : {}),
    tempoAvgS,
    rirEstimateHe: rir?.rirEstimateHe ?? null,
    rirZone: rir?.zone ?? null,
    barPath: latestBarPathOf(working),
    takeawayHe,
    ...(latest?.at ? { date: latest.at } : {}),
  };
}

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
