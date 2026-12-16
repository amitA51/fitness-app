import type { PersonalRecord, WorkoutSession } from '../../types';
import { sessionVolume } from '../../utils/trainingWeek';
import { splitExerciseName } from '../workout/core/exerciseDisplayName';

export type MilestoneKind = 'weekly_goal' | 'lift_milestone' | 'streak' | 'monthly_tonnage';
export type MilestoneAction = 'start_workout' | 'view_strength' | 'view_history';

export interface UpcomingMilestone {
  id: string;
  kind: MilestoneKind;
  kicker: string;
  title: string;
  subtitle: string;
  /** Ratio in [0, 1) for GPU scaleX progress bar */
  progress: number;
  /** Whole percentage in [1, 99] */
  percent: number;
  metricCurrent: string;
  metricTarget: string;
  metricUnit?: string;
  /** Optional isolated exercise display name */
  exerciseName?: string;
  /** Internal priority score (higher ranks first) */
  score: number;
  action: MilestoneAction;
  actionLabel: string;
}

export interface MilestoneTrackerInput {
  sessions: readonly WorkoutSession[];
  allPRs: readonly PersonalRecord[];
  thisWeekSessions: number;
  weeklyTarget: number | null;
  currentStreak: number;
  bestStreak: number;
  activeToday?: boolean;
  now?: Date;
}

const LIFT_MILESTONES_KG: readonly number[] = [
  30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 125, 130, 140, 150, 160, 170, 180, 190, 200, 220, 240,
  250, 260, 280, 300,
];

const STREAK_MILESTONES_DAYS: readonly number[] = [7, 14, 21, 30, 50, 75, 100, 150, 200, 365];

const TONNAGE_MILESTONES: readonly number[] = [
  5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 100, 125, 150, 200, 250, 300,
];

const KIND_PRIORITY: Record<MilestoneKind, number> = {
  weekly_goal: 4,
  streak: 3,
  lift_milestone: 2,
  monthly_tonnage: 1,
};

const HEBREW_FIRST_CHAR_RE = /^[\u0590-\u05FF]/;

