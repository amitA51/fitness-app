// CameraReviewCard — on the workout summary: what the camera saw, per exercise.
// Sets and reps it counted, Form Accuracy Score % with an RTL-aware visual bar,
// how many reps had no remark, the faults that kept coming back, and the pace
// of the last set. Renders nothing when the camera wasn't used.
// Data: formCheck/workoutReview + formCheck/formScore (device-local history).
import { Camera, Check, CircleAlert, Timer } from 'lucide-react';
import { type ReactNode, memo, useMemo } from 'react';
import {
  type FormGrade,
  type SetFormRepInput,
  computeExerciseFormTrend,
  computeSetFormScore,
} from '../../services/formCheck/formScore';
import type { FormCheckEntry } from '../../services/formCheck/history';
import {
  type ExerciseReview,
  checksDuring,
  cleanText,
  countOnlyText,
  faultText,
  reviewChecks,
  tempoText,
} from '../../services/formCheck/workoutReview';

interface CameraReviewCardProps {
  startTime?: string;
  endTime?: string | null;
}

/** Catalog names are "עברית | English": show the Hebrew half. */
const hebrewOf = (name: string): string => name.split('|')[0]?.trim() || name;

function gradeFromScore(score: number): FormGrade {
  if (score >= 90) return 'elite';
  if (score >= 70) return 'solid';
  return 'work';
}

const GRADE_LABEL_HE: Record<FormGrade, string> = {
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
      if (e.repFaults && e.repFaults.length > 0) {
        let remainingUnclear = Math.max(0, e.unclear ?? 0);
        const unclearFlags = new Array<boolean>(e.repFaults.length).fill(false);
        for (let i = e.repFaults.length - 1; i >= 0 && remainingUnclear > 0; i--) {
          if ((e.repFaults[i]?.length ?? 0) === 0) {
            unclearFlags[i] = true;
            remainingUnclear -= 1;
          }
        }
        let sIdx = 0;
        e.repFaults.forEach((faults, i) => {
          const isUnclear = unclearFlags[i] === true;
          const durationS =
            !isUnclear && e.repS && sIdx < e.repS.length ? (e.repS[sIdx++] ?? 0) : 0;
          repInputs.push({ faults, durationS, unclear: isUnclear, judged: true });
        });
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

function Line({ icon, tone, children }: { icon: ReactNode; tone: string; children: ReactNode }) {
  return (
    <li style={{ display: 'flex', alignItems: 'flex-start', gap: 8, color: 'var(--fs-ink)' }}>
      <span
        aria-hidden
        style={{ color: tone, flexShrink: 0, marginTop: 2, display: 'inline-flex' }}
      >
        {icon}
      </span>
      <span>{children}</span>
    </li>
  );
}

function ExerciseBlock({
  review,
  entries,
  separated,
}: {
  review: ExerciseReview;
  entries: readonly FormCheckEntry[];
  separated: boolean;
}) {
  const n = review.amounts.length;
  const clean = cleanText(review);
  const tempo = tempoText(review);
  const countOnly = countOnlyText(review);
  const accuracy = useMemo(() => exerciseAccuracyScore(review, entries), [review, entries]);
  const title = hebrewOf(review.exercise);

  const isWork = accuracy?.grade === 'work';
  const badgeTextColor = isWork ? 'var(--atmo-strength-text)' : 'var(--fs-accent-text)';
  const badgeBg = isWork
    ? 'color-mix(in srgb, var(--fs-warn) 14%, transparent)'
    : 'color-mix(in srgb, var(--fs-accent) 14%, transparent)';
  const badgeBorder = isWork
    ? 'color-mix(in srgb, var(--fs-warn) 34%, transparent)'
    : 'color-mix(in srgb, var(--fs-accent) 34%, transparent)';
  const barFillColor = isWork ? 'var(--fs-warn)' : 'var(--fs-accent)';

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        ...(separated
          ? { paddingTop: 14, borderTop: '1px solid var(--color-separator)' }
          : undefined),
      }}
    >
      {/* Title + Form Accuracy Score badge */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
          <h4
            style={{
              margin: 0,
              fontFamily: 'var(--font-display)',
              fontWeight: 700,
              fontSize: 16,
              lineHeight: 1.25,
              color: 'var(--fs-ink)',
            }}
          >
            {title}
          </h4>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--fs-muted)' }}>
            {n === 1 ? 'סט אחד' : `${n} סטים`}:{' '}
            <span dir="ltr" className="kinetic-number" style={{ color: 'var(--fs-ink)' }}>
              {review.amounts.join(' · ')}
            </span>{' '}
            {review.hold ? 'שניות' : 'חזרות'}
          </p>
        </div>

        {accuracy && (
          <div
            aria-label={`דיוק טכניקה ל${title}: ${accuracy.score} אחוז`}
            style={{
              display: 'inline-flex',
              alignItems: 'baseline',
              gap: 6,
              padding: '4px 10px',
              borderRadius: 'var(--radius-full)',
              background: badgeBg,
              border: `1px solid ${badgeBorder}`,
              color: badgeTextColor,
              flexShrink: 0,
              whiteSpace: 'nowrap',
            }}
          >
            <span
              dir="ltr"
              className="kinetic-number"
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 15,
                fontWeight: 800,
                lineHeight: 1.1,
              }}
            >
              {accuracy.score}%
            </span>
            <span style={{ fontSize: 11.5, fontWeight: 700 }}>
              {GRADE_LABEL_HE[accuracy.grade]}
            </span>
          </div>
        )}
      </div>

      {/* RTL-aware Form Accuracy progress bar */}
      {accuracy && (
        <div>
          <progress
            className="sr-only"
            aria-label={`ציון טכניקה ל${title}`}
            max={100}
            value={accuracy.score}
          />
          <div
            aria-hidden
            data-testid={`score-bar-${title}`}
            style={{
              width: '100%',
              height: 6,
              borderRadius: 'var(--radius-full)',
              background: 'var(--fs-surface-2)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: '100%',
                height: '100%',
                borderRadius: 'inherit',
                background: barFillColor,
                transform: `scaleX(${Math.min(1, Math.max(0, accuracy.score / 100))})`,
                transformOrigin: 'var(--progress-fill-origin-inline-start)',
              }}
            />
          </div>
        </div>
      )}

      <ul
        style={{
          margin: 0,
          padding: 0,
          listStyle: 'none',
          display: 'flex',
          flexDirection: 'column',
          gap: 5,
          fontSize: 13.5,
          lineHeight: 1.5,
        }}
      >
        {clean && (
          <Line icon={<Check size={15} strokeWidth={2.6} />} tone="var(--fs-accent-text)">
            {clean}
          </Line>
        )}
        {review.faults.slice(0, 3).map((f) => (
          <Line key={f.id} icon={<CircleAlert size={15} strokeWidth={2.4} />} tone="var(--fs-warn)">
            {faultText(review, f)}
          </Line>
        ))}
        {countOnly && (
          <Line icon={<Camera size={15} strokeWidth={2.2} />} tone="var(--fs-muted)">
            {countOnly}
          </Line>
        )}
        {tempo && (
          <Line icon={<Timer size={15} strokeWidth={2.2} />} tone="var(--fs-muted)">
            {tempo}
          </Line>
        )}
      </ul>
    </div>
  );
}

