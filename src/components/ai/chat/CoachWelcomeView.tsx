// ============================================================================
// CoachWelcomeView — Empty-chat hero, 2x2 starter cards & contextual prompts
// ============================================================================

import { ChevronLeft, Sparkles } from 'lucide-react';
import { memo } from 'react';
import type { AIContext } from '../../../services/ai/contextBuilder';
import { QuickPromptBar } from '../QuickPromptBar';
import { WELCOME_STARTERS } from './coachHelpers';

interface CoachWelcomeViewProps {
  aiContext: AIContext;
  stalledExercise: string | null;
  disabled: boolean;
  onPickPrompt: (prompt: string) => void;
}

export const CoachWelcomeView = memo(function CoachWelcomeView({
  aiContext,
  stalledExercise,
  disabled,
  onPickPrompt,
}: CoachWelcomeViewProps) {
  return (
    <div className="grid gap-[18px] py-1.5">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="size-11 rounded-2xl flex items-center justify-center shrink-0"
          style={{
            background: 'var(--fs-panel)',
            color: 'var(--fs-accent)',
            border: '1px solid var(--color-border)',
          }}
        >
          <Sparkles size={20} />
        </span>
        <div className="grid gap-1 min-w-0">
          <h2 className="ai-heading-lg">על מה נעבוד היום?</h2>
          <p className="ai-body-muted" style={{ fontSize: 14 }}>
            המאמן מכיר את האימונים, העומס, ההתאוששות ובדיקות הטכניקה מהמצלמה. בחרו נושא להתחלה או
            שאלו בחופשיות.
          </p>
        </div>
      </div>

      {/* 2x2 athletic starter prompt cards */}
      <fieldset
        aria-label="נושאי פתיחה למאמן"
        className="ai-fieldset grid grid-cols-1 sm:grid-cols-2 gap-3"
      >
        {WELCOME_STARTERS.map(({ id, title, subtitle, prompt, icon: Icon, atmo }) => (
          <button
            key={id}
            type="button"
            data-atmo={atmo}
            disabled={disabled}
            onClick={() => onPickPrompt(prompt)}
            className="ai-coach-starter-card focus-ring"
          >
            <span
              aria-hidden="true"
              className="ai-coach-starter-icon size-10 rounded-xl flex items-center justify-center shrink-0"
            >
              <Icon size={18} />
            </span>
            <span className="min-w-0 flex-1 flex flex-col gap-0.5">
              <span
                className="text-[14.5px] font-bold leading-[1.35]"
                style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-ink)' }}
              >
                {title}
              </span>
              <span
                className="text-[12.5px] leading-[1.4]"
                style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
              >
                {subtitle}
              </span>
            </span>
            <ChevronLeft
              size={16}
              aria-hidden="true"
              style={{ color: 'var(--fs-muted)', flexShrink: 0 }}
            />
          </button>
        ))}
      </fieldset>

      <div className="space-y-2">
        <span className="ai-caption block font-semibold" style={{ fontSize: 12.5 }}>
          שאלות מהירות לפי הנתונים שלכם
        </span>
        <QuickPromptBar
          context={aiContext}
          stalledExercise={stalledExercise}
          onSelect={onPickPrompt}
          disabled={disabled}
          layout="wrap"
        />
      </div>
    </div>
  );
});
