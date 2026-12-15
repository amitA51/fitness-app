/**
 * WorkoutPlanScreen — optional pre-workout planning table.
 *
 * Sits between exercise selection and the active workout. Edits live in an
 * isolated local draft until "התחלת אימון" commits the whole plan.
 */

import { AnimatePresence, type Variants, m } from 'framer-motion';
import { ChevronRight as BackIcon, Dumbbell as DumbbellIcon, Plus as PlusIcon } from 'lucide-react';
import React, { Suspense, useCallback, useMemo, useState } from 'react';
import {
  type ActiveExercise,
  type Exercise,
  type WorkoutGoal,
  type WorkoutSet,
  createWorkoutSet,
} from '../../../types';
import { triggerHaptic } from '../../../utils/haptics';
import { isTimedHoldExercise } from '../core/exerciseModes';
import { usePlanPreviousData } from '../hooks/usePlanPreviousData';
import { PlanExerciseCard } from './PlanExerciseCard';
import { PlanMasthead } from './PlanMasthead';

const ExerciseSelector = React.lazy(() => import('../ExerciseSelector'));
const QuickExerciseForm = React.lazy(() => import('../QuickExerciseForm'));

const containerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.25 } },
  exit: { opacity: 0, transition: { duration: 0.2 } },
};

const buildEmptySets = (count: number, isTimed?: boolean): WorkoutSet[] =>
  Array.from({ length: Math.max(1, count) }, (_, i) =>
    createWorkoutSet({ reps: 0, weight: 0, setNumber: i + 1, ...(isTimed ? { duration: 0 } : {}) })
  );

/** Normalize a picked exercise into a plan row with `count` empty sets. */
const seedExercise = (ex: ActiveExercise, count: number): ActiveExercise => ({
  ...ex,
  sets: buildEmptySets(count, isTimedHoldExercise(ex)),
});

interface PreviousSet {
  weight?: number;
  reps?: number;
}

function applyPreviousToExercise(
  ex: ActiveExercise,
  prevSets: readonly PreviousSet[] | undefined
): ActiveExercise {
  if (!prevSets?.length) return ex;
  const sets = ex.sets ?? [];
  return {
    ...ex,
    sets: sets.map((s, j) => {
      const p = prevSets[Math.min(j, prevSets.length - 1)];
      return p ? { ...s, weight: p.weight ?? s.weight, reps: p.reps ?? s.reps } : s;
    }),
  };
}

function removeSetAt(ex: ActiveExercise, setIdx: number): ActiveExercise {
  const sets = ex.sets ?? [];
  if (sets.length <= 1) return ex;
  const nextSets: WorkoutSet[] = [];
  for (let j = 0; j < sets.length; j++) {
    if (j === setIdx) continue;
    const item = sets[j];
    if (item) nextSets.push({ ...item, setNumber: nextSets.length + 1 });
  }
  return { ...ex, sets: nextSets };
}

function appendSetToExercise(ex: ActiveExercise): ActiveExercise {
  const sets = ex.sets ?? [];
  const last = sets[sets.length - 1];
  const newSet = createWorkoutSet({
    reps: last?.reps ?? 0,
    weight: last?.weight ?? 0,
    setNumber: sets.length + 1,
    ...(isTimedHoldExercise(ex) ? { duration: last?.duration ?? 0 } : {}),
  });
  return { ...ex, sets: [...sets, newSet] };
}

export interface WorkoutPlanScreenProps {
  /** Exercises picked in the selector (their sets are re-seeded to defaultSets). */
  initialExercises: ActiveExercise[];
  defaultSets: number;
  weightIncrement: number;
  goal?: WorkoutGoal;
  oledMode: boolean;
  showGhostValues: boolean;
  /** Commit the finished plan and enter the active workout. */
  onStart: (exercises: ActiveExercise[]) => void;
  /** Abandon planning and return to exercise selection. */
  onCancel: () => void;
}

