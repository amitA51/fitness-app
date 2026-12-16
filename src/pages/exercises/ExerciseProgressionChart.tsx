import { Minus, TrendingDown, TrendingUp, Trophy } from 'lucide-react';
import { memo, useId, useMemo } from 'react';
import { fmtDate } from '../../utils/dateUtils';
import { cn } from '../../utils/styles';
import { type ExerciseHistorySummary, formatWeight } from './catalogIndex';
import {
  SPARKLINE_PAD_X,
  SPARKLINE_PAD_Y,
  buildSparklineGeometry,
  computeProgressionDelta,
} from './exerciseProgressionMath';
import './exercisesPage.css';

interface ExerciseProgressionChartProps {
  history: ExerciseHistorySummary;
  exerciseName: string;
}

export const ExerciseProgressionChart = memo(function ExerciseProgressionChart({
  history,
  exerciseName,
}: ExerciseProgressionChartProps) {
  const reactId = useId();
  const gradientId = `ex-prog-grad-${reactId}`;

  const delta = useMemo(() => computeProgressionDelta(history.progression), [history.progression]);

  const geometry = useMemo(
    () => buildSparklineGeometry(history.progression),
    [history.progression]
  );

  const maxWeightKg = history.maxWeight?.weight ?? history.bestWeighted?.weight ?? null;

  const sparklineAriaLabel = delta
    ? `מגמת 1RM משוער ב${exerciseName}: מ־${formatWeight(delta.first.e1RM)} ק״ג ל־${formatWeight(delta.latest.e1RM)} ק״ג (${delta.signedText} ק״ג על פני ${history.progression.length} אימונים)`
    : `מגמת 1RM משוער ב${exerciseName}`;

  const latestPoint =
    geometry.points.length > 0 ? geometry.points[geometry.points.length - 1] : undefined;

  return (
    <div className="flex flex-col gap-3">
      {/* Personal Best KPI Strip */}
      {history.bestWeighted ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5" aria-label="מדדי שיא אישיים">
          <div className="ex-history-kpi flex flex-col gap-1 p-3">
            <span className="ex-history-kpi-label text-xs font-semibold">משוער 1RM</span>
            <strong className="ex-history-kpi-val--accent text-lg font-bold leading-tight">
              <span dir="ltr" className="kinetic-number">
                {Math.round(history.bestWeighted.e1RM)}
              </span>{' '}
              <span className="ex-muted-unit text-xs">ק״ג</span>
            </strong>
          </div>

          <div className="ex-history-kpi flex flex-col gap-1 p-3">
            <span className="ex-history-kpi-label text-xs font-semibold">שיא משקל</span>
            <strong className="ex-history-kpi-val text-lg font-bold leading-tight">
              <span dir="ltr" className="kinetic-number">
                {maxWeightKg !== null ? formatWeight(maxWeightKg) : '-'}
              </span>{' '}
              <span className="ex-muted-unit text-xs">ק״ג</span>
            </strong>
          </div>

          <div className="ex-history-kpi flex flex-col gap-1 p-3">
            <span className="ex-history-kpi-label inline-flex items-center gap-1 text-xs font-semibold">
              <Trophy size={12} aria-hidden="true" className="ex-card-pr-icon shrink-0" />
              <span>סט חזק ביותר</span>
            </span>
            <strong className="ex-history-kpi-val text-lg font-bold leading-tight">
              <span dir="ltr" className="kinetic-number">
                {formatWeight(history.bestWeighted.weight)}×{history.bestWeighted.reps}
              </span>{' '}
              <span className="ex-muted-unit text-xs">ק״ג</span>
            </strong>
          </div>

          <div className="ex-history-kpi flex flex-col gap-1 p-3">
            <span className="ex-history-kpi-label text-xs font-semibold">סה״כ סטים</span>
            <strong className="ex-history-kpi-val text-lg font-bold leading-tight">
              <span dir="ltr" className="kinetic-number">
                {history.totalSets}
              </span>
            </strong>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2.5" aria-label="מדדי שיא אישיים">
          <div className="ex-history-kpi flex flex-col gap-1 p-3">
            <span className="ex-history-kpi-label inline-flex items-center gap-1 text-xs font-semibold">
              <Trophy size={12} aria-hidden="true" className="ex-card-pr-icon shrink-0" />
              <span>שיא אישי</span>
            </span>
            <strong className="ex-history-kpi-val text-lg font-bold leading-tight">
              {history.bestReps ? (
                <>
                  <span dir="ltr" className="kinetic-number">
                    {history.bestReps.reps}
                  </span>{' '}
                  <span className="ex-muted-unit text-xs">חזרות</span>
                </>
              ) : history.bestDuration ? (
                <>
                  <span dir="ltr" className="kinetic-number">
                    {history.bestDuration.duration}
                  </span>{' '}
                  <span className="ex-muted-unit text-xs">שנ׳</span>
                </>
              ) : null}
            </strong>
          </div>

          <div className="ex-history-kpi flex flex-col gap-1 p-3">
            <span className="ex-history-kpi-label text-xs font-semibold">אימונים שבוצעו</span>
            <strong className="ex-history-kpi-val--accent text-lg font-bold leading-tight">
              <span dir="ltr" className="kinetic-number">
                {history.sessionCount}
              </span>
            </strong>
          </div>

          <div className="ex-history-kpi flex flex-col gap-1 p-3">
            <span className="ex-history-kpi-label text-xs font-semibold">סה״כ סטים</span>
            <strong className="ex-history-kpi-val text-lg font-bold leading-tight">
              <span dir="ltr" className="kinetic-number">
                {history.totalSets}
              </span>
            </strong>
          </div>
        </div>
      )}

      {/* e1RM Progression Sparkline Card */}
      {delta && geometry.points.length >= 2 ? (
        <div className="ex-prog-card flex flex-col gap-2.5 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="ex-prog-title text-xs font-bold">מגמת 1RM משוער</span>

            <span
              className={cn(
                'ex-prog-delta inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold',
                `ex-prog-delta--${delta.direction}`
              )}
            >
              {delta.direction === 'up' ? (
                <TrendingUp size={13} strokeWidth={2.4} aria-hidden="true" />
              ) : delta.direction === 'down' ? (
                <TrendingDown size={13} strokeWidth={2.4} aria-hidden="true" />
              ) : (
                <Minus size={13} strokeWidth={2.4} aria-hidden="true" />
              )}
              <span dir="ltr" className="kinetic-number">
                {delta.signedText}
              </span>
              <span>ק״ג</span>
            </span>
          </div>

          <svg
            viewBox={`0 0 ${geometry.width} ${geometry.height}`}
            role="img"
            aria-label={sparklineAriaLabel}
            className="ex-prog-svg block w-full"
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--fs-accent)" stopOpacity={0.28} />
                <stop offset="100%" stopColor="var(--fs-accent)" stopOpacity={0} />
              </linearGradient>
            </defs>

            {/* Subtle top & bottom reference guide lines */}
            <line
              x1={SPARKLINE_PAD_X}
              y1={SPARKLINE_PAD_Y}
              x2={geometry.width - SPARKLINE_PAD_X}
              y2={SPARKLINE_PAD_Y}
              className="ex-prog-gridline"
              strokeDasharray="3 4"
            />
            <line
              x1={SPARKLINE_PAD_X}
              y1={geometry.height - SPARKLINE_PAD_Y}
              x2={geometry.width - SPARKLINE_PAD_X}
              y2={geometry.height - SPARKLINE_PAD_Y}
              className="ex-prog-gridline"
              strokeDasharray="3 4"
            />

            {geometry.areaPath && (
              <path d={geometry.areaPath} fill={`url(#${gradientId})`} className="ex-prog-area" />
            )}

            <path
              d={geometry.linePath}
              fill="none"
              className="ex-prog-line"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {geometry.points.slice(0, -1).map((pt) => (
              <circle key={pt.sessionId} cx={pt.x} cy={pt.y} r={2.5} className="ex-prog-dot" />
            ))}

            {latestPoint && (
              <circle
                cx={latestPoint.x}
                cy={latestPoint.y}
                r={4.25}
                className="ex-prog-dot-latest"
              />
            )}
          </svg>

          <div className="ex-prog-footer flex items-center justify-between gap-2 text-xs">
            <span>
              התחלה: {fmtDate(delta.first.date) || delta.first.date} ·{' '}
              <span dir="ltr" className="ex-prog-endpoint-val kinetic-number font-semibold">
                {formatWeight(delta.first.e1RM)}
              </span>{' '}
              <span className="ex-prog-endpoint-val font-semibold">ק״ג</span>
            </span>
            <span>
              אחרון: {fmtDate(delta.latest.date) || delta.latest.date} ·{' '}
              <span dir="ltr" className="ex-prog-endpoint-val kinetic-number font-semibold">
                {formatWeight(delta.latest.e1RM)}
              </span>{' '}
              <span className="ex-prog-endpoint-val font-semibold">ק״ג</span>
            </span>
          </div>
        </div>
      ) : history.bestWeighted && history.progression.length === 1 ? (
        <p className="ex-prog-single-hint m-0 px-3.5 py-2.5 text-xs leading-relaxed">
          נרשם אימון אחד עד כה. הוסיפו אימון נוסף כדי לראות גרף התקדמות ב־1RM משוער.
        </p>
      ) : null}
    </div>
  );
});
