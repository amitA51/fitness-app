// ============================================================================
// CardioPage (/cardio) — pick an activity, then start live or log it.
// ============================================================================
// Desktop uses a balanced 12-col wide split: activity tile grid + CTAs on
// inline-start; weekly cardio KPIs + Running Coach hub on inline-end.

import { Activity, ChevronLeft, Clock, Flame, Play } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SegmentedArcGauge } from '../../components/atmospheric';
import { ActivityIcon } from '../../components/cardio/ActivityIcon';
import PageHeader from '../../components/ui/PageHeader';
import { useData } from '../../contexts/DataContext';
import { readLastActivity, rememberLastActivity } from '../../services/running/cardioPrefs';
import type { CardioActivity } from '../../types';
import {
  UNIT_KM,
  cardioActivityConfig,
  formatKm,
  loggedActivities,
  mostUsedActivities,
  weeklyCardio,
} from '../../utils/cardio';
import { CoachHubCard } from './coach/CoachHubCard';
import { ActivityPicker } from './components/ActivityPicker';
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
    week.count > 0 ? (
      <span>
        השבוע:{' '}
        <span dir="ltr" className="kinetic-number tabular-nums">
          {week.minutes}
        </span>{' '}
        דק׳
        {week.distanceKm > 0 && (
          <>
            {' · '}
            <span dir="ltr" className="kinetic-number tabular-nums">
              {formatKm(week.distanceKm)}
            </span>{' '}
            {UNIT_KM}
          </>
        )}{' '}
        ·{' '}
        <span dir="ltr" className="kinetic-number tabular-nums">
          {week.count}
        </span>{' '}
        {week.count === 1 ? 'פעילות' : 'פעילויות'}
      </span>
    ) : (
      'בחרו פעילות'
    );

  return (
    <div
      className="min-h-screen min-h-[100dvh]"
      style={{ background: 'var(--fs-bg)' }}
      dir="rtl"
      lang="he"
    >
      <PageHeader title="אירובי וספורט" eyebrow={eyebrow} onBack={goBack} />

      <div className="page-shell page-shell--wide" style={{ paddingTop: 16 }}>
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
                <span style={{ flex: 1, display: 'grid', gap: 2 }}>
                  <span style={{ fontWeight: 600, fontSize: 17 }}>יש אימון פעיל</span>
                  <span style={{ fontSize: 14, color: 'var(--fs-muted)' }}>
                    {cardioActivityConfig(pending).label} · לחצו כדי להמשיך או לסיים
                  </span>
                </span>
                <ChevronLeft size={20} aria-hidden="true" style={{ color: 'var(--fs-muted)' }} />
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
                  className="cta-ghost focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
                  style={{
                    minHeight: 44,
                    paddingInline: 8,
                    fontSize: 12.5,
                    color: 'var(--atmo-text)',
                  }}
                  onClick={() =>
                    navigate('/progress', { state: { tab: 'workouts', subTab: 'cardio' } })
                  }
                >
                  גרפים ושיאים
                  <ChevronLeft size={14} aria-hidden="true" />
                </button>
              </div>

              <SegmentedArcGauge
                progress={Math.min(100, Math.round((week.minutes / 150) * 100))}
                compact
                ariaLabel={`השבוע באירובי: ${week.minutes} דקות, ${formatKm(week.distanceKm)} קילומטר`}
                value={week.distanceKm > 0 ? formatKm(week.distanceKm) : week.minutes}
                sublabel={week.distanceKm > 0 ? `${UNIT_KM} השבוע` : 'דקות השבוע'}
              />

              <div className="atmo-kpi-tray" role="group" aria-label="נתוני אירובי השבוע">
                <div className="atmo-kpi-cell">
                  <div
                    className="flex items-center gap-1 text-[11.5px] font-semibold"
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
                </div>
                <div className="atmo-kpi-cell">
                  <div
                    className="flex items-center gap-1 text-[11.5px] font-semibold"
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
                </div>
                <div className="atmo-kpi-cell">
                  <div className="text-[11.5px] font-semibold" style={{ color: 'var(--fs-muted)' }}>
                    {UNIT_KM}
                  </div>
                  <div
                    dir="ltr"
                    className="kinetic-number tabular-nums text-xl font-bold"
                    style={{ fontFamily: 'var(--font-display)', color: 'var(--atmo-text)' }}
                  >
                    {formatKm(week.distanceKm)}
                  </div>
                </div>
              </div>
            </section>

            <CoachHubCard />
          </div>
        </div>
      </div>
    </div>
  );
}
