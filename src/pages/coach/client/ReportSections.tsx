// ============================================================================
// CLIENT PROGRESS REPORT — printable report body sections & print stylesheet
// ============================================================================

import type React from 'react';
import { Button } from '../../../components/ui/Button';
import { NUTRITION_TRAINEE_UI_ENABLED } from '../../../constants/featureFlags';
import type { DayAdherence } from '../../../services/coach/coachAnalytics';
import type { NutritionLog, PersonalRecordRow } from '../../../services/supabaseSyncMappers';
import type { BodyWeightEntry, WorkoutSession } from '../../../types';
import { InlineEmpty } from '../_shared';
import { EMPTY_DASH, formatDate } from '../_sharedUtils';
import {
  REPORT_RANGE_OPTIONS,
  type ReportDays,
  type ReportRange,
  computeCardioSummary,
  computeNutritionSummary,
  computeTrainingSummary,
  computeWeightTrend,
  filterPRsInRange,
  sparklinePoints,
} from './reportMetrics';
import { CardioTotals } from './sessionCardio';

/** How many in-range PRs the report lists before truncating (print space). */
const MAX_PR_ROWS = 12;

const RECORD_TYPE_LABEL: Record<PersonalRecordRow['recordType'], string> = {
  weight: 'משקל',
  '1rm': '1RM',
  volume: 'נפח',
  reps: 'חזרות',
};

export interface ReportData {
  clientName: string;
  coachName: string | null;
  sessions: WorkoutSession[];
  weights: BodyWeightEntry[];
  prs: PersonalRecordRow[];
  nutrition: NutritionLog[];
  calorieTarget: number | null;
  weekAdherence: DayAdherence[] | null;
}

function ReportEmptyHint({
  message,
  reportDays,
  onExpand,
}: {
  message: string;
  reportDays: ReportDays;
  onExpand: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-2">
      <InlineEmpty>{message}</InlineEmpty>
      {reportDays < 90 && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onExpand}
          className="report-no-print text-[var(--fs-accent-text)]"
        >
          הרחבת הטווח ל-90 ימים
        </Button>
      )}
    </div>
  );
}

function ReportSection({
  title,
  className = '',
  children,
}: {
  title: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className={`report-section mb-3 px-[18px] py-4 bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-[var(--radius-xl)] shadow-[var(--elevation-1)] ${className}`}
    >
      <h2 className="mt-0 mb-2.5 font-body text-xs font-bold text-[var(--fs-muted)]">{title}</h2>
      {children}
    </section>
  );
}

function ReportStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="font-body text-xs text-[var(--fs-muted)] m-0">{label}</div>
      <div className="font-display text-[22px] font-bold text-[var(--fs-heading)] text-start">
        <bdi dir="ltr" className="kinetic-number">
          {value}
        </bdi>
      </div>
    </div>
  );
}

