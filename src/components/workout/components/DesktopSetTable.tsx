import {
  Check,
  Flame,
  Plus,
  RotateCcw,
  SkipForward,
  Trash2,
  TrendingDown,
  Zap,
} from 'lucide-react';
import { memo, useEffect, useMemo, useReducer, useRef } from 'react';
import type { Exercise, SetTechnique, WorkoutSet } from '../../../types';
import { isBarbellExercise } from '../../../utils/plateCalculator';
import { splitExerciseName } from '../core/exerciseDisplayName';
import AnimatedCheckmark from './AnimatedCheckmark';

const RPE_OPTIONS = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10] as const;
const EMPTY_SETS: WorkoutSet[] = [];
const EMPTY_KEY_SET: ReadonlySet<string> = new Set();

interface JustCompletedState {
  exerciseId: string | undefined;
  keys: ReadonlySet<string>;
}

type JustCompletedAction =
  | { type: 'mark'; exerciseId: string | undefined; keys: string[] }
  | { type: 'clear' };

function justCompletedReducer(
  state: JustCompletedState,
  action: JustCompletedAction
): JustCompletedState {
  if (action.type === 'mark') {
    return { exerciseId: action.exerciseId, keys: new Set(action.keys) };
  }
  return state.keys.size === 0 ? state : { exerciseId: state.exerciseId, keys: EMPTY_KEY_SET };
}

export interface DesktopSetTableProps {
  exercise: Exercise;
  activeSetIndex: number;
  previousSets?: WorkoutSet[];
  weightIncrement: number;
  isExerciseComplete: boolean;
  showLoadColumn: boolean;
  /** Optional suggested working weight (progression target) so warmup ramp works before set 1 is typed. */
  suggestedWeight?: number;
  /** Optional resolved equipment key for barbell warmup threshold. */
  equipment?: string;
  onUpdateActiveSet: (field: 'weight' | 'reps', value: number) => void;
  onEditSet: (setIndex: number, updates: Partial<WorkoutSet>) => void;
  onCompleteActiveSet: () => void;
  onAddSet?: () => void;
  onDeleteSet?: (setIndex: number) => void;
  onUndo?: () => void;
  onSkipSet?: () => void;
  onToggleTechnique?: (technique: SetTechnique, value: boolean) => void;
  onAddWarmupRamp?: (workingWeight: number) => void;
}

/**
 * Full-width keyboard-first live set table for desktop active workouts (>= 1024px).
 * Displays all sets of the current exercise at once so lifters can type weights,
 * reps, and RPE directly with Tab/Enter, click previous values to copy them,
 * mark warmup/drop/failure tags, and edit completed sets inline without opening modals.
 */
