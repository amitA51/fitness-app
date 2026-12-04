// ============================================================================
// WeightSection — weight sub-area of the Body tab (was WeightTab).
// ============================================================================
// The bespoke CSS bar chart is replaced with the converged GlowAreaChart, so
// the weight trend reads identically to every other Progress trend. Hero stat,
// BMI badge, and the trailing-window strip are preserved.

import { Minus, Plus, Scale, TrendingDown, TrendingUp } from 'lucide-react';
import { memo, useMemo, useState } from 'react';
import type { GlowAreaPoint } from '../../../components/charts/GlowAreaChart';
import type { BodyWeightEntry, WeightTrend } from '../../../services/bodyStatsService';
import { zoneColor } from '../../../utils/zoneColor';
import { ChartSummary } from '../components/ChartSummary';
import { SectionCard } from '../components/SectionCard';
import { type SegmentOption, SegmentedControl } from '../components/SegmentedControl';
import { TrendChartCard } from '../components/TrendChartCard';
import { DEFAULT_RANGE, RANGE_DAYS, type RangeKey, sliceByRangeDays } from '../progressMetrics';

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

export const WeightSection = memo(function WeightSection({
  latestWeight,
  weightTrend,
  bmi,
  bmiCategory,
  weightEntries,
  onAdd,
}: {
  latestWeight: BodyWeightEntry | null;
  weightTrend: WeightTrend | null;
  bmi: number | null;
  bmiCategory: { label: string; color: string } | null;
  weightEntries: BodyWeightEntry[];
  onAdd: () => void;
}) {
  const [range, setRange] = useState<RangeKey>(DEFAULT_RANGE);

  // Slice the already-loaded entries by the selected date window (no re-fetch),
  // then sort + map to chart points. Replaces the fixed slice(-14) count.
  const trendPoints = useMemo<GlowAreaPoint[]>(
    () =>
      sliceByRangeDays(weightEntries, RANGE_DAYS[range], (e) => e.date)
        .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
        .map((entry) => ({
          x: new Date(entry.date).toLocaleDateString('he-IL', {
            day: 'numeric',
            month: 'numeric',
          }),
          y: entry.weight,
        })),
    [weightEntries, range]
  );

  return (
    <div className="space-y-4 lg:space-y-0 lg:grid lg:grid-cols-12 lg:gap-5 lg:items-start">
      <div
        className={`space-y-4 min-w-0 ${weightEntries.length >= 2 ? 'lg:col-span-5' : 'lg:col-span-12'}`}
      >
        {/* Hero stat block */}
        {latestWeight ? (
          <SectionCard style={{ padding: 20 }}>
            {/* BMI needs a real height. When the height is unknown the number AND
              the category are both withheld on purpose — a wrong height flips the
              health CATEGORY LABEL, not merely a digit — so the chip is not
              rendered at all. A bare "BMI —" is a label with nothing to label. */}
            {bmi !== null && (
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 9,
                  letterSpacing: '-0.01em',
                  // Neutral data label — graded via the zone vocabulary, not lime.
                  // (--fs-signal is reserved for PR celebration.)
                  background: zoneColor('neutral'),
                  color: 'var(--color-ink-on-dark)',
                  padding: '3px 8px',
                }}
              >
                BMI {bmi}
              </span>
            )}
            <div
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 11,
                fontWeight: 500,
                letterSpacing: '-0.01em',
                color: 'var(--fs-muted)',
                // The chip above owns this gap; with no chip there is nothing to clear.
                marginTop: bmi !== null ? 12 : 0,
              }}
            >
              משקל נוכחי
            </div>
            {/* Hero weight paired with a secondary "change this week" stat so the
              number reads in context rather than alone. */}
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-end',
                justifyContent: 'space-between',
                gap: 16,
                marginTop: 4,
              }}
            >
              <div>
                <div
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontWeight: 600,
                    fontSize: 48,
                    color: 'var(--fs-ink)',
                    lineHeight: 0.9,
                    direction: 'ltr',
                    textAlign: 'start',
                  }}
                >
                  {latestWeight.weight}
                </div>
                <div
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 10,
                    color: 'var(--fs-muted)',
                    letterSpacing: '-0.01em',
                  }}
                >
                  ק״ג
                </div>
              </div>
              {weightTrend && (
                <div style={{ textAlign: 'end' }}>
                  <div
                    className="kinetic-number"
                    dir="ltr"
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontWeight: 600,
                      fontSize: 18,
                      lineHeight: 1,
                      // Weight change is directional, not "good/bad" — keep it neutral
                      // ink (a goal can be either way). Lime stays reserved for PRs.
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {weightTrend.change > 0 ? '+' : ''}
                    {weightTrend.change}
                  </div>
                  <div
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 11,
                      fontWeight: 500,
                      color: 'var(--fs-muted)',
                      letterSpacing: '-0.01em',
                      marginTop: 4,
                    }}
                  >
                    {`שינוי · ${weightTrend.direction}`}
                  </div>
                </div>
              )}
            </div>
            {bmiCategory && (
              <div
                className="mt-3 inline-block"
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                  letterSpacing: '-0.01em',
                  // Use the category's own semantic color (set in getBMICategory),
                  // not lime — --fs-signal is reserved for PR celebration.
                  background: 'var(--fs-primary)',
                  color: bmiCategory.color,
                  padding: '4px 10px',
                }}
              >
                {bmiCategory.label}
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

        {/* Trend data strip — change-this-week lives in the hero, and the trailing
          window is already explicit in the range control + chart kicker below, so
          this strip is now a single complementary stat: the weekly average. */}
        {weightTrend && (
          <div className="data-strip" style={{ gridTemplateColumns: '1fr' }}>
            <div>
              <div className="val" style={{ direction: 'ltr', textAlign: 'start' }}>
                {weightTrend.weeklyAvg}
                <em>ק״ג</em>
              </div>
              <div className="lbl flex items-center gap-1.5">
                {weightTrend.direction === 'עלייה' && <TrendingUp size={11} aria-hidden="true" />}
                {weightTrend.direction === 'ירידה' && <TrendingDown size={11} aria-hidden="true" />}
                {weightTrend.direction === 'יציב' && <Minus size={11} aria-hidden="true" />}
                ממוצע שבועי
              </div>
            </div>
          </div>
        )}

        {/* Add weight action */}
        {latestWeight && (
          <button
            type="button"
            onClick={onAdd}
            className="btn-primary w-full flex items-center justify-center gap-2"
            style={{ minHeight: 44 }}
          >
            <Plus size={18} aria-hidden="true" />
            הוסיפו משקל
          </button>
        )}
      </div>

      {/* Converged trend chart — sits beside KPI column on desktop */}
      {weightEntries.length >= 2 && (
        <div className="space-y-3 lg:col-span-7 min-w-0">
          <SegmentedControl
            options={RANGE_OPTIONS}
            value={range}
            onChange={setRange}
            ariaLabel="טווח זמן למגמת המשקל"
            idPrefix="weight-range"
          />
          {trendPoints.length >= 3 ? (
            <div>
              <ChartSummary
                kicker={`מגמת משקל · ${RANGE_LABEL_HE[range]} · ${trendPoints.length} מדידות`}
              >
                {weightTrend
                  ? weightTrend.direction === 'יציב'
                    ? 'המשקל יציב לאורך התקופה האחרונה.'
                    : `המשקל במגמת ${weightTrend.direction} לאורך התקופה האחרונה.`
                  : 'מעקב אחר מגמת המשקל לאורך זמן.'}
              </ChartSummary>
              <TrendChartCard
                title="מגמת משקל"
                data={trendPoints}
                valueUnit="kg"
                ariaLabel="מגמת משקל הגוף לאורך זמן"
              />
            </div>
          ) : (
            <SectionCard rail={false} style={{ padding: 20 }}>
              <p
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                  letterSpacing: '-0.01em',
                  color: 'var(--fs-muted)',
                  textAlign: 'center',
                  margin: 0,
                }}
              >
                אין מספיק מדידות בטווח הזה — בחרו טווח רחב יותר
              </p>
            </SectionCard>
          )}
        </div>
      )}
    </div>
  );
});

export default WeightSection;
