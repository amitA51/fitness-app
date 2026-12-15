// ============================================================================
// quickPrompts — Pure context-aware Hebrew prompt builder for QuickPromptBar
// ============================================================================

import { translateMuscle } from '../../constants/muscleNames';
import type { AIContext } from '../../services/ai/contextBuilder';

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
  /** True when derived from an active coaching signal (deload / plateau / neglected muscle). */
  readonly priority?: boolean;
}

const MAX_PROMPTS = 6;

/** Strip the bilingual "Hebrew | English" catalog suffix to show clean Hebrew copy. */
function cleanExerciseLabel(raw: string): string {
  const trimmed = raw.trim();
  const pipeIdx = trimmed.lastIndexOf('|');
  const head = pipeIdx >= 0 ? trimmed.slice(0, pipeIdx).trim() : trimmed;
  return (head || trimmed).slice(0, 36);
}

/**
 * Pure helper computing contextual Hebrew prompts from live athlete data.
 * Always includes practical athletic coaching prompts (workout selection,
 * camera form check analysis, progressive overload, fatigue/recovery, and
 * exercise swap), plus priority prompts when deload/rest, a stalled lift,
 * or a neglected muscle is detected.
 */
export function buildQuickPrompts(
  context: AIContext | null,
  stalledExercise?: string | null
): QuickPromptItem[] {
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

  // 4. Camera form-check analysis — surfaces saved camera checks in AI context
  items.push({
    id: 'form-check-analysis',
    label: 'ניתוח בדיקות טכניקה מהמצלמה',
    prompt: 'נתח את בדיקות הטכניקה האחרונות שלי מהמצלמה',
    icon: 'form-check',
  });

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
