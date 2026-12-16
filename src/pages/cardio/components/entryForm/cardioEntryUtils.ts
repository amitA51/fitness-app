import type { CardioActivity, RunType } from '../../../../types';
import {
  type CardioActivityConfig,
  RUN_TYPES,
  RUN_TYPE_LABELS,
} from '../../../../utils/cardio/activities';
import { parseDecimal } from '../../../../utils/cardio/format';
import type { DurationParts } from '../durationParts';

/** Perceived effort, five plain steps mapped onto the 1-10 RPE scale. */
export const EFFORT_LEVELS: readonly { value: number; label: string }[] = [
  { value: 2, label: 'קל מאוד' },
  { value: 4, label: 'קל' },
  { value: 6, label: 'בינוני' },
  { value: 8, label: 'קשה' },
  { value: 10, label: 'מקסימלי' },
];

export const RUN_TYPE_OPTIONS: readonly { value: RunType; label: string }[] = RUN_TYPES.map(
  (rt) => ({ value: rt, label: RUN_TYPE_LABELS[rt] })
);

export interface CardioFormValues {
  /** End of the effort (date + time) — only collected with `showWhen`. */
  endTime: Date | null;
  durationSec: number;
  distanceKm: number | null;
  effort: number | null;
  runType: RunType | null;
  avgHr: number | null;
  maxHr: number | null;
  inclinePct: number | null;
  elevationGainM: number | null;
  calories: number | null;
  notes: string;
}

export interface CardioFormInitial {
  durationParts?: DurationParts;
  /** Distance already measured (GPS), in km. */
  distanceKm?: number | null;
  elevationGainM?: number | null;
}

export interface CardioFormErrors {
  duration?: string | undefined;
  distance?: string | undefined;
  when?: string | undefined;
  avgHr?: string | undefined;
  maxHr?: string | undefined;
  incline?: string | undefined;
}

export function nowTime(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Typed distance in the activity's unit -> km. */
export function distanceToKm(text: string, unit: 'km' | 'm'): number | null {
  const n = parseDecimal(text);
  if (n === null) return null;
  return unit === 'm' ? n / 1000 : n;
}

/** Initial distance text in the activity's unit. */
export function distanceText(km: number | null | undefined, unit: 'km' | 'm'): string {
  if (!km || km <= 0) return '';
  return unit === 'm' ? String(Math.round(km * 1000)) : String(Number(km.toFixed(2)));
}

export function optionalInt(text: string): number | null {
  const n = parseDecimal(text);
  return n === null ? null : Math.round(n);
}

export interface ValidateCardioEntryInput {
  activity: CardioActivity;
  config: CardioActivityConfig;
  showWhen: boolean;
  date: string;
  time: string;
  durationSec: number | null;
  distance: string;
  distanceKm: number | null;
  effort: number | null;
  runType: RunType | null;
  avgHr: string;
  maxHr: string;
  incline: string;
  elevation: string;
  calories: string;
  notes: string;
}

export interface ValidateCardioEntryResult {
  errors: CardioFormErrors;
  shouldOpenMore: boolean;
  values: CardioFormValues | null;
}

export function validateCardioEntry(input: ValidateCardioEntryInput): ValidateCardioEntryResult {
  const { config, durationSec, distance, distanceKm, avgHr, maxHr, incline, showWhen, date, time } =
    input;
  const asksDistance = config.distance !== 'none';
  const next: CardioFormErrors = {};

  if (durationSec === null) next.duration = 'כמה זמן נמשכה הפעילות?';
  else if (durationSec > 24 * 3600) next.duration = 'עד 24 שעות לפעילות אחת';

  if (asksDistance && distance.trim() !== '' && distanceKm === null) {
    next.distance = 'המרחק לא תקין';
  }

  const hr = optionalInt(avgHr);
  const hrMax = optionalInt(maxHr);
  if (avgHr.trim() !== '' && (hr === null || hr < 30 || hr > 230)) {
    next.avgHr = 'דופק בין 30 ל־230';
  }
  if (maxHr.trim() !== '' && (hrMax === null || hrMax < 30 || hrMax > 230)) {
    next.maxHr = 'דופק בין 30 ל־230';
  }

  // 0% is a valid answer (a flat treadmill) — it just stores nothing.
  const incText = incline.trim().replace(',', '.');
  const incOk = incText === '' || (/^\d+(\.\d+)?$/.test(incText) && Number(incText) <= 40);
  const inc = parseDecimal(incline);
  if (!incOk) next.incline = 'שיפוע בין 0 ל־40';

  let endTime: Date | null = null;
  if (showWhen) {
    endTime = new Date(`${date}T${time || '00:00'}`);
    if (Number.isNaN(endTime.getTime())) next.when = 'התאריך או השעה לא תקינים';
    else if (endTime.getTime() > Date.now() + 5 * 60 * 1000) {
      next.when = 'השעה הזאת עוד לא הגיעה';
    }
  }

  const hasErrors = Object.keys(next).length > 0 || durationSec === null;
  if (hasErrors) {
    const optionalDistance = Boolean(next.distance && config.distance === 'optional');
    return {
      errors: next,
      shouldOpenMore: Boolean(next.maxHr || next.incline || optionalDistance),
      values: null,
    };
  }

  return {
    errors: next,
    shouldOpenMore: false,
    values: {
      endTime,
      durationSec,
      distanceKm,
      effort: input.effort,
      runType: config.runTypes ? input.runType : null,
      avgHr: hr,
      maxHr: hrMax,
      inclinePct: config.incline ? inc : null,
      elevationGainM: config.elevation ? parseDecimal(input.elevation) : null,
      calories: optionalInt(input.calories),
      notes: input.notes,
    },
  };
}
