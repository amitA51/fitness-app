// ============================================================================
// SPARKOS FITNESS — Training Consistency Heatmap Engine
// ============================================================================
// Pure deterministic calendar-grid model producing Sunday-based Israeli week
// columns (16 weeks mobile / 24 weeks desktop) with per-day training intensity
// (0..3), PR day markers, weekly training streak, strongest week summary, and
// interactive day telemetry.
// ============================================================================

import { resolveMuscleKey, translateMuscle } from '../../constants/muscleNames';
import type { PersonalRecord, WorkoutSession } from '../../types';
import { isCardioSession } from '../../utils/cardio/session';
import {
  HEBREW_MONTHS,
  formatHebrewDate,
  getWeekStart,
  parseLocalDate,
  toLocalDateStr,
} from '../../utils/dateUtils';
import { weekStartAt } from '../../utils/trainingWeek';
import { computeSessionVolume, countsTowardMuscleWork } from './shared';

export type HeatmapIntensity = 0 | 1 | 2 | 3;

export interface HeatmapDay {
  /** Local calendar date YYYY-MM-DD. */
  date: string;
  /** Exact Hebrew date label, e.g. "יום רביעי, 15 אפריל". */
  dateLabelHe: string;
  /** Israeli day-of-week index (0 = Sunday .. 6 = Saturday). */
  dayOfWeek: number;
  /** 0 = מנוחה, 1 = אימון קל / אירובי, 2 = אימון בינוני, 3 = אימון עצים. */
  intensity: HeatmapIntensity;
  /** Completed sessions logged on this calendar day. */
  workoutCount: number;
  /** Total lifted tonnage (kg) across completed working sets on this day. */
  volumeKg: number;
  /** Total completed non-warmup, non-skipped working sets on this day. */
  workingSets: number;
  /** Total rounded workout duration in minutes. */
  durationMin: number;
  /** True when at least one personal record was set on this day. */
  hasPR: boolean;
  /** Count of personal records set on this day. */
  prCount: number;
  /** Concise Hebrew summary of the day's workout(s) or "יום מנוחה". */
  workoutLabel: string;
  /** True when all completed sessions on this day are cardio efforts. */
  isCardioOnly: boolean;
  /** True when this cell falls strictly after `now` in the current week. */
  isFuture: boolean;
  /** True when this cell is `now`'s local calendar day. */
  isToday: boolean;
}

export interface HeatmapWeek {
  /** Sunday YYYY-MM-DD starting this week (stable React key). */
  weekStart: string;
  /** 7 days ordered Sunday (0) .. Saturday (6). */
  days: HeatmapDay[];
  /** Total completed workouts in this week. */
  workoutCount: number;
  /** Total lifted tonnage (kg) in this week. */
  volumeKg: number;
  /** Compact Hebrew month header when a month boundary starts in this column. */
  monthLabel: string | null;
}

export interface StrongestWeekSummary {
  weekStart: string;
  workoutCount: number;
  volumeKg: number;
  /** Compact Hebrew week range, e.g. "12–18 אפריל". */
  rangeLabelHe: string;
}

export interface ConsistencyHeatmapData {
  weeksCount: number;
  /** Ordered oldest -> newest Sunday-based week columns. */
  weeks: HeatmapWeek[];
  totalWorkouts: number;
  activeDays: number;
  prDays: number;
  /** Consecutive Sunday-based weeks with >= 1 completed workout. */
  weeklyStreak: number;
  /** Strongest single week in the displayed window, or null when 0 workouts. */
  strongestWeek: StrongestWeekSummary | null;
  /** Default focused day key: most recent workout day in window, else today. */
  defaultSelectedDate: string;
}

export interface ComputeConsistencyHeatmapOptions {
  /** Number of Sunday-based weeks to display (default 16). */
  weeks?: number;
  /** Reference date (injectable for deterministic unit tests). */
  now?: Date;
}

export const HEATMAP_WEEKS_MOBILE = 16;
export const HEATMAP_WEEKS_DESKTOP = 24;

export const HEATMAP_INTENSITY_LABEL_HE: Readonly<Record<HeatmapIntensity, string>> = {
  0: 'יום מנוחה',
  1: 'אימון קל / אירובי',
  2: 'אימון בינוני',
  3: 'אימון עצים',
};

const SHORT_HEBREW_MONTHS = [
  'ינו׳',
  'פבר׳',
  'מרץ',
  'אפר׳',
  'מאי',
  'יוני',
  'יולי',
  'אוג׳',
  'ספט׳',
  'אוק׳',
  'נוב׳',
  'דצמ׳',
] as const;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

