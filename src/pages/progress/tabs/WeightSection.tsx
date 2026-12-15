// ============================================================================
// WeightSection — weight sub-area of the Body tab (MacroFactor-style EMA trend).
// ============================================================================
// Pairs a smoothed 7-day EMA Trend Weight hero with the raw Scale Weight and a
// noise-calming diff chip, a true 2-column 7-day rolling average + weekly rate
// of change strip, range-scoped EMA + raw overlay chart, and a collapsible
// recent weigh-ins list with edit/delete.

import {
  ChevronDown,
  Minus,
  Pencil,
  Plus,
  Scale,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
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
import { DEFAULT_RANGE, RANGE_DAYS, type RangeKey } from '../progressMetrics';

// Range options for the trend control. Labels are mono kickers (W/M/3M/6M/Y),
// rendered LTR so the Latin shorthand reads correctly inside the RTL layout.
const RANGE_OPTIONS: readonly SegmentOption<RangeKey>[] = [
  { key: 'W', label: 'W' },
  { key: 'M', label: 'M' },
  { key: '3M', label: '3M' },
  { key: '6M', label: '6M' },
  { key: 'Y', label: 'Y' },
];

// Hebrew window names for the trend kicker, one per range.
const RANGE_LABEL_HE: Record<RangeKey, string> = {
  W: 'שבוע',
  M: 'חודש',
  '3M': '3 חודשים',
  '6M': '6 חודשים',
  Y: 'שנה',
};

const RECENT_LIMIT = 15;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Text-safe semantic color for goal-graded rate-of-change on light & dark surfaces. */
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
  /** Retained for backward compatibility with callers; WeightSection computes EMA + range stats directly. */
  weightTrend: WeightTrend | null;
  bmi: number | null;
  bmiCategory: { label: string; color: string } | null;
  weightEntries: BodyWeightEntry[];
  onAdd: () => void;
  /** Open the weight editor pre-filled with an existing entry. */
  onEditEntry?: (entry: BodyWeightEntry) => void;
  /** Called after deleting a weigh-in so parent refreshes progress state. */
  onDataChanged?: () => void;
}) {
  const [range, setRange] = useState<RangeKey>(DEFAULT_RANGE);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<BodyWeightEntry | null>(null);
  const [deleting, setDeleting] = useState(false);

  const weightGoal = useMemo(() => readAthleteProfile().weightDirection ?? undefined, []);

  const emaSeries = useMemo(() => computeWeightEmaSeries(weightEntries), [weightEntries]);

  const rate = useMemo(
    () =>
      computeWeightRateOfChange(weightEntries, {
        windowDays: 14,
        rangeDays: RANGE_DAYS[range],
        weightGoal,
      }),
    [weightEntries, range, weightGoal]
  );

  // Slice the already-computed continuous EMA series by local calendar date so
  // short windows inherit real prior momentum and never suffer UTC shift.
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
    () => [...weightEntries].sort(compareWeighInsNewestFirst).slice(0, RECENT_LIMIT),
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
    <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-5 lg:items-start">
      <div className={`space-y-4 min-w-0 ${hasMultipleDays ? 'lg:col-span-5' : 'lg:col-span-12'}`}>
        {/* Hero stat block: Trend Weight beside Scale Weight */}
        {latestWeight && heroTrendWeight !== null ? (
          <SectionCard style={{ padding: 20 }}>
            {bmi !== null && (
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 11,
                    fontWeight: 700,
                    background: 'var(--fs-surface-2)',
                    border: '1px solid var(--color-border)',
                    color: 'var(--fs-ink)',
                    padding: '3px 9px',
                    borderRadius: 'var(--radius-full)',
                  }}
                >
                  <span dir="ltr" className="kinetic-number">
                    BMI {bmi}
                  </span>
                </span>
                {bmiCategory && (
                  <span
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 11.5,
                      fontWeight: 600,
                      background: 'var(--fs-surface-2)',
                      border: '1px solid var(--color-border)',
                      color: bmiCategory.color,
                      padding: '3px 10px',
                      borderRadius: 'var(--radius-full)',
                    }}
                  >
                    {bmiCategory.label}
                  </span>
                )}
              </div>
            )}

            <div
              style={{
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'space-between',
                gap: 16,
                marginTop: bmi !== null ? 14 : 0,
              }}
            >
              {/* Primary Hero: Smoothed Trend Weight */}
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 11,
                    fontWeight: 600,
                    color: 'var(--fs-muted)',
                    marginBottom: 4,
                  }}
                >
                  משקל מגמה · <bdi dir="ltr">EMA</bdi> · 7 ימים
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                  <span
                    className="kinetic-number"
                    dir="ltr"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 600,
                      fontSize: 46,
                      color: 'var(--fs-ink)',
                      lineHeight: 0.92,
                    }}
                  >
                    {heroTrendWeight.toFixed(1)}
                  </span>
                  <span
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 13,
                      fontWeight: 600,
                      color: 'var(--fs-muted)',
                    }}
                  >
                    ק״ג
                  </span>
                </div>
              </div>

              {/* Companion: Latest Raw Scale Weight */}
              <div style={{ textAlign: 'end', flexShrink: 0 }}>
                <div
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 11,
                    fontWeight: 500,
                    color: 'var(--fs-muted)',
                    marginBottom: 4,
                  }}
                >
                  שקילה אחרונה
                </div>
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'baseline',
                    gap: 4,
                  }}
                >
                  <span
                    className="kinetic-number"
                    dir="ltr"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 600,
                      fontSize: 22,
                      lineHeight: 1,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {latestWeight.weight.toFixed(1)}
                  </span>
                  <span
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 11,
                      color: 'var(--fs-muted)',
                    }}
                  >
                    ק״ג
                  </span>
                </div>
              </div>
            </div>

            {/* Noise-calming diff chip */}
            {scaleDiff !== null && emaSeries.length >= 2 && (
              <div
                style={{
                  marginTop: 12,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '5px 10px',
                  borderRadius: 999,
                  background: 'var(--fs-surface-2)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  color: 'var(--fs-muted)',
                }}
              >
                {Math.abs(scaleDiff) < 0.2 ? (
                  <span>השקילה קרובה מאוד למגמה — יציב</span>
                ) : (
                  <span>
                    <strong className="kinetic-number" dir="ltr" style={{ color: 'var(--fs-ink)' }}>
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
          // Never weighed in: one row and one action — no hero, no empty chart.
          <SectionCard rail={false} style={{ padding: 16 }}>
            <div className="flex items-center gap-3">
              <Scale
                size={22}
                style={{ color: 'var(--fs-muted)', flexShrink: 0 }}
                aria-hidden="true"
              />
              <p
                style={{
                  flex: 1,
                  minWidth: 0,
                  margin: 0,
                  fontFamily: 'var(--font-body)',
                  fontSize: 15,
                  fontWeight: 600,
                  color: 'var(--fs-ink)',
                }}
              >
                עדיין לא תועד משקל
              </p>
              <button
                type="button"
                onClick={onAdd}
                className="btn-primary flex items-center gap-1.5"
                style={{ minHeight: 44, flexShrink: 0 }}
              >
                <Plus size={16} aria-hidden="true" />
                הוסיפו משקל
              </button>
            </div>
          </SectionCard>
        )}

        {/* 2-column strip: true 7-day rolling average + goal-graded weekly rate of change */}
        {latestWeight && (
          <div className="grid grid-cols-2 gap-3">
            <div
              className="min-w-0 overflow-hidden"
              style={{
                background: 'var(--fs-surface)',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-xl)',
                boxShadow: 'var(--shadow-card)',
                padding: '14px 16px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: 5,
                  flexWrap: 'wrap',
                  marginBottom: 4,
                }}
              >
                <span
                  className="kinetic-number"
                  dir="ltr"
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontWeight: 700,
                    fontSize: 28,
                    lineHeight: 1.05,
                    letterSpacing: '-0.025em',
                    color: 'var(--fs-ink)',
                  }}
                >
                  {(rate.rolling7DayAvg ?? latestWeight.weight).toFixed(1)}
                </span>
                <span
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 12.5,
                    fontWeight: 600,
                    color: 'var(--fs-muted)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  ק״ג
                </span>
              </div>
              <div
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  fontWeight: 500,
                  color: 'var(--fs-muted)',
                }}
              >
                ממוצע 7 ימים
              </div>
            </div>

            <div
              className="min-w-0 overflow-hidden"
              style={{
                background: 'var(--fs-surface)',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-xl)',
                boxShadow: 'var(--shadow-card)',
                padding: '14px 16px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: 5,
                  flexWrap: 'wrap',
                  marginBottom: 4,
                  color: rate.kgPerWeek !== null ? rateTextColor : 'var(--fs-muted)',
                }}
              >
                {rate.kgPerWeek !== null ? (
                  <>
                    <span
                      className="kinetic-number"
                      dir="ltr"
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontWeight: 700,
                        fontSize: 28,
                        lineHeight: 1.05,
                        letterSpacing: '-0.025em',
                      }}
                    >
                      {rate.kgPerWeek > 0 ? '+' : rate.kgPerWeek < 0 ? '−' : ''}
                      {Math.abs(rate.kgPerWeek).toFixed(2)}
                    </span>
                    <span
                      style={{
                        fontFamily: 'var(--font-body)',
                        fontSize: 12,
                        fontWeight: 600,
                        color: 'var(--fs-muted)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      ק״ג/שב׳
                    </span>
                  </>
                ) : (
                  <span
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontWeight: 700,
                      fontSize: 28,
                      lineHeight: 1.05,
                    }}
                  >
                    —
                  </span>
                )}
              </div>
              <div
                className="flex items-center gap-1 flex-wrap"
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  fontWeight: 500,
                  color: 'var(--fs-muted)',
                }}
              >
                {rate.kgPerWeek !== null ? (
                  <>
                    {rate.kgPerWeek > 0.05 && (
                      <TrendingUp size={11} style={{ color: rateTextColor }} aria-hidden="true" />
                    )}
                    {rate.kgPerWeek < -0.05 && (
                      <TrendingDown size={11} style={{ color: rateTextColor }} aria-hidden="true" />
                    )}
                    {Math.abs(rate.kgPerWeek) <= 0.05 && <Minus size={11} aria-hidden="true" />}
                    <span>קצב שבועי</span>
                    {rate.pctBwPerWeek !== null && (
                      <bdi
                        className="kinetic-number"
                        dir="ltr"
                        style={{ color: rateTextColor, fontWeight: 700, fontSize: 11.5 }}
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

        {/* Add weight action */}
        {latestWeight && (
          <button
            type="button"
            onClick={onAdd}
            className="btn-primary focus-ring w-full flex items-center justify-center gap-2 active:scale-[0.98] motion-reduce:active:scale-100"
            style={{ minHeight: 48 }}
          >
            <Plus size={18} aria-hidden="true" />
            הוסיפו משקל
          </button>
        )}

        {/* Collapsible recent weigh-ins list with edit & delete */}
        {recentEntries.length > 0 && (
          <SectionCard rail={false} style={{ padding: '12px 16px' }}>
            <button
              type="button"
              onClick={() => setHistoryOpen((open) => !open)}
              aria-expanded={historyOpen}
              className="focus-ring flex items-center justify-between w-full"
              style={{
                minHeight: 44,
                background: 'transparent',
                border: 'none',
                padding: 0,
                cursor: 'pointer',
                color: 'var(--fs-ink)',
                fontFamily: 'var(--font-body)',
                fontSize: 13.5,
                fontWeight: 600,
              }}
            >
              <span>
                שקילות אחרונות{' '}
                <span
                  className="kinetic-number"
                  dir="ltr"
                  style={{ color: 'var(--fs-muted)', fontWeight: 500, fontSize: 12 }}
                >
                  ({weightEntries.length})
                </span>
              </span>
              <ChevronDown
                size={16}
                aria-hidden="true"
                style={{
                  color: 'var(--fs-muted)',
                  transform: historyOpen ? 'rotate(180deg)' : 'none',
                  transition: 'transform 0.2s var(--ease-out, ease-out)',
                }}
              />
            </button>

            {historyOpen && (
              <ul
                style={{
                  listStyle: 'none',
                  margin: '8px 0 0',
                  padding: 0,
                  borderTop: '1px solid var(--color-border)',
                }}
              >
                {recentEntries.map((entry) => (
                  <li
                    key={entry.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '8px 0',
                      borderBottom: '1px solid var(--color-border)',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                        <span
                          className="kinetic-number"
                          dir="ltr"
                          style={{
                            fontFamily: 'var(--font-display)',
                            fontSize: 16,
                            fontWeight: 700,
                            color: 'var(--fs-ink)',
                          }}
                        >
                          {entry.weight.toFixed(1)}
                        </span>
                        <span
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: 11.5,
                            color: 'var(--fs-muted)',
                          }}
                        >
                          ק״ג
                        </span>
                        <span
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: 12,
                            color: 'var(--fs-muted)',
                          }}
                        >
                          · {formatFullDay(entry.date)}
                        </span>
                      </div>
                      {entry.notes && (
                        <p
                          style={{
                            margin: '2px 0 0',
                            fontFamily: 'var(--font-body)',
                            fontSize: 12,
                            color: 'var(--fs-muted)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {entry.notes}
                        </p>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
                      {onEditEntry && (
                        <button
                          type="button"
                          onClick={() => onEditEntry(entry)}
                          aria-label={`עריכת שקילה מתאריך ${formatFullDay(entry.date)}`}
                          className="focus-ring inline-flex items-center justify-center rounded-lg"
                          style={{
                            width: 44,
                            height: 44,
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--fs-muted)',
                            cursor: 'pointer',
                          }}
                        >
                          <Pencil size={15} aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setPendingDelete(entry)}
                        aria-label={`מחיקת שקילה מתאריך ${formatFullDay(entry.date)}`}
                        className="focus-ring inline-flex items-center justify-center rounded-lg"
                        style={{
                          width: 44,
                          height: 44,
                          background: 'transparent',
                          border: 'none',
                          color: 'var(--color-error-fg)',
                          cursor: 'pointer',
                        }}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        )}
      </div>

      {/* Converged EMA + raw trend chart — sits beside KPI column on desktop */}
      {hasMultipleDays && (
        <div className="space-y-3 lg:col-span-7 min-w-0">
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
              <p
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 13,
                  color: 'var(--fs-muted)',
                  textAlign: 'center',
                  margin: 0,
                }}
              >
                אין מספיק ימי מדידה בטווח הזה — בחרו טווח רחב יותר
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
