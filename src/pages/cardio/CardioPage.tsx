// ============================================================================
// CardioPage (/cardio) — pick an activity, then start live or log it.
// ============================================================================
// Desktop uses a balanced 12-col wide split: activity tile grid + CTAs on
// inline-start; weekly cardio KPIs + Running Coach hub on inline-end.

import { Activity, Calculator, ChevronLeft, Clock, Flame, Play } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SegmentedArcGauge } from '../../components/atmospheric/SegmentedArcGauge';
import { ActivityIcon } from '../../components/cardio/ActivityIcon';
import PageHeader from '../../components/ui/PageHeader';
import { useData } from '../../contexts/DataContext';
import { readLastActivity, rememberLastActivity } from '../../services/running/cardioPrefs';
import type { CardioActivity } from '../../types';
import { cardioActivityConfig, mostUsedActivities } from '../../utils/cardio/activities';
import { UNIT_KM, formatKm } from '../../utils/cardio/format';
import { loggedActivities, weeklyCardio } from '../../utils/cardio/stats';
import { CoachHubCard } from './coach/CoachHubCard';
import { ActivityPicker } from './components/ActivityPicker';
import { GearTrackerCard } from './components/GearTrackerCard';
import { PaceCalculatorSheet } from './components/PaceCalculatorSheet';
import { pendingLiveActivity } from './live/useLiveTracker';
import './cardio.css';

function useWeekCardio(): { distanceKm: number; minutes: number; count: number } {
  const { sessions } = useData();
  return useMemo(() => {
    const [week] = weeklyCardio(sessions, 1, new Date());
    return {
      distanceKm: week?.distanceKm ?? 0,
      minutes: Math.round((week?.durationSec ?? 0) / 60),
      count: week?.count ?? 0,
    };
  }, [sessions]);
}

