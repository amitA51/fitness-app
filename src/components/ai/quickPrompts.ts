// ============================================================================
// quickPrompts — Pure context-aware Hebrew prompt builder for QuickPromptBar
// ============================================================================

import { translateMuscle } from '../../constants/muscleNames';
import type { AIContext } from '../../services/ai/contextBuilder';
import { type FormCheckEntry, readFormCheckHistory } from '../../services/formCheck/history';
import { RULE, type RuleId } from '../../services/formCheck/rules';

export type QuickPromptIcon =
  | 'workout'
  | 'form-check'
  | 'overload'
  | 'recovery'
  | 'swap'
  | 'summary'
  | 'signal';

export interface QuickPromptItem {
  readonly id: string;
  readonly label: string;
  readonly prompt: string;
  /** Semantic category icon rendered alongside the chip label. */
  readonly icon?: QuickPromptIcon;
  /** True when derived from an active coaching signal (deload / plateau / neglected muscle / form fault). */
  readonly priority?: boolean;
}

const MAX_PROMPTS = 6;
const RECENT_FORM_CHECK_WINDOW_DAYS = 14;
const CLEAN_FORM_SCORE_THRESHOLD = 85;
const PENALTY_RANK_1 = 60;
const PENALTY_RANK_2 = 38;
const PENALTY_RANK_OTHER = 20;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

const isKnownRuleId = (id: unknown): id is RuleId => typeof id === 'string' && id in RULE;

function faultPenalty(id: RuleId): number {
  const rank = RULE[id].rank;
  if (rank <= 1) return PENALTY_RANK_1;
  if (rank === 2) return PENALTY_RANK_2;
  return PENALTY_RANK_OTHER;
}

/**
 * Lightweight pure score helper matching `latestFormCheck.ts` / `computeSetFormScore`
 * without pulling `report.ts` into the AI Coach bundle.
 */
function scoreFormCheckEntry(entry: FormCheckEntry): number | null {
  if (entry.warmup || entry.judged === false) return null;

  const isHold = !entry.reps && (entry.seconds ?? 0) > 0;
  if (isHold) {
    const unique = new Set<RuleId>(entry.faults.filter(isKnownRuleId));
    let deduction = 0;
    for (const id of unique) deduction += faultPenalty(id) * 0.6;
    return Math.round(clamp(100 - deduction, 0, 100));
  }

  if (entry.reps <= 0) return null;

  if (entry.repFaults && entry.repFaults.length > 0) {
    let remainingUnclear = Math.max(0, entry.unclear ?? 0);
    const unclearFlags = new Array<boolean>(entry.repFaults.length).fill(false);
    for (let i = entry.repFaults.length - 1; i >= 0 && remainingUnclear > 0; i--) {
      if ((entry.repFaults[i]?.length ?? 0) === 0) {
        unclearFlags[i] = true;
        remainingUnclear -= 1;
      }
    }

    const judgedScores: number[] = [];
    for (let i = 0; i < entry.repFaults.length; i++) {
      if (unclearFlags[i]) continue;
      const faults = (entry.repFaults[i] ?? []).filter(isKnownRuleId);
      if (faults.length === 0) {
        judgedScores.push(100);
        continue;
      }
      const unique = new Set<RuleId>(faults);
      let deduction = 0;
      for (const id of unique) deduction += faultPenalty(id);
      judgedScores.push(clamp(100 - deduction, 0, 100));
    }

    if (judgedScores.length === 0) return null;
    const techAvg = judgedScores.reduce((sum, s) => sum + s, 0) / judgedScores.length;

    const durations = (entry.repS ?? []).filter((d) => Number.isFinite(d) && d > 0);
    if (durations.length >= 2) {
      const mean = durations.reduce((a, b) => a + b, 0) / durations.length;
      const variance = durations.reduce((sum, d) => sum + (d - mean) ** 2, 0) / durations.length;
      const cv = mean > 0 ? Math.sqrt(variance) / mean : 0;
      const consistencyScore = Math.round(clamp(100 - Math.max(0, cv - 0.05) * 140, 0, 100));
      return Math.round(clamp(techAvg * 0.9 + consistencyScore * 0.1, 0, 100));
    }

    return Math.round(clamp(techAvg, 0, 100));
  }

  const validFaults = entry.faults.filter(isKnownRuleId);
  if (validFaults.length === 0) return 100;
  const unique = new Set<RuleId>(validFaults);
  let deduction = 0;
  for (const id of unique) deduction += faultPenalty(id) * 0.55;
  return Math.round(clamp(100 - deduction, 0, 100));
}

