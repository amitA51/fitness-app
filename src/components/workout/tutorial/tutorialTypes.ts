// Shared types, curated step data, and pure helpers for ExerciseTutorial.

import type React from 'react';
import { splitExerciseName } from '../core/exerciseDisplayName';
import { splitInstructionSteps } from '../instructionSteps';

export interface ExerciseTutorialProps {
  isOpen: boolean;
  exerciseName: string;
  customNotes?: string;
  /** Primary muscle (English catalog key or Hebrew) — drives the muscle map. */
  primaryMuscle?: string;
  /** Secondary muscles for the muscle map. */
  secondaryMuscles?: string[];
  /** Equipment catalog key (e.g. "barbell") — shown as a Hebrew badge. */
  equipment?: string;
  /** Movement pattern — `compound` / `isolation`. Shown beside the equipment. */
  mechanic?: string;
  /** Resistance direction — `push` / `pull` / `static`. */
  force?: string;
  /** Required skill — `beginner` / `intermediate` / `expert`. */
  level?: string;
  /** The exercise's own execution cue — segmented into ordered steps. */
  instructions?: string;
  /** Current set's personal note. */
  note?: string;
  /** Persist the set note. Omitted when note editing isn't available. */
  onSaveNote?: (note: string) => void;
  onClose: () => void;
}

export type TabId = 'guide' | 'ask' | 'note';

export interface TutorialStep {
  title: string;
  description: string;
  tip?: string;
}

export interface TutorialTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

export const QUICK_NOTES: readonly string[] = [
  'כאב קל',
  'הרגשה מצוינת',
  'משקל קל מדי',
  'משקל כבד מדי',
  'טכניקה לקויה',
  'שליטה מלאה',
];

export const QUICK_EXERCISE_QUESTIONS: readonly string[] = [
  'איך לשפר טכניקה?',
  'איזה משקל בסט הבא?',
  'מרגישים עומס במפרק — מה לתקן?',
];

export const MAX_TUTORIAL_TURNS = 12;

export const DEFAULT_TUTORIAL_STEPS: readonly TutorialStep[] = [
  { title: 'תחילת תנועה', description: 'התחילו את התנועה מהמצב ההתחלתי הנכון' },
  {
    title: 'טכניקה',
    description: 'בצעו את התרגיל בתנועה מבוקרת וישרה',
    tip: 'שמרו על שרירי הליבה מכווצים לאורך כל התנועה',
  },
  { title: 'סיום', description: 'סיימו את הסט בצורה בטוחה ויציבה' },
];

export const CURATED_EXERCISE_TIPS: Record<string, readonly TutorialStep[]> = {
  'Bench Press': [
    { title: 'מצב התחלתי', description: 'שכבו על הספסל כשהעיניים מתחת למוט' },
    { title: 'אחיזה', description: 'אחזו ברוחב כתפיים וחצי, פרקי ידיים ישרים' },
    { title: 'תנועה', description: 'הורידו את המוט לאמצע החזה בשליטה' },
    { title: 'לחץ', description: 'דחפו למעלה בקו ישר לכיוון הפנים' },
    {
      title: 'טיפ חשוב',
      description: 'שמרו על הגב צמוד לספסל',
      tip: 'אל תנעלו את המרפקים לחלוטין',
    },
  ],
  Squat: [
    { title: 'מצב התחלתי', description: 'עמדו ברוחב כתפיים, מוט על הגב העליון' },
    { title: 'עמדה', description: 'הברכיים בכיוון האצבעות, עקבים ברצפה' },
    { title: 'תנועה', description: 'רדו עד שהירכיים מקבילות לרצפה' },
    { title: 'טכניקה', description: 'שמרו על הגב ישר, משקל על העקבים' },
    { title: 'עלייה', description: 'דחפו דרך העקבים, אל תנעלו את הברכיים' },
  ],
  Deadlift: [
    { title: 'מצב התחלתי', description: 'עמדו קרוב למוט, רגליים ברוחב ירכיים' },
    { title: 'אחיזה', description: 'אחזו ברוחב כתפיים, שמרו על זווית ישרה בגב' },
    { title: 'תנועה', description: 'הרימו עם הרגליים, שמרו על הגב ישר' },
    { title: 'סיום', description: 'נעלו את הירכיים, כתפיים לאחור' },
    {
      title: 'טיפ',
      description: 'אל תעגלו את הגב - זו הטעות הנפוצה ביותר',
      tip: 'השתמשו בחגורת אימון למשקולות כבדות',
    },
  ],
};

export const TUTORIAL_CARD_STYLE: React.CSSProperties = {
  background: 'var(--fs-surface)',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-lg)',
  padding: 16,
};

export const TUTORIAL_ACCENT_CARD_STYLE: React.CSSProperties = {
  background: 'color-mix(in srgb, var(--fs-accent) 10%, var(--fs-surface))',
  border: '1px solid color-mix(in srgb, var(--fs-accent) 28%, transparent)',
  borderRadius: 'var(--radius-lg)',
  padding: 14,
};

export const TUTORIAL_FIELD_STYLE: React.CSSProperties = {
  width: '100%',
  padding: '11px 13px',
  background: 'var(--fs-surface)',
  border: '1px solid var(--fs-steel)',
  borderRadius: 'var(--radius-md)',
  color: 'var(--fs-ink)',
  fontFamily: 'var(--font-body)',
  fontSize: 15,
  lineHeight: 1.5,
};

export function splitTutorialNames(exerciseName: string): {
  hebrewName: string;
  englishName: string;
} {
  const parsed = splitExerciseName(exerciseName);
  const idx = exerciseName.lastIndexOf('|');
  const englishName = (idx >= 0 ? exerciseName.slice(idx + 1) : exerciseName).trim();
  return { hebrewName: parsed.primary || exerciseName, englishName };
}

export function resolveExerciseSteps(
  exerciseName: string,
  englishName: string,
  instructions?: string
): readonly TutorialStep[] {
  const curated = CURATED_EXERCISE_TIPS[englishName] ?? CURATED_EXERCISE_TIPS[exerciseName];
  if (curated) return curated;
  const segmented = splitInstructionSteps(instructions);
  if (segmented.length > 0) return segmented.map((description) => ({ title: '', description }));
  return DEFAULT_TUTORIAL_STEPS;
}

export function isAbortError(error: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) return true;
  if (error instanceof Error && error.name === 'AbortError') return true;
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'cancelled'
  ) {
    return true;
  }
  return false;
}
