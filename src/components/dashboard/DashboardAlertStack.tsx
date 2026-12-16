import { Suspense, lazy, memo } from 'react';
import { CoachMark } from '../guidance/CoachMark';
import { DashboardSkeletonBase, InsightErrorChip } from './DashboardCorePrimitives';

const LazyFirstRunHero = lazy(() =>
  import('./DashboardCards').then((m) => ({ default: m.FirstRunHero }))
);
const LazyCoachIntentEntry = lazy(() =>
  import('./DashboardCards').then((m) => ({ default: m.CoachIntentEntry }))
);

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
 * Conditional onboarding cards load lazily so returning users do not pay for
 * `FirstRunHero`, `HoloSlabCard`, `StepPathTimeline`, or `CoachRequestCard`.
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
        <DashboardSkeletonBase hasTemplatesSection={hasTemplatesSection} />
      ) : insightsError && !hasAnySession ? (
        <InsightErrorChip message={insightsError} onRetry={onRetryInsights} />
      ) : !hasAnySession ? (
        <>
          {hasCoachIntent && (
            <Suspense fallback={null}>
              <LazyCoachIntentEntry />
            </Suspense>
          )}
          {!coachLeadsToday && (
            <div className="lg:max-w-2xl lg:mx-auto w-full">
              <Suspense fallback={null}>
                <LazyFirstRunHero
                  onStartTemplate={onStartTemplate}
                  onStartEmpty={onStartEmpty}
                  onCardio={onCardio}
                  hasCoach={coached}
                />
              </Suspense>
            </div>
          )}
        </>
      ) : null}
    </>
  );
});
