import { ChevronLeft } from 'lucide-react';
import { memo, useMemo } from 'react';
import type { WorkoutSession } from '../../types';
import { UNIT_KM, formatKm, sessionCardioTotals, weeklyCardio } from '../../utils/cardio';
import { toLocalDateStr } from '../../utils/dateUtils';
import {
  completedOnly,
  sessionVolume,
  sessionsInWeek,
  weekStartAt,
} from '../../utils/trainingWeek';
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
  if (kg >= 1000) return `${(kg / 1000).toFixed(1)}k`;
  return String(Math.round(kg));
}

/**
 * Counts completed working strength sets only — excludes warmups, deliberately
 * skipped sets, and cardio exercises (whose single set stores duration/distance).
 */
export function countCompletedWorkingSets(session: WorkoutSession): number {
  let count = 0;
  for (const ex of session.exercises ?? []) {
    if (ex.trackingType === 'cardio') continue;
    for (const set of ex.sets ?? []) {
      if (set.isWarmup || set.skipped) continue;
      if (set.isCompleted || Boolean(set.completedAt)) count++;
    }
  }
  return count;
}

/**
 * Signed % change in cardio distance (this Sunday-based week vs previous week),
 * or `null` when either week has no logged cardio distance.
 */
export function computeCardioDistanceDeltaPct(
  sessions: readonly WorkoutSession[],
  now: Date = new Date()
): number | null {
  const [prevWeek, currWeek] = weeklyCardio(sessions, 2, now);
  const prevKm = prevWeek?.distanceKm ?? 0;
  const currKm = currWeek?.distanceKm ?? 0;
  if (currKm <= 0 || prevKm <= 0) return null;
  return Math.round(((currKm - prevKm) / prevKm) * 100);
}

export interface DashboardBentoMetrics {
  weekVolumeKg: number;
  strengthSparklineValues: number[];
  cardioSparklineValues: number[];
  cardioDistanceDeltaPct: number | null;
  weekSets: number;
  rhythmBars: number[];
  activeDays14: number;
}

/** Pure derivation of all bento card figures from real local completed sessions. */
export function computeDashboardBentoMetrics(
  sessions: readonly WorkoutSession[],
  now: Date = new Date()
): DashboardBentoMetrics {
  const completed = completedOnly(sessions);
  const thisWeekStart = weekStartAt(now);
  const weekSessions = sessionsInWeek(completed, thisWeekStart);

  let totalWeekVol = 0;
  let totalWeekSets = 0;
  for (const s of weekSessions) {
    totalWeekVol += sessionVolume(s);
    totalWeekSets += countCompletedWorkingSets(s);
  }

  // 14-day daily activity buckets (index 0 = 13 days ago, index 13 = today)
  const dayTotals = new Array<number>(14).fill(0);
  const dayKeys = new Map<string, number>();
  for (let i = 0; i < 14; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (13 - i));
    dayKeys.set(toLocalDateStr(d), i);
  }

  const sortedAsc = [...completed].sort(
    (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
  );

  for (const s of sortedAsc) {
    const ts = new Date(s.startTime).getTime();
    if (Number.isNaN(ts)) continue;
    const setsCount = countCompletedWorkingSets(s);
    const key = s.date || toLocalDateStr(new Date(ts));
    const idx = dayKeys.get(key);
    if (idx !== undefined) {
      // Weight by working sets or duration so both strength & cardio sessions light up the equalizer
      const intensity =
        setsCount > 0 ? setsCount : Math.max(4, Math.round((s.duration || 1800) / 300));
      dayTotals[idx] = (dayTotals[idx] ?? 0) + intensity;
    }
  }

  const maxDay = Math.max(1, ...dayTotals);
  const normalizedBars = dayTotals.map((v) => (v > 0 ? 0.28 + (v / maxDay) * 0.72 : 0.14));
  const activeCount = dayTotals.filter((v) => v > 0).length;

  // Strength sparkline from last 7 sessions using computed working volume (never stale totalVolume)
  const recent = sortedAsc.slice(-7);
  const rawStrengthSpark = recent.map((s) => {
    const vol = sessionVolume(s);
    return vol > 0 ? vol : Math.max(1, Math.round((s.duration || 0) / 60));
  });
  const strengthSpark =
    rawStrengthSpark.length >= 2
      ? rawStrengthSpark
      : [0, ...(rawStrengthSpark.length ? rawStrengthSpark : [0])];

  // Cardio sparkline from recent cardio distance efforts (or weekly km buckets)
  const recentCardioKm = sortedAsc
    .map((s) => sessionCardioTotals(s).distanceKm)
    .filter((km) => km > 0)
    .slice(-7);
  const cardioSpark =
    recentCardioKm.length >= 2
      ? recentCardioKm
      : weeklyCardio(completed, 6, now).map((w) => w.distanceKm);

  return {
    weekVolumeKg: Math.round(totalWeekVol),
    strengthSparklineValues: strengthSpark,
    cardioSparklineValues: cardioSpark,
    cardioDistanceDeltaPct: computeCardioDistanceDeltaPct(completed, now),
    weekSets: totalWeekSets,
    rhythmBars: normalizedBars,
    activeDays14: activeCount,
  };
}

