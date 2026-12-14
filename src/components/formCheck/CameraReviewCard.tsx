// CameraReviewCard — on the workout summary: what the camera saw, per exercise.
// Sets and reps it counted, how many reps had no remark, the faults that kept
// coming back, and the pace of the last set. Renders nothing when the camera
// wasn't used. Data: formCheck/workoutReview (device-local history).
import { Camera, Check, CircleAlert, Timer } from 'lucide-react';
import { type ReactNode, memo, useMemo } from 'react';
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

function ExerciseBlock({ review }: { review: ExerciseReview }) {
  const n = review.amounts.length;
  const clean = cleanText(review);
  const tempo = tempoText(review);
  const countOnly = countOnlyText(review);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <h4
        style={{
          margin: 0,
          fontFamily: 'var(--font-display)',
          fontWeight: 700,
          fontSize: 15,
          color: 'var(--fs-ink)',
        }}
      >
        {hebrewOf(review.exercise)}
      </h4>
      <p style={{ margin: 0, fontSize: 13.5, color: 'var(--fs-muted)' }}>
        {n === 1 ? 'סט אחד' : `${n} סטים`}:{' '}
        <span dir="ltr" className="kinetic-number" style={{ color: 'var(--fs-ink)' }}>
          {review.amounts.join(' · ')}
        </span>{' '}
        {review.hold ? 'שניות' : 'חזרות'}
      </p>
      <ul
        style={{
          margin: 0,
          padding: 0,
          listStyle: 'none',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          fontSize: 13.5,
          lineHeight: 1.5,
        }}
      >
        {clean && (
          <Line icon={<Check size={15} strokeWidth={2.6} />} tone="var(--fs-accent)">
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
  const reviews = useMemo(
    () => reviewChecks(checksDuring(startTime, endTime ?? null)),
    [startTime, endTime]
  );
  if (!reviews.length) return null;
  return (
    <section
      aria-labelledby="camera-review-title"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        padding: 16,
        background: 'var(--fs-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: '20px 14px 20px 14px',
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
        <Camera size={15} aria-hidden />
        מה המצלמה ראתה
      </h3>
      {reviews.map((r) => (
        <ExerciseBlock key={r.exercise} review={r} />
      ))}
      <p style={{ margin: 0, fontSize: 12.5, color: 'var(--fs-muted)' }}>
        הסיכום החכם של האימון מתייחס גם לנתונים האלה.
      </p>
    </section>
  );
});

CameraReviewCard.displayName = 'CameraReviewCard';
