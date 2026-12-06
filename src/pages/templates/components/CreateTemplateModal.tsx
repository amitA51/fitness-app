// ============================================================================
// CreateTemplateModal — the ONE sheet that builds or edits a template.
// ============================================================================
// Supports inline sets/reps/rest customization, exercise reordering, and a
// multi-select picker with muscle-group filters so building a 6-exercise
// workout takes seconds instead of six separate picker round-trips.

import { AnimatePresence, m } from 'framer-motion';
import { ArrowDown, ArrowUp, Check, Dumbbell, Plus, X } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { Sheet } from '../../../components/ui/Sheet';
import { matchesMuscleFilter } from '../../../constants/muscleNames';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { getPersonalExercises } from '../../../services/workoutDb';
import type { PersonalExercise, ProgramExtras, WorkoutTemplate } from '../../../types';
import { isCardioExercise } from '../../../utils/cardio';

export interface TemplateExerciseInput {
  exerciseId?: string;
  exerciseName: string;
  targetMuscle?: string;
  muscleGroup?: string;
  targetSets: number;
  targetReps: number;
  targetWeight?: number | null;
  restSeconds: number;
  notes?: string;
  tempo?: string;
  sets?: { reps: number; weight: number }[];
  programExtras?: ProgramExtras;
  /** Cardio prescription from a coach's program — kept through edit/save. */
  targetDurationSec?: number;
  targetDistanceKm?: number;
}

type DraftTemplateExercise = TemplateExerciseInput & { clientId: string };

interface CreateTemplateModalProps {
  /** When provided the sheet edits this template instead of creating a new one. */
  template?: WorkoutTemplate;
  onClose: () => void;
  onCreate: (name: string, exercises: TemplateExerciseInput[]) => Promise<void>;
}

const MUSCLE_FILTERS = [
  { key: 'all', label: 'הכל' },
  { key: 'Chest', label: 'חזה' },
  { key: 'Back', label: 'גב' },
  { key: 'Legs', label: 'רגליים' },
  { key: 'Shoulders', label: 'כתפיים' },
  { key: 'Arms', label: 'ידיים' },
  { key: 'Core', label: 'בטן' },
] as const;

const toDraft = (template?: WorkoutTemplate): DraftTemplateExercise[] =>
  (template?.exercises ?? []).map((ex) => ({
    clientId: crypto.randomUUID(),
    exerciseId: ex.exerciseId,
    exerciseName: ex.exerciseName,
    targetMuscle: ex.targetMuscle,
    targetSets: ex.targetSets,
    targetReps: ex.targetReps,
    restSeconds: ex.restSeconds,
    ...(ex.muscleGroup ? { muscleGroup: ex.muscleGroup } : {}),
    ...(ex.targetWeight != null ? { targetWeight: ex.targetWeight } : {}),
    ...(ex.notes ? { notes: ex.notes } : {}),
    ...(ex.tempo ? { tempo: ex.tempo } : {}),
    ...(ex.sets && ex.sets.length > 0
      ? { sets: ex.sets.map((s) => ({ reps: s.reps, weight: s.weight })) }
      : {}),
    ...(ex.programExtras ? { programExtras: ex.programExtras } : {}),
    ...(ex.targetDurationSec ? { targetDurationSec: ex.targetDurationSec } : {}),
    ...(ex.targetDistanceKm ? { targetDistanceKm: ex.targetDistanceKm } : {}),
  }));

