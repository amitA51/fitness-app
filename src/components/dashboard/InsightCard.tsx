import { CalendarClock, ChevronLeft, TrendingUp } from 'lucide-react';
import { type ReactNode, memo } from 'react';
import { translateMuscle } from '../../constants/muscleNames';
import { InsightBanner } from '../atmospheric';
import { FadeIn } from '../motion/FadeIn';
import { displayExerciseName } from './homeStats';
import type { DashboardInsight } from './insightPicker';

interface InsightCardProps {
  insight: DashboardInsight | null;
  /** Optional navigation handler making the insight actionable in 1 tap. */
  onSelect?: (insight: DashboardInsight) => void;
}

export const InsightCard = memo(function InsightCard({ insight, onSelect }: InsightCardProps) {
  if (!insight) return null;

  let icon: ReactNode;
  let headline: ReactNode;
  let sub: string;
  const tone = insight.kind === 'progression' ? 'nutrition' : 'strength';

  switch (insight.kind) {
    case 'progression':
      icon = <TrendingUp size={18} strokeWidth={2.2} />;
      headline = (
        <>
          <bdi>{displayExerciseName(insight.exerciseName)}</bdi> בעלייה:{' '}
          <span className="kinetic-number" dir="ltr">
            +{insight.changePct}%
          </span>{' '}
          נפח
        </>
      );
      sub = 'מגמה חיובית לעומת השבוע שעבר';
      break;
    case 'neglected':
      icon = <CalendarClock size={18} strokeWidth={2.2} />;
      headline = (
        <>
          <span className="kinetic-number" dir="ltr">
            {insight.daysSince}
          </span>{' '}
          ימים בלי אימון {translateMuscle(insight.muscle)}
        </>
      );
      sub = 'שווה לשלב באימון הקרוב לשמירה על איזון';
      break;
  }

  return (
    <FadeIn>
      <InsightBanner
        tone={tone}
        icon={icon}
        title={headline}
        subtitle={sub}
        trailing={
          onSelect ? (
            <ChevronLeft
              size={16}
              aria-hidden="true"
              className="ltr:rotate-180"
              style={{ color: 'var(--fs-muted)' }}
            />
          ) : undefined
        }
        onClick={onSelect ? () => onSelect(insight) : undefined}
        className={onSelect ? 'motion-reduce:active:scale-100' : ''}
        ariaLabel="תובנת אימון"
      />
    </FadeIn>
  );
});

export default InsightCard;
