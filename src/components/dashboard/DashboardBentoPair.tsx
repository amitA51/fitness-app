import { ChevronLeft } from 'lucide-react';
import { memo, useMemo } from 'react';
import type { WorkoutSession } from '../../types';
import { UNIT_KM, formatKm } from '../../utils/cardio/format';
import {
  BentoEqualizerVisual,
  BentoMetricCard,
  BentoSparklineVisual,
} from '../atmospheric/BentoMetricCard';
import { computeDashboardBentoMetrics, formatCompactVolume } from './dashboardBentoMetrics';
import './dashboard.css';

interface DashboardBentoPairProps {
  sessions: WorkoutSession[];
  volumeDeltaPct: number | null;
  weekDistanceKm: number;
  cardioFirst: boolean;
  onOpenStrength: () => void;
  onOpenHistory: () => void;
}

const DRILL_CHEVRON = (
  <ChevronLeft size={14} aria-hidden="true" className="ltr:rotate-180 db-bento-chevron" />
);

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

  const sparklineVisual = useMemo(
    () => <BentoSparklineVisual values={activeSparkline} />,
    [activeSparkline]
  );

  const equalizerVisual = useMemo(() => <BentoEqualizerVisual values={rhythmBars} />, [rhythmBars]);

  const firstFooter = useMemo(() => {
    if (activeDeltaPct !== null) {
      return (
        <>
          <span dir="ltr" className="kinetic-number">
            {activeDeltaPct >= 0 ? `+${activeDeltaPct}%` : `${activeDeltaPct}%`}
          </span>{' '}
          לעומת שבוע שעבר
        </>
      );
    }
    return showCardioLead ? 'מגמת אירובי אחרונה' : 'מגמת אימונים אחרונים';
  }, [activeDeltaPct, showCardioLead]);

  const secondFooter = useMemo(
    () => (
      <>
        <span dir="ltr" className="kinetic-number">
          {activeDays14}/14
        </span>{' '}
        ימים פעילים
      </>
    ),
    [activeDays14]
  );

  return (
    <div className="grid grid-cols-2 gap-3" aria-label="מדדי אימון שבועיים">
      {/* Card 1: Brand Mint Glowing Sparkline (Weekly Volume / Distance) */}
      <BentoMetricCard
        tone="cardio"
        label={showCardioLead ? 'מרחק השבוע' : 'נפח השבוע'}
        topEnd={DRILL_CHEVRON}
        value={showCardioLead ? formatKm(weekDistanceKm) : formatCompactVolume(weekVolumeKg)}
        unit={showCardioLead ? UNIT_KM : 'ק״ג'}
        visual={sparklineVisual}
        footer={firstFooter}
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
        topEnd={DRILL_CHEVRON}
        value={weekSets > 0 ? weekSets : activeDays14}
        unit={weekSets > 0 ? 'סטים' : 'ימים'}
        visual={equalizerVisual}
        footer={secondFooter}
        onClick={onOpenHistory}
        ariaLabel={`קצב אימונים: ${weekSets} סטים השבוע, ${activeDays14} ימים פעילים בשבועיים האחרונים`}
      />
    </div>
  );
});

export default DashboardBentoPair;
