// ============================================================================
// COACH — pure cardio view helpers for coach session lists & editor
// ============================================================================

import type { CardioActivity, WorkoutExercise, WorkoutSession } from '../../../types';
import { CATALOG_NAME_TO_ACTIVITY, cardioActivityConfig } from '../../../utils/cardio/activities';
import {
  type CardioEffort,
  cardioEffortsOf,
  isCardioSession,
  resolveCardioActivity,
  sessionCardioTotals,
} from '../../../utils/cardio/session';

type EffortLine = Pick<CardioEffort, 'activity' | 'distanceKm' | 'durationSec'>;

/** One time/distance line of a session row. */
export interface CardioPiece {
  key: string;
  /** Activity label before the line ("הליכון"); null when the row title names it. */
  label: string | null;
  effort: EffortLine;
  withPace: boolean;
}

export interface SessionCardioView {
  /** A cardio session (no lifting) — a run, a ride, a pool swim. */
  cardioOnly: boolean;
  /** Hebrew activity label of a cardio-only session ("ריצה"), else null. */
  title: string | null;
  activity: CardioActivity | null;
  pieces: CardioPiece[];
}

const NO_CARDIO: SessionCardioView = { cardioOnly: false, title: null, activity: null, pieces: [] };

/** The cardio side of one session, as the coach lists show it. Pure. */
export function sessionCardioView(session: Pick<WorkoutSession, 'exercises'>): SessionCardioView {
  const efforts = cardioEffortsOf(session);
  const first = efforts[0];
  if (!first) return NO_CARDIO;
  if (isCardioSession(session)) {
    const totals = sessionCardioTotals(session);
    return {
      cardioOnly: true,
      title: cardioActivityConfig(first.activity).label,
      activity: first.activity,
      // A pace across two different activities means nothing — only for one.
      pieces: [
        {
          key: 'total',
          label: null,
          effort: { activity: first.activity, ...totals },
          withPace: efforts.length === 1,
        },
      ],
    };
  }
  return {
    cardioOnly: false,
    title: null,
    activity: null,
    pieces: efforts.map((e, i) => ({
      key: `${e.exerciseId}-${i}`,
      label: cardioActivityConfig(e.activity).label,
      effort: e,
      withPace: false,
    })),
  };
}

/**
 * Name of a cardio exercise for a coach row: the short activity label for a
 * built-in ("ריצה" instead of "ריצה | Running"), the trainee's own name otherwise.
 */
export function cardioExerciseName(ex: WorkoutExercise): string {
  const activity = resolveCardioActivity(ex);
  const name = (ex.exerciseName || ex.name || '').trim();
  if (!activity) return name;
  if (!name || CATALOG_NAME_TO_ACTIVITY.has(name)) return cardioActivityConfig(activity).label;
  return name;
}
