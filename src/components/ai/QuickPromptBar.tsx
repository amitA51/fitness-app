// ============================================================================
// QuickPromptBar — context-aware Hebrew prompt chips for the AI Coach hub.
// ============================================================================
// Computes smart 1-tap coaching questions from the live AIContext (training
// load recommendation, stalled lifts, neglected muscles, recovery & cardio)
// so athletes never stare at a blank prompt box.

import { Sparkles } from 'lucide-react';
import { memo, useMemo } from 'react';
import { translateMuscle } from '../../constants/muscleNames';
import type { AIContext } from '../../services/ai/contextBuilder';

export interface QuickPromptItem {
  readonly id: string;
  readonly label: string;
  readonly prompt: string;
  /** True when derived from an active coaching signal (deload / plateau / neglected muscle). */
  readonly priority?: boolean;
}

export interface QuickPromptBarProps {
  /** Live strength & readiness context computed by contextBuilder. */
  context: AIContext | null;
  /** Optional stalled lift name (e.g. from progressAnswer / plateauDetector). */
  stalledExercise?: string | null;
  /** Invoked when a chip is tapped. */
  onSelect: (prompt: string) => void;
  /** Disables interaction while a reply is streaming. */
  disabled?: boolean;
  /** Wrapping rows (default) or single horizontal scroll strip. */
  layout?: 'wrap' | 'scroll';
  /** Accessible group label (Hebrew). */
  ariaLabel?: string;
}

const MAX_PROMPTS = 5;

/** Strip the bilingual "Hebrew | English" catalog suffix to show clean Hebrew copy. */
function cleanExerciseLabel(raw: string): string {
  const trimmed = raw.trim();
  const pipeIdx = trimmed.lastIndexOf('|');
  const head = pipeIdx >= 0 ? trimmed.slice(0, pipeIdx).trim() : trimmed;
  return (head || trimmed).slice(0, 36);
}

/**
 * Pure helper computing contextual Hebrew prompts from live athlete data.
 * Always includes core daily/weekly prompts, plus conditional prompts when
 * deload/rest, a stalled lift, or a neglected muscle is detected.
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
    },
  ];

  // 1. Fatigue / deload / rest trigger
  if (
    context &&
    (context.plateauAnalysis?.needsDeload ||
      context.trainingLoadRecommendation === 'deload' ||
      context.trainingLoadRecommendation === 'rest' ||
      context.fatigueScore >= 70)
  ) {
    items.push({
      id: 'deload-check',
      label: 'האם לעשות דלואד השבוע?',
      prompt: 'האם לעשות דלואד השבוע?',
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
        priority: true,
      });
    }
  }

  // 4. Always-on weekly review
  items.push({
    id: 'weekly-summary',
    label: 'סכמו לי את השבוע',
    prompt: 'סכמו לי את השבוע',
  });

  // 5. Fill remaining slot with one secondary relevant prompt when sparse
  if (items.length < 4) {
    if (context?.recoveryScore != null && context.recoveryScore < 55) {
      items.push({
        id: 'recovery-boost',
        label: 'איך לשפר התאוששות השבוע?',
        prompt: 'איך לשפר התאוששות השבוע?',
      });
    } else if ((context?.cardio?.disciplines?.length ?? 0) > 0) {
      items.push({
        id: 'hybrid-balance',
        label: 'איך לאזן בין כוח לקרדיו השבוע?',
        prompt: 'איך לאזן בין כוח לקרדיו השבוע?',
      });
    } else {
      items.push({
        id: 'progressive-overload',
        label: 'איך להעלות משקלים בצורה חכמה?',
        prompt: 'איך להעלות משקלים בצורה חכמה?',
      });
    }
  }

  return items.slice(0, MAX_PROMPTS);
}

export const QuickPromptBar = memo(function QuickPromptBar({
  context,
  stalledExercise,
  onSelect,
  disabled = false,
  layout = 'wrap',
  ariaLabel = 'שאלות מהירות למאמן',
}: QuickPromptBarProps) {
  const prompts = useMemo(
    () => buildQuickPrompts(context, stalledExercise),
    [context, stalledExercise]
  );

  const isScroll = layout === 'scroll';

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={isScroll ? 'scroll-snap' : undefined}
      style={{
        display: 'flex',
        flexWrap: isScroll ? 'nowrap' : 'wrap',
        overflowX: isScroll ? 'auto' : undefined,
        gap: 8,
        paddingBlock: isScroll ? 2 : 0,
      }}
    >
      {prompts.map((item) => (
        <button
          key={item.id}
          type="button"
          disabled={disabled}
          onClick={() => onSelect(item.prompt)}
          className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            minHeight: 44,
            padding: '8px 14px',
            borderRadius: 'var(--radius-full)',
            background: item.priority
              ? 'color-mix(in srgb, var(--fs-accent) 10%, var(--fs-surface))'
              : 'var(--fs-surface)',
            border: item.priority
              ? '1px solid var(--fs-edge)'
              : '1px solid color-mix(in srgb, var(--fs-edge) 28%, transparent)',
            color: 'var(--fs-ink)',
            fontFamily: 'var(--font-body)',
            fontSize: 14,
            fontWeight: 600,
            lineHeight: 1.3,
            textAlign: 'start',
            whiteSpace: isScroll ? 'nowrap' : 'normal',
            flexShrink: isScroll ? 0 : undefined,
            cursor: disabled ? 'not-allowed' : 'pointer',
            opacity: disabled ? 0.55 : 1,
            touchAction: 'manipulation',
            transition: 'background var(--duration-fast), transform var(--duration-fast)',
          }}
        >
          {item.priority && (
            <Sparkles
              size={14}
              strokeWidth={2.2}
              aria-hidden="true"
              style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
            />
          )}
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  );
});

export default QuickPromptBar;
