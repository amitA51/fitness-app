// CameraReviewCard — on the workout summary: what the camera saw, per exercise.
// Sets and reps it counted, Form Accuracy Score % with an RTL-aware visual bar,
// how many reps had no remark, recurring faults, and last-set tempo.
// Pure scoring helpers live in `cameraReviewUtils.ts` for clean Fast Refresh.
import { Camera, Check, CircleAlert, Timer } from 'lucide-react';
import { type ReactNode, memo, useMemo } from 'react';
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
import { GRADE_LABEL_HE, exerciseAccuracyScore } from './cameraReviewUtils';
import { hebrewOf } from './formCheckHelpers';
import './formCheck.css';

interface CameraReviewCardProps {
  startTime?: string;
  endTime?: string | null;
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

  return (
    <div className={`fc-review-block ${separated ? 'fc-review-block--separated' : ''}`.trim()}>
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
            className={`fc-review-badge ${isWork ? 'fc-review-badge--work' : ''}`.trim()}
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
            <span className="fc-review-grade">{GRADE_LABEL_HE[accuracy.grade]}</span>
          </div>
        )}
      </div>

      {accuracy && (
        <div>
          <progress
            className="sr-only"
            aria-label={`ציון טכניקה ל${title}`}
            max={100}
            value={accuracy.score}
          />
          <div aria-hidden data-testid={`score-bar-${title}`} className="fc-score-track">
            <div
              className={`fc-score-fill ${isWork ? 'fc-score-fill--work' : ''}`.trim()}
              style={{
                transform: `scaleX(${Math.min(1, Math.max(0, accuracy.score / 100))})`,
                transformOrigin: 'var(--progress-fill-origin-inline-start)',
              }}
            />
          </div>
        </div>
      )}

      <ul className="fc-review-list">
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
      const list = map.get(e.exercise);
      if (list) list.push(e);
      else map.set(e.exercise, [e]);
    }
    return { reviews: reviewChecks(checks), byExercise: map };
  }, [startTime, endTime]);

  if (!reviews.length) return null;

  return (
    <section dir="rtl" aria-labelledby="camera-review-title" className="fc-review-card">
      <h3 id="camera-review-title" className="fc-review-title">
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
