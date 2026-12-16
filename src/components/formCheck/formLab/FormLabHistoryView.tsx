// FormLabHistoryView — device-local form accuracy KPIs, trend sparklines,
// session-to-session comparisons, bar-path trajectories, recurring fault
// callouts, shareable Obsidian report cards, and Practice/AI Coach CTAs.
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Download,
  Lightbulb,
  Minus,
  RotateCcw,
  Share2,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  canNativeShareFormCard,
  shareOrDownloadFormReportCard,
} from '../../../services/formCheck/formReportCard';
import type { FormTrendPoint } from '../../../services/formCheck/formScore';
import { RULE } from '../../../services/formCheck/rules';
import { BarPathPlot } from '../BarPathPlot';
import { FormComparisonCard } from './FormComparisonCard';
import {
  type ExerciseHistoryGroup,
  type OverallLabStats,
  TREND_META,
  buildHistoryReportCardData,
  formatCheckDate,
  latestGroupBarPath,
} from './formLabCatalog';
import '../formCheck.css';

/** Compact chronological score sparkline for History trend cards (LTR time axis). */
function TrendSparkline({
  points,
  isAttention,
}: {
  points: readonly FormTrendPoint[];
  isAttention: boolean;
}) {
  const gradId = useId().replace(/:/g, '');
  if (points.length < 2) return null;

  const w = 160;
  const h = 36;
  const padX = 5;
  const padY = 5;
  const spanX = w - padX * 2;
  const spanY = h - padY * 2;
  const recent = points.slice(-10);
  const coords = recent.map((p, idx) => {
    const x = padX + (recent.length > 1 ? (idx / (recent.length - 1)) * spanX : spanX / 2);
    const y = padY + (1 - Math.min(100, Math.max(0, p.score)) / 100) * spanY;
    return { x, y };
  });
  const lineD = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const first = coords[0];
  const last = coords[coords.length - 1];
  if (!first || !last) return null;
  const areaD = `${lineD} L ${last.x.toFixed(1)} ${h} L ${first.x.toFixed(1)} ${h} Z`;
  const strokeColor = isAttention ? 'var(--fs-warn)' : 'var(--fs-accent)';

  return (
    <div dir="ltr" aria-hidden="true" style={{ width: '100%', height: h }}>
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${w} ${h}`}
        preserveAspectRatio="none"
        width="100%"
        height={h}
        style={{ display: 'block', overflow: 'visible' }}
      >
        <defs>
          <linearGradient id={`spark-${gradId}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.24" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={areaD} fill={`url(#spark-${gradId})`} />
        <path
          d={lineD}
          fill="none"
          stroke={strokeColor}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
        <circle cx={last.x} cy={last.y} r={3.2} fill={strokeColor} />
      </svg>
    </div>
  );
}

interface HistoryExerciseCardProps {
  group: ExerciseHistoryGroup;
  onPracticeAgain: (group: ExerciseHistoryGroup) => void;
  onAskCoach: (group: ExerciseHistoryGroup) => void;
}

