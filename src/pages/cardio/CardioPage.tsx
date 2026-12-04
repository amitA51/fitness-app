// ============================================================================
// CardioPage (/cardio) — pick an activity, then start live or log it.
// ============================================================================
// One screen, two exits: "התחילו עכשיו" opens the live tracker (timer, and GPS
// for outdoor activities), "רשמו פעילות שכבר עשיתם" opens the log form. The
// activity picked last time is preselected, so a regular runner taps once.

import { ChevronLeft, Play } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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

/** Cardio done this week (completed sessions only): distance, time + number of efforts. */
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
  const [pending] = useState(pendingLiveActivity);

  const choose = useCallback((id: CardioActivity) => {
    setActivity(id);
    rememberLastActivity(id);
  }, []);

  const goBack = useCallback(() => {
    const idx = (window.history.state as { idx?: number } | null)?.idx;
    if (idx && idx > 0) navigate(-1);
    else navigate('/');
  }, [navigate]);

  // Time for everything; kilometres only when a distance sport added some
  // (a week of yoga and padel is not "0 ק״מ").
  const eyebrow =
    week.count > 0 ? (
      <span>
        השבוע: <span className="kinetic-number">{week.minutes}</span> דק׳
        {week.distanceKm > 0 && (
          <>
            {' · '}
            <span className="kinetic-number">{formatKm(week.distanceKm)}</span> {UNIT_KM}
          </>
        )}{' '}
        · <span className="kinetic-number">{week.count}</span>{' '}
        {week.count === 1 ? 'פעילות' : 'פעילויות'}
      </span>
    ) : (
      'בחרו פעילות'
    );

  return (
    <div style={{ background: 'var(--fs-bg)', minHeight: '100%' }} dir="rtl">
      <PageHeader title="אירובי וספורט" eyebrow={eyebrow} onBack={goBack} />

      <div className="page-shell page-shell--reading" style={{ paddingTop: 16 }}>
        <div className="page-stack">
          {pending && (
            <button
              type="button"
              className="choice-row focus-ring"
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
          <CoachHubCard />
          <ActivityPicker
            value={activity}
            onChange={choose}
            top={top}
            variant="tiles"
            label="הפעילויות שלכם"
          />
        </div>

        <div className="cardio-actions" style={{ marginTop: 20 }}>
          <button
            type="button"
            className="start-workout-btn focus-ring"
            onClick={() => navigate(`/cardio/live?activity=${activity}`)}
          >
            <Play size={20} aria-hidden="true" />
            התחילו עכשיו
          </button>
          <button
            type="button"
            className="cta-secondary focus-ring"
            onClick={() => navigate(`/cardio/log?activity=${activity}`)}
          >
            רשמו פעילות שכבר עשיתם
          </button>
          <button
            type="button"
            className="cta-ghost focus-ring"
            onClick={() => navigate('/progress', { state: { tab: 'workouts', subTab: 'cardio' } })}
          >
            גרפים, שיאים ואזורי דופק
            <ChevronLeft size={14} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
