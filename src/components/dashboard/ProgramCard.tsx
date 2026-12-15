// ============================================================================
// ProgramCard — trainee Dashboard card for the built-in 12-week program
// Fresh Steel / Obsidian design system
// ============================================================================

import { ChevronLeft, Sparkles, Trophy } from 'lucide-react';
import { memo, useCallback, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  type ProgramView,
  getProgramViewSnapshot,
  subscribeProgramProgress,
} from './programCardState';
import { DASHBOARD_SURFACE_CARD, TACTILE_PRESS } from './surfaceStyles';

const ProgramCompletedCard = memo(function ProgramCompletedCard({
  totalWeeks,
  onOpen,
}: {
  totalWeeks: number;
  onOpen: () => void;
}) {
  return (
    <section className={`${DASHBOARD_SURFACE_CARD} db-program-card`} aria-label="תוכנית האימון">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="db-program-orb">
          <Trophy size={20} strokeWidth={2} />
        </span>
        <div className="flex-1 min-w-0">
          <span className="db-program-kicker">הושלם</span>
          <div className="db-program-title mt-0.5">
            סיימתם את כל{' '}
            <span dir="ltr" className="kinetic-number">
              {totalWeeks}
            </span>{' '}
            השבועות
          </div>
        </div>
        <button
          type="button"
          onClick={onOpen}
          className={`db-program-open-btn focus-ring whitespace-nowrap ${TACTILE_PRESS}`}
          aria-label="פתיחת תוכנית האימון"
        >
          פתיחה
          <ChevronLeft size={14} aria-hidden="true" className="ltr:rotate-180 shrink-0" />
        </button>
      </div>
    </section>
  );
});

const ProgramNotStartedCard = memo(function ProgramNotStartedCard({
  totalWeeks,
  titleHe,
  onOpen,
}: {
  totalWeeks: number;
  titleHe: string;
  onOpen: () => void;
}) {
  return (
    <section className={`${DASHBOARD_SURFACE_CARD} magnetic-card p-0`}>
      <button
        type="button"
        onClick={onOpen}
        className={`db-program-invite-btn focus-ring ${TACTILE_PRESS}`}
        aria-label="התחלת תוכנית האימון בת 12 השבועות"
      >
        <span aria-hidden="true" className="db-program-orb">
          <Sparkles size={20} strokeWidth={2} />
        </span>
        <span className="min-w-0 flex flex-col gap-0.5 flex-1">
          <span className="db-program-kicker">
            <span dir="ltr" className="kinetic-number">
              {totalWeeks}
            </span>{' '}
            שבועות ·{' '}
            <span dir="ltr" className="kinetic-number">
              5
            </span>{' '}
            אימונים בשבוע
          </span>
          <span className="db-program-title">תוכנית האימון</span>
          <span className="db-program-desc">
            התקדמות מודרכת לפי <bdi dir="ltr">RPE</bdi>: התחילו את {titleHe}.
          </span>
        </span>
        <ChevronLeft
          size={18}
          aria-hidden="true"
          className="ltr:rotate-180 shrink-0"
          style={{ color: 'var(--fs-muted)' }}
        />
      </button>
    </section>
  );
});

const ProgramActiveCard = memo(function ProgramActiveCard({
  view,
  onOpen,
}: {
  view: Extract<ProgramView, { kind: 'active' }>;
  onOpen: () => void;
}) {
  const progressRatio = Math.max(0, Math.min(1, view.pct / 100));

  return (
    <section className={`${DASHBOARD_SURFACE_CARD} db-program-card`} aria-label="תוכנית האימון">
      <div className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="db-program-kicker db-program-kicker--bold">
            תוכנית{' '}
            <span dir="ltr" className="kinetic-number">
              12
            </span>{' '}
            השבועות
          </span>
          <span className="db-program-meta">
            <span dir="ltr" className="kinetic-number">
              {view.completedCount}/{view.totalDays}
            </span>{' '}
            ·{' '}
            <span dir="ltr" className="kinetic-number" style={{ color: 'var(--fs-ink)' }}>
              {view.pct}%
            </span>
          </span>
        </div>

        <div>
          <div className="db-program-title db-program-title--lg">
            שבוע{' '}
            <span dir="ltr" className="kinetic-number">
              {view.week}
            </span>{' '}
            · {view.dayHe}
          </div>
          <div className="db-program-desc mt-0.5">
            <span dir="ltr" className="kinetic-number">
              {view.exerciseCount}
            </span>{' '}
            תרגילים · {view.blockHe}
          </div>
        </div>

        {/* RTL-native GPU scaleX progress bar backed by semantic <progress>. */}
        <div className="db-program-track relative">
          <progress
            value={view.pct}
            max={100}
            aria-valuenow={view.pct}
            aria-label="התקדמות בתוכנית האימון"
            className="sr-only"
          />
          <div
            aria-hidden="true"
            className="db-program-fill"
            style={{ transform: `scaleX(${progressRatio})` }}
          />
        </div>

        <button
          type="button"
          onClick={onOpen}
          className={`db-program-cta focus-ring whitespace-nowrap ${TACTILE_PRESS} [@media(hover:hover)]:hover:brightness-95`}
          aria-label="המשך לתוכנית האימון"
        >
          המשך לתוכנית
          <ChevronLeft size={16} aria-hidden="true" className="ltr:rotate-180 shrink-0" />
        </button>
      </div>
    </section>
  );
});

export function ProgramCard() {
  const navigate = useNavigate();
  const view = useSyncExternalStore(
    subscribeProgramProgress,
    getProgramViewSnapshot,
    getProgramViewSnapshot
  );

  const goToProgram = useCallback(() => navigate('/program'), [navigate]);

  if (view.kind === 'completed') {
    return <ProgramCompletedCard totalWeeks={view.totalWeeks} onOpen={goToProgram} />;
  }

  if (view.kind === 'not-started') {
    return (
      <ProgramNotStartedCard
        totalWeeks={view.totalWeeks}
        titleHe={view.titleHe}
        onOpen={goToProgram}
      />
    );
  }

  return <ProgramActiveCard view={view} onOpen={goToProgram} />;
}

export default ProgramCard;
