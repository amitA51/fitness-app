import { Activity, ChevronLeft, Play } from 'lucide-react';
import { type ReactNode, memo } from 'react';
import type { RecoveryLog } from '../../services/bodyStatsService';
import type {
  TrainingLoadRecommendation,
  TrainingLoadResult,
} from '../../services/trainingLoadService';
import './dashboard.css';

const CTA_READINESS_LABEL: Record<TrainingLoadRecommendation, string> = {
  push: 'מוכנים להעלות עומס',
  maintain: 'מוכנים לשמור על הקצב',
  deload: 'מומלץ עומס קל יותר',
  rest: 'מומלץ יום מנוחה',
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

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={onOpenStartSheet}
        className="home-start-cta focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
        aria-haspopup="dialog"
        aria-expanded={isStartSheetOpen}
        aria-label={hasSessionToday ? 'אימון נוסף' : 'התחלת אימון'}
      >
        <span className="db-start-cta-body">
          {todayRecoveryLog && trainingLoad.hasRecoveryData && (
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
          )}
          <span className="db-start-cta-title">
            {hasSessionToday ? 'אימון נוסף' : 'התחלת אימון'}
          </span>
          <span className="db-start-cta-sub">
            {hasSessionToday
              ? 'לחצו לבחירת תבנית או אימון ריק'
              : 'תבנית מוכנה · בנייה חכמה · או אימון ריק'}
          </span>
        </span>
        <span aria-hidden="true" className="glow-ring-orb db-start-cta-orb">
          <Play size={18} fill="currentColor" aria-hidden="true" className="db-play-nudge" />
        </span>
      </button>

      {quickActions}
    </div>
  );
});
