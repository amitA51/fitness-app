// ============================================================================
// BuilderFooter — Sticky action footer for SmartWorkoutBuilderSheet
// ============================================================================

import { BookmarkPlus, Loader2, Play, Sparkles, Square, Zap } from 'lucide-react';
import { memo } from 'react';
import type { GeneratedWorkoutPlan } from '../../../services/ai/workoutBuilder';

interface BuilderFooterProps {
  plan: GeneratedWorkoutPlan | null;
  saving: boolean;
  generating: boolean;
  hydrating: boolean;
  canUseOnlineAi: boolean;
  consented: boolean;
  consentDescId: string;
  hasTargetMuscles: boolean;
  onSave: (startImmediately: boolean) => void;
  onStopGeneration: () => void;
  onGenerateAi: () => void;
  onGenerateOffline: () => void;
}

export const BuilderFooter = memo(function BuilderFooter({
  plan,
  saving,
  generating,
  hydrating,
  canUseOnlineAi,
  consented,
  consentDescId,
  hasTargetMuscles,
  onSave,
  onStopGeneration,
  onGenerateAi,
  onGenerateOffline,
}: BuilderFooterProps) {
  if (plan) {
    const emptyPlan = plan.exercises.length === 0;
    return (
      <div className="flex flex-col gap-2" dir="rtl">
        <button
          type="button"
          disabled={saving || emptyPlan}
          onClick={() => onSave(true)}
          className="ai-btn-primary ai-btn-primary--lg w-full focus-ring"
        >
          {saving ? (
            <Loader2
              size={17}
              className="animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          ) : (
            <Play size={16} aria-hidden="true" />
          )}
          שמירה והתחלת אימון
        </button>

        <button
          type="button"
          disabled={saving || emptyPlan}
          onClick={() => onSave(false)}
          className="ai-btn-outline w-full focus-ring"
        >
          <BookmarkPlus size={16} aria-hidden="true" />
          שמירה כתבנית בלבד
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2" dir="rtl">
      {generating ? (
        <button
          type="button"
          onClick={onStopGeneration}
          className="ai-btn-stop ai-btn-stop--lg w-full focus-ring"
        >
          <Square size={15} aria-hidden="true" />
          עצירה
        </button>
      ) : canUseOnlineAi ? (
        <>
          <button
            type="button"
            disabled={hydrating || !hasTargetMuscles}
            aria-describedby={consented ? undefined : consentDescId}
            onClick={onGenerateAi}
            className="ai-btn-primary ai-btn-primary--lg w-full focus-ring"
          >
            <Sparkles size={17} aria-hidden="true" />
            {consented ? 'בניית אימון עם AI' : 'אישור ובניית אימון עם AI'}
          </button>

          <button
            type="button"
            disabled={hydrating || !hasTargetMuscles}
            onClick={onGenerateOffline}
            className="ai-btn-outline w-full focus-ring"
          >
            <Zap size={16} aria-hidden="true" />
            בנייה מהירה ללא חיבור
          </button>
        </>
      ) : (
        <button
          type="button"
          disabled={hydrating || !hasTargetMuscles}
          onClick={onGenerateOffline}
          className="ai-btn-primary ai-btn-primary--lg w-full focus-ring"
        >
          <Zap size={17} aria-hidden="true" />
          בנייה מהירה ללא חיבור
        </button>
      )}
    </div>
  );
});
