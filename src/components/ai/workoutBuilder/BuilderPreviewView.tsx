// ============================================================================
// BuilderPreviewView — Grounded generated workout preview with 1-tap set adjust
// ============================================================================

import { ChevronRight, Clock, Minus, Plus, Sparkles, Trash2, Zap } from 'lucide-react';
import { memo } from 'react';
import { translateEquipment } from '../../../constants/equipmentNames';
import { translateMuscle } from '../../../constants/muscleNames';
import type { GeneratedWorkoutPlan } from '../../../services/ai/workoutBuilder';
import { AiAnswerFooter } from '../AiAnswerFooter';

interface BuilderPreviewViewProps {
  plan: GeneratedWorkoutPlan;
  isRTL: boolean;
  error: string | null;
  onBackToConfig: () => void;
  onAdjustSets: (exerciseId: string, delta: -1 | 1) => void;
  onRemoveExercise: (exerciseId: string) => void;
}

export const BuilderPreviewView = memo(function BuilderPreviewView({
  plan,
  isRTL,
  error,
  onBackToConfig,
  onAdjustSets,
  onRemoveExercise,
}: BuilderPreviewViewProps) {
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={onBackToConfig} className="ai-btn-link focus-ring">
          <ChevronRight
            size={16}
            aria-hidden="true"
            style={{ transform: isRTL ? undefined : 'rotate(180deg)' }}
          />
          חזרה להגדרות
        </button>

        <div className="flex items-center gap-2">
          <span className="ai-builder-meta-pill ai-builder-meta-pill--accent">
            {plan.source === 'ai' ? (
              <Sparkles size={13} aria-hidden="true" />
            ) : (
              <Zap size={13} aria-hidden="true" />
            )}
            {plan.source === 'ai' ? 'נבנה ב-AI' : 'נבנה מהספרייה'}
          </span>

          <span className="ai-builder-meta-pill">
            <Clock size={13} aria-hidden="true" />
            <span className="kinetic-number" dir="ltr">
              ~{plan.estimatedMinutes}
            </span>{' '}
            דק׳
          </span>
        </div>
      </div>

      {/* Workout title + rationale */}
      <div className="ai-card--inset px-4 py-3.5">
        <div className="flex items-center justify-between gap-2 mb-1">
          <h3 className="ai-heading-md">{plan.name}</h3>
          {plan.deloadApplied && (
            <span className="ai-builder-deload-pill">
              דלואד{' '}
              <span className="kinetic-number" dir="ltr">
                -20%
              </span>
            </span>
          )}
        </div>
        <p className="ai-body-muted">{plan.rationale}</p>
      </div>

      {/* Exercise list with 1-tap set adjust & remove */}
      {plan.exercises.length === 0 ? (
        <div className="ai-card--inset text-center py-6 px-4 space-y-2">
          <p className="ai-body-muted text-center">
            הוסרו כל התרגילים מהתוכנית. חזרו להגדרות כדי לבנות מחדש.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {plan.exercises.map((item, idx) => {
            const equipHe = translateEquipment(item.exercise.equipment);
            const muscleHe = translateMuscle(item.muscleGroup || item.targetMuscle);
            return (
              <div key={item.exerciseId} className="ai-card--inset py-3 px-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 text-start">
                    <div className="flex items-center gap-2">
                      <span className="ai-builder-index kinetic-number" dir="ltr">
                        {idx + 1}
                      </span>
                      <span
                        className="font-bold text-[15px]"
                        style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-ink)' }}
                      >
                        <bdi>{item.exerciseName}</bdi>
                      </span>
                    </div>

                    <div className="ai-caption flex flex-wrap items-center gap-x-2 gap-y-1 mt-1">
                      <span>{muscleHe}</span>
                      {equipHe && <span>· {equipHe}</span>}
                      <span>
                        ·{' '}
                        <span className="kinetic-number font-bold" dir="ltr">
                          {item.targetSets}×{item.targetReps}
                        </span>{' '}
                        ·{' '}
                        <span className="kinetic-number" dir="ltr">
                          {item.restSeconds}
                        </span>{' '}
                        שנ׳
                      </span>
                      {item.targetWeight !== null && (
                        <span>
                          ·{' '}
                          <span className="kinetic-number" dir="ltr">
                            {item.targetWeight}
                          </span>{' '}
                          ק״ג
                        </span>
                      )}
                    </div>

                    {item.note && <p className="ai-caption mt-1 mb-0 leading-[1.4]">{item.note}</p>}
                  </div>

                  <button
                    type="button"
                    onClick={() => onRemoveExercise(item.exerciseId)}
                    aria-label={`הסרת ${item.exerciseName}`}
                    className="ai-builder-remove-btn focus-ring"
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </div>

                {/* 1-tap sets adjuster */}
                <div
                  className="flex items-center justify-between gap-2 mt-2.5 pt-2"
                  style={{ borderTop: '0.5px solid var(--color-separator)' }}
                >
                  <span className="ai-caption font-semibold" style={{ fontSize: 12.5 }}>
                    מספר סטים
                  </span>
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={item.targetSets <= 1}
                      onClick={() => onAdjustSets(item.exerciseId, -1)}
                      aria-label={`הפחתת סט ל${item.exerciseName}`}
                      className="ai-builder-stepper-btn focus-ring"
                    >
                      <Minus size={15} aria-hidden="true" />
                    </button>
                    <span
                      className="kinetic-number text-center min-w-[28px] text-[14px] font-bold"
                      dir="ltr"
                      style={{ fontFamily: 'var(--font-mono)', color: 'var(--fs-ink)' }}
                    >
                      {item.targetSets}
                    </span>
                    <button
                      type="button"
                      disabled={item.targetSets >= 6}
                      onClick={() => onAdjustSets(item.exerciseId, 1)}
                      aria-label={`הוספת סט ל${item.exerciseName}`}
                      className="ai-builder-stepper-btn focus-ring"
                    >
                      <Plus size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {error && (
        <p role="alert" className="ai-error-text" style={{ fontSize: 13 }}>
          {error}
        </p>
      )}

      {plan.source === 'ai' && plan.rawAnswer && (
        <AiAnswerFooter
          key={plan.rawAnswer}
          surface="workout_builder"
          subject={plan.name}
          question={plan.promptSummary ?? plan.name}
          answer={plan.rawAnswer}
        />
      )}
    </>
  );
});
