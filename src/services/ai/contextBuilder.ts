// ============================================================================
// AI Context Builder - Builds context from user data for AI prompts
// ============================================================================

import { TRAINING_DAYS, getProgramDayMetadata } from '../../data/bbtProgramMetadata';
import type { MacroNutrients, PersonalRecord, WorkoutSession } from '../../types';
import { completedSetsVolume, oneRepMax } from '../../utils/workoutMath';
import { calculateStreak } from '../achievementService';
import { countsTowardMuscleWork, isCardioMuscle } from '../analytics/shared';
import {
  type BodyWeightEntry,
  type RecoveryLog,
  type WeightRateOfChange,
  calculateRecoveryScore,
  computeWeightRateOfChange,
} from '../bodyStatsService';
import { formCheckContextLines } from '../formCheck/history';
import {
  type NutritionAdherence,
  computeNutritionAdherence,
} from '../intelligence/nutritionAdherence';
import {
  type PlateauDetectionResult,
  detectPlateausAndDeload,
} from '../intelligence/plateauDetector';
import { type AthleteProfile, describeProfile, readAthleteProfile } from '../intelligence/profile';
import { getProgress } from '../programProgressService';
import {
  type MuscleRecoveryState,
  type TrainingLoadRecommendation,
  calculateTrainingLoad,
} from '../trainingLoadService';
import { readTrainingProfile } from '../trainingProfile';
import { type CardioSummary, buildCardioSummary, describeCardioForPrompt } from './cardioContext';
import { WEAK_MUSCLE_THRESHOLD } from './constants';

/** Hard character cap for the serialized context so withPersona + header never trip server's 4,000-char MAX_MESSAGE_CHARS. */
export const MAX_CONTEXT_CHARS = 3850;

const DAY_MS = 24 * 60 * 60 * 1000;
const RECENT_PR_WINDOW_DAYS = 14;
const MAX_RECENT_PRS = 4;
const MAX_PAIN_OR_NOTE_SIGNALS = 4;

/** Which inputs were actually available, so the model can hedge rather than
 * narrate defaulted values as fact (TL-7). */
export interface DataSufficiency {
  hasRpe: boolean;
  hasRecovery: boolean;
  hasChronicBaseline: boolean;
  /** 0..1 fraction of profile fields populated. */
  profileCompleteness: number;
  sessionCount: number;
}

export interface TopExerciseEntry {
  readonly exerciseName: string;
  /** Estimated 1RM (kg) from the latest completed working session */
  readonly currentEst1RM: number;
  readonly lastWeight: number;
  readonly lastReps: number;
  /** Signed percentage change from earliest to latest comparable session (null if only one session) */
  readonly progressPercent: number | null;
}

export interface RecentPREntry {
  readonly exerciseName: string;
  readonly weight: number;
  readonly reps: number;
  readonly est1RM: number;
  readonly date: string;
  readonly type: PersonalRecord['type'];
}

export interface LatestRecoveryBreakdown {
  readonly date: string;
  readonly sleepHours: number;
  readonly sleepQuality: number;
  readonly sorenessLevel: number;
  readonly energyLevel: number;
  readonly stressLevel: number;
  readonly tightAreas: readonly string[];
  readonly overallScore: number;
}

export interface PainOrNoteSignal {
  readonly date: string;
  readonly exerciseName: string;
  readonly kind: 'pain' | 'note';
  readonly detail: string;
}

export interface ActiveScheduleContext {
  readonly daysPerWeek: number | null;
  readonly sessionMinutes: number | null;
  readonly equipment: AthleteProfile['equipment'];
  readonly activeProgram: {
    readonly week: number;
    readonly dayType: string;
    readonly dayLabelHe: string;
  } | null;
}

export interface BuildContextExtras {
  bodyWeights?: BodyWeightEntry[];
  personalRecords?: PersonalRecord[];
  now?: Date;
}