const WorkoutPlanScreen: React.FC<WorkoutPlanScreenProps> = ({
  initialExercises,
  defaultSets,
  weightIncrement,
  goal,
  oledMode,
  showGhostValues,
  onStart,
  onCancel,
}) => {
  const [draft, setDraft] = useState<ActiveExercise[]>(() =>
    initialExercises.map((ex) => seedExercise(ex, defaultSets))
  );
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [quickFormOpen, setQuickFormOpen] = useState(false);

  const names = useMemo(() => draft.flatMap((e) => (e.name ? [e.name] : [])), [draft]);
  const { previousByName } = usePlanPreviousData(showGhostValues ? names : []);

  const totalSets = useMemo(
    () => draft.reduce((sum, ex) => sum + (ex.sets?.length ?? 0), 0),
    [draft]
  );

  const updateSet = useCallback(
    (exIdx: number, setIdx: number, field: 'weight' | 'reps', value: number) => {
      setDraft((prev) =>
        prev.map((ex, i) =>
          i !== exIdx
            ? ex
            : {
                ...ex,
                sets: (ex.sets ?? []).map((s, j) => (j === setIdx ? { ...s, [field]: value } : s)),
              }
        )
      );
    },
    []
  );

  const addSet = useCallback((exIdx: number) => {
    triggerHaptic('light');
    setDraft((prev) => prev.map((ex, i) => (i === exIdx ? appendSetToExercise(ex) : ex)));
  }, []);

  const removeSet = useCallback((exIdx: number, setIdx: number) => {
    setDraft((prev) => prev.map((ex, i) => (i === exIdx ? removeSetAt(ex, setIdx) : ex)));
  }, []);

  const removeExercise = useCallback((exIdx: number) => {
    triggerHaptic('medium');
    setDraft((prev) => prev.filter((_, i) => i !== exIdx));
  }, []);

  const moveExercise = useCallback((exIdx: number, direction: -1 | 1) => {
    setDraft((prev) => {
      const target = exIdx + direction;
      if (target < 0 || target >= prev.length) return prev;
      triggerHaptic('light');
      const next = [...prev];
      const current = next[exIdx];
      const swap = next[target];
      if (!current || !swap) return prev;
      next[exIdx] = swap;
      next[target] = current;
      return next;
    });
  }, []);

  const hasAnyPrevious = useMemo(
    () => draft.some((ex) => Boolean(ex.name && previousByName.get(ex.name)?.length)),
    [draft, previousByName]
  );

  const fillAllFromPrevious = useCallback(() => {
    if (!hasAnyPrevious) return;
    triggerHaptic('success');
    setDraft((prev) =>
      prev.map((e) => applyPreviousToExercise(e, e.name ? previousByName.get(e.name) : undefined))
    );
  }, [hasAnyPrevious, previousByName]);

  const fillFromPrevious = useCallback(
    (exIdx: number) => {
      setDraft((prev) => {
        const targetEx = prev[exIdx];
        const prevSets = targetEx?.name ? previousByName.get(targetEx.name) : undefined;
        if (!prevSets?.length) return prev;
        triggerHaptic('success');
        return prev.map((e, i) => (i === exIdx ? applyPreviousToExercise(e, prevSets) : e));
      });
    },
    [previousByName]
  );

  const addToDraft = useCallback(
    (ex: Exercise) => {
      setDraft((prev) => [...prev, seedExercise(ex as ActiveExercise, defaultSets)]);
    },
    [defaultSets]
  );

  const handleStart = () => {
    if (draft.length === 0) return;
    triggerHaptic('success');
    onStart(draft);
  };

  return (
    <m.div
      className="fixed inset-0 z-overlay flex flex-col ambient-mesh ambient-mesh-soft"
      style={{ background: oledMode ? '#000000' : 'var(--fs-bg)' }}
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      exit="exit"
      role="main"
      aria-label="תכנון אימון מראש"
    >
      <PlanMasthead
        exerciseCount={draft.length}
        totalSets={totalSets}
        hasAnyPrevious={hasAnyPrevious}
        onFillAllFromPrevious={fillAllFromPrevious}
        onCancel={onCancel}
      />

      {/* Body (scroll) */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pt-4 pb-4">
        <div className="max-w-5xl mx-auto w-full">
          {draft.length === 0 ? (
            <div className="flex flex-col items-center justify-center text-center min-h-[240px]">
              <DumbbellIcon
                aria-hidden="true"
                className="size-10 opacity-50"
                style={{ color: 'var(--fs-muted)' }}
              />
              <p
                className="mt-4 font-bold text-base"
                style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
              >
                עדיין אין תרגילים בתוכנית
              </p>
              <p
                className="mt-1 text-xs"
                style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
              >
                הוסיפו תרגיל כדי להתחיל לתכנן
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3 lg:grid lg:grid-cols-2 lg:gap-4 lg:items-start">
              {draft.map((ex, exIdx) => {
                const prevSets = ex.name ? previousByName.get(ex.name) : undefined;
                return (
                  <PlanExerciseCard
                    key={ex.id}
                    exercise={ex}
                    exerciseIndex={exIdx}
                    totalExercises={draft.length}
                    weightIncrement={weightIncrement}
                    showGhostValues={showGhostValues}
                    {...(prevSets ? { previousSets: prevSets } : {})}
                    onUpdateSet={updateSet}
                    onAddSet={addSet}
                    onRemoveSet={removeSet}
                    onMoveExercise={moveExercise}
                    onRemoveExercise={removeExercise}
                    onFillFromPrevious={fillFromPrevious}
                  />
                );
              })}
            </div>
          )}

          {/* Add exercise */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setSelectorOpen(true);
            }}
            className="w-full min-h-12 flex items-center justify-center gap-2 mt-3 p-3.5 bg-transparent cursor-pointer focus-ring font-semibold text-[13px] tracking-[-0.01em] transition-colors hover:bg-[var(--fs-overlay-hover)]"
            style={{
              color: 'var(--fs-heading)',
              border: '2px dashed color-mix(in srgb, var(--fs-accent) 45%, var(--color-border))',
              borderRadius: 'var(--radius-asymmetric, 14px)',
              fontFamily: 'var(--font-display)',
            }}
          >
            <PlusIcon aria-hidden="true" className="size-4" />
            הוספת תרגיל
          </button>
        </div>
      </div>

      {/* Footer CTA */}
      <div
        className="flex-shrink-0 px-5 pt-3"
        style={{
          background: 'var(--fs-surface)',
          borderTop: '0.5px solid var(--color-separator)',
          paddingBottom: 'calc(12px + env(safe-area-inset-bottom, 0px))',
        }}
      >
        <div className="max-w-5xl mx-auto w-full flex flex-col lg:flex-row-reverse gap-2">
          <button
            type="button"
            onClick={handleStart}
            disabled={draft.length === 0}
            className="start-workout-btn focus-ring disabled:opacity-40 disabled:cursor-not-allowed lg:flex-1"
            aria-label="התחלת אימון לפי התוכנית"
          >
            <DumbbellIcon aria-hidden="true" className="size-5" />
            התחלת אימון
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onCancel();
            }}
            className="cta-ghost w-full lg:w-auto lg:px-6 focus-ring"
            aria-label="חזרה לבחירת תרגילים"
          >
            <BackIcon aria-hidden="true" className="size-4" />
            חזרה
          </button>
        </div>
      </div>

      {/* Nested overlays — feed the local draft, no reducer coupling */}
      <AnimatePresence>
        {(selectorOpen || quickFormOpen) && (
          <Suspense fallback={null}>
            {selectorOpen && (
              <ExerciseSelector
                isOpen={true}
                {...(goal ? { goal } : {})}
                confirmLabel="הוספה לתוכנית"
                onSelect={addToDraft}
                onClose={() => setSelectorOpen(false)}
                onCreateNew={() => {
                  setSelectorOpen(false);
                  setQuickFormOpen(true);
                }}
              />
            )}
            {quickFormOpen && (
              <QuickExerciseForm
                onAdd={(ex: Exercise) => {
                  addToDraft(ex);
                  setQuickFormOpen(false);
                }}
                onClose={() => setQuickFormOpen(false)}
              />
            )}
          </Suspense>
        )}
      </AnimatePresence>
    </m.div>
  );
};

WorkoutPlanScreen.displayName = 'WorkoutPlanScreen';

export default WorkoutPlanScreen;
