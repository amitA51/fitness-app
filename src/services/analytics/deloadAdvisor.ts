// ============================================================================
// SPARKOS FITNESS — Smart Deload & Fatigue Advisor Engine
// ============================================================================
// Pure deterministic coaching advisor combining:
//   1. Consecutive hard training weeks (weekly volume >= 85% of rolling 8-week peak)
//   2. Acute:Chronic Workload Ratio (ACWR) from `trainingLoadService`
//   3. 7-day average readiness / recovery score from `recoveryScoring`
//
// Outputs one clear, trustworthy verdict:
//   - `insufficient_history` (< 2 active training weeks)
//   - `optimal_build` ("חלון בנייה אופטימלי")
//   - `peak_watch` ("עומס מצטבר גבוה — שמרו על שינה")
//   - `deload_recommended` ("מומלץ שבוע דילואד (-35% נפח)") + 3-bullet protocol
// ============================================================================

import type { WorkoutSession } from '../../types';
import { toLocalDateStr } from '../../utils/dateUtils';
import { sessionsInWeek, weekStartAt } from '../../utils/trainingWeek';
import { type RecoveryLog, calculateRecoveryScore } from '../recoveryScoring';
import type { TrainingLoadResult } from '../trainingLoadService';
import { computeSessionVolume } from './shared';

export type DeloadAdvisorStatus =
  | 'insufficient_history'
  | 'optimal_build'
  | 'peak_watch'
  | 'deload_recommended';

export interface DeloadProtocolStep {
  readonly id: string;
  readonly titleHe: string;
  readonly detailHe: string;
}

export interface DeloadWeekSnapshot {
  /** Sunday YYYY-MM-DD starting this week. */
  weekStart: string;
  /** Completed sessions in this week. */
  sessionCount: number;
  /** Total volume (kg) in this week. */
  volumeKg: number;
  /** Ratio vs rolling peak (0..1), rounded to 2 decimals. */
  peakRatio: number;
  /** True when volume >= 85% of rolling peak. */
  isHardWeek: boolean;
  /** True for the current in-progress week. */
  isCurrent: boolean;
}

export interface DeloadAdvisorResult {
  status: DeloadAdvisorStatus;
  /** Primary coaching verdict headline in Hebrew. */
  headlineHe: string;
  /** Concise status badge label. */
  badgeHe: string;
  /** One-sentence explanation grounded in the athlete's live telemetry. */
  summaryHe: string;
  /** Number of distinct active training weeks in the lookback window. */
  activeWeeksCount: number;
  /** Consecutive weeks with volume >= 85% of rolling peak. */
  consecutiveHardWeeks: number;
  /** Rolling 8-week peak weekly volume (kg). */
  rollingPeakVolumeKg: number;
  /** ACWR ratio when chronic baseline exists, else null. */
  acwr: number | null;
  /** 7-day average recovery/readiness score (0..100), or null when no logs exist. */
  avgReadiness7d: number | null;
  /** Number of recovery logs averaged into `avgReadiness7d`. */
  readinessLogCount: number;
  /** Concrete 3-bullet deload protocol (populated only when `deload_recommended`). */
  protocol: readonly DeloadProtocolStep[];
  /** Weekly load snapshots (oldest -> newest, up to 8 weeks). */
  weeks: readonly DeloadWeekSnapshot[];
}

export interface ComputeDeloadAdvisorOptions {
  /** Reference date (injectable for deterministic tests). */
  now?: Date;
}

export const DELOAD_LOOKBACK_WEEKS = 8;
export const DELOAD_MIN_ACTIVE_WEEKS = 2;
export const HARD_WEEK_PEAK_THRESHOLD = 0.85;
export const ACWR_WATCH_THRESHOLD = 1.25;
export const ACWR_DELOAD_THRESHOLD = 1.45;
export const READINESS_WATCH_THRESHOLD = 65;
export const READINESS_LOW_THRESHOLD = 50;