function pickTopFaultId(entry: FormCheckEntry): RuleId | null {
  const seen = new Set<RuleId>();
  for (const id of entry.faults) {
    if (isKnownRuleId(id)) seen.add(id);
  }
  if (seen.size === 0 && entry.repFaults) {
    for (const rep of entry.repFaults) {
      for (const id of rep) {
        if (isKnownRuleId(id)) seen.add(id);
      }
    }
  }
  if (seen.size === 0) return null;
  const sorted = [...seen].sort((a, b) => RULE[a].rank - RULE[b].rank);
  return sorted[0] ?? null;
}

function safeReadFormCheckHistory(): FormCheckEntry[] {
  try {
    return readFormCheckHistory();
  } catch {
    return [];
  }
}

/** Strip the bilingual "Hebrew | English" catalog suffix to show clean Hebrew copy. */
function cleanExerciseLabel(raw: string): string {
  const trimmed = raw.trim();
  const pipeIdx = trimmed.lastIndexOf('|');
  const head = pipeIdx >= 0 ? trimmed.slice(0, pipeIdx).trim() : trimmed;
  return (head || trimmed).slice(0, 36);
}

function buildFormCheckPrompt(entries: readonly FormCheckEntry[], now: Date): QuickPromptItem {
  const cutoff = now.getTime() - RECENT_FORM_CHECK_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  let latest: {
    entry: FormCheckEntry;
    exerciseHe: string;
    score: number;
    ts: number;
  } | null = null;

  for (const entry of entries) {
    const ts = Date.parse(entry.at);
    if (!Number.isFinite(ts) || ts < cutoff) continue;
    const score = scoreFormCheckEntry(entry);
    if (score === null) continue;
    const exerciseHe = cleanExerciseLabel(entry.exercise);
    if (!exerciseHe) continue;
    if (!latest || ts > latest.ts) {
      latest = { entry, exerciseHe, score, ts };
    }
  }

  if (!latest) {
    return {
      id: 'form-check-analysis',
      label: 'ניתוח בדיקות טכניקה מהמצלמה',
      prompt: 'נתח את בדיקות הטכניקה האחרונות שלי מהמצלמה',
      icon: 'form-check',
    };
  }

  const topFaultId = pickTopFaultId(latest.entry);
  const { exerciseHe, score } = latest;

  if (topFaultId !== null || score < CLEAN_FORM_SCORE_THRESHOLD) {
    const faultName = topFaultId ? RULE[topFaultId].name : null;
    return {
      id: 'form-check-analysis',
      label: `שיפור ${exerciseHe} (${score}%)`,
      prompt: faultName
        ? `בבדיקת המצלמה האחרונה ב-${exerciseHe} (ציון ${score}%) חזרה ההערה "${faultName}". אילו תיקונים ותרגילי עזר מומלצים?`
        : `בבדיקת המצלמה האחרונה ב-${exerciseHe} (ציון ${score}%) הטכניקה לא הייתה יציבה מספיק. אילו תיקונים ותרגילי עזר מומלצים?`,
      icon: 'form-check',
      priority: true,
    };
  }

  return {
    id: 'form-check-analysis',
    label: `ניתוח ${exerciseHe} (${score}%)`,
    prompt: `בבדיקת המצלמה האחרונה ב-${exerciseHe} התקבל ציון ${score}%. איך לשמור על הטכניקה הנקייה ולהתקדם במשקל בצורה בטוחה?`,
    icon: 'form-check',
  };
}

/**
 * Pure helper computing contextual Hebrew prompts from live athlete data.
 * Always includes practical athletic coaching prompts (workout selection,
 * camera form check analysis, progressive overload, fatigue/recovery, and
 * exercise swap), plus priority prompts when deload/rest, a stalled lift,
 * a neglected muscle, or a recent camera technique fault is detected.
 */
