// ExerciseSelector - Fresh Steel / Obsidian
// Dark masthead · surface body · continuous radii · 1:1 drag sheet via ModalOverlay.

import { X as CloseIcon } from 'lucide-react';
import type React from 'react';
import { useCallback, useState } from 'react';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import * as dataService from '../../../services/dataService';
import {
  type Exercise,
  type PersonalExercise,
  type WorkoutGoal,
  type WorkoutTemplate,
  createWorkoutSet,
} from '../../../types';
import { cardioSnapshot, isCardioExercise } from '../../../utils/cardio/session';
import { triggerHaptic } from '../../../utils/haptics';
import { EmbeddedTemplatePicker } from '../../templates/EmbeddedTemplatePicker';
import { ModalOverlay } from '../../ui/ModalOverlay';
import ExerciseLibraryTab from '../ExerciseLibraryTab';
import { loadLibraryModes, materializeTemplateExercises } from '../active/useWorkoutEffects';
import { ExerciseSelectorFooter } from './ExerciseSelectorFooter';

const makeExerciseId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? `ex-${crypto.randomUUID()}`
    : `ex-${Date.now()}-${Math.random().toString(16).slice(2)}`;

/**
 * Map a picked library exercise into a fresh live-workout exercise, preserving
 * catalog metadata consumed by live screens (muscle map, equipment, tutorial).
 */
const fromLibraryExercise = (pe: PersonalExercise, sets: Exercise['sets']): Exercise => ({
  id: makeExerciseId(),
  name: pe.name,
  muscleGroup: pe.muscleGroup,
  targetMuscle: pe.targetMuscle,
  secondaryMuscles: pe.secondaryMuscles,
  equipment: pe.equipment,
  tutorialText: pe.tutorialText,
  instructions: pe.instructions,
  tempo: pe.tempo,
  primaryMuscle: pe.primaryMuscle,
  mechanic: pe.mechanic,
  force: pe.force,
  level: pe.level,
  isTimed: pe.isTimed,
  targetRestTime: isCardioExercise(pe) ? (pe.defaultRestTime ?? 0) : pe.defaultRestTime || 90,
  ...cardioSnapshot(pe),
  sets,
});

interface ExerciseSelectorProps {
  isOpen: boolean;
  onSelect: (exercise: Exercise) => void;
  /** Add a whole picked selection at once (keeps the runner on the FIRST pick).
   *  Falls back to repeated onSelect calls when not provided. */
  onSelectMany?: (exercises: Exercise[]) => void;
  onClose: () => void;
  onCreateNew: () => void;
  goal?: WorkoutGoal;
  /** Label for the primary confirm CTA (defaults to "הוסיפו לאימון"). */
  confirmLabel?: string;
  /**
   * When provided, shows a secondary "plan ahead" CTA that hands the picked
   * exercises to the pre-workout planning table instead of starting immediately.
   */
  onPlanRequested?: (exercises: Exercise[]) => void;
}