export const DELOAD_EMPTY_MESSAGE_HE = 'עוד כמה אימונים ונזהה אוטומטית מתי להוריד עומס';

export const DELOAD_PROTOCOL_STEPS: readonly DeloadProtocolStep[] = [
  {
    id: 'volume',
    titleHe: 'הורדת נפח ב-35%–40%',
    detailHe: 'חתכו סט או שניים בכל תרגיל תוך שמירה על תדירות האימונים הרגילה.',
  },
  {
    id: 'load',
    titleHe: 'שמירה על משקלי עבודה קלים ב-10%–15%',
    detailHe: 'עבודה טכנית נקייה ומבוקרת שמורידה עומס מפרקי ועצבי.',
  },
  {
    id: 'rir',
    titleHe: 'טווח RIR 3–4',
    detailHe: 'השאירו 3–4 חזרות ברזרבה בכל סט, ללא הגעה לכשל שרירי.',
  },
] as const;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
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

function getSessionWorkingSets(session: WorkoutSession): number {
  let count = 0;
  for (const ex of session.exercises ?? []) {
    for (const set of ex.sets ?? []) {
      if (set.isCompleted && !set.isWarmup && !set.skipped) {
        count += 1;
      }
    }
  }
  return count;
}

function computeAvgReadiness7d(
  recoveryHistory: readonly RecoveryLog[],
  trainingLoad: TrainingLoadResult,
  now: Date
): { avgReadiness7d: number | null; readinessLogCount: number } {
  const todayKey = toLocalDateStr(now);
  const start = new Date(now);
  start.setDate(start.getDate() - 6);
  const startKey = toLocalDateStr(start);

  let sum = 0;
  let count = 0;
  for (const log of recoveryHistory) {
    const dayKey = log.date?.trim().slice(0, 10);
    if (!dayKey || !ISO_DATE_RE.test(dayKey)) continue;
    if (dayKey < startKey || dayKey > todayKey) continue;
    sum += calculateRecoveryScore(log).overall;
    count += 1;
  }

  if (count > 0) {
    return { avgReadiness7d: Math.round(sum / count), readinessLogCount: count };
  }

  if (trainingLoad.hasRecoveryData && Number.isFinite(trainingLoad.readinessScore)) {
    return { avgReadiness7d: Math.round(trainingLoad.readinessScore), readinessLogCount: 0 };
  }

  return { avgReadiness7d: null, readinessLogCount: 0 };
}

function buildSummaryHe(params: {
  status: Exclude<DeloadAdvisorStatus, 'insufficient_history'>;
  consecutiveHardWeeks: number;
  acwr: number | null;
  avgReadiness7d: number | null;
}): string {
  const { status, consecutiveHardWeeks, acwr, avgReadiness7d } = params;

  if (status === 'deload_recommended') {
    const factors: string[] = [];
    if (consecutiveHardWeeks >= 4) {
      factors.push(`${consecutiveHardWeeks} שבועות עצימים ברצף`);
    }
    if (acwr !== null && acwr >= ACWR_DELOAD_THRESHOLD) {
      factors.push(`יחס עומס גבוה (${acwr.toFixed(2)})`);
    }
    if (avgReadiness7d !== null && avgReadiness7d < READINESS_WATCH_THRESHOLD) {
      factors.push(`מוכנות ממוצעת של ${avgReadiness7d} ב-7 הימים האחרונים`);
    }
    if (factors.length > 0) {
      return `זיהינו ${factors.join(' ו')}. שבוע התאוששות מבוקר יפנה עייפות מצטברת ויכין את הגוף לשיאים הבאים.`;
    }
    return 'עומס האימונים וההתאוששות מצביעים על עייפות מצטברת. הורדת עומס מבוקרת השבוע תחזיר חדות וכוח.';
  }

  if (status === 'peak_watch') {
    if (consecutiveHardWeeks >= 3) {
      return `אתם בשבוע ה-${consecutiveHardWeeks} ברצף בעומס גבוה. הקפידו על שינה איכותית וחלבון, ושקלו דילואד אם התחושה יורדת.`;
    }
    if (acwr !== null && acwr >= ACWR_WATCH_THRESHOLD) {
      return `עומס השבוע גבוה ב-${Math.round((acwr - 1) * 100)}% מהבסיס. שמרו על שעות שינה והימנעו מהוספת נפח מיותר.`;
    }
    if (avgReadiness7d !== null && avgReadiness7d < READINESS_WATCH_THRESHOLD) {
      return `ממוצע ההתאוששות ב-7 הימים האחרונים (${avgReadiness7d}) נמוך מהרגיל. התאימו עצימות ותנו עדיפות לשינה.`;
    }
    return 'העומס המצטבר מתקרב לשיא. שמרו על שינה מספקת ושימו לב לאיתותי עייפות באימונים הקרובים.';
  }

  return 'יחס העומס וההתאוששות מאוזנים. זה הזמן להמשיך בהתקדמות הדרגתית במשקלי העבודה או בחזרות.';
}

