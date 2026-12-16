import { type FormEvent, useCallback, useMemo, useState } from 'react';
import type { CardioActivity, RunType } from '../../../../types';
import { cardioActivityConfig } from '../../../../utils/cardio/activities';
import { cardioPace, parseDecimal } from '../../../../utils/cardio/format';
import { estimateCardioCalories } from '../../../../utils/cardio/math';
import { toLocalDateStr } from '../../../../utils/dateUtils';
import { type DurationParts, EMPTY_DURATION, durationPartsToSec } from '../durationParts';
import {
  type CardioFormErrors,
  type CardioFormInitial,
  type CardioFormValues,
  distanceText,
  distanceToKm,
  nowTime,
  validateCardioEntry,
} from './cardioEntryUtils';

interface UseCardioEntryFormStateParams {
  activity: CardioActivity;
  showWhen: boolean;
  initial?: CardioFormInitial | undefined;
  weightKg: number | null;
  onSubmit: (values: CardioFormValues) => void;
}

export function useCardioEntryFormState({
  activity,
  showWhen,
  initial,
  weightKg,
  onSubmit,
}: UseCardioEntryFormStateParams) {
  const config = cardioActivityConfig(activity);
  const unit = config.distanceUnit;

  const [todayMax] = useState(() => toLocalDateStr(new Date()));
  const [date, setDate] = useState(() => toLocalDateStr(new Date()));
  const [time, setTime] = useState(nowTime);
  const [duration, setDuration] = useState<DurationParts>(initial?.durationParts ?? EMPTY_DURATION);
  // Store distance together with the unit it was entered in so switching
  // between km and metre activities (run -> swim) converts cleanly on render
  // with zero effects.
  const [distanceState, setDistanceState] = useState<{ text: string; unit: 'km' | 'm' }>(() => ({
    text: distanceText(initial?.distanceKm, unit),
    unit,
  }));
  const [effort, setEffort] = useState<number | null>(null);
  const [runType, setRunType] = useState<RunType | null>(null);
  const [showMore, setShowMore] = useState(false);
  const [avgHr, setAvgHr] = useState('');
  const [maxHr, setMaxHr] = useState('');
  const [incline, setIncline] = useState('');
  const [elevation, setElevation] = useState(() =>
    initial?.elevationGainM ? String(Math.round(initial.elevationGainM)) : ''
  );
  const [calories, setCalories] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<CardioFormErrors>({});

  const distance =
    distanceState.unit === unit
      ? distanceState.text
      : distanceText(distanceToKm(distanceState.text, distanceState.unit), unit);

  const durationSec = durationPartsToSec(duration);
  // A sport without distance never reads one, even if a run's distance was
  // typed before switching to yoga.
  const asksDistance = config.distance !== 'none';
  const distanceKm = asksDistance ? distanceToKm(distance, unit) : null;
  const pace = cardioPace(activity, distanceKm, durationSec);

  const estimate = useMemo(
    () =>
      estimateCardioCalories({
        activity,
        durationSec,
        distanceKm,
        inclinePct: parseDecimal(incline),
        elevationGainM: parseDecimal(elevation),
        effort,
        weightKg,
      }),
    [activity, durationSec, distanceKm, incline, elevation, effort, weightKg]
  );

  const clearError = useCallback((field: keyof CardioFormErrors) => {
    setErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev));
  }, []);

  const handleChangeDate = useCallback(
    (next: string) => {
      setDate(next);
      clearError('when');
    },
    [clearError]
  );

  const handleChangeTime = useCallback(
    (next: string) => {
      setTime(next);
      clearError('when');
    },
    [clearError]
  );

  const handleChangeDuration = useCallback(
    (next: DurationParts) => {
      setDuration(next);
      clearError('duration');
    },
    [clearError]
  );

  const handleChangeDistance = useCallback(
    (next: string) => {
      setDistanceState({ text: next, unit });
      clearError('distance');
    },
    [unit, clearError]
  );

  const handleChangeAvgHr = useCallback(
    (next: string) => {
      setAvgHr(next);
      clearError('avgHr');
    },
    [clearError]
  );

  const handleChangeMaxHr = useCallback(
    (next: string) => {
      setMaxHr(next);
      clearError('maxHr');
    },
    [clearError]
  );

  const handleChangeIncline = useCallback(
    (next: string) => {
      setIncline(next);
      clearError('incline');
    },
    [clearError]
  );

  const handleToggleMore = useCallback(() => setShowMore((v) => !v), []);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const result = validateCardioEntry({
      activity,
      config,
      showWhen,
      date,
      time,
      durationSec,
      distance,
      distanceKm,
      effort,
      runType,
      avgHr,
      maxHr,
      incline,
      elevation,
      calories,
      notes,
    });
    setErrors(result.errors);
    if (!result.values) {
      if (result.shouldOpenMore) setShowMore(true);
      return;
    }
    onSubmit(result.values);
  };

  return {
    config,
    unit,
    todayMax,
    date,
    time,
    duration,
    distance,
    pace,
    effort,
    runType,
    showMore,
    avgHr,
    maxHr,
    incline,
    elevation,
    calories,
    notes,
    errors,
    estimate,
    setEffort,
    setRunType,
    setElevation,
    setCalories,
    setNotes,
    handleChangeDate,
    handleChangeTime,
    handleChangeDuration,
    handleChangeDistance,
    handleChangeAvgHr,
    handleChangeMaxHr,
    handleChangeIncline,
    handleToggleMore,
    handleSubmit,
  };
}
