// ============================================================================
// Cardio context — the running / cardio part of the AI coach's context
// ============================================================================
// The AI context was built from lifting volume and 1RM alone, so a trainee who
// ran 30 km a week read as "inactive" (weekly volume 0 kg). This module sums the
// last four weeks of cardio per discipline — distance, time, number of efforts —
// plus the run pace and its direction, the longest run, and the long-run spike
// warning (a run more than 10% longer than the longest of the 30 days before it;
// see utils/cardio/math.ts for the source). Every number is computed here; the
// model only phrases them. Pure: `now` is a parameter.

import type { CardioActivity, WorkoutSession } from '../../types';
import {
  CARDIO_DISCIPLINE_LABELS,
  type CardioDiscipline,
  cardioActivityConfig,
} from '../../utils/cardio/activities';
import {
  UNIT_KM,
  UNIT_M,
  UNIT_PACE_KM,
  formatKm,
  formatMeters,
  formatPace,
} from '../../utils/cardio/format';
import { longRunSpike } from '../../utils/cardio/math';
import {
  type DatedEffort,
  datedEfforts,
  longestInPrior30Days,
  totalsByDiscipline,
  weeklyCardio,
} from '../../utils/cardio/stats';
import { toLocalDateStr } from '../../utils/dateUtils';

const DAY_MS = 24 * 60 * 60 * 1000;

/** The summary window — the same 28 days the training-load baseline reads. */
export const CARDIO_WINDOW_DAYS = 28;
/** The acute week, matching the weekly-volume figures beside it. */
const ACUTE_DAYS = 7;
/** Runs needed before a pace direction is claimed (two in each half). */
const MIN_RUNS_FOR_PACE_DIRECTION = 4;
/** A pace change smaller than this fraction of the older pace reads as steady. */
const PACE_STEADY_FRACTION = 0.02;
/** Shorter runs have no meaningful pace (the same floor as runPaceTrend). */
const MIN_PACE_RUN_KM = 1;

/** The pool and the rower are written in metres, like the log sheet does. */
const METRE_DISCIPLINES: ReadonlySet<CardioDiscipline> = new Set(['swimming', 'rowing']);

export interface CardioTotals {
  efforts: number;
  distanceKm: number;
  durationSec: number;
}

export interface CardioDisciplineTotals extends CardioTotals {
  discipline: CardioDiscipline;
}

export type PaceDirection = 'faster' | 'slower' | 'steady';

export interface RunPace {
  /** Distance-weighted average of the window's runs, seconds per km. */
  avgSecPerKm: number;
  runs: number;
  /** Newer half of the runs against the older half; null below 4 runs. */
  direction: PaceDirection | null;
  /** Newer minus older pace, s/km, rounded (negative = faster). */
  changeSecPerKm: number | null;
}

export interface RunMark {
  distanceKm: number;
  durationSec: number;
  daysAgo: number;
}

export interface LongRunSpikeWarning extends RunMark {
  /** Longest run of the 30 days before this one, km. */
  priorLongestKm: number;
  /** How much longer, percent (23 = 23% longer). */
  overPercent: number;
}

/** One effort of the window, listed on its own so the model can read a single run. */
export interface RecentEffort {
  daysAgo: number;
  discipline: CardioDiscipline;
  /** The sport itself — "יוגה" or "פאדל" reads better than "אירובי אחר". */
  activity: CardioActivity;
  distanceKm: number;
  durationSec: number;
  avgHr: number | null;
  maxHr: number | null;
  elevationGainM: number;
  /** Fastest and slowest whole kilometre, s/km — from the splits; null without them. */
  fastestKmSec: number | null;
  slowestKmSec: number | null;
  /** Average HR of the second half of the splits minus the first half, bpm (cardiac drift). */
  hrDriftBpm: number | null;
}

export interface CardioSummary {
  /** All cardio of the last 7 days — the week the weekly-volume figure covers. */
  last7Days: CardioTotals;
  /** Totals of the 28-day window, one row per discipline that has any effort. */
  disciplines: CardioDisciplineTotals[];
  runPace: RunPace | null;
  longestRun: RunMark | null;
  longRunSpike: LongRunSpikeWarning | null;
  /** The latest efforts of the window, newest first. */
  recentEfforts: RecentEffort[];
  /** Running km per Sunday-based week, oldest → newest (this week last); null with under 2 weeks of runs. */
  weeklyRunKm: number[] | null;
}

/** YYYY-MM-DD of `days` days before `now`, local — the way trainingLoad cuts weeks. */
function dayKeyBefore(now: Date, days: number): string {
  const d = new Date(now);
  d.setDate(d.getDate() - days);
  return toLocalDateStr(d);
}

function localMidnight(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y ?? 1970, (m || 1) - 1, d || 1).getTime();
}

