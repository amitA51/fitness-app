/**
 * WorkoutPlanScreen — optional pre-workout planning table.
 *
 * Sits between exercise selection and the active workout. The trainee chooses
 * how many sets each exercise has and may pre-fill weight/reps per set for high
 * up-front precision — or skip straight to the workout and fill values live.
 *
 * Design: edits live in an isolated LOCAL draft, so nothing touches the reducer
 * until "התחל אימון" commits the whole plan via SET_EXERCISES. Pre-filled values
 * land with isCompleted:false (createWorkoutSet default) — visible but not marked
 * done, so the trainee still confirms each set during the workout.
 *
 * Fresh Steel / Obsidian styling mirrors PreWorkoutScreen / ExerciseSelector.
 */

import { AnimatePresence, type Variants, m } from 'framer-motion';
import {
  ArrowDown as ArrowDownIcon,
  ArrowUp as ArrowUpIcon,
  ChevronRight as BackIcon,
  Dumbbell as DumbbellIcon,
  Plus as PlusIcon,
  Trash2 as TrashIcon,
  Wand2 as WandIcon,
} from 'lucide-react';
import React, { Suspense, useMemo, useState } from 'react';
import { translateMuscle } from '../../../constants';
import {
  type ActiveExercise,
  type Exercise,
  type WorkoutGoal,
  type WorkoutSet,
  createWorkoutSet,
} from '../../../types';
import { triggerHaptic } from '../../../utils/haptics';
import { HE_NOUNS, pluralizeHe } from '../../../utils/pluralizeHe';
import PlanSetRow from '../components/PlanSetRow';
import { isTimedHoldExercise } from '../core/exerciseModes';
import { usePlanPreviousData } from '../hooks/usePlanPreviousData';

const ExerciseSelector = React.lazy(() => import('../ExerciseSelector'));
const QuickExerciseForm = React.lazy(() => import('../QuickExerciseForm'));

