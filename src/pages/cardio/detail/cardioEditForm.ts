import type { RunType, WorkoutSession } from '../../../types';
import { cardioActivityConfig } from '../../../utils/cardio/activities';
import { parseDecimal } from '../../../utils/cardio/format';
import {
  type CardioEffort,
  cardioCaloriesOf,
  resolveCardioActivity,
} from '../../../utils/cardio/session';
import { toLocalDateStr } from '../../../utils/dateUtils';
import {
  type DurationParts,
  durationPartsToSec,
  secToDurationParts,
} from '../components/durationParts';

export interface CardioEditState {
  todayMax: string;
  date: string;
  time: string;
  duration: DurationParts;
  distance: string;
  runType: RunType | null;
  avgHr: string;
  calories: string;
  notes: string;
  saving: boolean;
  error: string | null;
}

export type CardioEditAction =
  | { type: 'SET_DATE'; value: string }
  | { type: 'SET_TIME'; value: string }
  | { type: 'SET_DURATION'; value: DurationParts }
  | { type: 'SET_DISTANCE'; value: string }
  | { type: 'TOGGLE_RUN_TYPE'; value: RunType }
  | { type: 'SET_AVG_HR'; value: string }
  | { type: 'SET_CALORIES'; value: string }
  | { type: 'SET_NOTES'; value: string }
  | { type: 'SET_SAVING'; value: boolean }
  | { type: 'SET_ERROR'; value: string | null };

function localTimeHHMM(iso: string | null | undefined): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return '12:00';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function createCardioEditState(input: {
  session: WorkoutSession;
  primary: CardioEffort;
}): CardioEditState {
  const { session, primary } = input;
  const config = cardioActivityConfig(primary.activity);
  const unit = config.distanceUnit;
  const asksDistance = config.distance !== 'none';

  return {
    todayMax: toLocalDateStr(new Date()),
    date: session.date || toLocalDateStr(new Date(session.startTime)),
    time: localTimeHHMM(session.endTime ?? session.startTime),
    duration: secToDurationParts(primary.durationSec),
    distance:
      !asksDistance || primary.distanceKm <= 0
        ? ''
        : unit === 'm'
          ? String(Math.round(primary.distanceKm * 1000))
          : String(Number(primary.distanceKm.toFixed(2))),
    runType: primary.runType,
    avgHr: primary.avgHr ? String(Math.round(primary.avgHr)) : '',
    calories: primary.typedCalories ? String(Math.round(primary.typedCalories)) : '',
    notes: session.notes ?? '',
    saving: false,
    error: null,
  };
}

export function cardioEditReducer(
  state: CardioEditState,
  action: CardioEditAction
): CardioEditState {
  switch (action.type) {
    case 'SET_DATE':
      return { ...state, date: action.value };
    case 'SET_TIME':
      return { ...state, time: action.value };
    case 'SET_DURATION':
      return { ...state, duration: action.value };
    case 'SET_DISTANCE':
      return { ...state, distance: action.value };
    case 'TOGGLE_RUN_TYPE':
      return { ...state, runType: state.runType === action.value ? null : action.value };
    case 'SET_AVG_HR':
      return { ...state, avgHr: action.value };
    case 'SET_CALORIES':
      return { ...state, calories: action.value };
    case 'SET_NOTES':
      return { ...state, notes: action.value };
    case 'SET_SAVING':
      return { ...state, saving: action.value };
    case 'SET_ERROR':
      return { ...state, error: action.value };
  }
}

export function buildUpdatedCardioSession(
  state: CardioEditState,
  session: WorkoutSession,
  primary: CardioEffort,
  weightKg: number | null
): { ok: true; session: WorkoutSession } | { ok: false; error: string } {
  const config = cardioActivityConfig(primary.activity);
  const unit = config.distanceUnit;
  const asksDistance = config.distance !== 'none';

  const durationSec = durationPartsToSec(state.duration);
  if (durationSec === null || durationSec > 24 * 3600) {
    return { ok: false, error: 'יש להזין משך תקין (עד 24 שעות).' };
  }

  const parsedDistRaw = asksDistance ? parseDecimal(state.distance) : null;
  if (asksDistance && state.distance.trim() !== '' && parsedDistRaw === null) {
    return { ok: false, error: 'המרחק שהוזן אינו תקין.' };
  }
  const distanceKm =
    parsedDistRaw !== null ? (unit === 'm' ? parsedDistRaw / 1000 : parsedDistRaw) : undefined;

  const parsedHr = state.avgHr.trim() !== '' ? parseDecimal(state.avgHr) : null;
  if (state.avgHr.trim() !== '' && (parsedHr === null || parsedHr < 30 || parsedHr > 230)) {
    return { ok: false, error: 'יש להזין דופק ממוצע בין 30 ל-230.' };
  }

  const parsedKcal = state.calories.trim() !== '' ? parseDecimal(state.calories) : null;
  if (state.calories.trim() !== '' && (parsedKcal === null || parsedKcal <= 0)) {
    return { ok: false, error: 'ערך הקלוריות אינו תקין.' };
  }

  const end = new Date(`${state.date}T${state.time || '12:00'}`);
  if (Number.isNaN(end.getTime())) {
    return { ok: false, error: 'התאריך או השעה אינם תקינים.' };
  }

  const start = new Date(end.getTime() - durationSec * 1000);
  const nowISO = new Date().toISOString();

  // Update the matching primary cardio exercise while preserving route, splits, external, and sibling parts.
  let patchedPrimary = false;
  const exercises = session.exercises.map((ex) => {
    if (patchedPrimary) return ex;
    const act = resolveCardioActivity(ex);
    if (act !== primary.activity || ex.exerciseId !== primary.exerciseId) return ex;
    patchedPrimary = true;
    const firstSet = ex.sets[0];
    const nextFirstSet = firstSet
      ? {
          ...firstSet,
          duration: durationSec,
          distanceKm,
          avgHr: parsedHr !== null ? Math.round(parsedHr) : undefined,
          calories: parsedKcal !== null ? Math.round(parsedKcal) : undefined,
          completedAt: end.toISOString(),
        }
      : undefined;
    return {
      ...ex,
      runType: config.runTypes ? (state.runType ?? undefined) : ex.runType,
      sets: nextFirstSet ? [nextFirstSet, ...ex.sets.slice(1)] : ex.sets,
    };
  });

  const totalDur = exercises.reduce(
    (sum, ex) => sum + ex.sets.reduce((sSum, st) => sSum + (st.duration ?? 0), 0),
    0
  );

  return {
    ok: true,
    session: {
      ...session,
      date: toLocalDateStr(start),
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      duration: totalDur > 0 ? totalDur : durationSec,
      notes: state.notes.trim(),
      exercises,
      caloriesBurned: cardioCaloriesOf(exercises, weightKg),
      updatedAt: nowISO,
    },
  };
}