function daysAgoOf(effort: DatedEffort, now: Date): number {
  const diff = localMidnight(toLocalDateStr(now)) - localMidnight(effort.date);
  return Math.max(0, Math.round(diff / DAY_MS));
}

function totalsOf(efforts: readonly DatedEffort[]): CardioTotals {
  let distanceKm = 0;
  let durationSec = 0;
  for (const e of efforts) {
    distanceKm += e.distanceKm;
    durationSec += e.durationSec;
  }
  return { efforts: efforts.length, distanceKm, durationSec };
}

/** Total time over total distance — a long run weighs more than a short one. */
function paceOf(runs: readonly DatedEffort[]): number {
  const t = totalsOf(runs);
  return t.distanceKm > 0 ? t.durationSec / t.distanceKm : 0;
}

function runPaceOf(runs: readonly DatedEffort[]): RunPace | null {
  const paced = runs.filter((e) => e.distanceKm >= MIN_PACE_RUN_KM && e.durationSec > 0);
  if (paced.length === 0) return null;
  const avgSecPerKm = paceOf(paced);
  if (paced.length < MIN_RUNS_FOR_PACE_DIRECTION) {
    return { avgSecPerKm, runs: paced.length, direction: null, changeSecPerKm: null };
  }
  const half = Math.floor(paced.length / 2);
  const older = paceOf(paced.slice(0, half));
  const change = paceOf(paced.slice(half)) - older;
  let direction: PaceDirection = 'steady';
  if (Math.abs(change) >= older * PACE_STEADY_FRACTION)
    direction = change < 0 ? 'faster' : 'slower';
  return { avgSecPerKm, runs: paced.length, direction, changeSecPerKm: Math.round(change) };
}

function markOf(run: DatedEffort, now: Date): RunMark {
  return { distanceKm: run.distanceKm, durationSec: run.durationSec, daysAgo: daysAgoOf(run, now) };
}

function longestRunOf(runs: readonly DatedEffort[], now: Date): RunMark | null {
  let longest: DatedEffort | null = null;
  for (const run of runs) {
    // `>=` so a tie goes to the more recent run (runs are oldest first).
    if (run.distanceKm > 0 && (longest === null || run.distanceKm >= longest.distanceKm)) {
      longest = run;
    }
  }
  return longest ? markOf(longest, now) : null;
}

/** Efforts listed one by one in the prompt. */
export const RECENT_EFFORTS_LISTED = 5;
/** Weeks of running distance shown as a trend — longer than the window, to show the build. */
export const RUN_TREND_WEEKS = 8;
/** Splits needed before a drift or a fastest/slowest km means anything. */
const MIN_SPLITS_FOR_SHAPE = 4;

function recentEffortOf(effort: DatedEffort, now: Date): RecentEffort {
  let wholeCount = 0;
  let minSec = Number.POSITIVE_INFINITY;
  let maxSec = Number.NEGATIVE_INFINITY;
  const hrs: number[] = [];

  for (const s of effort.splits) {
    if (Math.abs(s.distanceKm - 1) >= 0.001 || !(s.seconds > 0)) continue;
    wholeCount += 1;
    if (s.seconds < minSec) minSec = s.seconds;
    if (s.seconds > maxSec) maxSec = s.seconds;
    if (typeof s.avgHr === 'number' && Number.isFinite(s.avgHr) && s.avgHr > 0) {
      hrs.push(s.avgHr);
    }
  }

  const shaped = wholeCount >= MIN_SPLITS_FOR_SHAPE;
  let hrDriftBpm: number | null = null;
  if (hrs.length >= MIN_SPLITS_FOR_SHAPE) {
    const half = Math.floor(hrs.length / 2);
    let firstSum = 0;
    let secondSum = 0;
    const secondStart = hrs.length - half;
    for (let i = 0; i < half; i++) {
      firstSum += hrs[i] ?? 0;
      secondSum += hrs[secondStart + i] ?? 0;
    }
    hrDriftBpm = Math.round(secondSum / half - firstSum / half);
  }
  return {
    daysAgo: daysAgoOf(effort, now),
    discipline: effort.discipline,
    activity: effort.activity,
    distanceKm: effort.distanceKm,
    durationSec: effort.durationSec,
    avgHr: effort.avgHr,
    maxHr: effort.maxHr,
    elevationGainM: effort.elevationGainM,
    fastestKmSec: shaped ? minSec : null,
    slowestKmSec: shaped ? maxSec : null,
    hrDriftBpm,
  };
}

