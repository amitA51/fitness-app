// Grounded smart-swap suggestions list for AlternativesSheet.

import { AlertTriangle, ArrowLeft, Sparkles, Zap } from 'lucide-react';
import type React from 'react';
import { memo } from 'react';
import { translateEquipment } from '../../../../constants/equipmentNames';
import { translateMuscle } from '../../../../constants/muscleNames';
import type { SmartSwapResult, SwapReason } from '../../../../services/ai/exerciseSwapper';
import type { PersonalExercise } from '../../../../types';
import { AiAnswerFooter } from '../../../ai/AiAnswerFooter';
import { splitExerciseName } from '../../core/exerciseDisplayName';

const safetyBannerStyle: React.CSSProperties = {
  padding: '10px 12px',
  borderRadius: 'var(--radius-md)',
  background: 'var(--color-warning-muted)',
  border: '1px solid color-mix(in srgb, var(--fs-warn) 46%, var(--color-border))',
  color: 'var(--fs-ink)',
  fontFamily: 'var(--font-body)',
  fontSize: 12.5,
  lineHeight: 1.45,
};

const suggestionCardStyle: React.CSSProperties = {
  borderRadius: 'var(--radius-md)',
  background: 'var(--fs-surface)',
  border: '1px solid var(--color-border)',
};

const loadHintStyle: React.CSSProperties = {
  padding: '2px 8px',
  borderRadius: 'var(--radius-full)',
  background: 'color-mix(in srgb, var(--fs-accent) 12%, var(--fs-surface-2))',
  color: 'var(--fs-accent-text)',
  fontFamily: 'var(--font-body)',
  fontSize: 12,
  fontWeight: 700,
};

export interface SmartSwapSuggestionsProps {
  swapResult: SmartSwapResult;
  selectedReason: SwapReason | null;
  exerciseName: string;
  isRTL: boolean;
  onPickExercise: (exercise: PersonalExercise) => void;
}

export const SmartSwapSuggestions = memo<SmartSwapSuggestionsProps>(
  ({ swapResult, selectedReason, exerciseName, isRTL, onPickExercise }) => (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span
          className="inline-flex items-center gap-1 text-xs font-bold"
          style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-accent-text)' }}
        >
          {swapResult.source === 'ai' ? (
            <Sparkles size={12} aria-hidden="true" />
          ) : (
            <Zap size={12} aria-hidden="true" />
          )}
          {swapResult.source === 'ai' ? 'המלצות חכמות מהספרייה' : 'התאמות מהירות מהספרייה'}
        </span>
      </div>

      {swapResult.safetyNotice && selectedReason !== 'joint_pain' && (
        <aside className="flex items-start gap-2 text-start" style={safetyBannerStyle}>
          <AlertTriangle
            size={15}
            aria-hidden="true"
            className="shrink-0 mt-0.5"
            style={{ color: 'var(--fs-warn)' }}
          />
          <span>{swapResult.safetyNotice}</span>
        </aside>
      )}

      {swapResult.suggestions.length === 0 ? (
        <p
          className="m-0 text-start text-sm"
          style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
        >
          לא נמצאו חלופות ישירות בספרייה. אפשר לבחור תרגיל מהספרייה למטה.
        </p>
      ) : (
        <div className="space-y-2">
          {swapResult.suggestions.map((suggestion) => {
            const ex = suggestion.exercise;
            const { primary, secondary } = splitExerciseName(ex.name);
            const equipHe = translateEquipment(ex.equipment);
            const muscleHe = translateMuscle(ex.muscleGroup || ex.targetMuscle);

            return (
              <button
                key={ex.id}
                type="button"
                onClick={() => onPickExercise(ex)}
                className="w-full min-h-[44px] flex items-center gap-3 px-3.5 py-3 text-start cursor-pointer focus-ring transition-ui group hover:bg-[var(--fs-plate)] hover:border-[var(--fs-edge)]"
                style={suggestionCardStyle}
              >
                <div className="flex-1 min-w-0 space-y-1">
                  <div
                    className="text-sm font-bold leading-snug"
                    style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-ink)' }}
                  >
                    <bdi>{primary}</bdi>
                    {secondary && (
                      <span
                        dir="ltr"
                        className="block text-xs font-medium mt-0.5"
                        style={{ color: 'var(--fs-muted)' }}
                      >
                        {secondary}
                      </span>
                    )}
                  </div>
                  <div
                    className="flex flex-wrap items-center gap-1.5 text-xs"
                    style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
                  >
                    <span>{muscleHe}</span>
                    {equipHe && <span>· {equipHe}</span>}
                  </div>
                  <p
                    className="m-0 text-xs leading-snug"
                    style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
                  >
                    {suggestion.rationale}
                  </p>
                  {suggestion.loadHint && (
                    <span className="inline-block" style={loadHintStyle}>
                      {suggestion.loadHint}
                    </span>
                  )}
                </div>
                <ArrowLeft
                  size={16}
                  aria-hidden="true"
                  className="text-[var(--fs-muted)] group-hover:text-[var(--fs-accent-text)] transition-colors shrink-0"
                  style={{ transform: isRTL ? undefined : 'rotate(180deg)' }}
                />
              </button>
            );
          })}
        </div>
      )}

      {swapResult.source === 'ai' && swapResult.rawAnswer && (
        <AiAnswerFooter
          key={swapResult.rawAnswer}
          surface="exercise_swap"
          subject={exerciseName}
          question={swapResult.promptSummary ?? exerciseName}
          answer={swapResult.rawAnswer}
        />
      )}
    </div>
  )
);
SmartSwapSuggestions.displayName = 'SmartSwapSuggestions';
