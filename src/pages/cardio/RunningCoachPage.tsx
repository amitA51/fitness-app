// ============================================================================
// RunningCoachPage (/cardio/coach) — "מאמן הריצה".
// ============================================================================
// One screen answers a runner's questions in the order they come up: what do I
// run next (and how, and why), where do I stand against my goal, how is this
// week going, what are my paces — then the AI coach for anything else, and the
// tips behind it all. Every number comes from services/running via
// useRunningCoach; the AI only explains and answers.

import {
  Activity,
  AlertCircle,
  ChevronLeft,
  Compass,
  Gauge,
  RotateCcw,
  Target,
  TrendingUp,
} from 'lucide-react';
import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import PageHeader from '../../components/ui/PageHeader';
import { SkeletonBox } from '../../components/ui/SkeletonLoader';
import { useData } from '../../contexts/DataContext';
import { useRunningCoach } from '../../hooks/useRunningCoach';
import { runningBrief } from '../../services/ai/runningCoach';
import { GOAL_PHASE_LABELS, writeRunningGoal } from '../../services/running/goals';
import { isHotSeason } from '../../services/running/knowledge';
import { UNIT_KM, UNIT_PACE_KM, formatKm, formatPace } from '../../utils/cardio/format';
import { CoachChat } from './coach/CoachChat';
import { GoalCard } from './coach/GoalCard';
import { NextRunCard } from './coach/NextRunCard';
import { PacesCard } from './coach/PacesCard';
import { TipsSection } from './coach/TipsSection';
import { WeekCard } from './coach/WeekCard';
import { GoalSheet } from './components/GoalSheet';
import { PaceCalculatorSheet } from './components/PaceCalculatorSheet';
import './cardio.css';
import './coach/coach.css';

/** Fewer runs than this in four weeks still reads as starting out (tips). */
const BEGINNER_RUNS_28D = 6;

const TACTILE_CLS =
  'transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100';

function CoachSkeleton() {
  return (
    <output
      className="flex flex-col gap-5 w-full"
      aria-busy="true"
      aria-label="טוענים את נתוני מאמן הריצה"
    >
      <SkeletonBox height={132} borderRadius="var(--radius-2xl)" />
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
        <div className="flex flex-col gap-5 lg:col-span-7 min-w-0">
          <SkeletonBox height={290} borderRadius="var(--radius-2xl)" />
          <SkeletonBox height={180} borderRadius="var(--radius-2xl)" />
          <SkeletonBox height={200} borderRadius="var(--radius-2xl)" />
        </div>
        <div className="flex flex-col gap-5 lg:col-span-5 min-w-0">
          <SkeletonBox height={260} borderRadius="var(--radius-2xl)" />
          <SkeletonBox height={180} borderRadius="var(--radius-2xl)" />
        </div>
      </div>
    </output>
  );
}