function weeklyRunKmOf(sessions: readonly WorkoutSession[], now: Date): number[] | null {
  const rawWeeks = weeklyCardio(sessions, RUN_TREND_WEEKS, now, 'running');
  const weeks: number[] = [];
  let activeWeeks = 0;
  for (const w of rawWeeks) {
    const rounded = Math.round(w.distanceKm * 10) / 10;
    weeks.push(rounded);
    if (rounded > 0) activeWeeks += 1;
  }
  return activeWeeks >= 2 ? weeks : null;
}

/** A long-run spike is worth mentioning for this many days after the run. */
const SPIKE_RELEVANT_DAYS = 7;

function spikeOf(
  sessions: readonly WorkoutSession[],
  runs: readonly DatedEffort[],
  now: Date
): LongRunSpikeWarning | null {
  // Runs are oldest first; the latest one with a distance is the last match.
  let latest: DatedEffort | null = null;
  for (const run of runs) if (run.distanceKm > 0) latest = run;
  if (!latest) return null;
  // A spike is a warning about THIS week's legs; three weeks later it is history
  // and repeating it in every prompt would make the coach nag.
  if (now.getTime() - latest.at > SPIKE_RELEVANT_DAYS * DAY_MS) return null;
  const priorLongestKm = longestInPrior30Days(sessions, latest.at, 'running');
  const over = longRunSpike(latest.distanceKm, priorLongestKm);
  if (over === null || priorLongestKm === null) return null;
  return { ...markOf(latest, now), priorLongestKm, overPercent: Math.round(over * 100) };
}

/**
 * The cardio of the last 28 days, or null when there was none — so a trainee
 * who only lifts gets no cardio heading at all.
 */
export function buildCardioSummary(
  sessions: readonly WorkoutSession[],
  now: Date = new Date()
): CardioSummary | null {
  const todayKey = toLocalDateStr(now);
  const windowStart = dayKeyBefore(now, CARDIO_WINDOW_DAYS);
  const acuteStart = dayKeyBefore(now, ACUTE_DAYS);
  const efforts = datedEfforts(sessions).filter((e) => e.date >= windowStart && e.date <= todayKey);
  if (efforts.length === 0) return null;

  const runs: DatedEffort[] = [];
  let acuteEfforts = 0;
  let acuteDistanceKm = 0;
  let acuteDurationSec = 0;

  for (const e of efforts) {
    if (e.discipline === 'running') runs.push(e);
    if (e.date >= acuteStart) {
      acuteEfforts += 1;
      acuteDistanceKm += e.distanceKm;
      acuteDurationSec += e.durationSec;
    }
  }

  const recentEfforts: RecentEffort[] = [];
  const recentFloor = Math.max(0, efforts.length - RECENT_EFFORTS_LISTED);
  for (let i = efforts.length - 1; i >= recentFloor; i--) {
    const effort = efforts[i];
    if (effort) recentEfforts.push(recentEffortOf(effort, now));
  }

  return {
    last7Days: {
      efforts: acuteEfforts,
      distanceKm: acuteDistanceKm,
      durationSec: acuteDurationSec,
    },
    disciplines: totalsByDiscipline(efforts).map(({ count, ...t }) => ({ ...t, efforts: count })),
    runPace: runPaceOf(runs),
    longestRun: longestRunOf(runs, now),
    longRunSpike: spikeOf(sessions, runs, now),
    recentEfforts,
    weeklyRunKm: weeklyRunKmOf(sessions, now),
  };
}

// ---------------------------------------------------------------------------
// Hebrew lines for the prompt
// ---------------------------------------------------------------------------

const effortsText = (n: number): string => (n === 1 ? 'אימון אחד' : `${n} אימונים`);
const runsText = (n: number): string => (n === 1 ? 'ריצה אחת' : `${n} ריצות`);
const minutesText = (sec: number): string => `${Math.round(sec / 60)} דק׳`;
const kmText = (km: number): string => `${formatKm(km)} ${UNIT_KM}`;

function distanceText(discipline: CardioDiscipline, km: number): string {
  return METRE_DISCIPLINES.has(discipline) ? `${formatMeters(km * 1000)} ${UNIT_M}` : kmText(km);
}

function daysAgoText(days: number): string {
  if (days <= 0) return 'היום';
  if (days === 1) return 'אתמול';
  if (days === 2) return 'לפני יומיים';
  return `לפני ${days} ימים`;
}

function paceLine(pace: RunPace): string {
  const avg = formatPace(pace.avgSecPerKm);
  if (!avg) return '';
  let line = `• קצב ריצה ממוצע: ${avg} ${UNIT_PACE_KM} על פני ${runsText(pace.runs)}`;
  const seconds = Math.abs(pace.changeSecPerKm ?? 0);
  if (pace.direction === 'steady') line += ' | מגמה: יציב';
  if (pace.direction === 'faster' || pace.direction === 'slower') {
    const word = pace.direction === 'faster' ? 'מהיר' : 'איטי';
    line += ` | מגמה: ${word} יותר ב-${seconds} שניות לק״מ (הריצות האחרונות מול הקודמות)`;
  }
  return line;
}