export interface AIContext {
  recentWorkouts: WorkoutSession[];
  volumeTrend: 'increasing' | 'decreasing' | 'stable';
  weeklyVolume: number;
  previousWeeklyVolume: number;
  volumeChangePercent: number;
  acuteChronicRatio: number;
  fatigueScore: number;
  muscleCoverage: string[];
  muscleRecovery: MuscleRecoveryState[];
  weakMuscles: string[];
  neglectedMuscles: string[];
  recoveryScore: number | null;
  latestRecovery: LatestRecoveryBreakdown | null;
  nutrition: NutritionAdherence | null;
  profile: AthleteProfile;
  dataSufficiency: DataSufficiency;
  readinessScore: number;
  readinessLabel: 'low' | 'moderate' | 'good' | 'high';
  primaryConstraint: 'recovery' | 'load_spike' | 'high_rpe' | 'low_volume' | 'balanced';
  trainingLoadRecommendation: TrainingLoadRecommendation;
  streakDays: number;
  /** Top exercises by frequency/recency with pre-computed 1RM and signed progress */
  topExercises?: readonly TopExerciseEntry[];
  /** Last 4 weeks of runs/rides/swims…; null when the trainee did no cardio. */
  cardio: CardioSummary | null;
  /** Newly achieved personal records in the last 14 days. */
  recentPRs: readonly RecentPREntry[];
  /** Recent pain flags (`rpeTag === 'pain'`) and set/exercise notes. */
  painAndNoteSignals: readonly PainOrNoteSignal[];
  /** Deterministic plateau and systemic deload analysis. */
  plateauAnalysis: PlateauDetectionResult;
  /** MacroFactor-style EMA weight trend when weigh-in history is provided. */
  weightTrend: WeightRateOfChange | null;
  /** Active schedule, target frequency, equipment, and program pointer. */
  activeSchedule: ActiveScheduleContext;
  /**
   * Latest camera form checks (≤3 from the last 30 days), already in Hebrew —
   * measured on the device by rules, not guessed by a model.
   */
  formChecks?: readonly string[];
}