export function buildQuickPrompts(
  context: AIContext | null,
  stalledExercise?: string | null,
  recentFormChecks?: readonly FormCheckEntry[] | null,
  now: Date = new Date()
): QuickPromptItem[] {
  const formChecks =
    recentFormChecks === undefined ? safeReadFormCheckHistory() : (recentFormChecks ?? []);
  const items: QuickPromptItem[] = [
    {
      id: 'today-workout',
      label: 'מה האימון הכי מתאים לי היום?',
      prompt: 'מה האימון הכי מתאים לי היום?',
      icon: 'workout',
    },
  ];

  // 1. Fatigue / deload / rest trigger
  const needsDeloadOrRest = Boolean(
    context &&
      (context.plateauAnalysis?.needsDeload ||
        context.trainingLoadRecommendation === 'deload' ||
        context.trainingLoadRecommendation === 'rest' ||
        context.fatigueScore >= 70)
  );
  if (needsDeloadOrRest) {
    items.push({
      id: 'deload-check',
      label: 'האם לעשות דלואד השבוע?',
      prompt: 'האם לעשות דלואד השבוע?',
      icon: 'signal',
      priority: true,
    });
  }

  // 2. Plateau / stalled exercise trigger
  const stalledCandidate =
    stalledExercise?.trim() ||
    context?.plateauAnalysis?.stalledExercises?.[0]?.exerciseName ||
    context?.topExercises?.find((ex) => ex.progressPercent !== null && ex.progressPercent <= 0)
      ?.exerciseName ||
    null;

  if (stalledCandidate) {
    const exerciseLabel = cleanExerciseLabel(stalledCandidate);
    const text = `נתקעתי ב-${exerciseLabel} — מה לשנות?`;
    items.push({
      id: 'plateau-lift',
      label: text,
      prompt: text,
      icon: 'signal',
      priority: true,
    });
  }

  // 3. Neglected / under-trained muscle trigger
  const neglectedRaw = context?.neglectedMuscles[0] ?? context?.weakMuscles[0];
  if (neglectedRaw) {
    const muscleHe = translateMuscle(neglectedRaw);
    if (muscleHe && muscleHe !== 'אחר' && muscleHe !== 'קרדיו') {
      const text = `איך לשלב ${muscleHe} השבוע?`;
      items.push({
        id: 'neglected-muscle',
        label: text,
        prompt: text,
        icon: 'signal',
        priority: true,
      });
    }
  }

  // 4. Camera form-check analysis — surfaces recent camera checks in AI context
  items.push(buildFormCheckPrompt(formChecks, now));

  // 5. Weekly review
  items.push({
    id: 'weekly-summary',
    label: 'סכמו לי את השבוע',
    prompt: 'סכמו לי את השבוע',
    icon: 'summary',
  });

  // 6. Contextual athletic prompts filling remaining slots up to MAX_PROMPTS
  const candidates: QuickPromptItem[] = [];
  if (context?.recoveryScore != null && context.recoveryScore < 55) {
    candidates.push({
      id: 'recovery-boost',
      label: 'איך לשפר התאוששות השבוע?',
      prompt: 'איך לשפר התאוששות השבוע?',
      icon: 'recovery',
    });
  } else if ((context?.cardio?.disciplines?.length ?? 0) > 0) {
    candidates.push({
      id: 'hybrid-balance',
      label: 'איך לאזן בין כוח לקרדיו השבוע?',
      prompt: 'איך לאזן בין כוח לקרדיו השבוע?',
      icon: 'recovery',
    });
  } else if (!needsDeloadOrRest) {
    candidates.push({
      id: 'weekly-fatigue-recovery',
      label: 'עייפות והתאוששות שבועית',
      prompt: 'איך מצב העייפות וההתאוששות שלי השבוע, והאם כדאי להתאים את העומס?',
      icon: 'recovery',
    });
  }

  candidates.push(
    {
      id: 'progressive-overload',
      label: 'סקירת עומס מתקדם ומשקלים',
      prompt: 'סקור את ההתקדמות שלי במשקלים והצע איך להעלות עומס בצורה חכמה',
      icon: 'overload',
    },
    {
      id: 'exercise-swap',
      label: 'החלפת תרגיל לפי כאב או ציוד',
      prompt: 'אפשר להציע חלופות לתרגיל בגלל כאב, אי־נוחות או חוסר ציוד?',
      icon: 'swap',
    }
  );

  const seenIds = new Set(items.map((existing) => existing.id));
  for (const candidate of candidates) {
    if (items.length >= MAX_PROMPTS) break;
    if (!seenIds.has(candidate.id)) {
      seenIds.add(candidate.id);
      items.push(candidate);
    }
  }

  return items.slice(0, MAX_PROMPTS);
}