function formatDecimal(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function nextLadderTarget(value: number, ladder: readonly number[], overflowStep: number): number {
  for (const step of ladder) {
    if (step > value) return step;
  }
  return Math.floor(value / overflowStep) * overflowStep + overflowStep;
}

function parseSessionDate(session: WorkoutSession): Date | null {
  if (session.startTime) {
    const parsed = new Date(session.startTime);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((session.date ?? '').trim());
  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  return null;
}

function computeSessionEffectiveVolume(session: WorkoutSession): number {
  const fromSets = sessionVolume(session);
  if (fromSets > 0) return fromSets;
  if ((session.exercises?.length ?? 0) === 0 && Number.isFinite(session.totalVolume)) {
    return Math.max(0, session.totalVolume);
  }
  return 0;
}

function detectWeeklyGoalMilestone(
  thisWeekSessions: number,
  weeklyTarget: number | null
): UpcomingMilestone | null {
  if (weeklyTarget === null || !Number.isFinite(weeklyTarget) || weeklyTarget < 2) return null;
  if (thisWeekSessions <= 0 || thisWeekSessions >= weeklyTarget) return null;

  const remaining = weeklyTarget - thisWeekSessions;
  const progress = Math.min(0.99, thisWeekSessions / weeklyTarget);
  if (remaining > 2) return null;
  if (remaining === 2 && progress < 0.6) return null;

  const percent = Math.max(1, Math.min(99, Math.round(progress * 100)));
  const title =
    remaining === 1
      ? 'עוד אימון אחד להשלמת יעד השבוע'
      : `עוד ${remaining} אימונים להשלמת יעד השבוע`;

  return {
    id: `weekly-${thisWeekSessions}-${weeklyTarget}`,
    kind: 'weekly_goal',
    kicker: 'יעד שבועי',
    title,
    subtitle: `הושלמו ${thisWeekSessions} מתוך ${weeklyTarget} אימונים השבוע`,
    progress,
    percent,
    metricCurrent: String(thisWeekSessions),
    metricTarget: String(weeklyTarget),
    score: remaining === 1 ? 96 : Math.round(70 + progress * 20),
    action: 'start_workout',
    actionLabel: 'התחלת אימון',
  };
}

function detectLiftMilestone(allPRs: readonly PersonalRecord[]): UpcomingMilestone | null {
  if (allPRs.length === 0) return null;

  const bestByExercise = new Map<
    string,
    { primaryName: string; weight: number; dateMs: number; exerciseId: string }
  >();

  for (const pr of allPRs) {
    if (!Number.isFinite(pr.weight) || pr.weight < 20) continue;
    const { primary } = splitExerciseName(pr.exerciseName);
    const key = primary.toLowerCase();
    const dateMs = new Date(pr.date).getTime() || 0;
    const existing = bestByExercise.get(key);
    if (
      !existing ||
      pr.weight > existing.weight ||
      (pr.weight === existing.weight && dateMs > existing.dateMs)
    ) {
      bestByExercise.set(key, {
        primaryName: primary,
        weight: pr.weight,
        dateMs,
        exerciseId: pr.exerciseId || key,
      });
    }
  }

  let bestCandidate: {
    exerciseId: string;
    primaryName: string;
    currentWeight: number;
    target: number;
    gap: number;
    progress: number;
    dateMs: number;
  } | null = null;

  for (const entry of bestByExercise.values()) {
    const target = nextLadderTarget(entry.weight, LIFT_MILESTONES_KG, 20);
    const gap = Math.round((target - entry.weight) * 10) / 10;
    const maxGap = target >= 150 ? 10 : 5;
    const progress = entry.weight / target;

    if (gap <= 0 || gap > maxGap || progress < 0.9) continue;

    if (
      !bestCandidate ||
      progress > bestCandidate.progress ||
      (progress === bestCandidate.progress && gap < bestCandidate.gap) ||
      (progress === bestCandidate.progress &&
        gap === bestCandidate.gap &&
        target > bestCandidate.target) ||
      (progress === bestCandidate.progress &&
        gap === bestCandidate.gap &&
        target === bestCandidate.target &&
        entry.dateMs > bestCandidate.dateMs)
    ) {
      bestCandidate = {
        exerciseId: entry.exerciseId,
        primaryName: entry.primaryName,
        currentWeight: entry.weight,
        target,
        gap,
        progress,
        dateMs: entry.dateMs,
      };
    }
  }

  if (!bestCandidate) return null;

  const { exerciseId, primaryName, currentWeight, target, gap, progress } = bestCandidate;
  const percent = Math.max(1, Math.min(99, Math.round(progress * 100)));
  const gapStr = formatDecimal(gap);
  const currentStr = formatDecimal(currentWeight);
  const targetStr = formatDecimal(target);
  const inExercise = HEBREW_FIRST_CHAR_RE.test(primaryName)
    ? `ב${primaryName}`
    : `ב־${primaryName}`;
  const title =
    gap <= 2.5
      ? `עוד ${gapStr} ק״ג לשיא חדש של ${targetStr} ק״ג ${inExercise}`
      : `עוד ${gapStr} ק״ג למדרגת ${targetStr} ק״ג ${inExercise}`;

  return {
    id: `lift-${exerciseId}-${targetStr}`,
    kind: 'lift_milestone',
    kicker: 'מדרגת משקל',
    title,
    subtitle: `שיא נוכחי ${currentStr} ק״ג · יעד ${targetStr} ק״ג`,
    progress: Math.min(0.99, progress),
    percent,
    metricCurrent: currentStr,
    metricTarget: targetStr,
    metricUnit: 'ק״ג',
    exerciseName: primaryName,
    score: Math.round(76 + (progress - 0.9) * 190),
    action: 'view_strength',
    actionLabel: 'למעקב כוח',
  };
}

function detectStreakMilestone(
  currentStreak: number,
  bestStreak: number,
  activeToday: boolean
): UpcomingMilestone | null {
  if (currentStreak <= 0) return null;

  let recordCandidate: {
    target: number;
    remaining: number;
    title: string;
    subtitle: string;
    progress: number;
  } | null = null;

  if (bestStreak >= 3 && currentStreak === bestStreak && !activeToday) {
    const target = bestStreak + 1;
    recordCandidate = {
      target,
      remaining: 1,
      title: 'עוד יום אחד לשיא רצף חדש',
      subtitle: `רצף נוכחי ${currentStreak} ימים · השיא הבא ${target} ימים`,
      progress: currentStreak / target,
    };
  } else if (bestStreak >= 3 && currentStreak === bestStreak - 1) {
    const target = bestStreak + 1;
    recordCandidate = {
      target,
      remaining: 2,
      title: 'עוד 2 ימים לשיא רצף חדש',
      subtitle: `עוד יום אחד להשוואת השיא (${bestStreak} ימים)`,
      progress: currentStreak / target,
    };
  }

  let roundCandidate: {
    target: number;
    remaining: number;
    title: string;
    subtitle: string;
    progress: number;
  } | null = null;

  if (currentStreak >= 4) {
    const target = nextLadderTarget(currentStreak, STREAK_MILESTONES_DAYS, 50);
    const remaining = target - currentStreak;
    const maxRemaining = target >= 30 ? 3 : 2;
    const progress = currentStreak / target;
    if (remaining > 0 && remaining <= maxRemaining && progress >= 0.7) {
      roundCandidate = {
        target,
        remaining,
        title:
          remaining === 1
            ? `עוד יום אחד לרצף של ${target} ימים`
            : `עוד ${remaining} ימים לרצף של ${target} ימים`,
        subtitle: `רצף נוכחי ${currentStreak} מתוך ${target} ימים`,
        progress,
      };
    }
  }

  const chosen =
    recordCandidate && roundCandidate
      ? roundCandidate.remaining < recordCandidate.remaining
        ? roundCandidate
        : recordCandidate
      : (recordCandidate ?? roundCandidate);

  if (!chosen) return null;

  const percent = Math.max(1, Math.min(99, Math.round(chosen.progress * 100)));

  return {
    id: `streak-${currentStreak}-${chosen.target}`,
    kind: 'streak',
    kicker: 'רצף אימונים',
    title: chosen.title,
    subtitle: chosen.subtitle,
    progress: Math.min(0.99, chosen.progress),
    percent,
    metricCurrent: String(currentStreak),
    metricTarget: String(chosen.target),
    metricUnit: 'ימים',
    score: chosen.remaining === 1 ? 92 : 81,
    action: activeToday ? 'view_history' : 'start_workout',
    actionLabel: activeToday ? 'להיסטוריה' : 'התחלת אימון',
  };
}

function detectMonthlyTonnageMilestone(
  sessions: readonly WorkoutSession[],
  now: Date
): UpcomingMilestone | null {
  const year = now.getFullYear();
  const month = now.getMonth();
  let totalKg = 0;

  for (const session of sessions) {
    if (session.status !== 'completed') continue;
    const parsed = parseSessionDate(session);
    if (!parsed) continue;
    if (parsed.getFullYear() !== year || parsed.getMonth() !== month) continue;
    totalKg += computeSessionEffectiveVolume(session);
  }

  const tons = totalKg / 1000;
  if (tons < 3.5) return null;

  const targetTons = nextLadderTarget(tons, TONNAGE_MILESTONES, 50);
  const progress = tons / targetTons;
  const percent = Math.max(1, Math.min(99, Math.round(progress * 100)));
  if (percent < 75) return null;

  const remainingTons = Math.max(0.1, Math.round((targetTons - tons) * 10) / 10);
  const currentStr = formatDecimal(tons);
  const remainingStr = formatDecimal(remainingTons);

  return {
    id: `tonnage-${year}-${month + 1}-${targetTons}`,
    kind: 'monthly_tonnage',
    kicker: 'נפח חודשי',
    title: `${percent}% בדרך ל־${targetTons} טון נפח החודש`,
    subtitle: `נצברו ${currentStr} מתוך ${targetTons} טון · נותרו ${remainingStr} טון`,
    progress: Math.min(0.99, progress),
    percent,
    metricCurrent: currentStr,
    metricTarget: String(targetTons),
    metricUnit: 'טון',
    score: Math.round(64 + (progress - 0.75) * 100),
    action: 'view_history',
    actionLabel: 'לנפח החודשי',
  };
}

/**
 * Pure deterministic engine surfacing the top 1–2 closest, genuinely motivating
 * upcoming milestones across weekly goal, round-number lifts, streak, and
 * monthly tonnage. Returns `[]` when no milestone crosses its proximity gate.
 */
export function computeUpcomingMilestones(
  input: MilestoneTrackerInput,
  maxItems = 2
): UpcomingMilestone[] {
  const now = input.now ?? new Date();
  const candidates: UpcomingMilestone[] = [];

  const weekly = detectWeeklyGoalMilestone(input.thisWeekSessions, input.weeklyTarget);
  if (weekly) candidates.push(weekly);

  const lift = detectLiftMilestone(input.allPRs);
  if (lift) candidates.push(lift);

  const streak = detectStreakMilestone(
    input.currentStreak,
    input.bestStreak,
    Boolean(input.activeToday)
  );
  if (streak) candidates.push(streak);

  const tonnage = detectMonthlyTonnageMilestone(input.sessions, now);
  if (tonnage) candidates.push(tonnage);

  if (candidates.length === 0) return [];

  const ranked = candidates.slice();
  ranked.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.progress !== a.progress) return b.progress - a.progress;
    return KIND_PRIORITY[b.kind] - KIND_PRIORITY[a.kind];
  });

  return ranked.slice(0, Math.max(0, maxItems));
}
