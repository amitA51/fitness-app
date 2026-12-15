import { memo } from 'react';
import { CoachMark } from '../guidance/CoachMark';
import {
  CoachIntentEntry,
  DashboardSkeleton,
  FirstRunHero,
  InsightErrorChip,
} from './DashboardCards';

export interface DashboardAlertStackProps {
  showNoviceHint: boolean;
  showSkeleton: boolean;
  hasTemplatesSection: boolean;
  insightsError: string | null;
  hasAnySession: boolean;
  hasCoachIntent: boolean;
  coachLeadsToday: boolean;
  coached: boolean;
  onRetryInsights: () => void;
  onStartTemplate: () => void;
  onStartEmpty: () => void;
  onCardio: () => void;
}

/**
 * Status/onboarding stack for the dashboard: renders the novice coach mark,
 * first-load skeleton, empty-state insights error chip, or first-run hero.
 */
export const DashboardAlertStack = memo(function DashboardAlertStack({
  showNoviceHint,
  showSkeleton,
  hasTemplatesSection,
  insightsError,
  hasAnySession,
  hasCoachIntent,
  coachLeadsToday,
  coached,
  onRetryInsights,
  onStartTemplate,
  onStartEmpty,
  onCardio,
}: DashboardAlertStackProps) {
  return (
    <>
      {showNoviceHint && (
        <CoachMark hintKey="hintDashboard" dismissLabel="הבנתי" dismissAriaLabel="הבנתי, סגירה">
          לחצו על הכפתור למעלה: בחרו תבנית או אימון ריק, והאפליקציה תנחה אתכם בסטים.
        </CoachMark>
      )}

      {showSkeleton ? (
        <DashboardSkeleton hasTemplatesSection={hasTemplatesSection} />
      ) : insightsError && !hasAnySession ? (
        <InsightErrorChip message={insightsError} onRetry={onRetryInsights} />
      ) : !hasAnySession ? (
        <>
          {hasCoachIntent && <CoachIntentEntry />}
          {!coachLeadsToday && (
            <div className="lg:max-w-2xl lg:mx-auto w-full">
              <FirstRunHero
                onStartTemplate={onStartTemplate}
                onStartEmpty={onStartEmpty}
                onCardio={onCardio}
                hasCoach={coached}
              />
            </div>
          )}
        </>
      ) : null}
    </>
  );
});