export default function CardioPage() {
  const navigate = useNavigate();
  const { sessions } = useData();
  const [activity, setActivity] = useState<CardioActivity>(readLastActivity);
  const week = useWeekCardio();
  const top = useMemo(() => mostUsedActivities(loggedActivities(sessions)), [sessions]);
  const [pending, setPending] = useState(pendingLiveActivity);
  const [calcOpen, setCalcOpen] = useState(false);

  // Re-check pending live activity whenever the tab/app regains focus or
  // localStorage changes so finishing or discarding a run clears the banner.
  useEffect(() => {
    const syncPending = () => setPending(pendingLiveActivity());
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncPending();
    };
    window.addEventListener('focus', syncPending);
    window.addEventListener('storage', syncPending);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', syncPending);
      window.removeEventListener('storage', syncPending);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const choose = useCallback((id: CardioActivity) => {
    setActivity(id);
    rememberLastActivity(id);
  }, []);

  const goBack = useCallback(() => {
    const idx = (window.history.state as { idx?: number } | null)?.idx;
    if (idx && idx > 0) navigate(-1);
    else navigate('/');
  }, [navigate]);

  const eyebrow =
    week.count > 0
      ? [
          `השבוע: ${week.minutes} דק׳`,
          week.distanceKm > 0 ? `${formatKm(week.distanceKm)} ${UNIT_KM}` : null,
          `${week.count} ${week.count === 1 ? 'פעילות' : 'פעילויות'}`,
        ]
          .filter(Boolean)
          .join(' · ')
      : 'בחרו פעילות';

  return (
    <div
      className="min-h-screen min-h-[100dvh]"
      style={{ background: 'var(--fs-bg)' }}
      dir="rtl"
      lang="he"
    >
      <PageHeader title="אירובי וספורט" eyebrow={eyebrow} onBack={goBack} />

      <div className="page-shell page-shell--wide pt-4">
        <div className="flex flex-col gap-5 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
          {/* Primary column (7/12): pending live banner, activity picker, and actions */}
          <div className="flex flex-col gap-5 lg:col-span-7 min-w-0">
            {pending && (
              <button
                type="button"
                className="choice-row focus-ring transition-transform duration-150 active:scale-[0.98] motion-reduce:active:scale-100"
                data-accent="true"
                onClick={() => navigate(`/cardio/live?activity=${pending}`)}
              >
                <span className="choice-row-icon" aria-hidden="true">
                  <ActivityIcon activity={pending} />
                </span>
                <span className="flex-1 grid gap-0.5">
                  <span className="font-semibold text-[17px]">יש אימון פעיל</span>
                  <span className="text-sm" style={{ color: 'var(--fs-muted)' }}>
                    {cardioActivityConfig(pending).label} · לחצו כדי להמשיך או לסיים
                  </span>
                </span>
                <ChevronLeft
                  size={20}
                  aria-hidden="true"
                  className="ltr:rotate-180 shrink-0"
                  style={{ color: 'var(--fs-muted)' }}
                />
              </button>
            )}

            <ActivityPicker
              value={activity}
              onChange={choose}
              top={top}
              variant="tiles"
              label="הפעילויות שלכם"
            />

            <div className="cardio-actions">
              <button
                type="button"
                className="start-workout-btn focus-ring min-h-[48px] whitespace-nowrap"
                onClick={() => navigate(`/cardio/live?activity=${activity}`)}
              >
                <Play size={20} aria-hidden="true" />
                התחילו עכשיו
              </button>
              <button
                type="button"
                className="cta-secondary focus-ring min-h-[48px] whitespace-nowrap"
                onClick={() => navigate(`/cardio/log?activity=${activity}`)}
              >
                רשמו פעילות שכבר עשיתם
              </button>
            </div>
          </div>

          {/* Secondary column (5/12): Weekly cardio summary, Running Coach, analytics link */}
          <div className="flex flex-col gap-5 lg:col-span-5 min-w-0">
            <section
              data-atmo="cardio"
              aria-label="סיכום אירובי שבועי"
              className="atmo-hero-card space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="atmo-pill m-0">
                  <Activity size={13} aria-hidden="true" />
                  השבוע באירובי
                </h2>
                <button
                  type="button"
                  className="cta-ghost focus-ring min-h-[44px] px-2 text-[12.5px] active:scale-[0.98] motion-reduce:active:scale-100"
                  style={{ color: 'var(--atmo-text)' }}
                  onClick={() =>
                    navigate('/progress', { state: { tab: 'workouts', subTab: 'cardio' } })
                  }
                >
                  גרפים ושיאים
                  <ChevronLeft size={14} aria-hidden="true" className="ltr:rotate-180 shrink-0" />
                </button>
              </div>

              <SegmentedArcGauge
                progress={Math.min(100, Math.round((week.minutes / 150) * 100))}
                compact
                ariaLabel={`השבוע באירובי: ${week.minutes} דקות, ${formatKm(week.distanceKm)} קילומטר`}
                value={week.distanceKm > 0 ? formatKm(week.distanceKm) : week.minutes}
                sublabel={week.distanceKm > 0 ? `${UNIT_KM} השבוע` : 'דקות השבוע'}
              />

              <ul className="atmo-kpi-tray list-none m-0 p-0" aria-label="נתוני אירובי השבוע">
                <li className="atmo-kpi-cell">
                  <div
                    className="flex items-center gap-1 text-xs font-semibold"
                    style={{ color: 'var(--fs-muted)' }}
                  >
                    <Flame size={12} aria-hidden="true" />
                    פעילויות
                  </div>
                  <div
                    dir="ltr"
                    className="kinetic-number tabular-nums text-xl font-bold"
                    style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-ink)' }}
                  >
                    {week.count}
                  </div>
                </li>
                <li className="atmo-kpi-cell">
                  <div
                    className="flex items-center gap-1 text-xs font-semibold"
                    style={{ color: 'var(--fs-muted)' }}
                  >
                    <Clock size={12} aria-hidden="true" />
                    דקות
                  </div>
                  <div
                    dir="ltr"
                    className="kinetic-number tabular-nums text-xl font-bold"
                    style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-ink)' }}
                  >
                    {week.minutes}
                  </div>
                </li>
                <li className="atmo-kpi-cell">
                  <div className="text-xs font-semibold" style={{ color: 'var(--fs-muted)' }}>
                    {UNIT_KM}
                  </div>
                  <div
                    dir="ltr"
                    className="kinetic-number tabular-nums text-xl font-bold"
                    style={{ fontFamily: 'var(--font-display)', color: 'var(--atmo-text)' }}
                  >
                    {formatKm(week.distanceKm)}
                  </div>
                </li>
              </ul>
            </section>

            <CoachHubCard />

            <button
              type="button"
              className="cardio-tool-trigger focus-ring"
              onClick={() => setCalcOpen(true)}
            >
              <span className="cardio-tool-trigger-icon" aria-hidden="true">
                <Calculator size={20} />
              </span>
              <span className="flex-1 grid gap-0.5 min-w-0">
                <span className="font-bold text-[16px]" style={{ color: 'var(--fs-heading)' }}>
                  מחשבון קצב ומרוצים
                </span>
                <span className="text-xs" style={{ color: 'var(--fs-muted)' }}>
                  תחזית ריגל, אזורי אימון ופיצולי קצב
                </span>
              </span>
              <ChevronLeft
                size={20}
                aria-hidden="true"
                className="ltr:rotate-180"
                style={{ color: 'var(--fs-muted)', flexShrink: 0 }}
              />
            </button>

            <GearTrackerCard sessions={sessions} />
          </div>
        </div>
      </div>

      <PaceCalculatorSheet
        key={calcOpen ? 'open' : 'closed'}
        isOpen={calcOpen}
        onClose={() => setCalcOpen(false)}
        sessions={sessions}
      />
    </div>
  );
}