// Shared grid template so card column headers line up with PlanSetRow cells.
const SET_GRID = '28px 1fr 1fr 32px';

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

  const names = useMemo(() => draft.map((e) => e.name ?? '').filter(Boolean), [draft]);
  const { previousByName } = usePlanPreviousData(showGhostValues ? names : []);

  const totalSets = useMemo(
    () => draft.reduce((sum, ex) => sum + (ex.sets?.length ?? 0), 0),
    [draft]
  );

  // ── Draft mutations (immutable) ─────────────────────────────────────────
  const updateSet = (exIdx: number, setIdx: number, field: 'weight' | 'reps', value: number) => {
    setDraft((prev) =>
      prev.map((ex, i) => {
        if (i !== exIdx) return ex;
        const sets = ex.sets ?? [];
        return { ...ex, sets: sets.map((s, j) => (j === setIdx ? { ...s, [field]: value } : s)) };
      })
    );
  };

  const addSet = (exIdx: number) => {
    triggerHaptic('light');
    setDraft((prev) =>
      prev.map((ex, i) => {
        if (i !== exIdx) return ex;
        const sets = ex.sets ?? [];
        const last = sets[sets.length - 1];
        const newSet = createWorkoutSet({
          reps: last?.reps ?? 0,
          weight: last?.weight ?? 0,
          setNumber: sets.length + 1,
          ...(isTimedHoldExercise(ex) ? { duration: last?.duration ?? 0 } : {}),
        });
        return { ...ex, sets: [...sets, newSet] };
      })
    );
  };

  const removeSet = (exIdx: number, setIdx: number) => {
    setDraft((prev) =>
      prev.map((ex, i) => {
        if (i !== exIdx) return ex;
        const sets = ex.sets ?? [];
        if (sets.length <= 1) return ex; // always keep at least one set
        return {
          ...ex,
          sets: sets.filter((_, j) => j !== setIdx).map((s, k) => ({ ...s, setNumber: k + 1 })),
        };
      })
    );
  };

  const removeExercise = (exIdx: number) => {
    triggerHaptic('medium');
    setDraft((prev) => prev.filter((_, i) => i !== exIdx));
  };

  const moveExercise = (exIdx: number, direction: -1 | 1) => {
    const target = exIdx + direction;
    if (target < 0 || target >= draft.length) return;
    triggerHaptic('light');
    setDraft((prev) => {
      const next = [...prev];
      const current = next[exIdx];
      const swap = next[target];
      if (!current || !swap) return prev;
      next[exIdx] = swap;
      next[target] = current;
      return next;
    });
  };

  const hasAnyPrevious = useMemo(
    () => draft.some((ex) => Boolean(ex.name && previousByName.get(ex.name)?.length)),
    [draft, previousByName]
  );

  const fillAllFromPrevious = () => {
    if (!hasAnyPrevious) return;
    triggerHaptic('success');
    setDraft((prev) =>
      prev.map((e) => {
        const prevSets = e.name ? previousByName.get(e.name) : undefined;
        if (!prevSets?.length) return e;
        const sets = e.sets ?? [];
        return {
          ...e,
          sets: sets.map((s, j) => {
            const p = prevSets[Math.min(j, prevSets.length - 1)];
            return p ? { ...s, weight: p.weight ?? s.weight, reps: p.reps ?? s.reps } : s;
          }),
        };
      })
    );
  };

  const fillFromPrevious = (exIdx: number) => {
    const ex = draft[exIdx];
    const prevSets = ex?.name ? previousByName.get(ex.name) : undefined;
    if (!prevSets?.length) return;
    triggerHaptic('success');
    setDraft((prev) =>
      prev.map((e, i) => {
        if (i !== exIdx) return e;
        const sets = e.sets ?? [];
        return {
          ...e,
          sets: sets.map((s, j) => {
            const p = prevSets[Math.min(j, prevSets.length - 1)];
            return p ? { ...s, weight: p.weight ?? s.weight, reps: p.reps ?? s.reps } : s;
          }),
        };
      })
    );
  };

  const addToDraft = (ex: Exercise) => {
    setDraft((prev) => [...prev, seedExercise(ex as ActiveExercise, defaultSets)]);
  };

  const handleStart = () => {
    if (draft.length === 0) return;
    triggerHaptic('success');
    onStart(draft);
  };

  const handleAddExercise = () => {
    triggerHaptic('light');
    setSelectorOpen(true);
  };

  return (
    <m.div
      className="fixed inset-0 z-overlay flex flex-col ambient-mesh ambient-mesh-soft"
      style={{ position: 'fixed', background: oledMode ? '#000000' : 'var(--fs-bg)' }}
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      exit="exit"
      role="main"
      aria-label="תכנון אימון מראש"
    >
      {/* ── ATHLETIC DARK MASTHEAD ── */}
      <div
        className="flex-shrink-0 premium-dark-surface"
        style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}
      >
        <div className="px-5 sm:px-6 pt-5 pb-4 max-w-5xl mx-auto w-full">
          <div className="flex items-center justify-between gap-3 mb-2">
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold"
              style={{
                background: 'color-mix(in srgb, var(--fs-accent) 18%, transparent)',
                color: 'var(--fs-accent)',
                border: '1px solid color-mix(in srgb, var(--fs-accent) 32%, transparent)',
                fontFamily: 'var(--font-body)',
              }}
            >
              תכנון מראש
            </span>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onCancel();
              }}
              aria-label="חזרה לבחירת תרגילים"
              className="focus-ring inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold transition-[background-color,transform] duration-150 hover:bg-white/15 active:scale-95"
              style={{
                minHeight: 36,
                background: 'rgba(255,255,255,0.08)',
                border: '1px solid rgba(255,255,255,0.12)',
                color: 'var(--color-ink-on-dark)',
                cursor: 'pointer',
                fontFamily: 'var(--font-body)',
              }}
            >
              <BackIcon size={15} aria-hidden="true" />
              חזרה
            </button>
          </div>

          <h1
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 700,
              fontSize: 'clamp(28px, 4.5vw, 34px)',
              color: 'var(--color-ink-on-dark)',
              lineHeight: 1.05,
              letterSpacing: '-0.02em',
            }}
          >
            תכנון האימון
          </h1>
          <div className="flex flex-wrap items-center justify-between gap-3 mt-2">
            <p
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                color: 'rgba(255,255,255,0.72)',
                margin: 0,
              }}
            >
              {pluralizeHe(draft.length, HE_NOUNS.exercise)} ·{' '}
              {pluralizeHe(totalSets, HE_NOUNS.set)} · אפשר להתחיל גם בלי למלא מראש
            </p>
            {hasAnyPrevious && (
              <button
                type="button"
                onClick={fillAllFromPrevious}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold transition-[background-color,transform] duration-150 hover:bg-white/20 active:scale-95 focus-ring"
                style={{
                  minHeight: 36,
                  background: 'color-mix(in srgb, var(--fs-accent) 18%, transparent)',
                  color: 'var(--fs-accent)',
                  border: '1px solid color-mix(in srgb, var(--fs-accent) 36%, transparent)',
                  cursor: 'pointer',
                  fontFamily: 'var(--font-body)',
                }}
              >
                <WandIcon size={13} aria-hidden="true" />
                מילוי הכול מהאימון הקודם
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── BONE BODY (scroll) ── */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pt-4 pb-4">
        <div className="max-w-5xl mx-auto w-full">
          {draft.length === 0 ? (
            <div
              className="flex flex-col items-center justify-center text-center"
              style={{ minHeight: 240 }}
            >
              <DumbbellIcon
                style={{ width: 40, height: 40, color: 'var(--fs-muted)', opacity: 0.5 }}
              />
              <p
                className="mt-4"
                style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 700,
                  fontSize: 16,
                  color: 'var(--fs-heading)',
                }}
              >
                עדיין אין תרגילים בתוכנית
              </p>
              <p
                className="mt-1"
                style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fs-muted)' }}
              >
                הוסיפו תרגיל כדי להתחיל לתכנן
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3 lg:grid lg:grid-cols-2 lg:gap-4 lg:items-start">
              {draft.map((ex, exIdx) => {
                const sets = ex.sets ?? [];
                const prevSets = ex.name ? previousByName.get(ex.name) : undefined;
                const hasPrevious = !!prevSets?.length;

                return (
                  <div
                    key={ex.id}
                    style={{
                      background: 'var(--fs-surface)',
                      border: '1px solid var(--color-border)',
                      borderRadius: '20px 14px 20px 14px',
                      boxShadow: 'var(--shadow-card), inset 0 1px 0 var(--fs-surface-shine-subtle)',
                      padding: '14px 14px 12px',
                    }}
                  >
                    {/* Card header */}
                    <div className="flex items-start justify-between" style={{ gap: 8 }}>
                      <div className="min-w-0 flex items-start" style={{ gap: 10 }}>
                        <div
                          className="flex items-center justify-center shrink-0"
                          style={{
                            width: 28,
                            height: 28,
                            background: 'var(--fs-accent)',
                            color: 'var(--color-ink-on-accent)',
                            fontFamily: 'var(--font-display)',
                            fontWeight: 700,
                            fontSize: 13,
                            borderRadius: 9,
                          }}
                          aria-hidden="true"
                        >
                          {exIdx + 1}
                        </div>
                        <div className="min-w-0">
                          <p
                            className="truncate"
                            style={{
                              fontFamily: 'var(--font-display)',
                              fontWeight: 700,
                              fontSize: 16,
                              color: 'var(--fs-heading)',
                              lineHeight: 1.2,
                            }}
                          >
                            {ex.name}
                          </p>
                          {ex.muscleGroup && (
                            <span
                              className="inline-block mt-1 px-2 py-0.5 rounded-full text-[11px] font-semibold"
                              style={{
                                fontFamily: 'var(--font-body)',
                                background: 'var(--fs-surface-2)',
                                color: 'var(--fs-muted)',
                              }}
                            >
                              {translateMuscle(ex.muscleGroup)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        {draft.length > 1 && (
                          <>
                            <button
                              type="button"
                              onClick={() => moveExercise(exIdx, -1)}
                              disabled={exIdx === 0}
                              aria-label={`הזזת ${ex.name} למעלה`}
                              className="flex items-center justify-center cursor-pointer focus-ring rounded-lg hover:bg-[var(--fs-surface-2)] disabled:opacity-30"
                              style={{ width: 30, height: 30, color: 'var(--fs-muted)' }}
                            >
                              <ArrowUpIcon style={{ width: 14, height: 14 }} />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveExercise(exIdx, 1)}
                              disabled={exIdx === draft.length - 1}
                              aria-label={`הזזת ${ex.name} למטה`}
                              className="flex items-center justify-center cursor-pointer focus-ring rounded-lg hover:bg-[var(--fs-surface-2)] disabled:opacity-30"
                              style={{ width: 30, height: 30, color: 'var(--fs-muted)' }}
                            >
                              <ArrowDownIcon style={{ width: 14, height: 14 }} />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => removeExercise(exIdx)}
                          aria-label={`הסרת ${ex.name} מהתוכנית`}
                          className="flex items-center justify-center shrink-0 cursor-pointer focus-ring rounded-lg hover:bg-[var(--fs-surface-2)]"
                          style={{ width: 32, height: 32, color: 'var(--fs-muted)' }}
                        >
                          <TrashIcon style={{ width: 16, height: 16 }} />
                        </button>
                      </div>
                    </div>

                    {/* Column labels */}
                    <div
                      className="grid mt-2 mb-1"
                      style={{ gridTemplateColumns: SET_GRID, gap: 8 }}
                    >
                      <span />
                      <span
                        className="text-center"
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: 9,
                          letterSpacing: '-0.01em',
                          color: 'var(--fs-muted)',
                        }}
                      >
                        משקל (ק"ג)
                      </span>
                      <span
                        className="text-center"
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: 9,
                          letterSpacing: '-0.01em',
                          color: 'var(--fs-muted)',
                        }}
                      >
                        חזרות
                      </span>
                      <span />
                    </div>

                    {sets.map((s, setIdx) => (
                      <PlanSetRow
                        key={s.id}
                        index={setIdx}
                        weight={s.weight}
                        reps={s.reps}
                        weightIncrement={weightIncrement}
                        ghostWeight={showGhostValues ? prevSets?.[setIdx]?.weight : undefined}
                        ghostReps={showGhostValues ? prevSets?.[setIdx]?.reps : undefined}
                        canRemove={sets.length > 1}
                        onChange={(field, value) => updateSet(exIdx, setIdx, field, value)}
                        onRemove={() => removeSet(exIdx, setIdx)}
                      />
                    ))}

                    {/* Per-card actions */}
                    <div className="flex items-center mt-2.5" style={{ gap: 8 }}>
                      <button
                        type="button"
                        onClick={() => addSet(exIdx)}
                        className="flex items-center justify-center cursor-pointer focus-ring transition-[background-color,transform] duration-150 hover:bg-[var(--fs-overlay-hover)] active:scale-[0.98]"
                        style={{
                          gap: 6,
                          flex: 1,
                          minHeight: 38,
                          padding: '8px 12px',
                          background: 'var(--fs-surface-2)',
                          color: 'var(--fs-heading)',
                          fontFamily: 'var(--font-body)',
                          fontWeight: 700,
                          fontSize: 12.5,
                          borderRadius: 999,
                        }}
                      >
                        <PlusIcon style={{ width: 14, height: 14 }} />
                        הוספת סט
                      </button>

                      {hasPrevious && (
                        <button
                          type="button"
                          onClick={() => fillFromPrevious(exIdx)}
                          className="flex items-center justify-center cursor-pointer focus-ring transition-[background-color,transform] duration-150 active:scale-[0.98]"
                          style={{
                            gap: 6,
                            minHeight: 38,
                            padding: '8px 12px',
                            background: 'color-mix(in srgb, var(--fs-accent) 10%, transparent)',
                            color: 'var(--fs-accent-text)',
                            border:
                              '1px solid color-mix(in srgb, var(--fs-accent) 40%, transparent)',
                            fontFamily: 'var(--font-body)',
                            fontWeight: 700,
                            fontSize: 12.5,
                            borderRadius: 999,
                          }}
                          aria-label={`מלא מהקודם — משקל וחזרות של ${ex.name}`}
                        >
                          <WandIcon style={{ width: 14, height: 14 }} />
                          מילוי מהקודם
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Add exercise */}
          <button
            type="button"
            onClick={handleAddExercise}
            className="w-full flex items-center justify-center mt-3 cursor-pointer focus-ring"
            style={{
              gap: 8,
              padding: '14px',
              background: 'transparent',
              color: 'var(--fs-heading)',
              border: '2px dashed color-mix(in srgb, var(--fs-accent) 45%, var(--color-border))',
              borderRadius: 'var(--radius-asymmetric, 14px)',
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: 13,
              letterSpacing: '-0.01em',
            }}
          >
            <PlusIcon style={{ width: 16, height: 16 }} />
            הוספת תרגיל
          </button>
        </div>
      </div>

      {/* ── FOOTER CTA ── */}
      <div
        className="flex-shrink-0 px-5 pt-3"
        style={{
          // The sheet body already supplies depth. A solid action footer avoids
          // stacking another backdrop sample above the persistent app chrome.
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
            <DumbbellIcon style={{ width: 20, height: 20 }} />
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
            <BackIcon style={{ width: 16, height: 16 }} />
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
                goal={goal}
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