/**
 * Evaluate consecutive hard training weeks, ACWR, and 7-day average readiness
 * to recommend continuing progression, watching fatigue, or taking a deload.
 */
export function computeDeloadAdvisor(
  sessions: readonly WorkoutSession[],
  trainingLoad: TrainingLoadResult,
  recoveryHistory: readonly RecoveryLog[] = [],
  options: ComputeDeloadAdvisorOptions = {}
): DeloadAdvisorResult {
  const now = options.now ?? new Date();

  const rawWeeks: Array<{
    weekStart: string;
    sessionCount: number;
    volumeKg: number;
    workingSets: number;
    isCurrent: boolean;
  }> = [];

  let activeWeeksCount = 0;
  let rollingPeakVolumeKg = 0;
  let rollingPeakSets = 0;

  for (let offset = -(DELOAD_LOOKBACK_WEEKS - 1); offset <= 0; offset++) {
    const start = weekStartAt(now, offset);
    const weekSessions = sessionsInWeek(sessions, start);
    let volumeKg = 0;
    let workingSets = 0;

    for (const s of weekSessions) {
      volumeKg += getSessionVolumeKg(s);
      workingSets += getSessionWorkingSets(s);
    }

    const roundedVolume = Math.round(volumeKg);
    if (weekSessions.length > 0) {
      activeWeeksCount += 1;
    }
    if (roundedVolume > rollingPeakVolumeKg) {
      rollingPeakVolumeKg = roundedVolume;
    }
    if (workingSets > rollingPeakSets) {
      rollingPeakSets = workingSets;
    }

    rawWeeks.push({
      weekStart: toLocalDateStr(start),
      sessionCount: weekSessions.length,
      volumeKg: roundedVolume,
      workingSets,
      isCurrent: offset === 0,
    });
  }

  const weeks: DeloadWeekSnapshot[] = rawWeeks.map((w) => {
    const peakRatio =
      rollingPeakVolumeKg > 0
        ? round2(w.volumeKg / rollingPeakVolumeKg)
        : rollingPeakSets > 0
          ? round2(w.workingSets / rollingPeakSets)
          : 0;
    const isHardWeek = w.sessionCount > 0 && peakRatio >= HARD_WEEK_PEAK_THRESHOLD;
    return {
      weekStart: w.weekStart,
      sessionCount: w.sessionCount,
      volumeKg: w.volumeKg,
      peakRatio,
      isHardWeek,
      isCurrent: w.isCurrent,
    };
  });

  // Walk backward for consecutive hard weeks. If the current in-progress week
  // already crossed 85% of rolling peak, start there; otherwise inspect from
  // the last completed week so an early-week Monday doesn't erase a 4-week streak.
  let consecutiveHardWeeks = 0;
  const currentWeek = weeks[weeks.length - 1];
  const startIndex = currentWeek?.isHardWeek ? weeks.length - 1 : weeks.length - 2;
  for (let i = startIndex; i >= 0; i--) {
    if (weeks[i]?.isHardWeek) {
      consecutiveHardWeeks += 1;
    } else {
      break;
    }
  }

  const acwr =
    trainingLoad.hasChronicBaseline && trainingLoad.acuteChronicRatio > 0
      ? round2(trainingLoad.acuteChronicRatio)
      : null;

  const { avgReadiness7d, readinessLogCount } = computeAvgReadiness7d(
    recoveryHistory,
    trainingLoad,
    now
  );

  // Graceful empty state when fewer than 2 weeks of training history exist.
  if (activeWeeksCount < DELOAD_MIN_ACTIVE_WEEKS) {
    return {
      status: 'insufficient_history',
      headlineHe: DELOAD_EMPTY_MESSAGE_HE,
      badgeHe: 'איסוף נתונים',
      summaryHe:
        'לאחר שבועיים של אימונים נוכל לזהות עומס מצטבר, רצפי שבועות עצימים והמלצת דילואד מדויקת.',
      activeWeeksCount,
      consecutiveHardWeeks,
      rollingPeakVolumeKg,
      acwr,
      avgReadiness7d,
      readinessLogCount,
      protocol: [],
      weeks,
    };
  }

  const recommendDeload =
    consecutiveHardWeeks >= 5 ||
    (consecutiveHardWeeks >= 4 &&
      ((acwr !== null && acwr >= ACWR_WATCH_THRESHOLD) ||
        (avgReadiness7d !== null && avgReadiness7d < READINESS_WATCH_THRESHOLD))) ||
    (acwr !== null && acwr >= ACWR_DELOAD_THRESHOLD) ||
    (avgReadiness7d !== null &&
      avgReadiness7d < READINESS_LOW_THRESHOLD &&
      consecutiveHardWeeks >= 2) ||
    trainingLoad.recommendation === 'deload' ||
    trainingLoad.recommendation === 'rest';

  if (recommendDeload) {
    return {
      status: 'deload_recommended',
      headlineHe: 'מומלץ שבוע דילואד (-35% נפח)',
      badgeHe: 'הורדת עומס',
      summaryHe: buildSummaryHe({
        status: 'deload_recommended',
        consecutiveHardWeeks,
        acwr,
        avgReadiness7d,
      }),
      activeWeeksCount,
      consecutiveHardWeeks,
      rollingPeakVolumeKg,
      acwr,
      avgReadiness7d,
      readinessLogCount,
      protocol: DELOAD_PROTOCOL_STEPS,
      weeks,
    };
  }

  const watchFatigue =
    consecutiveHardWeeks >= 3 ||
    (acwr !== null && acwr >= ACWR_WATCH_THRESHOLD) ||
    (avgReadiness7d !== null && avgReadiness7d < READINESS_WATCH_THRESHOLD) ||
    trainingLoad.fatigueScore >= 45;

  if (watchFatigue) {
    return {
      status: 'peak_watch',
      headlineHe: 'עומס מצטבר גבוה — שמרו על שינה',
      badgeHe: 'מעקב עומס',
      summaryHe: buildSummaryHe({
        status: 'peak_watch',
        consecutiveHardWeeks,
        acwr,
        avgReadiness7d,
      }),
      activeWeeksCount,
      consecutiveHardWeeks,
      rollingPeakVolumeKg,
      acwr,
      avgReadiness7d,
      readinessLogCount,
      protocol: [],
      weeks,
    };
  }

  return {
    status: 'optimal_build',
    headlineHe: 'חלון בנייה אופטימלי',
    badgeHe: 'מוכן להתקדמות',
    summaryHe: buildSummaryHe({
      status: 'optimal_build',
      consecutiveHardWeeks,
      acwr,
      avgReadiness7d,
    }),
    activeWeeksCount,
    consecutiveHardWeeks,
    rollingPeakVolumeKg,
    acwr,
    avgReadiness7d,
    readinessLogCount,
    protocol: [],
    weeks,
  };
}