interface DayAccumulator {
  workoutCount: number;
  volumeKg: number;
  workingSets: number;
  durationSec: number;
  cardioSessions: number;
  rpeSum: number;
  rpeCount: number;
  muscleSets: Map<string, number>;
}

function resolveDateKey(dateStr?: string | null, isoFallback?: string | null): string | null {
  const raw = dateStr?.trim().slice(0, 10);
  if (raw && ISO_DATE_RE.test(raw)) return raw;
  if (isoFallback) {
    const parsed = new Date(isoFallback);
    if (!Number.isNaN(parsed.getTime())) {
      return toLocalDateStr(parsed);
    }
  }
  return null;
}

function getSessionVolumeKg(session: WorkoutSession): number {
  const hasSetData = (session.exercises ?? []).some((ex) => (ex.sets ?? []).length > 0);
  if (!hasSetData) {
    const fallback = session.totalVolume ?? 0;
    return Number.isFinite(fallback) && fallback > 0 ? fallback : 0;
  }
  const computed = computeSessionVolume(session);
  if (computed > 0) return computed;
  const fallback = session.totalVolume ?? 0;
  return Number.isFinite(fallback) && fallback > 0 ? fallback : 0;
}

function buildDayWorkoutLabel(acc: DayAccumulator, isCardioOnly: boolean): string {
  if (acc.workoutCount <= 0) return 'יום מנוחה';
  if (isCardioOnly) {
    return acc.workoutCount === 1 ? 'אימון אירובי' : `${acc.workoutCount} אימוני אירובי`;
  }

  const rankedMuscles = Array.from(acc.muscleSets.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'he'))
    .map(([label]) => label);

  if (rankedMuscles.length === 0) {
    return acc.workoutCount === 1 ? 'אימון כוח' : `${acc.workoutCount} אימונים`;
  }

  const topTwo = rankedMuscles.slice(0, 2).join(' · ');
  if (acc.workoutCount === 1) {
    return `אימון ${topTwo}`;
  }
  return `${acc.workoutCount} אימונים · ${topTwo}`;
}

function formatWeekRangeHe(weekStartDate: Date): string {
  const endDate = new Date(weekStartDate);
  endDate.setDate(endDate.getDate() + 6);
  const startMonth = HEBREW_MONTHS[weekStartDate.getMonth()] ?? '';
  const endMonth = HEBREW_MONTHS[endDate.getMonth()] ?? '';
  if (weekStartDate.getMonth() === endDate.getMonth()) {
    return `${weekStartDate.getDate()}–${endDate.getDate()} ${startMonth}`;
  }
  return `${weekStartDate.getDate()} ${SHORT_HEBREW_MONTHS[weekStartDate.getMonth()] ?? ''}–${endDate.getDate()} ${endMonth}`;
}

function classifyIntensity(
  acc: DayAccumulator,
  isCardioOnly: boolean,
  p75StrengthVolume: number | null
): HeatmapIntensity {
  if (acc.workoutCount <= 0) return 0;

  const durationMin = Math.round(acc.durationSec / 60);
  if (isCardioOnly) {
    return durationMin >= 60 || acc.workoutCount >= 2 ? 2 : 1;
  }

  const avgRpe = acc.rpeCount > 0 ? acc.rpeSum / acc.rpeCount : null;

  if (
    acc.workoutCount >= 2 ||
    (avgRpe !== null && avgRpe >= 8.5 && acc.workingSets >= 8) ||
    acc.workingSets >= 18 ||
    (p75StrengthVolume !== null && acc.volumeKg >= p75StrengthVolume && acc.workingSets >= 8) ||
    (p75StrengthVolume === null && acc.volumeKg >= 6000)
  ) {
    return 3;
  }

  if (acc.workingSets >= 8 || acc.volumeKg >= 2000 || durationMin >= 40) {
    return 2;
  }

  return 1;
}

function computeWeeklyStreak(activeWeekStarts: ReadonlySet<string>, now: Date): number {
  const thisWeekKey = toLocalDateStr(weekStartAt(now, 0));
  const lastWeekKey = toLocalDateStr(weekStartAt(now, -1));

  let startOffset: number | null = null;
  if (activeWeekStarts.has(thisWeekKey)) {
    startOffset = 0;
  } else if (activeWeekStarts.has(lastWeekKey)) {
    startOffset = -1;
  }
  if (startOffset === null) return 0;

  let streak = 0;
  for (let offset = startOffset; offset >= startOffset - 260; offset--) {
    const key = toLocalDateStr(weekStartAt(now, offset));
    if (!activeWeekStarts.has(key)) break;
    streak += 1;
  }
  return streak;
}

