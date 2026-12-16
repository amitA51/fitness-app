import { useEffect, useState } from 'react';
import { COACH_LINK_STATE_EVENT } from '../../services/coach/coachLinkEvents';
import { getCoachLinkState } from '../../services/coach/coachLinkState';
import type { ScheduledWorkout } from '../../services/coach/scheduleService';
import { toLocalDateStr } from '../../utils/dateUtils';
import { logger } from '../../utils/logger';

const COACH_PLAN_LOOKAHEAD_DAYS = 14;
const HE_WEEKDAY_FMT = new Intl.DateTimeFormat('he-IL', { weekday: 'long' });
const HE_DAY_MONTH_FMT = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long' });

export interface CoachPlan {
  coached: boolean;
  rows: readonly ScheduledWorkout[];
}

const NO_COACH_PLAN: CoachPlan = { coached: false, rows: [] };

export function useCoachPlan(refreshKey = 0): CoachPlan {
  const [plan, setPlan] = useState<CoachPlan>(NO_COACH_PLAN);

  useEffect(() => {
    if (refreshKey < 0) return;
    let active = true;
    const load = async () => {
      try {
        const link = await getCoachLinkState();
        if (!active || link === null) return;
        if (link.coachIds.length === 0) {
          setPlan(NO_COACH_PLAN);
          return;
        }
        const now = new Date();
        const until = new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate() + COACH_PLAN_LOOKAHEAD_DAYS - 1
        );
        const { getMySchedule } = await import('../../services/coach/scheduleService');
        const rows = await getMySchedule(toLocalDateStr(now), toLocalDateStr(until));
        if (active) setPlan({ coached: true, rows });
      } catch (err) {
        logger.db.warn('Coach plan for home could not be read (non-fatal)', err);
      }
    };
    const onLinkStateChange = () => void load();
    void load();
    window.addEventListener(COACH_LINK_STATE_EVENT, onLinkStateChange);
    return () => {
      active = false;
      window.removeEventListener(COACH_LINK_STATE_EVENT, onLinkStateChange);
    };
  }, [refreshKey]);

  return plan;
}

export type CoachFocus =
  | { kind: 'today'; title: string | null }
  | { kind: 'next'; title: string | null; date: string }
  | { kind: 'none' };

export function pickCoachFocus(
  plan: CoachPlan,
  cardShowsToday: boolean,
  today: string
): CoachFocus {
  if (!plan.coached) return { kind: 'none' };
  let nextRow: ScheduledWorkout | null = null;
  for (const r of plan.rows) {
    if (r.status !== 'planned') continue;
    if (r.scheduledDate === today) {
      return cardShowsToday ? { kind: 'today', title: r.title?.trim() || null } : { kind: 'none' };
    }
    if (!nextRow && r.scheduledDate > today) {
      nextRow = r;
    }
  }
  if (!nextRow) return { kind: 'none' };
  return { kind: 'next', title: nextRow.title?.trim() || null, date: nextRow.scheduledDate };
}

const isolate = (text: string): string => `\u2068${text}\u2069`;

function upcomingDayLabel(dateKey: string, now: Date): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((date.getTime() - startOfToday.getTime()) / 86_400_000);
  if (days === 1) return 'מחר';
  if (days > 1 && days < 7) return `ב${HE_WEEKDAY_FMT.format(date)}`;
  return `ב־${HE_DAY_MONTH_FMT.format(date)}`;
}

export function coachHeaderLine(focus: CoachFocus, now: Date): string | null {
  if (focus.kind === 'today') {
    return focus.title ? `היום: ${isolate(focus.title)} מהמאמן` : 'היום: אימון מהמאמן';
  }
  if (focus.kind === 'next') {
    const when = upcomingDayLabel(focus.date, now);
    return focus.title
      ? `האימון הבא מהמאמן: ${isolate(focus.title)}, ${when}`
      : `האימון הבא מהמאמן: ${when}`;
  }
  return null;
}