function clampInt(raw: string, fallback: number, min: number, max: number): number {
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function CreateTemplateModal({ template, onClose, onCreate }: CreateTemplateModalProps) {
  const isEditing = template != null;
  const [name, setName] = useState(template?.name ?? '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const templateNameId = useId();
  const reduceMotion = useReducedMotion();
  const pickerTransition = reduceMotion
    ? { duration: 0 }
    : { duration: 0.2, ease: [0.16, 1, 0.3, 1] as const };

  const [exercises, setExercises] = useState<DraftTemplateExercise[]>(() => toDraft(template));
  const [showExercisePicker, setShowExercisePicker] = useState(false);
  const [keepPickerOpen, setKeepPickerOpen] = useState(false);
  const [exerciseSearch, setExerciseSearch] = useState('');
  const [muscleFilter, setMuscleFilter] = useState<string>('all');
  const [allExercises, setAllExercises] = useState<PersonalExercise[]>([]);

  const openPicker = () => {
    setShowExercisePicker(true);
    if (allExercises.length === 0) {
      getPersonalExercises()
        .then((exs) => setAllExercises(exs))
        .catch(() => {
          /* non-blocking */
        });
    }
  };

  const closePicker = () => {
    setShowExercisePicker(false);
    setExerciseSearch('');
    setMuscleFilter('all');
  };

  const handleDismiss = (): void => {
    if (showExercisePicker) {
      closePicker();
      return;
    }
    onClose();
  };

  const addedCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const ex of exercises) {
      const key = ex.exerciseId || ex.exerciseName;
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [exercises]);

  const filteredExercises = useMemo(() => {
    const q = exerciseSearch.trim().toLowerCase();
    return allExercises.filter((ex) => {
      const nameMatch = !q || (ex.name || '').toLowerCase().includes(q);
      if (!nameMatch) return false;
      if (muscleFilter === 'all') return true;
      return matchesMuscleFilter(muscleFilter, ex);
    });
  }, [allExercises, exerciseSearch, muscleFilter]);

  const estimatedMinutes = useMemo(() => {
    if (exercises.length === 0) return 0;
    const totalSets = exercises.reduce((sum, ex) => sum + ex.targetSets, 0);
    const avgSetTime = 45;
    const totalRestTime = exercises.reduce(
      (sum, ex) => sum + Math.max(0, ex.targetSets - 1) * ex.restSeconds,
      0
    );
    const transitionTime = exercises.length * 60;
    return Math.round((totalSets * avgSetTime + totalRestTime + transitionTime) / 60);
  }, [exercises]);

  const handleAddExercise = (exercise: PersonalExercise) => {
    const exName = exercise.name || 'תרגיל';
    setExercises((prev) => [
      ...prev,
      {
        clientId: crypto.randomUUID(),
        exerciseId: exercise.id,
        exerciseName: exName,
        targetMuscle: exercise.targetMuscle ?? exercise.muscleGroup ?? '',
        targetSets: exercise.defaultSets ?? 3,
        targetReps: isCardioExercise(exercise) ? 0 : 10,
        restSeconds: exercise.defaultRestTime ?? 60,
      },
    ]);
    if (!keepPickerOpen) {
      closePicker();
    }
  };

  const handleRemoveExercise = (clientId: string) => {
    setExercises((prev) => prev.filter((ex) => ex.clientId !== clientId));
  };

  const handleUpdateExercise = (
    clientId: string,
    patch: Partial<Pick<TemplateExerciseInput, 'targetSets' | 'targetReps' | 'restSeconds'>>
  ) => {
    setExercises((prev) =>
      prev.map((ex) => {
        if (ex.clientId !== clientId) return ex;
        const next: DraftTemplateExercise = { ...ex, ...patch };
        // Keep stored per-set weights/reps in sync when targetSets or targetReps
        // is edited, so saved weights aren't dropped AND edited counts take effect.
        if (next.sets && next.sets.length > 0) {
          let nextSets = next.sets.map((s) => ({
            weight: s.weight,
            reps: patch.targetReps !== undefined ? patch.targetReps : s.reps,
          }));
          if (patch.targetSets !== undefined && patch.targetSets !== nextSets.length) {
            if (patch.targetSets < nextSets.length) {
              nextSets = nextSets.slice(0, patch.targetSets);
            } else {
              const tail = nextSets[nextSets.length - 1];
              const padWeight = tail?.weight ?? next.targetWeight ?? 0;
              const padReps = next.targetReps;
              while (nextSets.length < patch.targetSets) {
                nextSets.push({ reps: padReps, weight: padWeight });
              }
            }
          }
          next.sets = nextSets;
        }
        return next;
      })
    );
  };

  const handleMoveExercise = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= exercises.length) return;
    setExercises((prev) => {
      const next = [...prev];
      const curr = next[index];
      const swap = next[target];
      if (!curr || !swap) return prev;
      next[index] = swap;
      next[target] = curr;
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('תנו שם לתבנית');
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      await onCreate(
        trimmed,
        exercises.map(({ clientId: _clientId, ...exercise }) => exercise)
      );
    } catch {
      setError(
        isEditing ? 'לא הצלחנו לשמור את השינויים. נסו שוב.' : 'לא הצלחנו ליצור את התבנית. נסו שוב.'
      );
      setIsSubmitting(false);
    }
  };

  return (
    <Sheet
      isOpen
      onClose={handleDismiss}
      title={isEditing ? 'עריכת תבנית' : 'תבנית חדשה'}
      initialFocusSelector="[data-template-name-input]"
      desktopSize="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-5" dir="rtl">
        {/* Name Input */}
        <div>
          <label
            htmlFor={templateNameId}
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: '12px',
              fontWeight: 600,
              color: 'var(--fs-muted)',
              marginBottom: '8px',
              display: 'block',
            }}
          >
            שם התבנית
          </label>
          <input
            id={templateNameId}
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="למשל: אימון חזה + כתפיים"
            data-template-name-input
            className="focus-ring"
            style={{
              width: '100%',
              background: 'var(--fs-surface-2)',
              border: '1px solid var(--color-border)',
              borderRadius: 12,
              padding: '14px 16px',
              color: 'var(--fs-ink)',
              fontFamily: 'var(--font-body)',
              fontSize: '16px',
            }}
          />
          {error && (
            <m.p
              role="alert"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              style={{
                marginTop: '8px',
                fontFamily: 'var(--font-body)',
                fontSize: '13px',
                color: 'var(--color-error)',
              }}
            >
              {error}
            </m.p>
          )}
        </div>

        {/* Exercise Builder Section */}
        <div>
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: '12px',
              fontWeight: 600,
              color: 'var(--fs-muted)',
              marginBottom: '8px',
              display: 'block',
            }}
          >
            תרגילים
            {exercises.length > 0 && (
              <span
                className="ms-2"
                dir="ltr"
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '11px',
                  letterSpacing: '-0.01em',
                  color: 'var(--fs-muted)',
                }}
              >
                {exercises.length}
              </span>
            )}
          </span>

          {/* Added exercise rows with inline editable sets / reps / rest + reorder */}
          {exercises.length > 0 && (
            <div className="flex flex-col gap-2.5 mb-3">
              {exercises.map((ex, idx) => {
                const isCardio = isCardioExercise({ exerciseName: ex.exerciseName });
                return (
                  <m.div
                    key={ex.clientId}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    className="rounded-xl p-3 space-y-2.5"
                    style={{
                      background: 'var(--fs-surface)',
                      border: '1px solid var(--color-border)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        <span
                          className="w-6 h-6 rounded-md flex items-center justify-center shrink-0 text-xs font-bold"
                          style={{
                            background: 'var(--fs-surface-2)',
                            color: 'var(--fs-muted)',
                            fontFamily: 'var(--font-mono)',
                          }}
                          aria-hidden="true"
                        >
                          {idx + 1}
                        </span>
                        <Dumbbell
                          size={14}
                          style={{ color: 'var(--fs-heading)', flexShrink: 0 }}
                          aria-hidden="true"
                        />
                        <span
                          className="truncate"
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: '14px',
                            fontWeight: 700,
                            color: 'var(--fs-ink)',
                          }}
                        >
                          {ex.exerciseName}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {exercises.length > 1 && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleMoveExercise(idx, -1)}
                              disabled={idx === 0}
                              aria-label={`הזזת ${ex.exerciseName} למעלה`}
                              className="rounded-lg flex items-center justify-center focus-ring hover:bg-[var(--fs-surface-2)] disabled:opacity-30"
                              style={{
                                width: 32,
                                height: 32,
                                background: 'transparent',
                                border: 'none',
                                cursor: 'pointer',
                                color: 'var(--fs-muted)',
                              }}
                            >
                              <ArrowUp size={14} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveExercise(idx, 1)}
                              disabled={idx === exercises.length - 1}
                              aria-label={`הזזת ${ex.exerciseName} למטה`}
                              className="rounded-lg flex items-center justify-center focus-ring hover:bg-[var(--fs-surface-2)] disabled:opacity-30"
                              style={{
                                width: 32,
                                height: 32,
                                background: 'transparent',
                                border: 'none',
                                cursor: 'pointer',
                                color: 'var(--fs-muted)',
                              }}
                            >
                              <ArrowDown size={14} aria-hidden="true" />
                            </button>
                          </>
                        )}
                        <m.button
                          whileTap={{ scale: 0.9 }}
                          type="button"
                          onClick={() => handleRemoveExercise(ex.clientId)}
                          className="flex-shrink-0 rounded-lg flex items-center justify-center focus-ring"
                          style={{
                            background: 'var(--fs-surface-2)',
                            width: 36,
                            height: 36,
                            border: 'none',
                            cursor: 'pointer',
                          }}
                          aria-label={`הסרת ${ex.exerciseName}`}
                        >
                          <X size={14} style={{ color: 'var(--fs-heading)' }} />
                        </m.button>
                      </div>
                    </div>

                    {/* Inline editable prescription fields */}
                    {isCardio ? (
                      <div
                        className="text-xs px-2 py-1 rounded-lg inline-block"
                        style={{
                          background: 'var(--fs-surface-2)',
                          color: 'var(--fs-muted)',
                          fontFamily: 'var(--font-body)',
                        }}
                      >
                        זמן ומרחק (אירובי)
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 gap-2">
                        <label className="flex flex-col gap-1">
                          <span style={{ fontSize: 11, color: 'var(--fs-muted)' }}>סטים</span>
                          <input
                            type="number"
                            min={1}
                            max={20}
                            dir="ltr"
                            value={ex.targetSets}
                            aria-label={`סטים עבור ${ex.exerciseName}`}
                            onChange={(e) =>
                              handleUpdateExercise(ex.clientId, {
                                targetSets: clampInt(e.target.value, ex.targetSets, 1, 20),
                              })
                            }
                            className="w-full text-center rounded-lg py-1.5 text-sm font-bold kinetic-number focus-ring [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            style={{
                              minHeight: 36,
                              background: 'var(--fs-surface-2)',
                              border: '1px solid var(--color-border)',
                              color: 'var(--fs-heading)',
                            }}
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span style={{ fontSize: 11, color: 'var(--fs-muted)' }}>חזרות</span>
                          <input
                            type="number"
                            min={1}
                            max={100}
                            dir="ltr"
                            value={ex.targetReps}
                            aria-label={`חזרות עבור ${ex.exerciseName}`}
                            onChange={(e) =>
                              handleUpdateExercise(ex.clientId, {
                                targetReps: clampInt(e.target.value, ex.targetReps, 1, 100),
                              })
                            }
                            className="w-full text-center rounded-lg py-1.5 text-sm font-bold kinetic-number focus-ring [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            style={{
                              minHeight: 36,
                              background: 'var(--fs-surface-2)',
                              border: '1px solid var(--color-border)',
                              color: 'var(--fs-heading)',
                            }}
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span style={{ fontSize: 11, color: 'var(--fs-muted)' }}>
                            מנוחה (שנ׳)
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={600}
                            step={15}
                            dir="ltr"
                            value={ex.restSeconds}
                            aria-label={`מנוחה בשניות עבור ${ex.exerciseName}`}
                            onChange={(e) =>
                              handleUpdateExercise(ex.clientId, {
                                restSeconds: clampInt(e.target.value, ex.restSeconds, 0, 600),
                              })
                            }
                            className="w-full text-center rounded-lg py-1.5 text-sm font-bold kinetic-number focus-ring [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            style={{
                              minHeight: 36,
                              background: 'var(--fs-surface-2)',
                              border: '1px solid var(--color-border)',
                              color: 'var(--fs-heading)',
                            }}
                          />
                        </label>
                      </div>
                    )}
                  </m.div>
                );
              })}
            </div>
          )}

          {/* Add Exercise button */}
          <m.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={openPicker}
            className="w-full flex items-center justify-center gap-2 focus-ring"
            style={{
              minHeight: 48,
              border: '1.5px dashed var(--color-border-strong)',
              color: 'var(--fs-heading)',
              fontFamily: 'var(--font-display)',
              fontSize: '14px',
              fontWeight: 600,
              background: 'transparent',
              borderRadius: 12,
              cursor: 'pointer',
            }}
          >
            <Plus size={16} />
            {exercises.length === 0 ? 'הוספת תרגיל ראשון' : 'הוספת תרגילים נוספים'}
          </m.button>
        </div>

        {/* Multi-select Exercise Picker Overlay */}
        <AnimatePresence>
          {showExercisePicker && (
            <m.div
              initial={{ gridTemplateRows: '0fr', opacity: 0 }}
              animate={{ gridTemplateRows: '1fr', opacity: 1 }}
              exit={{ gridTemplateRows: '0fr', opacity: 0 }}
              transition={pickerTransition}
              className="grid overflow-hidden rounded-xl"
              style={{
                background: 'var(--fs-surface)',
                border: '1px solid var(--color-border)',
              }}
            >
              <div style={{ minHeight: 0, overflow: 'hidden' }}>
                <div className="p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontSize: '14px',
                        fontWeight: 700,
                        color: 'var(--fs-ink)',
                      }}
                    >
                      בחרו תרגיל
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-pressed={keepPickerOpen}
                        onClick={() => setKeepPickerOpen((v) => !v)}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors focus-ring"
                        style={{
                          minHeight: 36,
                          background: keepPickerOpen
                            ? 'color-mix(in srgb, var(--fs-accent) 18%, var(--fs-surface))'
                            : 'var(--fs-surface-2)',
                          color: keepPickerOpen ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
                          border: keepPickerOpen
                            ? '1px solid var(--fs-accent)'
                            : '1px solid var(--color-border)',
                          cursor: 'pointer',
                        }}
                      >
                        הוספה רציפה
                      </button>
                      <button
                        type="button"
                        onClick={closePicker}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold focus-ring"
                        style={{
                          minHeight: 36,
                          background: 'var(--fs-surface-2)',
                          color: 'var(--fs-heading)',
                          border: 'none',
                          cursor: 'pointer',
                        }}
                      >
                        סגירה
                      </button>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={exerciseSearch}
                    onChange={(e) => setExerciseSearch(e.target.value)}
                    placeholder="חפשו תרגיל…"
                    aria-label="חיפוש תרגיל"
                    className="focus-ring"
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      fontSize: '14px',
                      background: 'var(--fs-surface-2)',
                      border: '1px solid var(--color-border)',
                      borderRadius: 12,
                      color: 'var(--fs-ink)',
                      fontFamily: 'var(--font-body)',
                    }}
                  />

                  {/* Muscle-group quick filter pills */}
                  <div
                    className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5"
                    style={{ scrollbarWidth: 'none' }}
                  >
                    {MUSCLE_FILTERS.map((mFilter) => {
                      const active = muscleFilter === mFilter.key;
                      return (
                        <button
                          key={mFilter.key}
                          type="button"
                          onClick={() => setMuscleFilter(mFilter.key)}
                          className="px-2.5 py-1 rounded-lg text-xs font-semibold shrink-0 transition-colors focus-ring"
                          style={{
                            minHeight: 32,
                            background: active ? 'var(--fs-accent)' : 'var(--fs-surface-2)',
                            color: active ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
                            border: 'none',
                            cursor: 'pointer',
                          }}
                        >
                          {mFilter.label}
                        </button>
                      );
                    })}
                  </div>

                  <div
                    className="flex flex-col gap-1 max-h-[220px] overflow-y-auto"
                    style={{
                      scrollbarWidth: 'thin',
                      scrollbarColor: 'var(--fs-surface-2) transparent',
                    }}
                  >
                    {filteredExercises.length === 0 && (
                      <p
                        style={{
                          fontFamily: 'var(--font-body)',
                          fontSize: '13px',
                          color: 'var(--fs-muted)',
                          textAlign: 'center',
                          padding: '16px',
                        }}
                      >
                        אין תרגיל בשם הזה. נסו שם אחר או שנו סינון.
                      </p>
                    )}
                    {filteredExercises.map((ex) => {
                      const count = addedCounts.get(ex.id) ?? addedCounts.get(ex.name || '') ?? 0;
                      return (
                        <m.button
                          key={ex.id}
                          type="button"
                          whileTap={{ scale: 0.98 }}
                          onClick={() => handleAddExercise(ex)}
                          className="w-full text-start px-3 flex items-center justify-between hover:bg-[var(--fs-surface-2)] focus-ring transition-colors"
                          style={{
                            minHeight: 44,
                            fontFamily: 'var(--font-body)',
                            fontSize: '14px',
                            fontWeight: 600,
                            color: 'var(--fs-ink)',
                            background:
                              count > 0
                                ? 'color-mix(in srgb, var(--fs-accent) 10%, transparent)'
                                : 'transparent',
                            border: 'none',
                            borderRadius: 12,
                            cursor: 'pointer',
                          }}
                        >
                          <span className="truncate">{ex.name || 'תרגיל'}</span>
                          {count > 0 ? (
                            <span
                              className="inline-flex items-center gap-1 text-xs font-bold shrink-0"
                              style={{ color: 'var(--fs-accent-text)' }}
                            >
                              <Check size={14} strokeWidth={3} aria-hidden="true" />
                              {count > 1 ? `×${count}` : 'נוסף'}
                            </span>
                          ) : (
                            <Plus size={14} style={{ color: 'var(--fs-heading)', flexShrink: 0 }} />
                          )}
                        </m.button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </m.div>
          )}
        </AnimatePresence>

        {exercises.length > 0 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 16px',
              background: 'var(--fs-surface-2)',
              borderRadius: 12,
            }}
          >
            <span
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: '12px',
                fontWeight: 600,
                color: 'var(--fs-muted)',
              }}
            >
              זמן משוער
            </span>
            <span
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 600,
                fontSize: '18px',
                color: 'var(--fs-accent-text)',
              }}
            >
              <span dir="ltr">~{estimatedMinutes}</span> דק׳
            </span>
          </div>
        )}

        <m.button
          type="submit"
          disabled={isSubmitting}
          whileTap={{ scale: isSubmitting ? 1 : 0.98 }}
          className="start-workout-btn"
          style={{
            opacity: isSubmitting ? 0.5 : 1,
            cursor: isSubmitting ? 'not-allowed' : 'pointer',
          }}
        >
          {isSubmitting ? (
            <span
              style={{
                width: '20px',
                height: '20px',
                border: '2px solid color-mix(in srgb, var(--color-ink-on-accent) 30%, transparent)',
                borderTopColor: 'var(--color-ink-on-accent)',
                borderRadius: 999,
                display: 'inline-block',
                animation: 'spin 0.8s linear infinite',
              }}
            />
          ) : (
            <>{isEditing ? 'שמירת תבנית' : 'יצירת תבנית'}</>
          )}
        </m.button>
      </form>
    </Sheet>
  );
}
