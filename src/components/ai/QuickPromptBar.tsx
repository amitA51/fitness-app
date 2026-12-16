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
import type { AIContext } from '../../services/ai/contextBuilder';
import type { FormCheckEntry } from '../../services/formCheck/history';
import { type QuickPromptIcon, buildQuickPrompts } from './quickPrompts';
import './ai-components.css';

export type { QuickPromptIcon, QuickPromptItem } from './quickPrompts';

export interface QuickPromptBarProps {
  /** Live strength & readiness context computed by contextBuilder. */
  context: AIContext | null;
  /** Optional stalled lift name (e.g. from progressAnswer / plateauDetector). */
  stalledExercise?: string | null;
  /** Optional recent camera form checks (defaults to localStorage history). */
  recentFormChecks?: readonly FormCheckEntry[] | null;
  /** Invoked when a chip is tapped. */
  onSelect: (prompt: string) => void;
  /** Disables interaction while a reply is streaming. */
  disabled?: boolean;
  /** Wrapping rows (default) or single horizontal scroll strip. */
  layout?: 'wrap' | 'scroll';
  /** Accessible group label (Hebrew). */
  ariaLabel?: string;
}

function PromptChipIcon({ icon, priority }: { icon?: QuickPromptIcon; priority?: boolean }) {
  const color = priority ? 'var(--fs-accent-text)' : 'var(--fs-muted)';
  const props = {
    size: 14,
    strokeWidth: priority ? 2.2 : 2,
    'aria-hidden': true as const,
    style: { color, flexShrink: 0 },
  };
  if (icon === 'signal' || (priority && !icon)) return <Sparkles {...props} />;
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

export const QuickPromptBar = memo(function QuickPromptBar({
  context,
  stalledExercise,
  recentFormChecks,
  onSelect,
  disabled = false,
  layout = 'wrap',
  ariaLabel = 'שאלות מהירות למאמן',
}: QuickPromptBarProps) {
  const prompts = useMemo(
    () => buildQuickPrompts(context, stalledExercise, recentFormChecks),
    [context, stalledExercise, recentFormChecks]
  );

  const isScroll = layout === 'scroll';

  return (
    <fieldset
      aria-label={ariaLabel}
      className={
        isScroll
          ? 'ai-fieldset ai-prompt-group ai-prompt-group--scroll scroll-snap'
          : 'ai-fieldset ai-prompt-group'
      }
    >
      {prompts.map((item) => {
        const chipClasses = [
          'ai-prompt-chip focus-ring',
          item.priority ? 'ai-prompt-chip--priority' : '',
          isScroll ? 'ai-prompt-chip--scroll' : '',
        ]
          .filter(Boolean)
          .join(' ');
        return (
          <button
            key={item.id}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(item.prompt)}
            className={chipClasses}
          >
            <PromptChipIcon icon={item.icon} priority={item.priority} />
            <span>{item.label}</span>
          </button>
        );
      })}
    </fieldset>
  );
});

export default QuickPromptBar;