export const DesktopSetTable = memo(function DesktopSetTable({
  exercise,
  activeSetIndex,
  previousSets,
  weightIncrement,
  isExerciseComplete,
  showLoadColumn,
  suggestedWeight,
  equipment,
  onUpdateActiveSet,
  onEditSet,
  onCompleteActiveSet,
  onAddSet,
  onDeleteSet,
  onUndo,
  onSkipSet,
  onToggleTechnique,
  onAddWarmupRamp,
}: DesktopSetTableProps) {
  const sets = exercise.sets ?? EMPTY_SETS;
  const repsRefs = useRef<Array<HTMLInputElement | null>>([]);
  const prevCompletedRef = useRef<Set<string> | null>(null);
  const prevExerciseIdRef = useRef<string | undefined>(exercise.id);
  const [justCompleted, dispatchJustCompleted] = useReducer(justCompletedReducer, {
    exerciseId: exercise.id,
    keys: EMPTY_KEY_SET,
  });
  const justCompletedKeys =
    justCompleted.exerciseId === exercise.id ? justCompleted.keys : EMPTY_KEY_SET;

  useEffect(() => {
    const currentCompleted = new Set<string>();
    for (let i = 0; i < sets.length; i++) {
      const s = sets[i];
      if (s?.completedAt) currentCompleted.add(s.id || String(i));
    }

    if (prevExerciseIdRef.current !== exercise.id || prevCompletedRef.current === null) {
      prevExerciseIdRef.current = exercise.id;
      prevCompletedRef.current = currentCompleted;
      return undefined;
    }

    const newlyDone: string[] = [];
    for (const key of currentCompleted) {
      if (!prevCompletedRef.current.has(key)) newlyDone.push(key);
    }
    prevCompletedRef.current = currentCompleted;

    if (newlyDone.length === 0) return undefined;

    dispatchJustCompleted({ type: 'mark', exerciseId: exercise.id, keys: newlyDone });
    const timer = window.setTimeout(() => {
      dispatchJustCompleted({ type: 'clear' });
    }, 320);
    return () => window.clearTimeout(timer);
  }, [exercise.id, sets]);
  const activeSet = sets[activeSetIndex];
  const completedCount = sets.filter((s) => s.completedAt).length;
  const exerciseVolume = sets.reduce(
    (sum, s) => (s.completedAt && !s.isWarmup ? sum + (s.weight || 0) * (s.reps || 0) : sum),
    0
  );
  // Previous working sets only (guards against legacy warmups/skipped sets so
  // working set #1 always aligns with previous working set #1 — WS-CRIT-04).
  const workingPreviousSets = useMemo(
    () => previousSets?.filter((s) => !s.isWarmup && !s.skipped),
    [previousSets]
  );
  const hasWarmups = sets.some((s) => s.isWarmup);
  const effectiveWorkingWeight =
    (activeSet?.weight ?? 0) || suggestedWeight || workingPreviousSets?.[0]?.weight || 0;
  const minWarmupWeight = isBarbellExercise({
    name: exercise.name,
    equipment: equipment ?? exercise.equipment,
  })
    ? 40
    : 20;

  let workingNumber = 0;

  const handleFieldChange = (setIdx: number, field: 'weight' | 'reps', rawValue: string) => {
    const parsed = rawValue === '' ? 0 : Number.parseFloat(rawValue);
    const safeVal = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    if (setIdx === activeSetIndex && !sets[setIdx]?.completedAt) {
      onUpdateActiveSet(field, safeVal);
    } else {
      onEditSet(setIdx, { [field]: safeVal });
    }
  };

  const handleCopyPrevious = (setIdx: number, prev: WorkoutSet) => {
    const updates: Partial<WorkoutSet> = {};
    if (typeof prev.weight === 'number' && prev.weight > 0) updates.weight = prev.weight;
    if (typeof prev.reps === 'number' && prev.reps > 0) updates.reps = prev.reps;
    if (Object.keys(updates).length === 0) return;

    if (setIdx === activeSetIndex && !sets[setIdx]?.completedAt) {
      if (updates.weight !== undefined) onUpdateActiveSet('weight', updates.weight);
      if (updates.reps !== undefined) onUpdateActiveSet('reps', updates.reps);
    } else {
      onEditSet(setIdx, updates);
    }
  };

  const cycleSetBadge = (setIdx: number, s: WorkoutSet) => {
    if (setIdx === activeSetIndex && onToggleTechnique && !s.completedAt) {
      if (s.isWarmup) {
        onToggleTechnique('warmup', false);
        onToggleTechnique('dropSet', true);
      } else if (s.isDropSet) {
        onToggleTechnique('dropSet', false);
        onToggleTechnique('failure', true);
      } else if (s.isFailure) {
        onToggleTechnique('failure', false);
      } else {
        onToggleTechnique('warmup', true);
      }
      return;
    }

    // For non-active rows, toggle warmup/drop/failure via onEditSet
    if (s.isWarmup) {
      onEditSet(setIdx, { isWarmup: false, isDropSet: true, isFailure: false });
    } else if (s.isDropSet) {
      onEditSet(setIdx, { isWarmup: false, isDropSet: false, isFailure: true });
    } else if (s.isFailure) {
      onEditSet(setIdx, { isWarmup: false, isDropSet: false, isFailure: false });
    } else {
      onEditSet(setIdx, { isWarmup: true, isDropSet: false, isFailure: false });
    }
  };

  return (
    <div
      className="flex flex-col gap-3"
      style={{
        background: 'var(--fs-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-xl)',
        boxShadow: 'var(--shadow-card)',
        overflow: 'hidden',
      }}
    >
      <div className="overflow-x-auto">
        <table
          className="w-full border-collapse"
          aria-label={`טבלת סטים עבור ${splitExerciseName(exercise.name).primary}`}
        >
          <thead>
            <tr
              style={{
                borderBottom: '1px solid var(--color-separator)',
                background: 'var(--fs-surface-2)',
              }}
            >
              <th
                scope="col"
                className="py-2.5 ps-4 pe-2 text-start"
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  fontWeight: 700,
                  color: 'var(--fs-muted)',
                  width: 84,
                }}
              >
                סט
              </th>
              <th
                scope="col"
                className="py-2.5 px-2 text-start"
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  fontWeight: 700,
                  color: 'var(--fs-muted)',
                  width: 140,
                }}
              >
                אימון קודם
              </th>
              {showLoadColumn && (
                <th
                  scope="col"
                  className="py-2.5 px-2 text-center"
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 12,
                    fontWeight: 700,
                    color: 'var(--fs-muted)',
                  }}
                >
                  משקל (ק״ג)
                </th>
              )}
              <th
                scope="col"
                className="py-2.5 px-2 text-center"
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  fontWeight: 700,
                  color: 'var(--fs-muted)',
                }}
              >
                חזרות
              </th>
              <th
                scope="col"
                className="py-2.5 px-2 text-center text-xs font-bold w-24"
                style={{
                  fontFamily: 'var(--font-mono)',
                  color: 'var(--fs-muted)',
                }}
              >
                RPE
              </th>
              <th
                scope="col"
                className="py-2.5 ps-2 pe-4 text-end align-middle"
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 12,
                  fontWeight: 700,
                  color: 'var(--fs-muted)',
                  width: 148,
                }}
              >
                סטטוס
              </th>
            </tr>
          </thead>

          <tbody>
            {sets.map((s, idx) => {
              const isActive = !isExerciseComplete && idx === activeSetIndex;
              const isCompleted = Boolean(s.completedAt);
              // Map working sets by 0-based working-set index (ignoring warmups)
              // so prepended warmups never shift or pollute ghost previous sets.
              const workingIdx = s.isWarmup ? -1 : workingNumber;
              if (!s.isWarmup) workingNumber += 1;
              const prev = workingIdx >= 0 ? workingPreviousSets?.[workingIdx] : undefined;
              const hasPrev = Boolean(prev && ((prev.weight ?? 0) > 0 || (prev.reps ?? 0) > 0));
              const setDisplayNum = s.isWarmup ? 'ח' : String(workingNumber);

              const typeBadge = s.isWarmup
                ? { label: 'חימום', icon: Flame, tone: 'var(--fs-warn)' }
                : s.isDropSet
                  ? { label: 'דרופ', icon: TrendingDown, tone: 'var(--fs-accent-text)' }
                  : s.isFailure
                    ? { label: 'כשל', icon: Zap, tone: 'var(--color-error)' }
                    : null;

              const setKey = s.id || String(idx);
              const isJustCompleted = isCompleted && justCompletedKeys.has(setKey);

              return (
                <tr
                  key={setKey}
                  className={`group transition-colors${isActive ? '' : ' workout-desktop-row'}`}
                  style={{
                    borderBottom:
                      idx < sets.length - 1 ? '1px solid var(--color-separator)' : 'none',
                    background: isActive
                      ? 'color-mix(in srgb, var(--fs-accent) 10%, var(--fs-surface))'
                      : isCompleted
                        ? 'color-mix(in srgb, var(--fs-accent) 4%, var(--fs-surface))'
                        : 'transparent',
                  }}
                >
                  {/* Set # / Type toggle */}
                  <td
                    className="py-2.5 ps-4 pe-2 align-middle"
                    style={{
                      borderInlineStart: isActive
                        ? '3px solid var(--fs-accent)'
                        : '3px solid transparent',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => cycleSetBadge(idx, s)}
                      title="לחיצה להחלפת סוג הסט (עבודה / חימום / דרופ / כשל)"
                      aria-label={`סט ${idx + 1}${typeBadge ? ` (${typeBadge.label})` : ''} — לחיצה לשינוי סוג הסט`}
                      className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 min-h-[38px] min-w-[38px] rounded-lg border-0 cursor-pointer text-xs font-bold transition-[background-color,transform] duration-150 hover:bg-[var(--fs-surface-2)] active:scale-95 motion-reduce:active:scale-100 focus-ring whitespace-nowrap"
                      style={{
                        background: isActive ? 'var(--fs-heading)' : 'var(--fs-surface-2)',
                        color: isActive
                          ? 'var(--fs-surface)'
                          : typeBadge
                            ? typeBadge.tone
                            : 'var(--fs-ink)',
                        fontFamily: typeBadge ? 'var(--font-body)' : 'var(--font-mono)',
                      }}
                    >
                      {typeBadge ? (
                        <>
                          <typeBadge.icon size={13} aria-hidden="true" />
                          <span>{typeBadge.label}</span>
                        </>
                      ) : (
                        <span dir="ltr" className="kinetic-number">
                          {setDisplayNum}
                        </span>
                      )}
                    </button>
                  </td>

                  {/* Previous value — clickable 1-tap fill */}
                  <td className="py-2.5 px-2 align-middle">
                    {hasPrev && prev ? (
                      <button
                        type="button"
                        onClick={() => handleCopyPrevious(idx, prev)}
                        title="לחיצה להעתקת הערכים מהאימון הקודם"
                        aria-label={`העתקת אימון קודם לסט ${idx + 1}: ${prev.weight ?? 0} ק״ג כפול ${prev.reps ?? 0}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[38px] rounded-lg bg-transparent cursor-pointer text-xs font-semibold transition-[background-color,border-color,transform] duration-150 hover:bg-[var(--fs-surface-2)] active:scale-[0.98] motion-reduce:active:scale-100 focus-ring whitespace-nowrap"
                        style={{
                          border: '1px solid var(--color-border)',
                          color: 'var(--fs-muted)',
                          fontFamily: 'var(--font-mono)',
                        }}
                      >
                        <span dir="ltr" className="kinetic-number">
                          {prev.weight ? `${prev.weight}` : '-'} × {prev.reps ?? '-'}
                        </span>
                      </button>
                    ) : (
                      <span className="text-xs" style={{ color: 'var(--fs-muted)' }}>
                        -
                      </span>
                    )}
                  </td>

                  {/* Weight direct numeric input */}
                  {showLoadColumn && (
                    <td className="py-2.5 px-2 text-center align-middle">
                      <input
                        type="number"
                        inputMode="decimal"
                        dir="ltr"
                        min={0}
                        step={weightIncrement}
                        value={s.weight ? String(s.weight) : ''}
                        placeholder={prev?.weight ? String(prev.weight) : '0'}
                        aria-label={`משקל לסט ${idx + 1} בקילוגרמים`}
                        onChange={(e) => handleFieldChange(idx, 'weight', e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                            e.preventDefault();
                            repsRefs.current[idx]?.focus();
                            repsRefs.current[idx]?.select();
                          }
                        }}
                        className="w-24 text-center rounded-xl px-2.5 py-2 kinetic-number focus-ring transition-colors [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        style={{
                          minHeight: 42,
                          background: isActive ? 'var(--fs-bg)' : 'var(--fs-surface-2)',
                          border: isActive
                            ? '1.5px solid color-mix(in srgb, var(--fs-accent) 60%, var(--color-border))'
                            : '1px solid var(--color-border)',
                          color: 'var(--fs-heading)',
                          fontFamily: 'var(--font-display)',
                          fontSize: 16,
                          fontWeight: 700,
                        }}
                      />
                    </td>
                  )}

                  {/* Reps direct numeric input */}
                  <td className="py-2.5 px-2 text-center align-middle">
                    <input
                      ref={(el) => {
                        repsRefs.current[idx] = el;
                      }}
                      type="number"
                      inputMode="numeric"
                      dir="ltr"
                      min={0}
                      step={1}
                      value={s.reps ? String(s.reps) : ''}
                      placeholder={prev?.reps ? String(prev.reps) : '0'}
                      aria-label={`חזרות לסט ${idx + 1}`}
                      onChange={(e) => handleFieldChange(idx, 'reps', e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && isActive) {
                          e.preventDefault();
                          onCompleteActiveSet();
                        }
                      }}
                      className="w-20 text-center rounded-xl px-2.5 py-2 kinetic-number focus-ring transition-colors [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      style={{
                        minHeight: 42,
                        background: isActive ? 'var(--fs-bg)' : 'var(--fs-surface-2)',
                        border: isActive
                          ? '1.5px solid color-mix(in srgb, var(--fs-accent) 60%, var(--color-border))'
                          : '1px solid var(--color-border)',
                        color: 'var(--fs-heading)',
                        fontFamily: 'var(--font-display)',
                        fontSize: 16,
                        fontWeight: 700,
                      }}
                    />
                  </td>

                  {/* RPE select */}
                  <td className="py-2.5 px-2 text-center align-middle">
                    <select
                      dir="ltr"
                      aria-label={`דירוג מאמץ RPE לסט ${idx + 1}`}
                      value={s.rpe ? String(s.rpe) : ''}
                      onChange={(e) => {
                        const val = e.target.value ? Number.parseFloat(e.target.value) : null;
                        onEditSet(idx, { rpe: val });
                      }}
                      className="rounded-xl px-2 py-1.5 min-h-[42px] min-w-[64px] text-center text-[12.5px] font-semibold cursor-pointer focus-ring"
                      style={{
                        background: 'var(--fs-surface-2)',
                        border: '1px solid var(--color-border)',
                        color: s.rpe ? 'var(--fs-heading)' : 'var(--fs-muted)',
                        fontFamily: 'var(--font-mono)',
                      }}
                    >
                      <option value="">-</option>
                      {RPE_OPTIONS.map((r) => (
                        <option key={r} value={String(r)}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </td>

                  {/* Status / Complete / Delete */}
                  <td className="py-2.5 ps-2 pe-4 text-end align-middle">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      {isCompleted ? (
                        <span
                          className={`relative inline-flex items-center justify-center rounded-xl${
                            isJustCompleted ? ' workout-check-badge--just-completed' : ''
                          }`}
                          aria-label={`סט ${idx + 1} הושלם`}
                          style={{
                            width: 40,
                            height: 40,
                            background: 'var(--fs-accent)',
                            color: 'var(--color-ink-on-accent)',
                          }}
                        >
                          <AnimatedCheckmark
                            size={17}
                            strokeWidth={3}
                            animate={isJustCompleted}
                            pulse={isJustCompleted}
                          />
                        </span>
                      ) : isActive ? (
                        <button
                          type="button"
                          onClick={onCompleteActiveSet}
                          aria-label={`סימון סט ${idx + 1} כהושלם`}
                          title="סיום סט (Enter או Ctrl+Enter)"
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 min-h-[40px] rounded-full border-0 cursor-pointer text-[13px] font-bold whitespace-nowrap transition-[transform,filter] duration-150 hover:brightness-[0.97] active:scale-95 motion-reduce:active:scale-100 focus-ring"
                          style={{
                            background: 'var(--fs-accent)',
                            color: 'var(--color-ink-on-accent)',
                            fontFamily: 'var(--font-body)',
                            boxShadow:
                              '0 4px 12px color-mix(in srgb, var(--fs-accent) 26%, transparent)',
                          }}
                        >
                          <Check size={15} strokeWidth={3} aria-hidden="true" />
                          <span>בוצע</span>
                        </button>
                      ) : (
                        <span
                          className="size-10 inline-flex items-center justify-center rounded-xl text-xs"
                          aria-label={`סט ${idx + 1} ממתין`}
                          style={{
                            background: 'var(--fs-surface-2)',
                            color: 'var(--fs-muted)',
                          }}
                        >
                          -
                        </span>
                      )}

                      {onDeleteSet && sets.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onDeleteSet(idx)}
                          aria-label={`מחיקת סט ${idx + 1}`}
                          className="opacity-0 group-hover:opacity-100 focus:opacity-100 inline-flex items-center justify-center rounded-lg hover:bg-[var(--color-error-muted)] active:scale-95 motion-reduce:active:scale-100 transition-opacity focus-ring"
                          style={{
                            width: 36,
                            height: 36,
                            color: 'var(--color-error)',
                            background: 'transparent',
                            border: 'none',
                            cursor: 'pointer',
                          }}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Table Footer Controls */}
      <div
        className="px-4 py-3 flex flex-wrap items-center justify-between gap-2"
        style={{
          borderTop: '1px solid var(--color-separator)',
          background: 'var(--fs-surface-2)',
        }}
      >
        <div className="flex flex-wrap items-center gap-2">
          {onAddSet && (
            <button
              type="button"
              onClick={onAddSet}
              className="inline-flex items-center gap-1.5 px-3.5 rounded-xl font-semibold whitespace-nowrap transition-[background-color,transform] duration-150 hover:bg-[var(--fs-surface)] active:scale-[0.98] motion-reduce:active:scale-100 focus-ring"
              style={{
                minHeight: 44,
                background: 'var(--fs-surface)',
                border: '1px solid var(--color-border)',
                color: 'var(--fs-heading)',
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              <Plus size={15} aria-hidden="true" />
              הוספת סט
            </button>
          )}

          {onAddWarmupRamp &&
            !isExerciseComplete &&
            !hasWarmups &&
            effectiveWorkingWeight >= minWarmupWeight && (
              <button
                type="button"
                onClick={() => onAddWarmupRamp(effectiveWorkingWeight)}
                className="inline-flex items-center gap-1.5 px-3 rounded-xl font-semibold whitespace-nowrap transition-[background-color,transform] duration-150 hover:bg-[var(--fs-surface)] active:scale-[0.98] motion-reduce:active:scale-100 focus-ring"
                style={{
                  minHeight: 44,
                  background: 'transparent',
                  border: '1px solid var(--color-border)',
                  color: 'var(--fs-ink-muted)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 12.5,
                  cursor: 'pointer',
                }}
              >
                <Flame size={14} style={{ color: 'var(--fs-warn)' }} aria-hidden="true" />
                <span>
                  חימום אוטומטי (מתוך{' '}
                  <span dir="ltr" className="kinetic-number">
                    {effectiveWorkingWeight}
                  </span>{' '}
                  ק״ג)
                </span>
              </button>
            )}

          {activeSet?.isWarmup && !isExerciseComplete && onSkipSet && (
            <button
              type="button"
              onClick={onSkipSet}
              className="inline-flex items-center gap-1.5 px-3 rounded-xl font-semibold whitespace-nowrap transition-[background-color,transform] duration-150 hover:bg-[var(--fs-surface)] active:scale-[0.98] motion-reduce:active:scale-100 focus-ring"
              style={{
                minHeight: 44,
                background: 'transparent',
                border: '1px dashed color-mix(in srgb, var(--fs-accent) 45%, var(--color-border))',
                color: 'var(--fs-accent-text)',
                fontFamily: 'var(--font-body)',
                fontSize: 12.5,
                cursor: 'pointer',
              }}
            >
              <SkipForward size={14} aria-hidden="true" />
              דילוג על סט החימום
            </button>
          )}
        </div>

        <div className="flex items-center gap-3">
          {exerciseVolume > 0 && (
            <span
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap"
              style={{
                background: 'var(--fs-surface)',
                border: '1px solid var(--color-border)',
                color: 'var(--fs-muted)',
                fontFamily: 'var(--font-body)',
              }}
            >
              <span>נפח תרגיל:</span>
              <span
                className="font-bold"
                style={{ color: 'var(--fs-heading)', fontFamily: 'var(--font-display)' }}
              >
                <span dir="ltr" className="kinetic-number">
                  {Math.round(exerciseVolume).toLocaleString()}
                </span>{' '}
                ק״ג
              </span>
            </span>
          )}
          {completedCount > 0 && onUndo && (
            <button
              type="button"
              onClick={onUndo}
              className="inline-flex items-center gap-1.5 px-3 rounded-full font-medium whitespace-nowrap transition-[background-color,transform] duration-150 hover:bg-[var(--fs-surface)] active:scale-95 motion-reduce:active:scale-100 focus-ring"
              style={{
                minHeight: 44,
                background: 'transparent',
                border: 'none',
                color: 'var(--fs-muted)',
                fontFamily: 'var(--font-body)',
                fontSize: 12.5,
                cursor: 'pointer',
              }}
            >
              <RotateCcw size={14} aria-hidden="true" />
              ביטול סט אחרון
            </button>
          )}
        </div>
      </div>
    </div>
  );
});

export default DesktopSetTable;