const normalizeExerciseName = (name: string | null | undefined): string =>
  (name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

const sessionTimestamp = (session: WorkoutSession): number => {
  const t = new Date(session.startTime).getTime();
  if (!Number.isNaN(t)) return t;
  const d = new Date(session.date).getTime();
  return Number.isNaN(d) ? 0 : d;
};

const sortSessionsNewestFirst = (sessions: readonly WorkoutSession[]): WorkoutSession[] =>
  [...sessions].sort(
    (a, b) => sessionTimestamp(b) - sessionTimestamp(a) || b.date.localeCompare(a.date)
  );

const sanitizeText = (input: string, maxLength = 60): string =>
  input
    .replace(/[\r\n\t]/g, ' ')
    .replace(/[^\p{L}\p{N}\p{Zs}\-_'"().,:/%+״׳]/gu, '')
    .slice(0, maxLength)
    .trim();

interface PromptSection {
  id: string;
  priority: number;
  lines: string[];
  /** Optional trimmer for cardio's `  - ` detail lines before dropping lines from the tail. */
  preferDropPrefix?: string;
}

function renderSections(
  header: string,
  sections: readonly PromptSection[],
  footer: string
): string {
  const parts = [header];
  for (const section of sections) {
    if (section.lines.length > 0) {
      parts.push(section.lines.join('\n'));
    }
  }
  parts.push(footer);
  return parts.join('\n\n');
}

/**
 * Assemble the prompt within `maxChars` (default 3,850) by trimming lowest-priority
 * detail lines first while preserving core metrics, pain/deload safety signals,
 * and the closing grounding instruction.
 */
function fitPromptToBudget(
  header: string,
  sections: PromptSection[],
  footer: string,
  maxChars = MAX_CONTEXT_CHARS
): string {
  const working = sections.map((section) => ({
    ...section,
    lines: [...section.lines],
  }));

  let rendered = renderSections(header, working, footer);
  if (rendered.length <= maxChars) return rendered;

  // Trim lowest-priority sections first (highest `priority` number).
  const dropOrder = working.slice().sort((a, b) => b.priority - a.priority);

  for (const section of dropOrder) {
    // Drop preferred detail lines (e.g. oldest cardio effort rows) before headers.
    const dropPrefix = section.preferDropPrefix;
    if (dropPrefix) {
      while (rendered.length > maxChars) {
        let idx = -1;
        for (let i = section.lines.length - 1; i >= 0; i--) {
          if (section.lines[i]?.startsWith(dropPrefix)) {
            idx = i;
            break;
          }
        }
        if (idx === -1) break;
        section.lines.splice(idx, 1);
        rendered = renderSections(header, working, footer);
      }
      if (rendered.length <= maxChars) return rendered;
    }

    // Trim trailing bullet lines while keeping heading + at least 1 bullet when helpful.
    while (rendered.length > maxChars && section.lines.length > 2) {
      section.lines.pop();
      rendered = renderSections(header, working, footer);
    }
    if (rendered.length <= maxChars) return rendered;

    // Still over budget: drop the entire low-priority section.
    if (rendered.length > maxChars) {
      section.lines.length = 0;
      rendered = renderSections(header, working, footer);
    }
    if (rendered.length <= maxChars) return rendered;
  }

  // Final hard guard if header + footer alone ever exceeded budget.
  if (rendered.length > maxChars) {
    const reserveForFooter = footer.length + 2;
    if (reserveForFooter < maxChars) {
      const headBudget = maxChars - reserveForFooter;
      return `${header.slice(0, headBudget).trimEnd()}\n\n${footer}`;
    }
    return rendered.slice(0, maxChars);
  }

  return rendered;
}

const EQUIPMENT_HE: Record<NonNullable<AthleteProfile['equipment']>, string> = {
  gym: 'חדר כושר מלא',
  home_full: 'ציוד ביתי מלא',
  home_minimal: 'ציוד ביתי בסיסי',
  bodyweight: 'משקל גוף בלבד',
};

const WEIGHT_GRADE_HE: Record<WeightRateOfChange['grade'], string> = {
  good: 'בקצב יעד',
  neutral: 'מתון',
  attention: 'דורש תשומת לב',
};

export function buildSystemPrompt(context: AIContext): string {
  const sanitize = (s: string) => sanitizeText(s, 60);

  // ה-persona יושב בשרת (SYSTEM_PROMPT ב-ai-chat); RemoteProvider מעביר את הבלוק הזה
  // כהקשר מסומן בהודעת user (ראה ai/config.ts::withPersona).
  // כאן רק מוסיפים את ההקשר הדינמי של המשתמש.
  const coreLines = [
    'נתוני המתאמן (התייחס אליהם בתשובה):',
    `- פרופיל: ${describeProfile(context.profile)}`,
    `- מגמת נפח: ${context.volumeTrend}`,
    `- נפח שבועי: ${context.weeklyVolume} ק״ג`,
    `- נפח שבוע קודם: ${context.previousWeeklyVolume} ק״ג`,
    `- שינוי נפח שבועי: ${context.volumeChangePercent}%`,
    `- יחס עומס acute/chronic: ${context.acuteChronicRatio}`,
    `- ציון עייפות מתמטי: ${context.fatigueScore}/100`,
    `- ציון מוכנות מתמטי: ${context.readinessScore}/100 (${context.readinessLabel})`,
    `- מגבלת אימון מרכזית: ${context.primaryConstraint}`,
    `- המלצת עומס מתמטית: ${context.trainingLoadRecommendation}`,
    `- שרירים שעבד: ${context.muscleCoverage.map(sanitize).join(', ') || 'אין'}`,
    `- שרירים חלשים: ${context.weakMuscles.map(sanitize).join(', ') || 'אין'}`,
    `- שרירים מוזנחים: ${context.neglectedMuscles.map(sanitize).join(', ') || 'אין'}`,
    `- ציון התאוששות: ${context.recoveryScore ?? 'לא ידוע'}`,
    `- עמידה בתזונה: ${context.nutrition ? context.nutrition.summary : 'לא ידוע'}`,
    `- רצף אימונים: ${context.streakDays} ימים`,
  ];

  // Active schedule / equipment (compact 1-line addition right in core summary)
  const scheduleParts: string[] = [];
  if (context.activeSchedule?.daysPerWeek) {
    scheduleParts.push(`${context.activeSchedule.daysPerWeek} אימונים בשבוע`);
  }
  if (context.activeSchedule?.sessionMinutes) {
    scheduleParts.push(`~${context.activeSchedule.sessionMinutes} דק׳ לאימון`);
  }
  if (context.activeSchedule?.equipment) {
    scheduleParts.push(`ציוד: ${EQUIPMENT_HE[context.activeSchedule.equipment]}`);
  }
  if (context.activeSchedule?.activeProgram) {
    const ap = context.activeSchedule.activeProgram;
    scheduleParts.push(
      `תוכנית פעילה: שבוע ${ap.week} · יום הבא ${sanitize(ap.dayType)} (${sanitize(ap.dayLabelHe)})`
    );
  }
  if (scheduleParts.length > 0) {
    coreLines.push(`- לוח זמנים ותוכנית: ${scheduleParts.join(' | ')}`);
  }

  const header = coreLines.join('\n');
  const sections: PromptSection[] = [];

  // Priority 1: Pain flags (safety-critical) & recent set notes
  const painSignals: PainOrNoteSignal[] = [];
  const noteSignals: PainOrNoteSignal[] = [];
  for (const signal of context.painAndNoteSignals ?? []) {
    if (signal.kind === 'pain') painSignals.push(signal);
    else noteSignals.push(signal);
  }
  if (painSignals.length > 0) {
    sections.push({
      id: 'pain',
      priority: 1,
      lines: [
        '--- אזהרות כאב מהאימונים האחרונים (להתחשב בבטיחות) ---',
        ...painSignals.map(
          (s) => `• ${s.date} · ${sanitize(s.exerciseName)}: כאב (${sanitizeText(s.detail, 80)})`
        ),
      ],
    });
  }

  // Priority 2: Plateau & systemic deload triggers
  if (
    context.plateauAnalysis &&
    (context.plateauAnalysis.needsDeload || context.plateauAnalysis.stalledExercises.length > 0)
  ) {
    const lines = ['--- זיהוי תקיעות ועומס (חישוב מתמטי) ---'];
    if (context.plateauAnalysis.needsDeload) {
      lines.push(
        `• התראת דלואד מערכתית: ${context.plateauAnalysis.deloadReasons.slice(0, 2).join('; ')}`
      );
    }
    for (const stalled of context.plateauAnalysis.stalledExercises.slice(0, 4)) {
      const tag = stalled.status === 'declining' ? 'ירידה' : 'תקיעה';
      lines.push(`• ${sanitize(stalled.exerciseName)} (${tag}): ${stalled.reason}`);
    }
    sections.push({ id: 'plateaus', priority: 2, lines });
  }

  // Priority 3: Latest recovery breakdown (sleep, soreness, energy, stress, tightAreas)
  if (context.latestRecovery) {
    const r = context.latestRecovery;
    const tightText =
      r.tightAreas.length > 0 ? ` | אזורים תפוסים: ${r.tightAreas.map(sanitize).join(', ')}` : '';
    sections.push({
      id: 'recovery',
      priority: 3,
      lines: [
        '--- פירוט התאוששות אחרון ---',
        `• ${r.date} (${r.overallScore}/100): שינה ${r.sleepHours} שע׳ (איכות ${r.sleepQuality}/5) | כאב שרירים ${r.sorenessLevel}/5 | אנרגיה ${r.energyLevel}/5 | לחץ ${r.stressLevel}/5${tightText}`,
      ],
    });
  }

  // Priority 4: Top exercises
  if (context.topExercises?.length) {
    const lines = ['--- תרגילים מובילים (חישוב מתמטי מדויק, יחידות: ק״ג) ---'];
    for (const entry of context.topExercises) {
      const progress =
        entry.progressPercent !== null
          ? `${entry.progressPercent > 0 ? '+' : ''}${entry.progressPercent}%`
          : 'אין מספיק נתונים';
      lines.push(
        `• ${sanitize(entry.exerciseName)}: 1RM=${entry.currentEst1RM} ק״ג | אחרון=${entry.lastWeight}x${entry.lastReps} | התקדמות=${progress}`
      );
    }
    sections.push({ id: 'topExercises', priority: 4, lines });
  }

  // Priority 5: Cardio block (only when present — lifting-only prompts never mention cardio)
  const cardioBlock = describeCardioForPrompt(context.cardio);
  if (cardioBlock) {
    sections.push({
      id: 'cardio',
      priority: 5,
      lines: cardioBlock.split('\n'),
      preferDropPrefix: '  - ',
    });
  }

  // Priority 6: EMA body-weight trend
  if (context.weightTrend?.trendWeight != null) {
    const wt = context.weightTrend;
    const parts = [`מגמת EMA: ${wt.trendWeight} ק״ג`];
    if (wt.latestRaw !== null) parts.push(`שקילה אחרונה: ${wt.latestRaw} ק״ג`);
    if (wt.rolling7DayAvg !== null) parts.push(`ממוצע 7 ימים: ${wt.rolling7DayAvg} ק״ג`);
    if (wt.kgPerWeek !== null) {
      const sign = wt.kgPerWeek > 0 ? '+' : '';
      const pctText =
        wt.pctBwPerWeek !== null
          ? ` (${wt.pctBwPerWeek > 0 ? '+' : ''}${wt.pctBwPerWeek}% בשבוע)`
          : '';
      parts.push(
        `קצב שבועי: ${sign}${wt.kgPerWeek} ק״ג/שבוע${pctText} · ${WEIGHT_GRADE_HE[wt.grade]}`
      );
    }
    sections.push({
      id: 'weightTrend',
      priority: 6,
      lines: ['--- מגמת משקל גוף (EMA) ---', `• ${parts.join(' | ')}`],
    });
  }

  // Priority 7: Per-muscle recovery (fatigued/neglected)
  const notableMuscles: MuscleRecoveryState[] = [];
  for (const m of context.muscleRecovery) {
    if (m.status === 'fatigued' || m.status === 'neglected') {
      notableMuscles.push(m);
      if (notableMuscles.length >= 5) break;
    }
  }
  if (notableMuscles.length > 0) {
    sections.push({
      id: 'notableMuscles',
      priority: 7,
      lines: [
        '--- התאוששות לפי שריר (חישוב מתמטי) ---',
        ...notableMuscles.map((m) => {
          const days = m.daysSinceLastTrained === null ? '?' : m.daysSinceLastTrained;
          const tightTag = m.isTight ? ' | תפוס' : '';
          return `• ${sanitize(m.muscle)}: ${m.status} | מוכנות=${m.recoveryScore}/100 | ${days} ימים מאז אימון${tightTag}`;
        }),
      ],
    });
  }

  // Priority 8: Recent PRs (14 days)
  if ((context.recentPRs?.length ?? 0) > 0) {
    sections.push({
      id: 'recentPRs',
      priority: 8,
      lines: [
        '--- שיאים אישיים אחרונים (14 יום) ---',
        ...context.recentPRs
          .slice(0, MAX_RECENT_PRS)
          .map(
            (pr) =>
              `• ${sanitize(pr.exerciseName)}: ${pr.weight} ק״ג x ${pr.reps} (1RM ~${pr.est1RM} ק״ג, ${pr.date})`
          ),
      ],
    });
  }

  // Priority 9: Non-pain set/exercise notes
  if (noteSignals.length > 0) {
    sections.push({
      id: 'notes',
      priority: 9,
      lines: [
        '--- הערות מהאימונים האחרונים ---',
        ...noteSignals.map(
          (s) => `• ${s.date} · ${sanitize(s.exerciseName)}: ${sanitizeText(s.detail, 80)}`
        ),
      ],
    });
  }

  // Priority 9: Camera form checks — measured faults per rep, so "what was
  // wrong with my squat?" is answered from data instead of guessed.
  if (context.formChecks && context.formChecks.length > 0) {
    sections.push({
      id: 'formChecks',
      priority: 9,
      lines: [
        '--- בדיקות תנועה במצלמה (נמדדו בטלפון לפי כללים, לא הערכה של מודל) ---',
        ...context.formChecks.map((l) => `• ${sanitizeText(l, 160)}`),
      ],
    });
  }

  // Priority 10: Data-sufficiency hedge (TL-7)
  const { dataSufficiency: ds } = context;
  const gaps: string[] = [];
  if (!ds.hasRpe) gaps.push('אין נתוני RPE');
  if (!ds.hasRecovery) gaps.push('אין יומן התאוששות');
  if (!ds.hasChronicBaseline) gaps.push('אין בסיס נתונים של 3 שבועות');
  if (ds.profileCompleteness < 0.5) gaps.push('פרופיל חלקי');
  if (gaps.length > 0) {
    sections.push({
      id: 'gaps',
      priority: 10,
      lines: [
        `שים לב — נתונים חסרים (${gaps.join(', ')}): סייג את רמת הביטחון בהמלצה ואל תציג הערכות ברירת-מחדל כעובדה.`,
      ],
    });
  }

  const footer =
    'קודם השתמש בחישובים המתמטיים האלה כדי להחליט על עומס/מנוחה/דלואד. השתמש ב-AI רק כדי לנסח הסבר קצר וברור. אל תמציא מספרים — השתמש רק במספרים שסופקו כאן.';

  return fitPromptToBudget(header, sections, footer, MAX_CONTEXT_CHARS);
}

/**
 * Compute top exercises by frequency and recency from recent sessions.
 * Explicitly sorts completed sessions newest-first and computes `progressPercent`
 * from `latestSession1RM` vs `earliestSession1RM` so declines are never masked
 * by a historical peak `best1RM`.
 */
function computeTopExercises(sessions: ReadonlyArray<WorkoutSession>): readonly TopExerciseEntry[] {
  interface ExerciseAgg {
    exerciseName: string;
    frequency: number;
    mostRecentIdx: number;
    latestSession1RM: number;
    lastWeight: number;
    lastReps: number;
    earliestSession1RM: number;
  }

  const newestFirst = sortSessionsNewestFirst(
    sessions.filter((session) => session.status === 'completed')
  );
  const aggMap = new Map<string, ExerciseAgg>();

  for (let i = 0; i < newestFirst.length; i++) {
    const session = newestFirst[i];
    if (!session) continue;

    // Deduplicate same exercise appearing twice in one session by taking best set.
    const perSession = new Map<
      string,
      { displayName: string; best1RM: number; weight: number; reps: number }
    >();

    for (const exercise of session.exercises) {
      if (!countsTowardMuscleWork(exercise)) continue;
      const displayName = (exercise.exerciseName || exercise.name || '').trim();
      const key = normalizeExerciseName(displayName);
      if (!key) continue;

      let sessionBest1RM = 0;
      let sessionWeight = 0;
      let sessionReps = 0;
      for (const set of exercise.sets) {
        if (set.isCompleted && !set.isWarmup && !set.skipped && set.weight > 0 && set.reps > 0) {
          const est = oneRepMax(set.weight, set.reps);
          if (est > sessionBest1RM) {
            sessionBest1RM = est;
            sessionWeight = set.weight;
            sessionReps = set.reps;
          }
        }
      }

      if (sessionBest1RM <= 0) continue;

      const prev = perSession.get(key);
      if (!prev || sessionBest1RM > prev.best1RM) {
        perSession.set(key, {
          displayName,
          best1RM: sessionBest1RM,
          weight: sessionWeight,
          reps: sessionReps,
        });
      }
    }

    for (const [key, perf] of perSession.entries()) {
      let agg = aggMap.get(key);
      if (!agg) {
        agg = {
          exerciseName: perf.displayName,
          frequency: 0,
          mostRecentIdx: i,
          latestSession1RM: perf.best1RM,
          lastWeight: perf.weight,
          lastReps: perf.reps,
          earliestSession1RM: perf.best1RM,
        };
        aggMap.set(key, agg);
      }

      agg.frequency += 1;
      if (i < agg.mostRecentIdx) {
        agg.mostRecentIdx = i;
        agg.exerciseName = perf.displayName;
        agg.latestSession1RM = perf.best1RM;
        agg.lastWeight = perf.weight;
        agg.lastReps = perf.reps;
      }

      // Since we iterate newest -> oldest, the last write is always the earliest session.
      agg.earliestSession1RM = perf.best1RM;
    }
  }

  const entries = Array.from(aggMap.values()).filter((a) => a.latestSession1RM > 0);
  entries.sort((a, b) => {
    if (b.frequency !== a.frequency) return b.frequency - a.frequency;
    return a.mostRecentIdx - b.mostRecentIdx;
  });

  return entries.slice(0, 5).map((agg): TopExerciseEntry => {
    const progressPercent =
      agg.frequency >= 2 && agg.earliestSession1RM > 0
        ? Math.round(
            ((agg.latestSession1RM - agg.earliestSession1RM) / agg.earliestSession1RM) * 100
          )
        : null;
    return {
      exerciseName: agg.exerciseName,
      currentEst1RM: agg.latestSession1RM,
      lastWeight: agg.lastWeight,
      lastReps: agg.lastReps,
      progressPercent,
    };
  });
}

function extractRecentPRs(
  sessions: readonly WorkoutSession[],
  personalRecords: readonly PersonalRecord[] | undefined,
  now: Date
): RecentPREntry[] {
  const cutoffMs = now.getTime() - RECENT_PR_WINDOW_DAYS * DAY_MS;

  if (personalRecords?.length) {
    const seen = new Set<string>();
    const recent: RecentPREntry[] = [];
    const sorted = [...personalRecords].sort((a, b) => {
      const tb = new Date(b.date).getTime();
      const ta = new Date(a.date).getTime();
      return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
    });
    for (const pr of sorted) {
      const t = new Date(pr.date).getTime();
      if (Number.isNaN(t) || t < cutoffMs) continue;
      const key = normalizeExerciseName(pr.exerciseName);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      recent.push({
        exerciseName: pr.exerciseName,
        weight: pr.weight,
        reps: pr.reps,
        est1RM: pr.oneRepMax ?? oneRepMax(pr.weight, pr.reps),
        date: pr.date.slice(0, 10),
        type: pr.type,
      });
      if (recent.length >= MAX_RECENT_PRS) break;
    }
    return recent;
  }

  // Fallback: derive recent PRs purely from session history (requires a prior
  // baseline session so a first-ever lift isn't mislabelled as a broken PR).
  const chronological = [...sessions]
    .filter((s) => s.status === 'completed')
    .sort((a, b) => sessionTimestamp(a) - sessionTimestamp(b) || a.date.localeCompare(b.date));

  const bestWeightByEx = new Map<string, number>();
  const best1RMByEx = new Map<string, number>();
  const broken: RecentPREntry[] = [];

  for (const session of chronological) {
    const t = sessionTimestamp(session);
    const inRecentWindow = t >= cutoffMs;

    for (const exercise of session.exercises) {
      if (!countsTowardMuscleWork(exercise)) continue;
      const name = (exercise.exerciseName || exercise.name || '').trim();
      const key = normalizeExerciseName(name);
      if (!key) continue;

      let prevWeight = bestWeightByEx.get(key) ?? 0;
      let prev1RM = best1RMByEx.get(key) ?? 0;
      const hadPriorBaseline = prevWeight > 0 || prev1RM > 0;

      for (const set of exercise.sets) {
        if (!set.isCompleted || set.isWarmup || set.skipped) continue;
        if (!(set.weight > 0) || !(set.reps > 0)) continue;
        const est = oneRepMax(set.weight, set.reps);

        const beatWeight = set.weight > prevWeight;
        const beat1RM = est > prev1RM;

        if (hadPriorBaseline && inRecentWindow && (beatWeight || beat1RM)) {
          broken.push({
            exerciseName: name,
            weight: set.weight,
            reps: set.reps,
            est1RM: est,
            date: session.date.slice(0, 10),
            type: beatWeight ? 'weight' : '1rm',
          });
        }
        if (beatWeight) prevWeight = set.weight;
        if (beat1RM) prev1RM = est;
      }

      if (prevWeight > 0) bestWeightByEx.set(key, prevWeight);
      if (prev1RM > 0) best1RMByEx.set(key, prev1RM);
    }
  }

  // Deduplicate keeping the most recent PR per exercise.
  const seen = new Set<string>();
  const deduped: RecentPREntry[] = [];
  for (let i = broken.length - 1; i >= 0; i--) {
    const entry = broken[i];
    if (!entry) continue;
    const key = normalizeExerciseName(entry.exerciseName);
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(entry);
    if (deduped.length >= MAX_RECENT_PRS) break;
  }
  return deduped;
}

function extractPainAndNoteSignals(
  newestCompletedSessions: readonly WorkoutSession[]
): PainOrNoteSignal[] {
  const painSignals: PainOrNoteSignal[] = [];
  const noteSignals: PainOrNoteSignal[] = [];
  const seenKeys = new Set<string>();

  for (const session of newestCompletedSessions.slice(0, 6)) {
    const dateKey = session.date.slice(0, 10);
    for (const exercise of session.exercises) {
      const exerciseName = (exercise.exerciseName || exercise.name || '').trim();
      if (!exerciseName) continue;

      for (const set of exercise.sets) {
        if (!set.isCompleted || set.isWarmup || set.skipped) continue;
        const trimmedNote = set.notes?.trim() ?? '';

        if (set.rpeTag === 'pain') {
          const dedupeKey = `pain:${dateKey}:${normalizeExerciseName(exerciseName)}`;
          if (!seenKeys.has(dedupeKey)) {
            seenKeys.add(dedupeKey);
            const fallbackDetail =
              set.weight > 0 ? `${set.weight} ק״ג x ${set.reps}` : `${set.reps} חזרות`;
            painSignals.push({
              date: dateKey,
              exerciseName,
              kind: 'pain',
              detail: trimmedNote || fallbackDetail,
            });
          }
        } else if (trimmedNote) {
          const dedupeKey = `note:${dateKey}:${normalizeExerciseName(exerciseName)}:${trimmedNote.slice(0, 20)}`;
          if (!seenKeys.has(dedupeKey)) {
            seenKeys.add(dedupeKey);
            noteSignals.push({
              date: dateKey,
              exerciseName,
              kind: 'note',
              detail: trimmedNote,
            });
          }
        }
      }

      const exNote = exercise.notes?.trim() ?? '';
      if (exNote) {
        const dedupeKey = `note:${dateKey}:${normalizeExerciseName(exerciseName)}:${exNote.slice(0, 20)}`;
        if (!seenKeys.has(dedupeKey)) {
          seenKeys.add(dedupeKey);
          noteSignals.push({
            date: dateKey,
            exerciseName,
            kind: 'note',
            detail: exNote,
          });
        }
      }
    }
  }

  return [...painSignals, ...noteSignals].slice(0, MAX_PAIN_OR_NOTE_SIGNALS);
}

function resolveLatestRecoveryBreakdown(
  recoveryLogs: readonly RecoveryLog[],
  hasRecoveryData: boolean
): LatestRecoveryBreakdown | null {
  if (!hasRecoveryData || recoveryLogs.length === 0) return null;
  let latest: RecoveryLog | null = null;
  let latestStamp = '';
  for (const log of recoveryLogs) {
    const stamp = log.updatedAt ?? log.createdAt ?? '';
    if (
      latest === null ||
      log.date > latest.date ||
      (log.date === latest.date && stamp > latestStamp)
    ) {
      latest = log;
      latestStamp = stamp;
    }
  }
  if (!latest) return null;
  const score = calculateRecoveryScore(latest);
  return {
    date: latest.date.slice(0, 10),
    sleepHours: latest.sleepHours,
    sleepQuality: latest.sleepQuality,
    sorenessLevel: latest.sorenessLevel,
    energyLevel: latest.energyLevel,
    stressLevel: latest.stressLevel,
    tightAreas: [...latest.tightAreas],
    overallScore: score.overall,
  };
}

function readActiveScheduleContext(profile: AthleteProfile): ActiveScheduleContext {
  const trainingProfile = readTrainingProfile();
  let activeProgram: ActiveScheduleContext['activeProgram'] = null;

  try {
    const progress = getProgress();
    if (progress?.status === 'active') {
      const dayType = TRAINING_DAYS[progress.currentDayIndex] ?? 'Upper';
      const meta = getProgramDayMetadata(progress.currentWeek, dayType);
      activeProgram = {
        week: progress.currentWeek,
        dayType,
        dayLabelHe: meta?.dayHe ?? dayType,
      };
    }
  } catch {
    activeProgram = null;
  }

  return {
    daysPerWeek: trainingProfile.daysPerWeek,
    sessionMinutes: trainingProfile.sessionMinutes,
    equipment: profile.equipment,
    activeProgram,
  };
}

export function buildContext(
  sessions: WorkoutSession[],
  recoveryLogs: RecoveryLog[] = [],
  nutritionData?: { dailyAverage: MacroNutrients; goal: MacroNutrients },
  extras?: BuildContextExtras
): AIContext {
  const now = extras?.now ?? new Date();
  const sortedNewest = sortSessionsNewestFirst(sessions);
  const recentSessions = sortedNewest.slice(0, 10);
  const trainingLoad = calculateTrainingLoad(sessions, recoveryLogs, { now });

  let volumeTrend: 'increasing' | 'decreasing' | 'stable' = 'stable';
  if (trainingLoad.volumeChangePercent > 5) volumeTrend = 'increasing';
  else if (trainingLoad.volumeChangePercent < -5) volumeTrend = 'decreasing';

  // Muscle coverage + weak muscles (below average volume, completed working sets only).
  // Cardio (a run, a treadmill warm-up, the Cardio group) is not a muscle: it is
  // summarised in `cardio` below instead, and must never show up as a 0 kg "weak"
  // or "neglected" muscle.
  const muscleVolumes = new Map<string, number>();
  for (const session of recentSessions) {
    for (const exercise of session.exercises) {
      const muscle = exercise.muscleGroup || exercise.targetMuscle;
      if (!muscle || !countsTowardMuscleWork(exercise)) continue;
      const vol = completedSetsVolume(exercise.sets);
      muscleVolumes.set(muscle, (muscleVolumes.get(muscle) ?? 0) + vol);
    }
  }

  let totalMuscleVolume = 0;
  for (const v of muscleVolumes.values()) {
    totalMuscleVolume += v;
  }
  const avgVolume = muscleVolumes.size > 0 ? totalMuscleVolume / muscleVolumes.size : 0;
  const weakThreshold = avgVolume * WEAK_MUSCLE_THRESHOLD;
  const muscleCoverage: string[] = [];
  const weakMuscles: string[] = [];
  for (const [muscle, vol] of muscleVolumes.entries()) {
    muscleCoverage.push(muscle);
    if (vol < weakThreshold) weakMuscles.push(muscle);
  }

  // Profile (age/weight/experience/goal/equipment) — feeds personalization and
  // the goal-aware nutrition signal. Read from settings/onboarding stores.
  const profile = readAthleteProfile();

  // Goal-aware, protein-inclusive nutrition adherence (replaces calories-only %).
  const nutrition = nutritionData
    ? computeNutritionAdherence(
        nutritionData.dailyAverage,
        nutritionData.goal,
        profile.weightDirection
      )
    : null;

  const muscleRecovery: MuscleRecoveryState[] = [];
  const neglectedMuscles: string[] = [];
  for (const m of trainingLoad.muscles) {
    if (isCardioMuscle(m.muscle)) continue;
    muscleRecovery.push(m);
    if (m.status === 'neglected') neglectedMuscles.push(m.muscle);
  }

  const completedSessions = sortedNewest.filter((s) => s.status === 'completed');

  // Streak — use COMPLETED sessions so the AI's streak matches the dashboard's
  // (which counts completed-only), instead of counting in-progress sessions (SM-4).
  const streakDays = calculateStreak(completedSessions).currentStreak;

  // Top exercises enrichment (sorted newest-first, latest vs earliest progress)
  const topExercises = computeTopExercises(recentSessions);

  // Enriched athlete signals
  const recentPRs = extractRecentPRs(completedSessions, extras?.personalRecords, now);
  const latestRecovery = resolveLatestRecoveryBreakdown(recoveryLogs, trainingLoad.hasRecoveryData);
  const painAndNoteSignals = extractPainAndNoteSignals(completedSessions);
  const plateauAnalysis = detectPlateausAndDeload(completedSessions, trainingLoad, { now });
  const bodyWeights = extras?.bodyWeights;
  const weightTrend =
    bodyWeights && bodyWeights.length > 0
      ? computeWeightRateOfChange(
          bodyWeights,
          profile.weightDirection ? { weightGoal: profile.weightDirection } : {}
        )
      : null;
  const activeSchedule = readActiveScheduleContext(profile);

  return {
    recentWorkouts: recentSessions,
    volumeTrend,
    weeklyVolume: trainingLoad.weeklyVolume,
    previousWeeklyVolume: trainingLoad.previousWeeklyVolume,
    volumeChangePercent: trainingLoad.volumeChangePercent,
    acuteChronicRatio: trainingLoad.acuteChronicRatio,
    fatigueScore: trainingLoad.fatigueScore,
    muscleCoverage,
    muscleRecovery,
    weakMuscles,
    neglectedMuscles,
    recoveryScore: trainingLoad.recoveryScore,
    latestRecovery,
    nutrition,
    profile,
    dataSufficiency: {
      hasRpe: trainingLoad.hasRpeData,
      hasRecovery: trainingLoad.hasRecoveryData,
      hasChronicBaseline: trainingLoad.hasChronicBaseline,
      profileCompleteness: profile.completeness,
      sessionCount: completedSessions.length,
    },
    primaryConstraint: trainingLoad.primaryConstraint,
    readinessLabel: trainingLoad.readinessLabel,
    readinessScore: trainingLoad.readinessScore,
    trainingLoadRecommendation: trainingLoad.recommendation,
    streakDays,
    topExercises,
    // Same 28-day reach as the training-load baseline, over every session given.
    cardio: buildCardioSummary(sessions, now),
    recentPRs,
    painAndNoteSignals,
    formChecks: formCheckContextLines(now),
    plateauAnalysis,
    weightTrend,
    activeSchedule,
  };
}
