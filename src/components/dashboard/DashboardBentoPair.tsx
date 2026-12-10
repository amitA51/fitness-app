import { memo, useMemo } from 'react';
import type { WorkoutSession } from '../../types';
import { UNIT_KM, formatKm } from '../../utils/cardio';
import { toLocalDateStr } from '../../utils/dateUtils';
import { BentoEqualizerVisual, BentoMetricCard, BentoSparklineVisual } from '../atmospheric';

interface DashboardBentoPairProps {
  sessions: WorkoutSession[];
  volumeDeltaPct: number | null;
  weekDistanceKm: number;
  cardioFirst: boolean;
  onOpenStrength: () => void;
  onOpenHistory: () => void;
}

function formatCompactVolume(kg: number): string {
  if (kg >= 10000) return `${(kg / 1000).toFixed(1)}k`;
  if (kg >= 1000) return `${(kg / 1000).toFixed(1)}k`;
  return String(Math.round(kg));
}

function countCompletedSets(session: WorkoutSession): number {
  let count = 0;
  for (const ex of session.exercises ?? []) {
    for (const set of ex.sets ?? []) {
      if (set.isCompleted || set.completedAt) count++;
    }
  }
  return count;
}

/**
 * Signature 2-Column Atmospheric Bento Pair for the Dashboard:
 *  - Start card (Olive Lime): Weekly Volume (or Cardio Distance) + Glowing Sparkline
 *  - End card (Deep Rose): Weekly Sets + 14-Day Glowing Equalizer Rhythm
 * 100% derived from real local WorkoutSessions — never fabricated metrics.
 */
export const DashboardBentoPair = memo(function DashboardBentoPair({
  sessions,
  volumeDeltaPct,
  weekDistanceKm,
  cardioFirst,
  onOpenStrength,
  onOpenHistory,
}: DashboardBentoPairProps) {
  const { weekVolumeKg, sparklineValues, weekSets, rhythmBars, activeDays14 } = useMemo(() => {
    const now = new Date();
    // Start of current Sunday-based week
    const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay());
    const weekStartMs = startOfWeek.getTime();

    let totalWeekVol = 0;
    let totalWeekSets = 0;

    // 14-day daily activity buckets (index 0 = 13 days ago, index 13 = today)
    const dayTotals = new Array<number>(14).fill(0);
    const dayKeys = new Map<string, number>();
    for (let i = 0; i < 14; i++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (13 - i));
      dayKeys.set(toLocalDateStr(d), i);
    }

    const sortedAsc = [...sessions].sort(
      (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
    );

    for (const s of sortedAsc) {
      const ts = new Date(s.startTime).getTime();
      const setsCount = countCompletedSets(s);
      if (ts >= weekStartMs) {
        totalWeekVol += s.totalVolume || 0;
        totalWeekSets += setsCount;
      }
      const key = s.date || toLocalDateStr(new Date(ts));
      const idx = dayKeys.get(key);
      if (idx !== undefined) {
        // Weight by sets or duration so both strength & cardio sessions light up the equalizer
        const intensity =
          setsCount > 0 ? setsCount : Math.max(4, Math.round((s.duration || 1800) / 300));
        dayTotals[idx] = (dayTotals[idx] ?? 0) + intensity;
      }
    }

    const maxDay = Math.max(1, ...dayTotals);
    const normalizedBars = dayTotals.map((v) => (v > 0 ? 0.28 + (v / maxDay) * 0.72 : 0.14));
    const activeCount = dayTotals.filter((v) => v > 0).length;

    // Sparkline from last 7 sessions (chronological)
    const recent = sortedAsc.slice(-7);
    const rawSpark = recent.map((s) =>
      s.totalVolume > 0 ? s.totalVolume : Math.max(1, Math.round((s.duration || 0) / 60))
    );
    const spark = rawSpark.length >= 2 ? rawSpark : [0, ...(rawSpark.length ? rawSpark : [0])];

    return {
      weekVolumeKg: Math.round(totalWeekVol),
      sparklineValues: spark,
      weekSets: totalWeekSets,
      rhythmBars: normalizedBars,
      activeDays14: activeCount,
    };
  }, [sessions]);

  const showCardioLead = cardioFirst && weekDistanceKm > 0;

  return (
    <div className="grid grid-cols-2 gap-3" aria-label="מדדי אימון שבועיים">
      {/* Card 1: Olive Lime Glowing Sparkline (Weekly Volume / Distance) */}
      <BentoMetricCard
        tone="cardio"
        label={showCardioLead ? 'מרחק השבוע' : 'נפח השבוע'}
        value={showCardioLead ? formatKm(weekDistanceKm) : formatCompactVolume(weekVolumeKg)}
        unit={showCardioLead ? UNIT_KM : 'ק״ג'}
        visual={<BentoSparklineVisual values={sparklineValues} />}
        footer={
          volumeDeltaPct !== null ? (
            <>
              <span dir="ltr" className="kinetic-number">
                {volumeDeltaPct >= 0 ? `+${volumeDeltaPct}%` : `${volumeDeltaPct}%`}
              </span>{' '}
              לעומת שבוע שעבר
            </>
          ) : (
            'מגמת אימונים אחרונים'
          )
        }
        onClick={onOpenStrength}
        ariaLabel={
          showCardioLead
            ? `מרחק השבוע: ${formatKm(weekDistanceKm)} קילומטר`
            : `נפח השבוע: ${weekVolumeKg} קילוגרם`
        }
      />

      {/* Card 2: Deep Rose Glowing Equalizer (Weekly Sets & 14-Day Rhythm) */}
      <BentoMetricCard
        tone="rose"
        label="קצב אימונים"
        value={weekSets > 0 ? weekSets : activeDays14}
        unit={weekSets > 0 ? 'סטים השבוע' : 'ימים פעילים'}
        visual={<BentoEqualizerVisual values={rhythmBars} />}
        footer={
          <>
            <span dir="ltr" className="kinetic-number">
              {activeDays14}
            </span>{' '}
            ימים פעילים ב-14 ימים
          </>
        }
        onClick={onOpenHistory}
        ariaLabel={`קצב אימונים: ${weekSets} סטים השבוע, ${activeDays14} ימים פעילים בשבועיים האחרונים`}
      />
    </div>
  );
});

export default DashboardBentoPair;