/**
 * Signature 2-Column Atmospheric Bento Pair for the Dashboard:
 *  - Start card (Brand Mint): Weekly Volume (or Cardio Distance) + Glowing Sparkline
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
  const {
    weekVolumeKg,
    strengthSparklineValues,
    cardioSparklineValues,
    cardioDistanceDeltaPct,
    weekSets,
    rhythmBars,
    activeDays14,
  } = useMemo(() => computeDashboardBentoMetrics(sessions), [sessions]);

  const showCardioLead = cardioFirst && weekDistanceKm > 0;
  // Never project a strength-volume delta onto a cardio distance card.
  const activeDeltaPct = showCardioLead ? cardioDistanceDeltaPct : volumeDeltaPct;
  const activeSparkline = showCardioLead ? cardioSparklineValues : strengthSparklineValues;

  const drillChevron = (
    <ChevronLeft
      size={14}
      aria-hidden="true"
      className="ltr:rotate-180"
      style={{ color: 'var(--atmo-text)', opacity: 0.75, flexShrink: 0 }}
    />
  );

  return (
    <div className="grid grid-cols-2 gap-3" aria-label="מדדי אימון שבועיים">
      {/* Card 1: Brand Mint Glowing Sparkline (Weekly Volume / Distance) */}
      <BentoMetricCard
        tone="cardio"
        label={showCardioLead ? 'מרחק השבוע' : 'נפח השבוע'}
        topEnd={drillChevron}
        value={showCardioLead ? formatKm(weekDistanceKm) : formatCompactVolume(weekVolumeKg)}
        unit={showCardioLead ? UNIT_KM : 'ק״ג'}
        visual={<BentoSparklineVisual values={activeSparkline} />}
        footer={
          activeDeltaPct !== null ? (
            <>
              <span dir="ltr" className="kinetic-number">
                {activeDeltaPct >= 0 ? `+${activeDeltaPct}%` : `${activeDeltaPct}%`}
              </span>{' '}
              לעומת שבוע שעבר
            </>
          ) : showCardioLead ? (
            'מגמת אירובי אחרונה'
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
        topEnd={drillChevron}
        value={weekSets > 0 ? weekSets : activeDays14}
        unit={weekSets > 0 ? 'סטים' : 'ימים'}
        visual={<BentoEqualizerVisual values={rhythmBars} />}
        footer={
          <>
            <span dir="ltr" className="kinetic-number">
              {activeDays14}/14
            </span>{' '}
            ימים פעילים
          </>
        }
        onClick={onOpenHistory}
        ariaLabel={`קצב אימונים: ${weekSets} סטים השבוע, ${activeDays14} ימים פעילים בשבועיים האחרונים`}
      />
    </div>
  );
});

export default DashboardBentoPair;
