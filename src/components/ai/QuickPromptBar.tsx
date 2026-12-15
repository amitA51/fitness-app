// ============================================================================
// QuickPromptBar — context-aware Hebrew prompt chips for the AI Coach hub.
// ============================================================================
// Computes smart 1-tap coaching questions from the live AIContext (training
// load recommendation, stalled lifts, neglected muscles, recovery & cardio)
// so athletes never stare at a blank prompt box.

import {
  BarChart3,
  Camera,
  Dumbbell,
  HeartPulse,
  Repeat,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { memo, useMemo } from 'react';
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

const MAX_PROMPTS = 6;

/** Strip the bilingual "Hebrew | English" catalog suffix to show clean Hebrew copy. */
function cleanExerciseLabel(raw: string): string {
  const trimmed = raw.trim();
  const pipeIdx = trimmed.lastIndexOf('|');
  const head = pipeIdx >= 0 ? trimmed.slice(0, pipeIdx).trim() : trimmed;
  return (head || trimmed).slice(0, 36);
}

function PromptChipIcon({ icon, priority }: { icon?: QuickPromptIcon; priority?: boolean }) {
  const color = priority ? 'var(--fs-accent-text)' : 'var(--fs-muted)';
  const props = {
    size: 14,
    strokeWidth: priority ? 2.2 : 2,
    'aria-hidden': true as const,
    style: { color, flexShrink: 0 },
  };
  if (priority || icon === 'signal') return <Sparkles {...props} />;
  switch (icon) {
    case 'form-check':
      return <Camera {...props} />;
    case 'overload':
      return <TrendingUp {...props} />;
    case 'recovery':
      return <HeartPulse {...props} />;
    case 'swap':
      return <Repeat {...props} />;
    case 'summary':
      return <BarChart3 {...props} />;
    default:
      return <Dumbbell {...props} />;
  }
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

  for (const candidate of candidates) {
    if (items.length >= MAX_PROMPTS) break;
    if (!items.some((existing) => existing.id === candidate.id)) {
      items.push(candidate);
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
          className="focus-ring [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--fs-surface-2)] active:scale-[0.97] motion-reduce:active:scale-100 transition-[background-color,border-color,transform] duration-150"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            minHeight: 44,
            padding: '8px 14px',
            borderRadius: 'var(--radius-full)',
            background: item.priority
              ? 'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface))'
              : 'var(--fs-surface)',
            border: item.priority
              ? '1px solid color-mix(in srgb, var(--fs-accent) 44%, var(--color-border))'
              : '1px solid var(--color-border-strong)',
            color: 'var(--fs-ink)',
            fontFamily: 'var(--font-body)',
            fontSize: 13.5,
            fontWeight: 600,
            lineHeight: 1.3,
            textAlign: 'start',
            whiteSpace: isScroll ? 'nowrap' : 'normal',
            flexShrink: isScroll ? 0 : undefined,
            cursor: disabled ? 'not-allowed' : 'pointer',
            opacity: disabled ? 0.55 : 1,
            touchAction: 'manipulation',
          }}
        >
          <PromptChipIcon icon={item.icon} priority={item.priority} />
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  );
});

export default QuickPromptBar;
