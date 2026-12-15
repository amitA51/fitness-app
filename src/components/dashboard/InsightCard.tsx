import { CalendarClock, ChevronLeft, TrendingUp } from 'lucide-react';
import { memo, useCallback, useMemo } from 'react';
import { translateMuscle } from '../../constants/muscleNames';
import { InsightBanner } from '../atmospheric/InsightBanner';
import { FadeIn } from '../motion/FadeIn';
import { displayExerciseName } from './homeStats';
import type { DashboardInsight } from './insightPicker';

interface InsightCardProps {
  insight: DashboardInsight | null;
  /** Optional navigation handler making the insight actionable in 1 tap. */
  onSelect?: (insight: DashboardInsight) => void;
}

const PROGRESSION_ICON = <TrendingUp size={18} strokeWidth={2.2} />;
const NEGLECTED_ICON = <CalendarClock size={18} strokeWidth={2.2} />;
const TRAILING_CHEVRON = (
  <ChevronLeft
    size={16}
    aria-hidden="true"
    className="ltr:rotate-180"
    style={{ color: 'var(--fs-muted)' }}
  />
);

export const InsightCard = memo(function InsightCard({ insight, onSelect }: InsightCardProps) {
  const handleSelect = useCallback(() => {
    if (insight && onSelect) onSelect(insight);
  }, [insight, onSelect]);

  const headline = useMemo(() => {
    if (!insight) return null;
    if (insight.kind === 'progression') {
      return (
        <>
          <bdi>{displayExerciseName(insight.exerciseName)}</bdi> בעלייה:{' '}
          <span className="kinetic-number" dir="ltr">
            +{insight.changePct}%
          </span>{' '}
          נפח
        </>
      );
    }
    return (
      <>
        <span className="kinetic-number" dir="ltr">
          {insight.daysSince}
        </span>{' '}
        ימים בלי אימון {translateMuscle(insight.muscle)}
      </>
    );
  }, [insight]);

  if (!insight) return null;

  const isProgression = insight.kind === 'progression';
  const tone = isProgression ? 'nutrition' : 'strength';
  const icon = isProgression ? PROGRESSION_ICON : NEGLECTED_ICON;
  const sub = isProgression
    ? 'מגמה חיובית לעומת השבוע שעבר'
    : 'שווה לשלב באימון הקרוב לשמירה על איזון';

  return (
    <FadeIn>
      <InsightBanner
        tone={tone}
        icon={icon}
        title={headline}
        subtitle={sub}
        trailing={onSelect ? TRAILING_CHEVRON : undefined}
        onClick={onSelect ? handleSelect : undefined}
        className={onSelect ? 'motion-reduce:active:scale-100' : ''}
        ariaLabel="תובנת אימון"
      />
    </FadeIn>
  );
});

export default InsightCard;