export function ReportBody({
  data,
  range,
  reportDays,
  onChangeDays,
  notes,
  onNotesChange,
}: {
  data: ReportData;
  range: ReportRange;
  reportDays: ReportDays;
  onChangeDays: (days: ReportDays) => void;
  notes: string;
  onNotesChange: (next: string) => void;
}) {
  const training = computeTrainingSummary(data.sessions, range);
  const cardio = computeCardioSummary(data.sessions, range);
  const weightTrend = computeWeightTrend(data.weights, range);
  const prsInRange = filterPRsInRange(data.prs, range);
  const nutrition = computeNutritionSummary(data.nutrition, range, data.calorieTarget);
  const showVolume = training.totalVolume > 0 || cardio.length === 0;

  let scheduled = 0;
  let completedScheduled = 0;
  for (const d of data.weekAdherence ?? []) {
    scheduled += d.scheduled;
    completedScheduled += d.completedScheduled;
  }

  return (
    <>
      <fieldset
        aria-label="טווח הדוח"
        className="report-no-print flex items-center gap-2 mb-3 border-0 p-0 m-0"
      >
        {REPORT_RANGE_OPTIONS.map((days) => {
          const active = reportDays === days;
          return (
            <button
              key={days}
              type="button"
              aria-pressed={active}
              onClick={() => onChangeDays(days)}
              className={`focus-ring min-h-[44px] px-3.5 rounded-full font-body text-[13px] font-semibold cursor-pointer active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,border-color,transform] duration-150 ${
                active
                  ? 'border-2 border-[var(--fs-accent)] bg-[var(--nav-pill-bg)] text-[var(--nav-pill-text)]'
                  : 'border border-[var(--color-border-strong)] bg-[var(--fs-surface)] text-[var(--fs-ink)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]'
              }`}
            >
              <bdi dir="ltr">{days}</bdi> ימים
            </button>
          );
        })}
      </fieldset>

      <header className="report-section mb-3 px-[18px] py-4 bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-[var(--radius-xl)] shadow-[var(--elevation-1)]">
        <p className="m-0 font-body text-xs font-bold text-[var(--fs-muted)]">
          דוח התקדמות · <bdi dir="ltr">{reportDays}</bdi> הימים האחרונים
        </p>
        <h1 className="mt-1 mb-0.5 font-display text-[28px] font-bold text-[var(--fs-heading)]">
          <bdi>{data.clientName}</bdi>
        </h1>
        <p className="m-0 font-body text-xs text-[var(--fs-muted)]">
          תקופה:{' '}
          <bdi dir="ltr">
            {formatDate(range.from)} – {formatDate(range.to)}
          </bdi>
        </p>
        {data.coachName && (
          <p className="m-0 font-body text-xs text-[var(--fs-muted)]">
            הופק על ידי: <bdi>{data.coachName}</bdi>
          </p>
        )}
      </header>

      <ReportSection title="סיכום אימונים">
        {training.sessionCount === 0 ? (
          <ReportEmptyHint
            message={`לא נרשמו אימונים ב-${reportDays} הימים האחרונים.`}
            reportDays={reportDays}
            onExpand={() => onChangeDays(90)}
          />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <ReportStat label="אימונים" value={String(training.sessionCount)} />
              {showVolume && (
                <ReportStat
                  label="נפח כולל (ק״ג)"
                  value={Math.round(training.totalVolume).toLocaleString('he-IL')}
                />
              )}
            </div>
            {cardio.length > 0 && (
              <div className="mt-2.5">
                <CardioTotals totals={cardio} />
              </div>
            )}
            {scheduled > 0 && (
              <p className="mt-2.5 mb-0 font-body text-xs text-[var(--fs-muted)]">
                היענות לתוכנית בשבוע האחרון:{' '}
                <bdi dir="ltr">
                  {completedScheduled}/{scheduled}
                </bdi>{' '}
                אימונים מתוכננים הושלמו
              </p>
            )}
          </>
        )}
      </ReportSection>

      <ReportSection title="מגמת משקל גוף">
        {weightTrend === null ? (
          <ReportEmptyHint
            message={`לא נרשמו מדידות משקל ב-${reportDays} הימים האחרונים.`}
            reportDays={reportDays}
            onExpand={() => onChangeDays(90)}
          />
        ) : (
          <>
            <div className="grid grid-cols-3 gap-3">
              <ReportStat label="פתיחה" value={`${weightTrend.startWeight}`} />
              <ReportStat label="נוכחי" value={`${weightTrend.endWeight}`} />
              <ReportStat
                label="שינוי (ק״ג)"
                value={`${weightTrend.delta > 0 ? '+' : ''}${weightTrend.delta}`}
              />
            </div>
            {weightTrend.values.length > 1 && (
              <svg
                width="100%"
                height="64"
                viewBox="0 0 280 64"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="mt-3 block"
              >
                <polyline
                  className="report-spark"
                  points={sparklinePoints(weightTrend.values, 280, 64)}
                  fill="none"
                  stroke="var(--fs-accent)"
                  strokeWidth="2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              </svg>
            )}
          </>
        )}
      </ReportSection>

      <ReportSection title="שיאים אישיים">
        {prsInRange.length === 0 ? (
          <ReportEmptyHint
            message={`לא נרשמו שיאים אישיים ב-${reportDays} הימים האחרונים.`}
            reportDays={reportDays}
            onExpand={() => onChangeDays(90)}
          />
        ) : (
          <ul className="list-none m-0 p-0">
            {prsInRange.slice(0, MAX_PR_ROWS).map((p) => (
              <li
                key={p.id}
                className="flex items-baseline gap-2 py-1.5 border-b border-[var(--color-separator)] font-body text-sm text-[var(--fs-ink)]"
              >
                <span className="flex-1 min-w-0 font-semibold">
                  <bdi>{p.exerciseName}</bdi>
                </span>
                <span className="font-body text-xs text-[var(--fs-muted)]">
                  {RECORD_TYPE_LABEL[p.recordType]}
                </span>
                <bdi dir="ltr" className="kinetic-number text-sm">
                  {p.weight}×{p.reps}
                </bdi>
                <span className="font-body text-xs text-[var(--fs-muted)]">
                  {formatDate(p.date)}
                </span>
              </li>
            ))}
            {prsInRange.length > MAX_PR_ROWS && (
              <li className="py-1.5 font-body text-xs text-[var(--fs-muted)]">
                ועוד <bdi dir="ltr">{prsInRange.length - MAX_PR_ROWS}</bdi> שיאים בתקופה
              </li>
            )}
          </ul>
        )}
      </ReportSection>

      {NUTRITION_TRAINEE_UI_ENABLED && (
        <ReportSection title="תזונה">
          {nutrition.daysLogged === 0 ? (
            <ReportEmptyHint
              message={`לא תועדה תזונה ב-${reportDays} הימים האחרונים.`}
              reportDays={reportDays}
              onExpand={() => onChangeDays(90)}
            />
          ) : (
            <div className="grid grid-cols-3 gap-3">
              <ReportStat label="ימי תיעוד" value={String(nutrition.daysLogged)} />
              <ReportStat
                label="ממוצע קק״ל ביום"
                value={
                  nutrition.avgCalories === null
                    ? EMPTY_DASH
                    : nutrition.avgCalories.toLocaleString('he-IL')
                }
              />
              <ReportStat
                label="יעד קק״ל"
                value={
                  nutrition.targetCalories === null
                    ? EMPTY_DASH
                    : nutrition.targetCalories.toLocaleString('he-IL')
                }
              />
            </div>
          )}
        </ReportSection>
      )}

      <ReportSection
        title="הערות המאמן"
        className={notes.trim() === '' ? 'report-notes-empty' : ''}
      >
        <div className="report-notes-input">
          <label
            htmlFor="report-coach-notes"
            className="block mb-1.5 font-body text-xs text-[var(--fs-muted)]"
          >
            הערות לדוח (יודפסו כפי שנכתבו, ללא שמירה במערכת)
          </label>
          <textarea
            id="report-coach-notes"
            value={notes}
            onChange={(e) => onNotesChange(e.target.value)}
            rows={4}
            className="focus-ring w-full font-body text-sm text-[var(--fs-ink)] bg-[var(--fs-bg)] border border-[var(--color-border-strong)] rounded-[var(--radius-md)] px-2.5 py-2 resize-y"
          />
        </div>
        <div className="report-notes-print hidden whitespace-pre-wrap font-body text-sm text-[var(--fs-ink)] leading-[1.6]">
          {notes}
        </div>
      </ReportSection>
    </>
  );
}

export function PrintStyles() {
  return (
    <style>{`
      @page { size: A4; margin: 14mm; }
      @media print {
        .report-no-print { display: none !important; }
        body * { visibility: hidden; }
        .client-report, .client-report * { visibility: visible; }
        .client-report {
          position: absolute;
          top: 0;
          inset-inline: 0;
          max-width: none;
          padding: 0;
          background: #fff !important;
          color: #000 !important;
        }
        .report-section {
          break-inside: avoid;
          page-break-inside: avoid;
          background: #fff !important;
          border-color: #bbb !important;
        }
        .client-report h1,
        .client-report h2,
        .client-report p,
        .client-report div,
        .client-report span,
        .client-report li,
        .client-report bdi {
          color: #000 !important;
        }
        .report-spark { stroke: #000 !important; }
        .report-notes-input { display: none !important; }
        .report-notes-print { display: block !important; }
        .report-notes-empty { display: none !important; }
      }
    `}</style>
  );
}