function recentEffortLine(e: RecentEffort): string {
  // Compact on purpose: the whole context rides in one ai-chat message, capped
  // at 4,000 characters. The legend in the heading explains the short forms.
  const name =
    e.discipline === 'other'
      ? cardioActivityConfig(e.activity).label
      : CARDIO_DISCIPLINE_LABELS[e.discipline];
  let line = `${daysAgoText(e.daysAgo)}: ${name}`;
  if (e.distanceKm > 0) line += ` ${distanceText(e.discipline, e.distanceKm)}`;
  const parts = [`${line} ב-${minutesText(e.durationSec)}`];
  if (e.discipline === 'running' && e.distanceKm >= MIN_PACE_RUN_KM) {
    const pace = formatPace(e.durationSec / e.distanceKm);
    if (pace) parts.push(`קצב ${pace}`);
  }
  if (e.avgHr) parts.push(`דופק ${e.avgHr}${e.maxHr ? ` (שיא ${e.maxHr})` : ''}`);
  if (e.elevationGainM >= 10) parts.push(`טיפוס ${Math.round(e.elevationGainM)} מ׳`);
  const fastest = formatPace(e.fastestKmSec);
  const slowest = formatPace(e.slowestKmSec);
  if (fastest && slowest) parts.push(`ק״מ מהיר ${fastest}, איטי ${slowest}`);
  if (e.hrDriftBpm !== null) parts.push(`סחף ${e.hrDriftBpm > 0 ? '+' : ''}${e.hrDriftBpm}`);
  return parts.join(' | ');
}

/**
 * The cardio block of the prompt: totals per discipline, run pace, longest run,
 * the spike warning, and a note that tells the model cardio is training even
 * though it adds 0 kg. Empty string when there is no summary.
 */
export function describeCardioForPrompt(summary: CardioSummary | null): string {
  if (!summary) return '';
  const lines = ['--- אירובי ב-4 השבועות האחרונים (חישוב מתמטי) ---'];
  const week = summary.last7Days;
  lines.push(
    week.efforts > 0
      ? `• 7 הימים האחרונים: ${effortsText(week.efforts)} | ${minutesText(week.durationSec)}`
      : '• 7 הימים האחרונים: אין אימוני אירובי'
  );
  for (const d of summary.disciplines) {
    const parts = [effortsText(d.efforts)];
    if (d.distanceKm > 0) parts.push(distanceText(d.discipline, d.distanceKm));
    parts.push(minutesText(d.durationSec));
    lines.push(`• ${CARDIO_DISCIPLINE_LABELS[d.discipline]}: ${parts.join(' | ')}`);
  }
  if (summary.runPace) {
    const line = paceLine(summary.runPace);
    if (line) lines.push(line);
  }
  if (summary.longestRun) {
    const r = summary.longestRun;
    lines.push(
      `• הריצה הארוכה ביותר: ${kmText(r.distanceKm)} ב-${minutesText(r.durationSec)}, ${daysAgoText(r.daysAgo)}`
    );
  }
  if (summary.weeklyRunKm) {
    lines.push(
      `• ק״מ ריצה בשבוע, ${summary.weeklyRunKm.length} השבועות האחרונים (מהישן לחדש, האחרון הוא השבוע הנוכחי): ${summary.weeklyRunKm.map((km) => formatKm(km)).join(' → ')}`
    );
  }
  if (summary.recentEfforts.length > 0) {
    lines.push(
      `• האימונים האחרונים, מהחדש לישן (קצב ב${UNIT_PACE_KM}; סחף = הדופק בחצי השני פחות בחצי הראשון):`
    );
    for (const e of summary.recentEfforts) lines.push(`  - ${recentEffortLine(e)}`);
  }
  if (summary.longRunSpike) {
    const s = summary.longRunSpike;
    lines.push(
      `• אזהרה — קפיצה בריצה ארוכה: הריצה האחרונה (${kmText(s.distanceKm)}, ${daysAgoText(s.daysAgo)}) ארוכה ב-${s.overPercent}% מהריצה הארוכה ביותר ב-30 הימים שלפניה (${kmText(s.priorLongestKm)}). קפיצה כזו קשורה לסיכון גבוה יותר לפציעה.`
    );
  }
  lines.push(
    'הערה: אימוני אירובי נמדדים במרחק, בזמן ובקצב ולא בק״ג, ולכן אינם נכללים בנפח השבועי, בציוני העייפות והמוכנות ובנתוני השרירים שלמעלה. נפח 0 ק״ג בשבוע עם אירובי אינו שבוע מנוחה ואינו חוסר באימונים.'
  );
  return lines.join('\n');
}
