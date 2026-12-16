import { Activity, ChevronLeft, Play } from 'lucide-react';
import { type ReactNode, memo } from 'react';
import type { RecoveryLog } from '../../services/bodyStatsService';
import type {
  TrainingLoadRecommendation,
  TrainingLoadResult,
} from '../../services/trainingLoadService';
import { prefetchRoute } from '../../utils/routePrefetch';
import './dashboard.css';
import { HIGH_LOAD_CONTEXT_LABEL, isHighLoadLowReadiness } from './readinessCardData';

const warmWorkoutRoute = () => prefetchRoute('/workout');

const CTA_READINESS_LABEL: Record<TrainingLoadRecommendation, string> = {
  push: 'מוכנים להעלות עומס',
  maintain: 'מוכנים לשמור על הקצב',
  deload: 'יום מתאים לעומס קל',
  rest: 'זמן טוב להתאוששות',
};

interface DashboardStartCtaProps {
  coachLeadsToday: boolean;
  isStartSheetOpen: boolean;
  hasSessionToday: boolean;
  todayRecoveryLog: RecoveryLog | null;
  trainingLoad: TrainingLoadResult;
  onOpenStartSheet: () => void;
  quickActions: ReactNode;
}

export const DashboardStartCta = memo(function DashboardStartCta({
  coachLeadsToday,
  isStartSheetOpen,
  hasSessionToday,
  todayRecoveryLog,
  trainingLoad,
  onOpenStartSheet,
  quickActions,
}: DashboardStartCtaProps) {
  if (coachLeadsToday) {
    return (
      <div className="space-y-3">
        <button
          type="button"
          onClick={onOpenStartSheet}
          onMouseEnter={warmWorkoutRoute}
          onTouchStart={warmWorkoutRoute}
          onFocus={warmWorkoutRoute}
          className="cta-ghost db-ghost-full transition-ui focus-ring whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100"
          aria-haspopup="dialog"
          aria-expanded={isStartSheetOpen}
        >
          בחירת אימון אחר
          <ChevronLeft size={14} aria-hidden="true" className="ltr:rotate-180 shrink-0" />
        </button>
        {quickActions}
      </div>
    );
  }

  const showLoadContextChip = isHighLoadLowReadiness(trainingLoad);
  const isRecoveryDay =
    Boolean(todayRecoveryLog && trainingLoad.hasRecoveryData) &&
    trainingLoad.recommendation === 'rest';
  const ctaSubtitle = hasSessionToday
    ? 'האימון של היום הושלם · תבנית או אימון חופשי'
    : isRecoveryDay
      ? 'גם תנועה קלה או מתיחות נחשבות · בחירת אימון'
      : 'תבנית מוכנה · בנייה חכמה · או אימון חופשי';

  return (
    <div className="flex flex-col gap-3 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-center">
      <div className="lg:col-span-5 min-w-0">
        <button
          type="button"
          onClick={onOpenStartSheet}
          onMouseEnter={warmWorkoutRoute}
          onTouchStart={warmWorkoutRoute}
          onFocus={warmWorkoutRoute}
          className="home-start-cta db-start-cta-card focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
          aria-haspopup="dialog"
          aria-expanded={isStartSheetOpen}
          aria-label={hasSessionToday ? 'אימון נוסף' : 'התחלת אימון'}
        >
          <span className="db-start-cta-body">
            {todayRecoveryLog && trainingLoad.hasRecoveryData && (
              <span className="flex flex-wrap items-center gap-1.5 max-w-full">
                <span className="db-start-cta-readiness">
                  <Activity size={12} aria-hidden="true" className="shrink-0" />
                  <span className="truncate">
                    מוכנות{' '}
                    <span dir="ltr" className="kinetic-number">
                      {trainingLoad.readinessScore}
                    </span>
                    {' · '}
                    {CTA_READINESS_LABEL[trainingLoad.recommendation]}
                  </span>
                </span>
                {showLoadContextChip && (
                  <span className="db-start-cta-context-chip">{HIGH_LOAD_CONTEXT_LABEL}</span>
                )}
              </span>
            )}
            <span className="db-start-cta-title">
              {hasSessionToday ? 'אימון נוסף' : 'התחלת אימון'}
            </span>
            <span className="db-start-cta-sub">{ctaSubtitle}</span>
          </span>
          <span aria-hidden="true" className="glow-ring-orb db-start-cta-orb">
            <Play size={18} fill="currentColor" aria-hidden="true" className="db-play-nudge" />
          </span>
        </button>
      </div>

      {quickActions && <div className="lg:col-span-7 min-w-0">{quickActions}</div>}
    </div>
  );
});