export default function RunningCoachPage() {
  const navigate = useNavigate();
  const { sessions, isFirstLoad, error, refreshData } = useData();
  // Omit fixed `now` so useRunningCoach's midnight rollover refreshes overnight tabs.
  const coach = useRunningCoach();
  const now = new Date();
  const [goalSheet, setGoalSheet] = useState<'edit' | 'new' | null>(null);
  const [calcOpen, setCalcOpen] = useState(false);

  const goBack = useCallback(() => {
    const idx = (window.history.state as { idx?: number } | null)?.idx;
    if (idx && idx > 0) navigate(-1);
    else navigate('/cardio');
  }, [navigate]);

  // Built at send time, so a run logged meanwhile is in the next answer.
  const getBrief = useCallback(() => runningBrief({ ...coach, now: new Date() }), [coach]);

  const isBeginner = !coach.hasRuns || coach.load.recentRuns.length < BEGINNER_RUNS_28D;
  const easyBand = coach.bands?.find((b) => b.id === 'easy') ?? null;
  const activeGoalPhase =
    coach.progress && coach.progress.phase !== 'past'
      ? GOAL_PHASE_LABELS[coach.progress.phase]
      : null;

  return (
    <div
      className="min-h-screen min-h-[100dvh]"
      style={{ background: 'var(--fs-bg)' }}
      dir="rtl"
      lang="he"
    >
      <PageHeader
        title="מאמן הריצה"
        eyebrow="מה לרוץ, באיזה קצב ולמה"
        onBack={goBack}
        action={
          <button
            type="button"
            className={`focus-ring inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-full text-[13px] font-semibold cursor-pointer whitespace-nowrap ${TACTILE_CLS}`}
            aria-label="מעבר לגרפים ושיאי אירובי"
            onClick={() => navigate('/progress', { state: { tab: 'workouts', subTab: 'cardio' } })}
            style={{
              background: 'var(--fs-surface)',
              color: 'var(--fs-link)',
              border: '1px solid var(--color-border)',
              fontFamily: 'var(--font-body)',
            }}
          >
            <TrendingUp size={15} aria-hidden="true" />
            גרפים
            <ChevronLeft size={14} aria-hidden="true" className="ltr:rotate-180 shrink-0" />
          </button>
        }
      />

      <div className="page-shell page-shell--wide pt-[18px]">
        {isFirstLoad ? (
          <CoachSkeleton />
        ) : (
          <div className="flex flex-col gap-5">
            {error && (
              <div
                className="rc-error flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 py-3.5 px-4 rounded-[var(--radius-xl)]"
                role="alert"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <AlertCircle
                    size={18}
                    aria-hidden="true"
                    className="shrink-0 mt-0.5"
                    style={{ color: 'var(--color-error-fg)' }}
                  />
                  <span>לא הצלחנו לטעון את כל הריצות, ולכן ההמלצות עלולות להיות חלקיות.</span>
                </div>
                <button
                  type="button"
                  className={`focus-ring inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-full text-sm font-semibold cursor-pointer shrink-0 whitespace-nowrap ${TACTILE_CLS}`}
                  style={{
                    background: 'var(--fs-surface)',
                    color: 'var(--fs-ink)',
                    border: '1px solid var(--color-border-strong)',
                    fontFamily: 'var(--font-body)',
                  }}
                  onClick={() => void refreshData()}
                >
                  <RotateCcw size={15} aria-hidden="true" />
                  נסו שוב
                </button>
              </div>
            )}

            {coach.hasRuns ? (
              <section
                data-atmo="cardio"
                aria-label="סיכום מצב הריצה"
                className="atmo-hero-card space-y-3"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="atmo-pill">
                    <Activity size={13} aria-hidden="true" />
                    תמונת מצב
                  </span>
                  {activeGoalPhase && (
                    <span
                      className="text-xs font-semibold px-2.5 py-1 rounded-full"
                      style={{
                        background: 'var(--fs-surface-2)',
                        color: 'var(--fs-ink)',
                        fontFamily: 'var(--font-body)',
                      }}
                    >
                      שלב: {activeGoalPhase}
                    </span>
                  )}
                </div>

                <ul className="atmo-kpi-tray list-none m-0 p-0" aria-label="מדדי ריצה מרכזיים">
                  <li className="atmo-kpi-cell">
                    <span
                      className="text-xs font-semibold"
                      style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
                    >
                      השבוע
                    </span>
                    <div className="inline-flex items-baseline gap-1 flex-wrap">
                      <span
                        dir="ltr"
                        className="kinetic-number tabular-nums text-xl font-bold"
                        style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-ink)' }}
                      >
                        {formatKm(coach.load.thisWeekKm)}
                      </span>
                      <span className="text-xs" style={{ color: 'var(--fs-muted)' }}>
                        {UNIT_KM}
                      </span>
                    </div>
                  </li>

                  <li className="atmo-kpi-cell">
                    <span
                      className="text-xs font-semibold"
                      style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
                    >
                      ריצות (28 יום)
                    </span>
                    <span
                      dir="ltr"
                      className="kinetic-number tabular-nums text-xl font-bold"
                      style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-ink)' }}
                    >
                      {coach.load.recentRuns.length}
                    </span>
                  </li>

                  <li className="atmo-kpi-cell">
                    <span
                      className="inline-flex items-center gap-1 text-xs font-semibold"
                      style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
                    >
                      {easyBand ? (
                        <>
                          <Gauge size={12} aria-hidden="true" />
                          קצב קל
                        </>
                      ) : (
                        <>
                          <Target size={12} aria-hidden="true" />
                          מטרה
                        </>
                      )}
                    </span>
                    {easyBand ? (
                      <div className="inline-flex items-baseline gap-1 flex-wrap">
                        <span
                          dir="ltr"
                          className="kinetic-number tabular-nums text-lg font-bold"
                          style={{ fontFamily: 'var(--font-display)', color: 'var(--atmo-text)' }}
                        >
                          {formatPace(easyBand.fastSec)}
                        </span>
                        <span className="text-xs" style={{ color: 'var(--fs-muted)' }}>
                          {UNIT_PACE_KM}
                        </span>
                      </div>
                    ) : (
                      <span
                        className="text-sm font-bold truncate"
                        style={{ color: 'var(--atmo-text)', fontFamily: 'var(--font-body)' }}
                      >
                        {coach.goal ? coach.goal.label : 'בניית בסיס'}
                      </span>
                    )}
                  </li>
                </ul>
              </section>
            ) : (
              <section
                data-atmo="readiness"
                aria-label="פתיחת מסלול ריצה"
                className="atmo-hero-card space-y-2.5"
              >
                <span className="atmo-pill">
                  <Compass size={13} aria-hidden="true" />
                  מתחילים מאפס
                </span>
                <p
                  className="m-0 text-sm leading-relaxed"
                  style={{ color: 'var(--fs-ink)', fontFamily: 'var(--font-body)' }}
                >
                  אחרי הריצה הראשונה יופיעו כאן סיכום הנפח השבועי, קצבים מותאמים אישית ותחזית למטרה.
                  בינתיים המאמן כבר הכין את האימון הראשון למטה.
                </p>
              </section>
            )}

            <div className="flex flex-col gap-5 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
              <div className="flex flex-col gap-5 lg:col-span-7 min-w-0">
                <NextRunCard next={coach.next} hasRuns={coach.hasRuns} />

                <GoalCard
                  goal={coach.goal}
                  progress={coach.progress}
                  hasReference={coach.reference !== null}
                  estimateOnly={coach.reference?.confidence === 'low'}
                  now={now}
                  onEdit={(fresh) => setGoalSheet(fresh ? 'new' : 'edit')}
                  onClear={() => writeRunningGoal(null)}
                />

                <WeekCard
                  load={coach.load}
                  weeklyGoalKm={coach.weeklyGoalKm}
                  hasRuns={coach.hasRuns}
                  now={now}
                  goalRange={
                    coach.progress && coach.progress.phase !== 'past' ? coach.progress.weekly : null
                  }
                />

                <PacesCard
                  bands={coach.bands}
                  reference={coach.reference}
                  hrMax={coach.hrMax}
                  now={now}
                  onOpenCalculator={() => setCalcOpen(true)}
                />
              </div>

              <div className="flex flex-col gap-5 lg:col-span-5 lg:sticky lg:top-20 min-w-0">
                <CoachChat getBrief={getBrief} subject={coach.goal?.label} />

                <TipsSection isSummer={isHotSeason(now)} isBeginner={isBeginner} />
              </div>
            </div>
          </div>
        )}
      </div>

      <GoalSheet
        key={goalSheet ?? 'closed'}
        isOpen={goalSheet !== null}
        onClose={() => setGoalSheet(null)}
        goal={goalSheet === 'edit' ? coach.goal : null}
      />

      <PaceCalculatorSheet
        key={calcOpen ? 'calc-open' : 'calc-closed'}
        isOpen={calcOpen}
        onClose={() => setCalcOpen(false)}
        sessions={sessions}
      />
    </div>
  );
}