/** Format lifted tonnage in kg with comma separators (e.g. "4,970"). */
export function formatTonnageDigits(volumeKg: number): string {
  return Math.max(0, Math.round(volumeKg)).toLocaleString('en-US');
}

/**
 * Compute the responsive Sunday-based consistency heatmap model, KPI strip
 * metrics (workouts in window, consecutive active weeks, strongest week),
 * per-day intensity tiers, and PR day markers.
 */
export function computeConsistencyHeatmap(
  sessions: readonly WorkoutSession[],
  prs: readonly PersonalRecord[] = [],
  options: ComputeConsistencyHeatmapOptions = {}
): ConsistencyHeatmapData {
  const weeksCount = Math.max(1, Math.min(52, Math.round(options.weeks ?? HEATMAP_WEEKS_MOBILE)));
  const now = options.now ?? new Date();
  const todayKey = toLocalDateStr(now);

  const firstWeekStart = weekStartAt(now, -(weeksCount - 1));
  const windowStartKey = toLocalDateStr(firstWeekStart);

  // 1. Index completed sessions across all history for streak, and accumulate
  //    detailed day metrics inside [windowStartKey, todayKey].
  const activeWeekStarts = new Set<string>();
  const dayMap = new Map<string, DayAccumulator>();

  for (const session of sessions) {
    if (session.status !== 'completed') continue;
    const dayKey = resolveDateKey(session.date, session.startTime);
    if (!dayKey || dayKey > todayKey) continue;

    const weekKey = toLocalDateStr(getWeekStart(parseLocalDate(dayKey)));
    activeWeekStarts.add(weekKey);

    if (dayKey < windowStartKey) continue;

    let acc = dayMap.get(dayKey);
    if (!acc) {
      acc = {
        workoutCount: 0,
        volumeKg: 0,
        workingSets: 0,
        durationSec: 0,
        cardioSessions: 0,
        rpeSum: 0,
        rpeCount: 0,
        muscleSets: new Map<string, number>(),
      };
      dayMap.set(dayKey, acc);
    }

    acc.workoutCount += 1;
    acc.volumeKg += getSessionVolumeKg(session);
    acc.durationSec +=
      Number.isFinite(session.duration) && session.duration > 0 ? session.duration : 0;

    if (isCardioSession(session)) {
      acc.cardioSessions += 1;
    }

    for (const ex of session.exercises ?? []) {
      const countsMuscle = countsTowardMuscleWork(ex);
      let exWorkingSets = 0;

      for (const set of ex.sets ?? []) {
        if (!set.isCompleted || set.isWarmup || set.skipped) continue;
        exWorkingSets += 1;
        if (typeof set.rpe === 'number' && Number.isFinite(set.rpe)) {
          acc.rpeSum += set.rpe;
          acc.rpeCount += 1;
        }
      }

      if (countsMuscle && exWorkingSets > 0) {
        acc.workingSets += exWorkingSets;
        const rawMuscle = resolveMuscleKey(ex);
        if (rawMuscle) {
          const translated = translateMuscle(rawMuscle);
          if (translated && translated !== 'אחר') {
            acc.muscleSets.set(translated, (acc.muscleSets.get(translated) ?? 0) + exWorkingSets);
          }
        }
      }
    }
  }

  // 2. Index personal records by local calendar day key.
  const prCountByDay = new Map<string, number>();
  for (const pr of prs) {
    const dayKey = resolveDateKey(pr.date, pr.date);
    if (!dayKey || dayKey < windowStartKey || dayKey > todayKey) continue;
    prCountByDay.set(dayKey, (prCountByDay.get(dayKey) ?? 0) + 1);
  }

  // 3. Compute adaptive 75th-percentile strength volume inside the window so
  //    level-3 ("אימון עצים") scales realistically to the athlete's own load.
  const strengthVolumes: number[] = [];
  for (const acc of dayMap.values()) {
    const isCardioOnly = acc.cardioSessions === acc.workoutCount && acc.volumeKg <= 0;
    if (!isCardioOnly && acc.volumeKg > 0) {
      strengthVolumes.push(acc.volumeKg);
    }
  }
  let p75StrengthVolume: number | null = null;
  if (strengthVolumes.length >= 4) {
    const sorted = strengthVolumes.slice().sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * 0.75));
    p75StrengthVolume = sorted[idx] ?? null;
  }

  // 4. Build week columns (oldest -> newest), each with 7 Sunday..Saturday days.
  const weeks: HeatmapWeek[] = [];
  let totalWorkouts = 0;
  let activeDays = 0;
  let prDays = 0;
  let strongestWeek: StrongestWeekSummary | null = null;
  let latestActiveDate: string | null = null;
  let prevColumnHadMonthLabel = false;

  for (let w = 0; w < weeksCount; w++) {
    const weekStartDate = new Date(firstWeekStart);
    weekStartDate.setDate(firstWeekStart.getDate() + w * 7);
    const weekStartKey = toLocalDateStr(weekStartDate);

    const days: HeatmapDay[] = [];
    let weekWorkouts = 0;
    let weekVolumeKg = 0;
    let monthStartInWeek: number | null = null;

    for (let dow = 0; dow < 7; dow++) {
      const cellDate = new Date(weekStartDate);
      cellDate.setDate(weekStartDate.getDate() + dow);
      const dateKey = toLocalDateStr(cellDate);
      const isFuture = dateKey > todayKey;
      const isToday = dateKey === todayKey;

      if (cellDate.getDate() === 1 && monthStartInWeek === null) {
        monthStartInWeek = cellDate.getMonth();
      }

      const acc = isFuture ? undefined : dayMap.get(dateKey);
      const prCount = isFuture ? 0 : (prCountByDay.get(dateKey) ?? 0);
      const hasPR = prCount > 0;

      if (acc && acc.workoutCount > 0) {
        const isCardioOnly = acc.cardioSessions === acc.workoutCount && acc.volumeKg <= 0;
        const intensity = classifyIntensity(acc, isCardioOnly, p75StrengthVolume);
        const volumeKg = Math.round(acc.volumeKg);
        const durationMin = Math.round(acc.durationSec / 60);

        days.push({
          date: dateKey,
          dateLabelHe: formatHebrewDate(dateKey),
          dayOfWeek: dow,
          intensity,
          workoutCount: acc.workoutCount,
          volumeKg,
          workingSets: acc.workingSets,
          durationMin,
          hasPR,
          prCount,
          workoutLabel: buildDayWorkoutLabel(acc, isCardioOnly),
          isCardioOnly,
          isFuture: false,
          isToday,
        });

        weekWorkouts += acc.workoutCount;
        weekVolumeKg += volumeKg;
        totalWorkouts += acc.workoutCount;
        activeDays += 1;
        if (hasPR) prDays += 1;
        latestActiveDate = dateKey;
      } else {
        days.push({
          date: dateKey,
          dateLabelHe: formatHebrewDate(dateKey),
          dayOfWeek: dow,
          intensity: 0,
          workoutCount: 0,
          volumeKg: 0,
          workingSets: 0,
          durationMin: 0,
          hasPR,
          prCount,
          workoutLabel: 'יום מנוחה',
          isCardioOnly: false,
          isFuture,
          isToday,
        });
        if (hasPR) prDays += 1;
      }
    }

    let monthLabel: string | null = null;
    if (w === 0) {
      monthLabel = SHORT_HEBREW_MONTHS[weekStartDate.getMonth()] ?? null;
      prevColumnHadMonthLabel = true;
    } else if (monthStartInWeek !== null && !prevColumnHadMonthLabel) {
      monthLabel = SHORT_HEBREW_MONTHS[monthStartInWeek] ?? null;
      prevColumnHadMonthLabel = true;
    } else {
      prevColumnHadMonthLabel = false;
    }

    weeks.push({
      weekStart: weekStartKey,
      days,
      workoutCount: weekWorkouts,
      volumeKg: weekVolumeKg,
      monthLabel,
    });

    if (
      weekWorkouts > 0 &&
      (!strongestWeek ||
        weekWorkouts > strongestWeek.workoutCount ||
        (weekWorkouts === strongestWeek.workoutCount && weekVolumeKg > strongestWeek.volumeKg))
    ) {
      strongestWeek = {
        weekStart: weekStartKey,
        workoutCount: weekWorkouts,
        volumeKg: weekVolumeKg,
        rangeLabelHe: formatWeekRangeHe(weekStartDate),
      };
    }
  }

  return {
    weeksCount,
    weeks,
    totalWorkouts,
    activeDays,
    prDays,
    weeklyStreak: computeWeeklyStreak(activeWeekStarts, now),
    strongestWeek,
    defaultSelectedDate: latestActiveDate ?? todayKey,
  };
}