const ExerciseSelector: React.FC<ExerciseSelectorProps> = ({
  isOpen,
  onSelect,
  onSelectMany,
  onClose,
  onCreateNew,
  goal: _goal,
  confirmLabel = 'הוסיפו לאימון',
  onPlanRequested,
}) => {
  const [activeTab, setActiveTab] = useState<'exercises' | 'templates'>('exercises');
  const [selectedExercises, setSelectedExercises] = useState<Set<string>>(() => new Set());
  const [pendingExercises, setPendingExercises] = useState<PersonalExercise[]>([]);
  const shouldReduceMotion = useReducedMotion();

  const handleSelect = useCallback((personalExercise: PersonalExercise) => {
    if (!personalExercise.name?.trim()) return;
    triggerHaptic('light');

    setSelectedExercises((prev) => {
      const next = new Set(prev);
      if (next.has(personalExercise.id)) {
        next.delete(personalExercise.id);
      } else {
        next.add(personalExercise.id);
      }
      return next;
    });

    setPendingExercises((prev) => {
      const exists = prev.find((e) => e.id === personalExercise.id);
      if (exists) return prev.filter((e) => e.id !== personalExercise.id);
      return [...prev, personalExercise];
    });
  }, []);

  const handleConfirmSelection = useCallback(() => {
    if (pendingExercises.length === 0) return;
    triggerHaptic('success');

    const exercises = pendingExercises.map((personalExercise) => {
      dataService.incrementExerciseUse(personalExercise.id).catch(() => {});
      return fromLibraryExercise(personalExercise, [createWorkoutSet({ reps: 0, weight: 0 })]);
    });
    if (onSelectMany) onSelectMany(exercises);
    else exercises.forEach(onSelect);

    setSelectedExercises(new Set());
    setPendingExercises([]);
    onClose();
  }, [pendingExercises, onSelect, onSelectMany, onClose]);

  const handlePlanSelection = useCallback(() => {
    if (pendingExercises.length === 0 || !onPlanRequested) return;
    triggerHaptic('success');

    const exercises: Exercise[] = pendingExercises.map((personalExercise) =>
      fromLibraryExercise(personalExercise, [])
    );
    pendingExercises.forEach((personalExercise) => {
      dataService.incrementExerciseUse(personalExercise.id).catch(() => {});
    });

    setSelectedExercises(new Set());
    setPendingExercises([]);
    onPlanRequested(exercises);
  }, [pendingExercises, onPlanRequested]);

  const handleTemplateSelect = useCallback(
    async (template: WorkoutTemplate) => {
      if (!template.exercises || template.exercises.length === 0) return;
      triggerHaptic('success');

      const libraryModes = await loadLibraryModes();
      const exercises = materializeTemplateExercises(template.exercises, libraryModes);
      if (onSelectMany) onSelectMany(exercises);
      else exercises.forEach(onSelect);

      setSelectedExercises(new Set());
      setPendingExercises([]);
      onClose();
    },
    [onSelect, onSelectMany, onClose]
  );

  return (
    <ModalOverlay
      isOpen={isOpen}
      onClose={onClose}
      variant="bottomSheet"
      desktopMode="dialog"
      desktopSize="lg"
      zLevel="extreme"
      backdropOpacity={60}
      blur="sm"
      trapFocus
      lockScroll={false}
      closeOnBackdropClick
      closeOnEscape
      ariaLabel="בחירת תרגילים"
    >
      {/* Slide-in and drag-to-dismiss are ModalOverlay's now. */}
      <div
        className="w-full flex flex-col overflow-hidden rounded-t-[28px] lg:rounded-[28px] h-[92dvh] max-h-[94dvh] lg:h-[82dvh] lg:max-h-[86dvh]"
        style={{
          border: '1px solid var(--color-border)',
          boxShadow: 'var(--shadow-deep, var(--elevation-3))',
        }}
      >
        {/* Athletic Dark Masthead */}
        <div
          className="premium-dark-surface shrink-0"
          style={{ borderBottom: '1px solid var(--fs-border-on-dark)' }}
        >
          <div
            data-sheet-drag-handle
            className="flex items-center justify-center pt-2.5 pb-1 lg:hidden cursor-grab"
            style={{ touchAction: 'none' }}
          >
            <div
              aria-hidden="true"
              className="w-10 h-1 rounded-full opacity-35"
              style={{ background: 'var(--color-ink-on-dark)' }}
            />
          </div>

          {/* Tabs and close share one row — Apple Segmented + a 44px dismiss. */}
          <div className="flex items-center gap-2.5 px-4 pt-2 lg:pt-3.5 pb-3">
            <fieldset
              aria-label="סוג בחירה"
              className="flex-1 min-w-0 grid grid-cols-2 gap-1 border-0 m-0 p-[3px] rounded-full"
              style={{
                background: 'rgba(255,255,255,0.08)',
                border: '1px solid var(--fs-border-on-dark)',
              }}
            >
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setActiveTab('exercises');
                }}
                aria-pressed={activeTab === 'exercises'}
                className="min-h-11 rounded-full text-sm font-bold text-center tracking-normal transition-[background-color,color,transform] duration-150 active:scale-[0.98] cursor-pointer focus-ring"
                style={{
                  background: activeTab === 'exercises' ? 'var(--fs-accent)' : 'transparent',
                  color:
                    activeTab === 'exercises'
                      ? 'var(--color-ink-on-accent)'
                      : 'var(--fs-text-on-dark)',
                  fontFamily: 'var(--font-body)',
                }}
              >
                תרגילים
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setActiveTab('templates');
                }}
                aria-pressed={activeTab === 'templates'}
                className="min-h-11 rounded-full text-sm font-bold text-center tracking-normal transition-[background-color,color,transform] duration-150 active:scale-[0.98] cursor-pointer focus-ring"
                style={{
                  background: activeTab === 'templates' ? 'var(--fs-accent)' : 'transparent',
                  color:
                    activeTab === 'templates'
                      ? 'var(--color-ink-on-accent)'
                      : 'var(--fs-text-on-dark)',
                  fontFamily: 'var(--font-body)',
                }}
              >
                תבניות
              </button>
            </fieldset>

            <button
              type="button"
              onClick={onClose}
              className="size-11 shrink-0 rounded-full flex items-center justify-center transition-[background-color,transform] duration-150 hover:bg-white/20 active:scale-95 cursor-pointer focus-ring"
              style={{
                background: 'rgba(255,255,255,0.1)',
                border: '1px solid var(--fs-border-on-dark)',
              }}
              aria-label="סגירה"
            >
              <CloseIcon
                aria-hidden="true"
                className="size-5"
                style={{ color: 'var(--color-ink-on-dark)' }}
              />
            </button>
          </div>
        </div>

        {/* Surface Body */}
        <div
          className="flex-1 min-h-0 relative flex flex-col overflow-hidden"
          style={{ background: 'var(--fs-surface)' }}
        >
          {activeTab === 'exercises' ? (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <ExerciseLibraryTab
                isSelectionMode={true}
                onSelect={handleSelect}
                selectedIds={selectedExercises}
              />
            </div>
          ) : (
            <div className="pt-4 px-5 h-full overflow-y-auto">
              <EmbeddedTemplatePicker onSelectTemplate={handleTemplateSelect} />
            </div>
          )}
        </div>

        <ExerciseSelectorFooter
          pendingCount={pendingExercises.length}
          confirmLabel={confirmLabel}
          shouldReduceMotion={shouldReduceMotion}
          hasPlanAction={Boolean(onPlanRequested)}
          onConfirm={handleConfirmSelection}
          onPlan={handlePlanSelection}
          onCreateNew={onCreateNew}
          onClose={onClose}
        />

        {/* Safe area bottom */}
        <div
          style={{ height: 'env(safe-area-inset-bottom, 8px)', background: 'var(--fs-surface)' }}
        />
      </div>
    </ModalOverlay>
  );
};

export default ExerciseSelector;
