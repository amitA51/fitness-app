// CameraReviewCard — on the workout summary: what the camera saw, per exercise.
// Sets and reps it counted, Form Accuracy Score % with an RTL-aware visual bar,
// how many reps had no remark, recurring faults, last-set tempo, Bar Path plot,
// and 1-tap shareable 4:5 Obsidian Form Report Card.
// Pure scoring helpers live in `cameraReviewUtils.ts` for clean Fast Refresh.
import { Camera, Check, CircleAlert, Download, Lightbulb, Share2, Timer } from 'lucide-react';
import { type ReactNode, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  canNativeShareFormCard,
  shareOrDownloadFormReportCard,
} from '../../services/formCheck/formReportCard';
import type { FormCheckEntry } from '../../services/formCheck/history';
import { RULE } from '../../services/formCheck/rules';
import {
  type ExerciseReview,
  checksDuring,
  cleanText,
  countOnlyText,
  faultText,
  reviewChecks,
  tempoText,
} from '../../services/formCheck/workoutReview';
import { BarPathPlot } from './BarPathPlot';
import {
  GRADE_LABEL_HE,
  buildReviewReportCardData,
  exerciseAccuracyScore,
  latestBarPathOf,
} from './cameraReviewUtils';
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

function FaultLine({ text, fix }: { text: string; fix: string }) {
  return (
    <li className="fc-review-fault-item">
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, color: 'var(--fs-ink)' }}>
        <span
          aria-hidden
          style={{ color: 'var(--fs-warn)', flexShrink: 0, marginTop: 2, display: 'inline-flex' }}
        >
          <CircleAlert size={15} strokeWidth={2.4} />
        </span>
        <span>{text}</span>
      </div>
      {fix && (
        <p className="fc-fix-drill">
          <Lightbulb size={13} strokeWidth={2.2} aria-hidden className="fc-fix-drill-icon" />
          <span>
            <strong className="fc-fix-drill-label">איך לתקן:</strong> {fix}
          </span>
        </p>
      )}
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
  const barPath = useMemo(() => latestBarPathOf(entries), [entries]);
  const canNativeShare = useMemo(() => canNativeShareFormCard(), []);
  const [exportStatus, setExportStatus] = useState<'idle' | 'busy' | 'shared' | 'downloaded'>(
    'idle'
  );
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const title = hebrewOf(review.exercise);
  const isWork = accuracy?.grade === 'work';

  useEffect(
    () => () => {
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    },
    []
  );

  const handleShareReport = useCallback(async () => {
    if (exportStatus === 'busy') return;
    setExportStatus('busy');
    const payload = buildReviewReportCardData(review, entries, accuracy);
    const result = await shareOrDownloadFormReportCard(payload);
    if (result === 'shared' || result === 'downloaded') {
      setExportStatus(result);
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
      resetTimerRef.current = setTimeout(() => setExportStatus('idle'), 2600);
    } else {
      setExportStatus('idle');
    }
  }, [accuracy, entries, exportStatus, review]);

  const shareLabel =
    exportStatus === 'shared'
      ? 'הדוח שותף'
      : exportStatus === 'downloaded'
        ? 'הדוח הורד'
        : canNativeShare
          ? 'שיתוף דוח טכניקה'
          : 'הורדת דוח טכניקה';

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
          <FaultLine key={f.id} text={faultText(review, f)} fix={RULE[f.id].fix} />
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

      {barPath && <BarPathPlot summary={barPath} variant="card" />}

      <div className="fc-review-actions">
        <button
          type="button"
          onClick={() => void handleShareReport()}
          disabled={exportStatus === 'busy'}
          aria-label={`${canNativeShare ? 'שיתוף' : 'הורדת'} דוח טכניקה ל${title}`}
          className="fc-btn-press fc-share-report-btn"
        >
          {canNativeShare ? (
            <Share2 size={15} aria-hidden="true" />
          ) : (
            <Download size={15} aria-hidden="true" />
          )}
          <span>{shareLabel}</span>
        </button>
      </div>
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
