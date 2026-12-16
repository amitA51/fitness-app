// ============================================================================
// WeightSection — weight sub-area of the Body tab (MacroFactor-style EMA trend).
// ============================================================================

import { Minus, Plus, Scale, TrendingDown, TrendingUp } from 'lucide-react';
import { memo, useCallback, useMemo, useState } from 'react';
import type { GlowAreaPoint } from '../../../components/charts/GlowAreaChart';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { showToast } from '../../../components/ui/GlobalToast';
import { parseLocalDate } from '../../../services/analytics/shared';
import {
  type BodyWeightEntry,
  type WeightRateGrade,
  type WeightTrend,
  compareWeighInsNewestFirst,
  computeWeightEmaSeries,
  computeWeightRateOfChange,
  deleteBodyWeight,
} from '../../../services/bodyStatsService';
import { readAthleteProfile } from '../../../services/intelligence/profile';
import { ChartSummary, ChartSummaryNumber } from '../components/ChartSummary';
import { SectionCard } from '../components/SectionCard';
import { type SegmentOption, SegmentedControl } from '../components/SegmentedControl';
import { TrendChartCard } from '../components/TrendChartCard';
import '../progress.css';
import { DEFAULT_RANGE, RANGE_DAYS, type RangeKey } from '../progressMetrics';
import { WeightRecentHistoryCard } from './WeightRecentHistoryCard';

const RANGE_OPTIONS: readonly SegmentOption<RangeKey>[] = [
  { key: 'W', label: 'שבוע' },
  { key: 'M', label: 'חודש' },
  { key: '3M', label: '3 חוד׳' },
  { key: '6M', label: '6 חוד׳' },
  { key: 'Y', label: 'שנה' },
];

const RANGE_LABEL_HE: Record<RangeKey, string> = {
  W: 'שבוע',
  M: 'חודש',
  '3M': '3 חודשים',
  '6M': '6 חודשים',
  Y: 'שנה',
};

