import { ArrowDown, ArrowUp, Check, Link2, Plus, Trash2 } from 'lucide-react';
import { memo, useMemo } from 'react';
import { translateMuscle } from '../../../constants/muscleNames';
import type { Exercise } from '../../../types';
import { splitExerciseName } from '../core/exerciseDisplayName';
import type { SupersetGroup } from '../core/workoutTypes';

export interface DesktopExerciseRailProps {
  exercises: Exercise[];
  currentExerciseIndex: number;
  totalVolume: number;
  completedSetsCount: number;
  totalSetsCount: number;
  supersetGroups: SupersetGroup[];
  onSelectExercise: (index: number) => void;
  onAddExercise: () => void;
  onReorderExercises: (newOrder: Exercise[]) => void;
  onRemoveExercise: (index: number) => void;
}

/**
 * Persistent inline-start exercise outline rail for desktop active workouts (>= 1024px).
 * Gives desktop lifters a constant overview of the whole session: completed sets,
 * volume, superset links, one-click jumping, and inline reorder/remove without
 * having to open the mobile drawer.
 */
export const DesktopExerciseRail = memo(function DesktopExerciseRail({
  exercises,
  currentExerciseIndex,
  totalVolume,
  completedSetsCount,
  totalSetsCount,
  supersetGroups,
  onSelectExercise,
  onAddExercise,
  onReorderExercises,
  onRemoveExercise,
}: DesktopExerciseRailProps) {
  const supersetIds = useMemo(() => {
    const map = new Map<string, number>();
    supersetGroups.forEach((group, idx) => {
      for (const id of group.exercises) map.set(id, idx + 1);
    });
    return map;
  }, [supersetGroups]);

  const moveExercise = (from: number, to: number) => {
    if (to < 0 || to >= exercises.length || from === to) return;
    const next = [...exercises];
    const [moved] = next.splice(from, 1);
    if (!moved) return;
    next.splice(to, 0, moved);
    onReorderExercises(next);
  };

  const overallProgressPct =
    totalSetsCount > 0 ? Math.min(100, Math.round((completedSetsCount / totalSetsCount) * 100)) : 0;

  return (
    <aside
      aria-label="רשימת תרגילים באימון"
      className="hidden lg:flex flex-col shrink-0 w-[304px] xl:w-[344px] min-h-0"
      style={{
        background: 'var(--fs-surface)',
        borderInlineEnd: '1px solid var(--color-border)',
      }}
    >
      {/* Session summary strip */}
      <div
        className="px-4 py-4 shrink-0 flex flex-col gap-2.5"
        style={{ borderBottom: '1px solid var(--color-separator)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <h2
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 15,
              fontWeight: 700,
              color: 'var(--fs-heading)',
              margin: 0,
            }}
          >
            תרגילי האימון
          </h2>
          <span
            className="text-xs font-bold px-2.5 py-0.5 rounded-full"
            style={{
              background:
                overallProgressPct >= 100
                  ? 'color-mix(in srgb, var(--fs-accent) 18%, transparent)'
                  : 'var(--fs-surface-2)',
              color: overallProgressPct >= 100 ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
              fontFamily: 'var(--font-body)',
            }}
          >
            <span dir="ltr" className="kinetic-number">
              {completedSetsCount}/{totalSetsCount}
            </span>{' '}
            סטים
          </span>
        </div>

        {/* Overall workout completion progress bar (GPU scaleX) */}
        <div
          aria-hidden="true"
          className="h-1.5 rounded-full overflow-hidden"
          style={{ background: 'var(--fs-surface-2)' }}
        >
          <div
            style={{
              width: '100%',
              height: '100%',
              background: 'linear-gradient(90deg, var(--fs-accent), var(--fs-accent-2))',
              borderRadius: 999,
              transform: `scaleX(${overallProgressPct / 100})`,
              transformOrigin: 'var(--progress-fill-origin-inline-start)',
              transition: 'transform 280ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />
        </div>

        <div
          className="flex items-center justify-between text-xs"
          style={{ color: 'var(--fs-muted)' }}
        >
          <span>נפח מצטבר</span>
          <span
            className="font-bold"
            style={{
              color: 'var(--fs-heading)',
              fontFamily: 'var(--font-display)',
              fontSize: 13.5,
            }}
          >
            <span dir="ltr" className="kinetic-number">
              {totalVolume > 0 ? Math.round(totalVolume).toLocaleString() : '0'}
            </span>{' '}
            ק״ג
          </span>
        </div>
      </div>

      {/* Scrollable exercise queue */}
      <div className="flex-1 overflow-y-auto p-2.5 flex flex-col gap-1.5">
        {exercises.map((ex, idx) => {
          const sets = ex.sets ?? [];
          const done = sets.filter((s) => s.completedAt).length;
          const total = sets.length;
          const isDone = total > 0 && done >= total;
          const isCurrent = idx === currentExerciseIndex;
          const supersetNum = ex.id ? supersetIds.get(ex.id) : undefined;
          const muscleLabel = ex.muscleGroup ? translateMuscle(ex.muscleGroup) : '';
          const progressPct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
          const parsedName = splitExerciseName(ex.name);

          return (
            <div
              key={ex.id || `${ex.name}-${idx}`}
              className="group relative rounded-xl transition-[background-color,border-color,box-shadow] duration-150 hover:bg-[var(--fs-surface-2)]/70"
              style={{
                background: isCurrent
                  ? 'color-mix(in srgb, var(--fs-accent) 12%, var(--fs-surface))'
                  : undefined,
                border: isCurrent
                  ? '1px solid color-mix(in srgb, var(--fs-accent) 34%, transparent)'
                  : '1px solid transparent',
                boxShadow: isCurrent ? 'var(--elevation-1)' : 'none',
              }}
            >
              {isCurrent && (
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    insetInlineStart: 0,
                    top: 10,
                    bottom: 10,
                    width: 3,
                    borderRadius: 999,
                    background: 'var(--fs-accent)',
                  }}
                />
              )}

              <button
                type="button"
                onClick={() => onSelectExercise(idx)}
                aria-current={isCurrent ? 'step' : undefined}
                className="w-full text-start px-3 py-2.5 flex items-start gap-2.5 rounded-xl focus-ring"
                style={{
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                {/* Index / Done badge */}
                <span
                  aria-hidden="true"
                  className="shrink-0 mt-0.5 flex items-center justify-center rounded-lg font-bold"
                  style={{
                    width: 26,
                    height: 26,
                    fontSize: 12,
                    fontFamily: 'var(--font-mono)',
                    background: isDone
                      ? 'var(--fs-accent)'
                      : isCurrent
                        ? 'var(--fs-heading)'
                        : 'var(--fs-surface-2)',
                    color: isDone
                      ? 'var(--color-ink-on-accent)'
                      : isCurrent
                        ? 'var(--fs-surface)'
                        : 'var(--fs-muted)',
                  }}
                >
                  {isDone ? <Check size={14} strokeWidth={3} /> : idx + 1}
                </span>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1.5">
                    <span
                      className="truncate"
                      style={{
                        fontFamily: 'var(--font-body)',
                        fontSize: 13.5,
                        fontWeight: isCurrent ? 700 : 600,
                        color: isCurrent ? 'var(--fs-heading)' : 'var(--fs-ink)',
                        lineHeight: 1.25,
                      }}
                    >
                      {parsedName.primary}
                    </span>
                    <span
                      dir="ltr"
                      className="kinetic-number shrink-0"
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: 11,
                        fontWeight: 600,
                        color: isDone ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
                      }}
                    >
                      {done}/{total}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 mt-1">
                    {muscleLabel && (
                      <span
                        className="truncate"
                        style={{
                          fontFamily: 'var(--font-body)',
                          fontSize: 11,
                          color: 'var(--fs-muted)',
                        }}
                      >
                        {muscleLabel}
                      </span>
                    )}
                    {supersetNum !== undefined && (
                      <span
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full"
                        style={{
                          fontSize: 10,
                          fontWeight: 600,
                          background: 'color-mix(in srgb, var(--fs-accent) 16%, transparent)',
                          color: 'var(--fs-accent-text)',
                        }}
                      >
                        <Link2 size={10} aria-hidden="true" />
                        סופרסט {supersetNum}
                      </span>
                    )}
                  </div>

                  {/* Mini progress bar (GPU scaleX) */}
                  <div
                    aria-hidden="true"
                    className="mt-2 h-1 rounded-full overflow-hidden"
                    style={{ background: 'var(--fs-surface-2)' }}
                  >
                    <div
                      style={{
                        width: '100%',
                        height: '100%',
                        background: 'var(--fs-accent)',
                        borderRadius: 999,
                        transform: `scaleX(${progressPct / 100})`,
                        transformOrigin: 'var(--progress-fill-origin-inline-start)',
                        transition: 'transform 200ms ease',
                      }}
                    />
                  </div>
                </div>
              </button>

              {/* Quick hover/focus reorder + delete floating pill (zero height shift on hover) */}
              <div
                className="opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto transition-opacity duration-150 flex items-center gap-0.5 p-1 rounded-xl"
                style={{
                  position: 'absolute',
                  insetInlineEnd: 8,
                  bottom: 6,
                  background: 'var(--fs-surface)',
                  border: '1px solid var(--color-border)',
                  boxShadow: 'var(--elevation-1)',
                }}
              >
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveExercise(idx, idx - 1)}
                  aria-label={`הזזת ${parsedName.primary} למעלה`}
                  className="focus-ring inline-flex items-center justify-center rounded-lg hover:bg-[var(--fs-surface-2)] disabled:opacity-30"
                  style={{
                    width: 32,
                    height: 32,
                    color: 'var(--fs-muted)',
                    background: 'transparent',
                    border: 'none',
                    cursor: idx === 0 ? 'not-allowed' : 'pointer',
                  }}
                >
                  <ArrowUp size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={idx === exercises.length - 1}
                  onClick={() => moveExercise(idx, idx + 1)}
                  aria-label={`הזזת ${parsedName.primary} למטה`}
                  className="focus-ring inline-flex items-center justify-center rounded-lg hover:bg-[var(--fs-surface-2)] disabled:opacity-30"
                  style={{
                    width: 32,
                    height: 32,
                    color: 'var(--fs-muted)',
                    background: 'transparent',
                    border: 'none',
                    cursor: idx === exercises.length - 1 ? 'not-allowed' : 'pointer',
                  }}
                >
                  <ArrowDown size={14} aria-hidden="true" />
                </button>
                {exercises.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onRemoveExercise(idx)}
                    aria-label={`הסרת ${parsedName.primary} מהאימון`}
                    className="focus-ring inline-flex items-center justify-center rounded-lg hover:bg-[var(--color-error-muted)]"
                    style={{
                      width: 32,
                      height: 32,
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
            </div>
          );
        })}
      </div>

      {/* Add Exercise pinned footer */}
      <div className="p-3 shrink-0" style={{ borderTop: '1px solid var(--color-separator)' }}>
        <button
          type="button"
          onClick={onAddExercise}
          className="w-full flex items-center justify-between gap-2 px-3.5 rounded-xl font-semibold transition-[background-color,transform] duration-150 hover:bg-[var(--fs-overlay-hover)] active:scale-[0.98] motion-reduce:active:scale-100 focus-ring"
          style={{
            minHeight: 44,
            background: 'var(--fs-surface-2)',
            border: '1px dashed color-mix(in srgb, var(--fs-accent) 45%, var(--color-border))',
            color: 'var(--fs-heading)',
            fontFamily: 'var(--font-body)',
            fontSize: 13.5,
            cursor: 'pointer',
          }}
        >
          <span className="inline-flex items-center gap-2">
            <Plus size={16} style={{ color: 'var(--fs-accent-text)' }} aria-hidden="true" />
            הוספת תרגיל
          </span>
          <kbd
            dir="ltr"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 10,
              padding: '2px 6px',
              borderRadius: 6,
              background: 'var(--fs-surface)',
              border: '1px solid var(--color-border)',
              color: 'var(--fs-muted)',
            }}
          >
            Alt+N
          </kbd>
        </button>
      </div>
    </aside>
  );
});

export default DesktopExerciseRail;