export const CameraReviewCard = memo<CameraReviewCardProps>(({ startTime, endTime }) => {
  const { reviews, byExercise } = useMemo(() => {
    const checks = checksDuring(startTime, endTime ?? null);
    const map = new Map<string, FormCheckEntry[]>();
    for (const e of checks) {
      if (e.warmup) continue;
      map.set(e.exercise, [...(map.get(e.exercise) ?? []), e]);
    }
    return { reviews: reviewChecks(checks), byExercise: map };
  }, [startTime, endTime]);

  if (!reviews.length) return null;

  return (
    <section
      dir="rtl"
      aria-labelledby="camera-review-title"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        padding: 16,
        background: 'var(--fs-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-card)',
        boxShadow: 'var(--elevation-1)',
        textAlign: 'start',
      }}
    >
      <h3
        id="camera-review-title"
        style={{
          margin: 0,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          fontFamily: 'var(--font-body)',
          fontSize: 12.5,
          fontWeight: 700,
          color: 'var(--fs-muted)',
        }}
      >
        <Camera size={15} aria-hidden style={{ color: 'var(--fs-accent-text)' }} />
        מה המצלמה ראתה
      </h3>
      {reviews.map((r, idx) => (
        <ExerciseBlock
          key={r.exercise}
          review={r}
          entries={byExercise.get(r.exercise) ?? []}
          separated={idx > 0}
        />
      ))}
    </section>
  );
});

CameraReviewCard.displayName = 'CameraReviewCard';