const RECENT_LIMIT = 15;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Resolve BMI pill ink so warning/overweight uses `--atmo-strength-text`
 * (5.25:1 on Light `--fs-surface-2`, 8.32:1 on Dark, 11.8:1 in HC) instead
 * of raw `--fs-warn` (#e26e3f, 2.52:1 in Light Mode).
 */
function bmiCategoryTextColor(color: string): string {
  if (color === 'var(--fs-warn)') return 'var(--atmo-strength-text)';
  return color;
}

function rateGradeTextColor(grade: WeightRateGrade): string {
  if (grade === 'good') return 'var(--fs-accent-text)';
  if (grade === 'attention') return 'var(--atmo-strength-text)';
  return 'var(--fs-ink)';
}

function formatShortDay(dateStr: string): string {
  const parsed = parseLocalDate(dateStr.slice(0, 10));
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' });
}

function formatFullDay(dateStr: string): string {
  const parsed = parseLocalDate(dateStr.slice(0, 10));
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('he-IL', { day: 'numeric', month: 'short', year: 'numeric' });
}

export const WeightSection = memo(function WeightSection({
  latestWeight,
  weightTrend: _weightTrend,
  bmi,
  bmiCategory,
  weightEntries,
  onAdd,
  onEditEntry,
  onDataChanged,
}: {
  latestWeight: BodyWeightEntry | null;
  weightTrend: WeightTrend | null;
  bmi: number | null;
  bmiCategory: { label: string; color: string } | null;
  weightEntries: BodyWeightEntry[];
  onAdd: () => void;
  onEditEntry?: ((entry: BodyWeightEntry) => void) | undefined;
  onDataChanged?: (() => void) | undefined;
}) {
  const [range, setRange] = useState<RangeKey>(DEFAULT_RANGE);
  const [pendingDelete, setPendingDelete] = useState<BodyWeightEntry | null>(null);
  const [deleting, setDeleting] = useState(false);

  const weightGoal = useMemo(() => readAthleteProfile().weightDirection ?? undefined, []);
  const emaSeries = useMemo(() => computeWeightEmaSeries(weightEntries), [weightEntries]);

  const rate = useMemo(
    () =>
      computeWeightRateOfChange(weightEntries, {
        windowDays: 14,
        rangeDays: RANGE_DAYS[range],
        ...(weightGoal !== undefined ? { weightGoal } : {}),
      }),
    [weightEntries, range, weightGoal]
  );

  const slicedEma = useMemo(() => {
    const todayLocal = new Date();
    todayLocal.setHours(23, 59, 59, 999);
    const cutoffMs = todayLocal.getTime() - RANGE_DAYS[range] * DAY_MS;
    return emaSeries.filter((point) => {
      const t = parseLocalDate(point.date).getTime();
      return !Number.isNaN(t) && t >= cutoffMs;
    });
  }, [emaSeries, range]);

  const emaPoints = useMemo<GlowAreaPoint[]>(
    () =>
      slicedEma.map((point) => ({
        x: formatShortDay(point.date),
        y: Number(point.trendWeight.toFixed(1)),
      })),
    [slicedEma]
  );

  const rawPoints = useMemo<GlowAreaPoint[]>(
    () =>
      slicedEma.map((point) => ({
        x: formatShortDay(point.date),
        y: point.rawWeight,
      })),
    [slicedEma]
  );

  const sliceDeltaKg = useMemo(() => {
    if (slicedEma.length < 2) return null;
    const first = slicedEma[0];
    const last = slicedEma[slicedEma.length - 1];
    if (!first || !last) return null;
    return Math.round((last.trendWeight - first.trendWeight) * 10) / 10;
  }, [slicedEma]);

  const recentEntries = useMemo(
    () => weightEntries.slice().sort(compareWeighInsNewestFirst).slice(0, RECENT_LIMIT),
    [weightEntries]
  );

  const handleConfirmDelete = useCallback(async () => {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    try {
      await deleteBodyWeight(pendingDelete.id);
      setPendingDelete(null);
      showToast('השקילה נמחקה');
      onDataChanged?.();
    } catch {
      showToast('מחיקת השקילה נכשלה. נסו שוב.', { variant: 'error' });
    } finally {
      setDeleting(false);
    }
  }, [pendingDelete, deleting, onDataChanged]);

  const heroTrendWeight = rate.trendWeight ?? latestWeight?.weight ?? null;
  const scaleDiff = rate.scaleVsTrendDiff;
  const hasMultipleDays = emaSeries.length >= 2;
  const rateTextColor = rateGradeTextColor(rate.grade);

  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-12 lg:gap-5 lg:items-start">
      <div
        className={`flex flex-col gap-4 min-w-0 ${hasMultipleDays ? 'lg:col-span-5' : 'lg:col-span-12'}`}
      >
        {latestWeight && heroTrendWeight !== null ? (
          <SectionCard style={{ padding: 20 }}>
            {bmi !== null && (
              <div className="flex items-center gap-2 flex-wrap mb-3.5">
                <span className="pg-bmi-pill">
                  <span dir="ltr" className="kinetic-number">
                    BMI {bmi}
                  </span>
                </span>
                {bmiCategory && (
                  <span
                    className="pg-bmi-cat-pill"
                    data-tone={bmiCategory.color === 'var(--fs-warn)' ? 'warn' : undefined}
                    style={{ color: bmiCategoryTextColor(bmiCategory.color) }}
                  >
                    {bmiCategory.label}
                  </span>
                )}
              </div>
            )}

            <div className="flex items-end justify-between gap-4">
              {/* Primary Hero: Smoothed Trend Weight */}
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--fs-muted)] mb-1">
                  משקל מגמה · <bdi dir="ltr">EMA</bdi> · 7 ימים
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span
                    className="kinetic-number text-[46px] font-semibold leading-[0.92] text-[var(--fs-ink)]"
                    dir="ltr"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {heroTrendWeight.toFixed(1)}
                  </span>
                  <span className="text-[13px] font-semibold text-[var(--fs-muted)]">ק״ג</span>
                </div>
              </div>

              {/* Companion: Latest Raw Scale Weight */}
              <div className="text-end shrink-0">
                <div className="text-xs font-medium text-[var(--fs-muted)] mb-1">שקילה אחרונה</div>
                <div className="inline-flex items-baseline gap-1">
                  <span
                    className="kinetic-number text-[22px] font-semibold leading-none text-[var(--fs-ink)]"
                    dir="ltr"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {latestWeight.weight.toFixed(1)}
                  </span>
                  <span className="text-xs text-[var(--fs-muted)]">ק״ג</span>
                </div>
              </div>
            </div>

            {scaleDiff !== null && emaSeries.length >= 2 && (
              <div className="pg-diff-chip">
                {Math.abs(scaleDiff) < 0.2 ? (
                  <span>השקילה קרובה מאוד למגמה, יציב</span>
                ) : (
                  <span>
                    <strong className="kinetic-number text-[var(--fs-ink)]" dir="ltr">
                      {scaleDiff > 0 ? '+' : '−'}
                      {Math.abs(scaleDiff).toFixed(1)}
                    </strong>{' '}
                    ק״ג {scaleDiff > 0 ? 'מעל' : 'מתחת'} למגמה · תנודה יומית רגילה
                  </span>
                )}
              </div>
            )}
          </SectionCard>
        ) : (
          <SectionCard rail={false} style={{ padding: 16 }}>
            <div className="flex items-center gap-3">
              <Scale size={22} className="text-[var(--fs-muted)] shrink-0" aria-hidden="true" />
              <p className="flex-1 min-w-0 m-0 text-[15px] font-semibold text-[var(--fs-ink)]">
                עדיין לא תועד משקל
              </p>
              <button
                type="button"
                onClick={onAdd}
                className="btn-primary focus-ring flex items-center gap-1.5 min-h-[44px] shrink-0"
              >
                <Plus size={16} aria-hidden="true" />
                הוסיפו משקל
              </button>
            </div>
          </SectionCard>
        )}

        {latestWeight && (
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0 overflow-hidden pg-weight-stat-card">
              <div className="flex items-baseline gap-1.5 flex-wrap mb-1">
                <span
                  className="kinetic-number text-[28px] font-bold leading-[1.05] tracking-[-0.025em] text-[var(--fs-ink)]"
                  dir="ltr"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {(rate.rolling7DayAvg ?? latestWeight.weight).toFixed(1)}
                </span>
                <span className="text-[12.5px] font-semibold text-[var(--fs-muted)] whitespace-nowrap">
                  ק״ג
                </span>
              </div>
              <div className="text-xs font-medium text-[var(--fs-muted)]">ממוצע 7 ימים</div>
            </div>

            <div className="min-w-0 overflow-hidden pg-weight-stat-card">
              <div
                className="flex items-baseline gap-1.5 flex-wrap mb-1"
                style={{ color: rate.kgPerWeek !== null ? rateTextColor : 'var(--fs-muted)' }}
              >
                {rate.kgPerWeek !== null ? (
                  <>
                    <span
                      className="kinetic-number text-[28px] font-bold leading-[1.05] tracking-[-0.025em]"
                      dir="ltr"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      {rate.kgPerWeek > 0 ? '+' : rate.kgPerWeek < 0 ? '−' : ''}
                      {Math.abs(rate.kgPerWeek).toFixed(2)}
                    </span>
                    <span className="text-xs font-semibold text-[var(--fs-muted)] whitespace-nowrap">
                      ק״ג/שב׳
                    </span>
                  </>
                ) : (
                  <span
                    className="text-[28px] font-bold leading-[1.05]"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    -
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1 flex-wrap text-xs font-medium text-[var(--fs-muted)]">
                {rate.kgPerWeek !== null ? (
                  <>
                    {rate.kgPerWeek > 0.05 && (
                      <TrendingUp size={12} style={{ color: rateTextColor }} aria-hidden="true" />
                    )}
                    {rate.kgPerWeek < -0.05 && (
                      <TrendingDown size={12} style={{ color: rateTextColor }} aria-hidden="true" />
                    )}
                    {Math.abs(rate.kgPerWeek) <= 0.05 && <Minus size={12} aria-hidden="true" />}
                    <span>קצב שבועי</span>
                    {rate.pctBwPerWeek !== null && (
                      <bdi
                        className="kinetic-number text-xs font-bold"
                        dir="ltr"
                        style={{ color: rateTextColor }}
                      >
                        ({rate.pctBwPerWeek > 0 ? '+' : rate.pctBwPerWeek < 0 ? '−' : ''}
                        {Math.abs(rate.pctBwPerWeek).toFixed(1)}%)
                      </bdi>
                    )}
                  </>
                ) : (
                  <span>קצב שבועי · 3+ ימים</span>
                )}
              </div>
            </div>
          </div>
        )}

        {latestWeight && (
          <button
            type="button"
            onClick={onAdd}
            className="btn-primary focus-ring w-full min-h-[48px] flex items-center justify-center gap-2 active:scale-[0.98] motion-reduce:active:scale-100"
          >
            <Plus size={18} aria-hidden="true" />
            הוסיפו משקל
          </button>
        )}

        <WeightRecentHistoryCard
          recentEntries={recentEntries}
          totalCount={weightEntries.length}
          onEditEntry={onEditEntry}
          onRequestDelete={setPendingDelete}
        />
      </div>

      {hasMultipleDays && (
        <div className="flex flex-col gap-3 lg:col-span-7 min-w-0">
          <SegmentedControl
            options={RANGE_OPTIONS}
            value={range}
            onChange={setRange}
            ariaLabel="טווח זמן למגמת המשקל"
            idPrefix="weight-range"
          />
          {emaPoints.length >= 3 ? (
            <div>
              <ChartSummary
                kicker={`מגמת משקל · ${RANGE_LABEL_HE[range]} · ${emaPoints.length} ימי מדידה`}
              >
                {sliceDeltaKg === null || Math.abs(sliceDeltaKg) < 0.2 ? (
                  <>מגמת המשקל יציבה לאורך {RANGE_LABEL_HE[range]}.</>
                ) : sliceDeltaKg > 0 ? (
                  <>
                    עלייה של <ChartSummaryNumber value={`+${sliceDeltaKg.toFixed(1)}`} /> ק״ג במגמה
                    לאורך {RANGE_LABEL_HE[range]}.
                  </>
                ) : (
                  <>
                    ירידה של <ChartSummaryNumber value={Math.abs(sliceDeltaKg).toFixed(1)} /> ק״ג
                    במגמה לאורך {RANGE_LABEL_HE[range]}.
                  </>
                )}
              </ChartSummary>
              <TrendChartCard
                title="מגמת משקל (EMA)"
                meta="קו מלא: מגמה · נקודות: שקילה"
                data={emaPoints}
                rawPoints={rawPoints}
                seriesLabel="מגמה"
                rawLabel="שקילה"
                valueUnit="ק״ג"
                valueDecimals={1}
                ariaLabel="מגמת משקל הגוף (EMA) והשקילות היומיות לאורך זמן"
              />
            </div>
          ) : (
            <SectionCard rail={false} style={{ padding: 20 }}>
              <p className="text-[13px] text-[var(--fs-muted)] text-center m-0">
                אין מספיק ימי מדידה בטווח הזה. בחרו טווח רחב יותר.
              </p>
            </SectionCard>
          )}
        </div>
      )}

      <ConfirmDialog
        isOpen={pendingDelete !== null}
        variant="danger"
        title="מחיקת שקילה"
        description={
          pendingDelete
            ? `למחוק את השקילה של ${pendingDelete.weight.toFixed(1)} ק״ג מתאריך ${formatFullDay(pendingDelete.date)}?`
            : ''
        }
        confirmLabel="מחיקה"
        isPending={deleting}
        pendingLabel="מוחקים…"
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
});

export default WeightSection;
