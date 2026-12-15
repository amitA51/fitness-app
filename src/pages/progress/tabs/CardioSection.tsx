// ============================================================================
// CardioSection — Progress › אימונים › אירובי.
// ============================================================================
// Answers a runner's questions in order: how far this week (against a goal),
// the last 12 weeks, am I getting faster, my records, what could I race, and
// which heart-rate zone is which. Every block hides itself until there is data
// that can honestly fill it. The cards live in ./cardio/.

import { Footprints } from 'lucide-react';
import { memo, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { readAthleteProfile } from '../../../services/intelligence/profile';
import { effectiveHrMax, useCardioPrefs } from '../../../services/running/cardioPrefs';
import { computeAerobicEfficiency } from '../../../services/running/hrAnalytics';
import { runningLoad } from '../../../services/running/trainingLoad';
import type { WorkoutSession } from '../../../types';
import {
  type DatedEffort,
  bestRecentRun,
  cardioRecords,
  datedEfforts,
  totalsByActivity,
  totalsByDiscipline,
  weeklyCardio,
} from '../../../utils/cardio/stats';
import { PaceTrend, type PaceTrendPoint, WeeklyBars } from '../components/CardioCharts';
import { SectionCard } from '../components/SectionCard';
import { HrZonesCard } from './cardio/HrZonesCard';
import { MileageSafetyCard } from './cardio/MileageSafetyCard';
import { OtherCardioCard } from './cardio/OtherCardioCard';
import { type PrefsEditing, PrefsSheet } from './cardio/PrefsSheet';
import { RaceEstimateCard } from './cardio/RaceEstimateCard';
import { RecordsCard } from './cardio/RecordsCard';
import { RunningCoachLink } from './cardio/RunningCoachLink';
import { WeekGoalCard } from './cardio/WeekGoalCard';
import './cardio/progress-cardio.css';

export const CardioSection = memo(function CardioSection({
  sessions,
}: {
  sessions: WorkoutSession[];
}) {
  const navigate = useNavigate();
  const prefs = useCardioPrefs();
  const [editing, setEditing] = useState<PrefsEditing>(null);

  const efforts = useMemo(() => datedEfforts(sessions), [sessions]);
  const runs = useMemo(() => efforts.filter((e) => e.discipline === 'running'), [efforts]);
  const hasRuns = runs.length > 0;
  // Kilometres only mean something when every effort has them; one yoga class
  // or padel game in the mix and the chart counts minutes, which every sport has.
  const allDistance = efforts.length > 0 && efforts.every((e) => e.distanceKm > 0);
  // 12 weeks, minus the empty ones before the first effort (a week before
  // someone started is not a week they skipped) — but never fewer than 4.
  const weeks = useMemo(() => {
    const all = weeklyCardio(sessions, 12, new Date(), hasRuns ? 'running' : undefined);
    const first = all.findIndex((w) => w.count > 0);
    return first <= 0 ? all : all.slice(Math.min(first, all.length - 4));
  }, [sessions, hasRuns]);
  const thisWeek = weeks[weeks.length - 1];
  const paces = useMemo<PaceTrendPoint[]>(() => {
    const out: PaceTrendPoint[] = [];
    for (const e of runs) {
      if (e.distanceKm < 1 || e.durationSec <= 0) continue;
      out.push({
        sessionId: e.sessionId,
        at: e.at,
        date: e.date,
        secPerKm: e.durationSec / e.distanceKm,
        distanceKm: e.distanceKm,
        runType: e.runType,
        avgHr: e.avgHr,
      });
    }
    return out.slice(-20);
  }, [runs]);
  const hrMax = useMemo(() => effectiveHrMax(prefs, readAthleteProfile().age), [prefs]);
  const runLoad = useMemo(
    () => (hasRuns ? runningLoad(sessions, { bands: null, hrMax: hrMax?.hrMax ?? null }) : null),
    [hasRuns, sessions, hrMax]
  );
  const aerobicEfficiency = useMemo(
    () => (hasRuns ? computeAerobicEfficiency(sessions) : null),
    [hasRuns, sessions]
  );
  const records = useMemo(() => cardioRecords(sessions), [sessions]);
  const best = useMemo(() => bestRecentRun(sessions), [sessions]);

  // Other disciplines, last 30 days — and the sports inside "other" one by one.
  const { others, otherActivities } = useMemo(() => {
    const from = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const recent: DatedEffort[] = [];
    const recentOther: DatedEffort[] = [];
    for (const e of efforts) {
      if (e.discipline === 'running' || e.at < from) continue;
      recent.push(e);
      if (e.discipline === 'other') recentOther.push(e);
    }
    return {
      others: totalsByDiscipline(recent),
      otherActivities: totalsByActivity(recentOther),
    };
  }, [efforts]);

  if (efforts.length === 0) {
    return (
      <SectionCard rail={false}>
        <div className="flex flex-col items-center py-10 text-center gap-3">
          <Footprints size={36} className="pc-accent-text-icon" aria-hidden="true" />
          <div className="pc-empty-copy">
            <p className="pc-empty-title">עוד אין אירובי או ספורט</p>
            <p className="pc-empty-desc">
              ריצות, רכיבות, שחייה, יוגה, משחקי כדור ועוד יופיעו כאן עם זמן, מרחק ושיאים.
            </p>
          </div>
          <button
            type="button"
            className="start-workout-btn focus-ring pc-empty-cta"
            onClick={() => navigate('/cardio')}
          >
            אירובי וספורט
          </button>
        </div>
      </SectionCard>
    );
  }

  const goal = prefs.weeklyGoalKm;

  return (
    <div className="space-y-4">
      {/* This week against the goal, ACWR safety gauge, and the way to the running coach */}
      {hasRuns && (
        <>
          <WeekGoalCard
            weekKm={thisWeek?.distanceKm ?? 0}
            goal={goal}
            onEditGoal={() => setEditing('goal')}
          />
          {runLoad && <MileageSafetyCard load={runLoad} />}
          <RunningCoachLink />
        </>
      )}

      {/* Last 12 weeks */}
      <SectionCard>
        <WeeklyBars
          weeks={weeks}
          measure={hasRuns || allDistance ? 'km' : 'min'}
          goalKm={hasRuns ? goal : null}
          title={
            hasRuns
              ? 'קילומטרים ריצה בשבוע'
              : allDistance
                ? 'קילומטרים אירובי בשבוע'
                : 'דקות פעילות בשבוע'
          }
        />
      </SectionCard>

      {/* Getting faster? */}
      {paces.length >= 3 && (
        <SectionCard>
          <PaceTrend points={paces} efficiency={aerobicEfficiency} />
        </SectionCard>
      )}

      {hasRuns && (records.longest || records.fastest.size > 0) && (
        <RecordsCard records={records} />
      )}

      {best && <RaceEstimateCard best={best} />}

      <HrZonesCard prefs={prefs} sessions={sessions} onEdit={() => setEditing('hr')} />

      {(others.length > 0 || otherActivities.length > 0) && (
        <OtherCardioCard
          totals={others}
          activities={otherActivities}
          title={
            hasRuns ? 'פעילויות נוספות ב־30 הימים האחרונים' : 'הפעילויות שלכם ב־30 הימים האחרונים'
          }
        />
      )}

      {/* Keyed per opening so the fields start from the saved values each time. */}
      <PrefsSheet
        key={editing ?? 'closed'}
        editing={editing}
        prefs={prefs}
        onClose={() => setEditing(null)}
      />
    </div>
  );
});