const HistoryExerciseCard = memo<HistoryExerciseCardProps>(
  ({ group, onPracticeAgain, onAskCoach }) => {
    const { trend } = group;
    const score = trend.latestScore;
    const isAttention = score !== null && score < 70;
    const trendMeta = TREND_META[trend.direction];
    const topFaultRule = trend.topFault ? RULE[trend.topFault.id] : null;
    const dateLabel = formatCheckDate(group.latestAt);
    const cleanPct = trend.cleanRepRate !== null ? Math.round(trend.cleanRepRate * 100) : null;
    const latestBarPath = useMemo(() => latestGroupBarPath(group), [group]);
    const canNativeShare = useMemo(() => canNativeShareFormCard(), []);

    const [exportState, setExportState] = useState<'idle' | 'busy' | 'shared' | 'downloaded'>(
      'idle'
    );
    const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(
      () => () => {
        if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
      },
      []
    );

    const handleShareReport = useCallback(async () => {
      if (exportState === 'busy') return;
      setExportState('busy');
      const payload = buildHistoryReportCardData(group);
      const result = await shareOrDownloadFormReportCard(payload);
      if (result === 'shared' || result === 'downloaded') {
        setExportState(result);
        if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
        resetTimerRef.current = setTimeout(() => setExportState('idle'), 2600);
      } else {
        setExportState('idle');
      }
    }, [exportState, group]);

    const shareLabel =
      exportState === 'shared'
        ? 'הדוח שותף'
        : exportState === 'downloaded'
          ? 'הדוח הורד'
          : canNativeShare
            ? 'שיתוף דוח'
            : 'הורדת דוח';

    return (
      <article className="card flex flex-col justify-between gap-4">
        <div className="flex flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-0.5 min-w-0 text-start">
              <h3
                style={{
                  margin: 0,
                  fontFamily: 'var(--font-display)',
                  fontWeight: 700,
                  fontSize: '1.125rem',
                  lineHeight: 1.25,
                  color: 'var(--fs-ink)',
                }}
              >
                {group.titleHe}
              </h3>
              <div
                className="flex flex-wrap items-center gap-1.5 text-xs"
                style={{ color: 'var(--fs-muted)' }}
              >
                <span>
                  {group.entries.length === 1 ? 'סט אחד' : `${group.entries.length} סטים`}
                </span>
                {dateLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span dir="ltr" className="kinetic-number">
                      {dateLabel}
                    </span>
                  </>
                )}
              </div>
            </div>

            {score !== null ? (
              <span
                dir="ltr"
                className="kinetic-number shrink-0 inline-flex items-center rounded-full px-3 py-1 font-bold"
                aria-label={`דיוק טכניקה אחרון ב${group.titleHe}: ${score} אחוז`}
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '1rem',
                  background: isAttention
                    ? 'color-mix(in srgb, var(--fs-warn) 14%, transparent)'
                    : 'color-mix(in srgb, var(--fs-accent) 14%, transparent)',
                  border: `1px solid ${
                    isAttention
                      ? 'color-mix(in srgb, var(--fs-warn) 34%, transparent)'
                      : 'color-mix(in srgb, var(--fs-accent) 34%, transparent)'
                  }`,
                  color: isAttention ? 'var(--atmo-strength-text)' : 'var(--fs-accent-text)',
                }}
              >
                {score}%
              </span>
            ) : (
              <span
                className="shrink-0 inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold"
                style={{ background: 'var(--fs-surface-2)', color: 'var(--fs-muted)' }}
              >
                ספירה בלבד
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap"
              style={{
                background:
                  trendMeta.tone === 'good'
                    ? 'color-mix(in srgb, var(--fs-accent) 14%, transparent)'
                    : trendMeta.tone === 'attention'
                      ? 'color-mix(in srgb, var(--fs-warn) 14%, transparent)'
                      : 'var(--fs-surface-2)',
                color:
                  trendMeta.tone === 'good'
                    ? 'var(--fs-accent-text)'
                    : trendMeta.tone === 'attention'
                      ? 'var(--atmo-strength-text)'
                      : 'var(--fs-muted)',
              }}
            >
              {trend.direction === 'improving' && <TrendingUp size={13} aria-hidden="true" />}
              {trend.direction === 'declining' && <TrendingDown size={13} aria-hidden="true" />}
              {(trend.direction === 'steady' || trend.direction === 'insufficient') && (
                <Minus size={13} aria-hidden="true" />
              )}
              <span>{trendMeta.label}</span>
              {trend.deltaScore !== null && trend.deltaScore !== 0 && (
                <span dir="ltr" className="kinetic-number">
                  {trend.deltaScore > 0 ? `+${trend.deltaScore}%` : `${trend.deltaScore}%`}
                </span>
              )}
            </span>

            {cleanPct !== null && (
              <span className="text-xs font-semibold" style={{ color: 'var(--fs-muted)' }}>
                חזרות נקיות:{' '}
                <span dir="ltr" className="kinetic-number" style={{ color: 'var(--fs-ink)' }}>
                  {cleanPct}%
                </span>
              </span>
            )}
          </div>

          {trend.points.length >= 2 && (
            <TrendSparkline points={trend.points} isAttention={isAttention} />
          )}

          {score !== null && (
            <div>
              <progress
                className="sr-only"
                aria-label={`דיוק טכניקה ב${group.titleHe}`}
                max={100}
                value={score}
              />
              <div aria-hidden="true" className="fc-score-track" style={{ height: 8 }}>
                <div
                  data-testid={`trend-bar-${group.titleHe}`}
                  className={`fl-trend-bar-fill ${isAttention ? 'fl-trend-bar-fill--attention' : ''}`.trim()}
                  style={{
                    transform: `scaleX(${Math.min(1, Math.max(0, score / 100))})`,
                    transformOrigin: 'var(--progress-fill-origin-inline-start)',
                  }}
                />
              </div>
            </div>
          )}

          {group.entries.length >= 2 && (
            <FormComparisonCard entries={group.entries} exerciseTitleHe={group.titleHe} />
          )}

          {latestBarPath && <BarPathPlot summary={latestBarPath} variant="card" />}

          {topFaultRule && trend.topFault ? (
            <div
              className="flex flex-col gap-1.5 rounded-[14px] p-3 text-start"
              style={{
                background: 'color-mix(in srgb, var(--fs-warn) 10%, var(--fs-surface-2))',
                border: '1px solid color-mix(in srgb, var(--fs-warn) 28%, transparent)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="inline-flex items-center gap-1.5 text-sm font-bold"
                  style={{ color: 'var(--fs-ink)' }}
                >
                  <AlertTriangle
                    size={15}
                    aria-hidden="true"
                    style={{ color: 'var(--fs-warn)', flexShrink: 0 }}
                  />
                  <span>{topFaultRule.name}</span>
                </span>
                <span
                  className="text-xs font-semibold whitespace-nowrap"
                  style={{ color: 'var(--atmo-strength-text)' }}
                >
                  {trend.topFault.count === 1 ? (
                    'פעם אחת'
                  ) : (
                    <>
                      <span dir="ltr" className="kinetic-number">
                        {trend.topFault.count}
                      </span>{' '}
                      פעמים
                    </>
                  )}
                </span>
              </div>
              <p
                style={{
                  margin: 0,
                  fontSize: '0.8125rem',
                  lineHeight: 1.45,
                  color: 'var(--fs-muted)',
                }}
              >
                {topFaultRule.why}
              </p>
              {topFaultRule.fix && (
                <div className="fc-fix-drill fc-fix-drill--card">
                  <Lightbulb
                    size={14}
                    strokeWidth={2.2}
                    aria-hidden="true"
                    className="fc-fix-drill-icon"
                  />
                  <span>
                    <strong className="fc-fix-drill-label">איך לתקן בסט הבא:</strong>{' '}
                    {topFaultRule.fix}
                  </span>
                </div>
              )}
            </div>
          ) : score !== null ? (
            <div
              className="inline-flex items-center gap-2 text-xs font-semibold"
              style={{ color: 'var(--fs-accent-text)' }}
            >
              <CheckCircle2 size={15} aria-hidden="true" />
              <span>לא זוהו תקלות חוזרות בבדיקות האחרונות</span>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={() => onPracticeAgain(group)}
            className="btn btn-primary btn-sm flex-1 min-w-[132px] whitespace-nowrap fc-btn-press"
            style={{ minHeight: 44, fontSize: '0.875rem', paddingInline: 12 }}
          >
            <RotateCcw size={15} aria-hidden="true" />
            <span>תרגול חוזר</span>
          </button>

          <button
            type="button"
            onClick={() => onAskCoach(group)}
            className="btn btn-secondary btn-sm flex-1 min-w-[132px] whitespace-nowrap fc-btn-press"
            style={{ minHeight: 44, fontSize: '0.875rem', paddingInline: 12 }}
          >
            <Sparkles size={15} aria-hidden="true" />
            <span>שאלו את מאמן ה־AI</span>
          </button>

          <button
            type="button"
            onClick={() => void handleShareReport()}
            disabled={exportState === 'busy'}
            aria-label={`${canNativeShare ? 'שיתוף' : 'הורדת'} דוח טכניקה ב${group.titleHe}`}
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
      </article>
    );
  }
);

HistoryExerciseCard.displayName = 'HistoryExerciseCard';

interface FormLabHistoryViewProps {
  hasError: boolean;
  historyGroups: readonly ExerciseHistoryGroup[];
  overallStats: OverallLabStats;
  onRefresh: () => void;
  onStartFirstCheck: () => void;
  onPracticeAgain: (group: ExerciseHistoryGroup) => void;
  onAskCoach: (group: ExerciseHistoryGroup) => void;
}

export const FormLabHistoryView = memo<FormLabHistoryViewProps>(
  ({
    hasError,
    historyGroups,
    overallStats,
    onRefresh,
    onStartFirstCheck,
    onPracticeAgain,
    onAskCoach,
  }) => {
    if (hasError) {
      return (
        <div className="card flex flex-col items-center text-center gap-3 py-8">
          <AlertTriangle size={28} aria-hidden="true" style={{ color: 'var(--fs-warn)' }} />
          <p style={{ margin: 0, fontSize: '0.9375rem', color: 'var(--fs-ink)' }}>
            לא ניתן היה לטעון את היסטוריית הטכניקה
          </p>
          <button
            type="button"
            onClick={onRefresh}
            className="btn btn-primary btn-sm whitespace-nowrap fc-btn-press"
          >
            ניסיון חוזר
          </button>
        </div>
      );
    }

    if (historyGroups.length === 0) {
      return (
        <section
          aria-label="היסטוריית טכניקה ריקה"
          className="card flex flex-col items-center text-center gap-4 py-10 px-6"
        >
          <div
            className="inline-flex items-center justify-center rounded-full"
            style={{
              width: 56,
              height: 56,
              background: 'color-mix(in srgb, var(--atmo-readiness-accent) 14%, transparent)',
              border: '1px solid color-mix(in srgb, var(--atmo-readiness-accent) 32%, transparent)',
              color: 'var(--atmo-readiness-text)',
            }}
          >
            <Camera size={26} aria-hidden="true" />
          </div>
          <div className="flex flex-col gap-1.5 max-w-sm">
            <h2
              style={{
                margin: 0,
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontSize: '1.25rem',
                color: 'var(--fs-ink)',
              }}
            >
              עדיין אין בדיקות טכניקה שמורות
            </h2>
            <p
              style={{
                margin: 0,
                fontSize: '0.9375rem',
                lineHeight: 1.5,
                color: 'var(--fs-muted)',
              }}
            >
              צילום סט חי או ניתוח סרטון מהגלריה ישמרו כאן ציוני דיוק, מגמות שיפור ותקלות חוזרות,
              והכול נשמר מקומית במכשיר.
            </p>
          </div>
          <button
            type="button"
            onClick={onStartFirstCheck}
            className="btn btn-primary whitespace-nowrap fc-btn-press"
            style={{ minHeight: 48, fontSize: '0.9375rem', fontWeight: 700 }}
          >
            <Camera size={18} aria-hidden="true" />
            <span>התחלת בדיקת טכניקה ראשונה</span>
          </button>
        </section>
      );
    }

    return (
      <>
        <section aria-label="סיכום בדיקות טכניקה" className="atmo-kpi-tray">
          <div className="atmo-kpi-cell text-start">
            <span className="text-xs font-semibold" style={{ color: 'var(--fs-muted)' }}>
              סטים שצולמו
            </span>
            <span
              dir="ltr"
              className="kinetic-number"
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '1.5rem',
                fontWeight: 700,
                lineHeight: 1.1,
                color: 'var(--fs-ink)',
              }}
            >
              {overallStats.totalSets}
            </span>
          </div>

          <div className="atmo-kpi-cell text-start">
            <span className="text-xs font-semibold" style={{ color: 'var(--fs-muted)' }}>
              דיוק ממוצע
            </span>
            <span
              dir="ltr"
              className="kinetic-number"
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '1.5rem',
                fontWeight: 700,
                lineHeight: 1.1,
                color:
                  overallStats.averageScore !== null && overallStats.averageScore < 70
                    ? 'var(--atmo-strength-text)'
                    : 'var(--fs-accent-text)',
              }}
            >
              {overallStats.averageScore !== null ? `${overallStats.averageScore}%` : '—'}
            </span>
          </div>

          <div className="atmo-kpi-cell text-start">
            <span className="text-xs font-semibold" style={{ color: 'var(--fs-muted)' }}>
              חזרות נקיות
            </span>
            <span
              dir="ltr"
              className="kinetic-number"
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '1.5rem',
                fontWeight: 700,
                lineHeight: 1.1,
                color: 'var(--fs-ink)',
              }}
            >
              {overallStats.cleanRepRatePct !== null ? `${overallStats.cleanRepRatePct}%` : '—'}
            </span>
          </div>
        </section>

        <section
          aria-label="מגמות דיוק לפי תרגיל"
          className="grid grid-cols-1 md:grid-cols-2 gap-4"
        >
          {historyGroups.map((group) => (
            <HistoryExerciseCard
              key={group.key}
              group={group}
              onPracticeAgain={onPracticeAgain}
              onAskCoach={onAskCoach}
            />
          ))}
        </section>
      </>
    );
  }
);

FormLabHistoryView.displayName = 'FormLabHistoryView';
