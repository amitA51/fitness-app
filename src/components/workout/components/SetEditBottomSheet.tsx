// SetEditBottomSheet — edit completed/pending sets, built on the foundation
// <Sheet>. Migrated off the bespoke ModalOverlay variant="none" + raw motion.div
// sheet: drag handle, header, scroll body, and safe-area come from Sheet. The
// inline edit mode (weight/reps steppers + number inputs) and all save/cancel
// logic are unchanged — this is a chrome + a11y migration, not a behavior change.

import { CheckCircle as CheckCircleIcon, Pencil } from 'lucide-react';
import { memo, useCallback, useEffect, useId, useMemo, useState } from 'react';
import type { WorkoutSet } from '../../../types';
import { Sheet } from '../../ui/Sheet';

interface SetEditBottomSheetProps {
  isOpen: boolean;
  sets: WorkoutSet[];
  exerciseName: string;
  onClose: () => void;
  onUpdateSet: (setIndex: number, updates: Partial<WorkoutSet>) => void;
  /** Optional 0-based set index to open immediately in edit mode (e.g. from SetProgress tap). */
  initialEditIndex?: number | null;
}

const getSetKey = (set: WorkoutSet, index: number): string => {
  if (set.completedAt) return `set-${set.completedAt}`;
  return `set-pending-${index}-${set.weight ?? 0}-${set.reps ?? 0}`;
};

const stepperButtonStyle = (accent: boolean): React.CSSProperties => ({
  width: 44,
  height: 44,
  minWidth: 44,
  minHeight: 44,
  background: accent ? 'var(--fs-panel)' : 'var(--fs-surface)',
  border: accent ? '2px solid var(--fs-panel)' : '2px solid var(--fs-edge)',
  borderRadius: 12,
  cursor: 'pointer',
  fontFamily: 'var(--font-display)',
  fontWeight: 600,
  fontSize: 18,
  color: accent ? 'var(--color-ink-on-dark)' : 'var(--fs-heading)',
});

const SetEditBottomSheet = memo<SetEditBottomSheetProps>(
  ({ isOpen, sets, exerciseName, onClose, onUpdateSet, initialEditIndex = null }) => {
    const [editingSetIndex, setEditingSetIndex] = useState<number | null>(null);
    const [tempWeight, setTempWeight] = useState<number>(0);
    const [tempReps, setTempReps] = useState<number>(0);
    // Apply-to-following (the #1 r/Hevy feature request): when saving an edit,
    // also write the same weight+reps into every LATER set that hasn't been
    // logged yet — so changing the first of six sets fixes all six at once.
    const [applyToFollowing, setApplyToFollowing] = useState(false);
    const weightId = useId();
    const repsId = useId();

    useEffect(() => {
      if (!isOpen) {
        setEditingSetIndex(null);
        setApplyToFollowing(false);
        return;
      }
      if (initialEditIndex !== null && initialEditIndex >= 0 && sets[initialEditIndex]) {
        const target = sets[initialEditIndex];
        setEditingSetIndex(initialEditIndex);
        setTempWeight(target.weight || 0);
        setTempReps(target.reps || 0);
      }
    }, [isOpen, initialEditIndex, sets]);

    const handleStartEdit = useCallback(
      (index: number) => {
        const set = sets[index];
        if (set) {
          setEditingSetIndex(index);
          setTempWeight(set.weight || 0);
          setTempReps(set.reps || 0);
        }
      },
      [sets]
    );

    const handleSave = useCallback(() => {
      if (editingSetIndex !== null) {
        onUpdateSet(editingSetIndex, { weight: tempWeight, reps: tempReps });
        if (applyToFollowing) {
          // Later sets only, and never one that was already logged — history
          // stays untouchable; only untouched/pending rows inherit.
          for (let i = editingSetIndex + 1; i < sets.length; i++) {
            if (sets[i]?.completedAt) continue;
            onUpdateSet(i, { weight: tempWeight, reps: tempReps });
          }
        }
        setEditingSetIndex(null);
        setApplyToFollowing(false);
      }
    }, [editingSetIndex, tempWeight, tempReps, applyToFollowing, sets, onUpdateSet]);

    /** How many later sets would inherit if the user flips the toggle. */
    const followingCount = useMemo(() => {
      if (editingSetIndex === null) return 0;
      let n = 0;
      for (let i = editingSetIndex + 1; i < sets.length; i++) {
        if (!sets[i]?.completedAt) n += 1;
      }
      return n;
    }, [editingSetIndex, sets]);

    const handleCancel = useCallback(() => {
      setEditingSetIndex(null);
    }, []);

    const setKeys = useMemo(() => sets.map((set, index) => getSetKey(set, index)), [sets]);

    return (
      <Sheet isOpen={isOpen} onClose={onClose} title="עריכת סטים" ariaLabel="עריכת סטים">
        {/* Context line */}
        <p
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            fontWeight: 500,
            letterSpacing: '-0.01em',
            color: 'var(--fs-muted)',
            marginBottom: 12,
            textAlign: 'start',
          }}
        >
          {exerciseName}
        </p>

        {/* Sets List */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {sets.map((set, index) => {
            const isEditing = editingSetIndex === index;
            const isCompleted = !!set.completedAt;

            // One declaration used to serve three row states, so it could not be
            // swept: the EDITING row's own fill is the bright mint (--fs-accent
            // below), where near-black --fs-primary ink reads 7.16:1 (light) to
            // 15.85:1 (dark+HC) -- correct as is. Blanket-swapping it to
            // --fs-edge would put dark's rgba(255,255,255,0.42) on that mint at
            // 1.24:1 and destroy a passing edge. Only the PENDING row moves: it
            // sits on --fs-surface, where --fs-primary measured 1.05:1 (dark)
            // and 1.06:1 (dark+HC) -- no visible outline at all -- against
            // --fs-edge's 4.10:1 / 21:1. The completed row keeps --color-check.
            const rowBorderColor = isEditing
              ? 'var(--fs-primary)'
              : isCompleted
                ? 'var(--color-check)'
                : 'var(--fs-edge)';

            return (
              <div
                key={setKeys[index]}
                style={{
                  background: isEditing
                    ? 'var(--fs-accent)'
                    : isCompleted
                      ? 'color-mix(in srgb, var(--color-check) 8%, transparent)'
                      : 'var(--fs-surface)',
                  border: `2px solid ${rowBorderColor}`,
                  borderRadius: 12,
                  padding: 16,
                }}
              >
                {isEditing ? (
                  /* Edit Mode */
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div
                      style={{
                        fontFamily: 'var(--font-body)',
                        fontSize: 12,
                        letterSpacing: '-0.01em',
                        color: 'var(--color-ink-on-accent)',
                        fontWeight: 700,
                        borderBottom:
                          '1px solid color-mix(in srgb, var(--color-ink-on-accent) 20%, transparent)',
                        paddingBottom: 8,
                      }}
                    >
                      סט{' '}
                      <span dir="ltr" className="kinetic-number">
                        {index + 1}
                      </span>{' '}
                      — עריכה
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                      {/* Weight */}
                      <div>
                        <label
                          htmlFor={weightId}
                          style={{
                            display: 'block',
                            fontFamily: 'var(--font-body)',
                            fontSize: 12,
                            letterSpacing: '-0.01em',
                            color: 'var(--color-ink-on-accent)',
                            marginBottom: 6,
                            fontWeight: 700,
                          }}
                        >
                          ק״ג
                        </label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <button
                            type="button"
                            onClick={() => setTempWeight((w) => Math.max(0, w - 2.5))}
                            className="transition-transform active:scale-[0.94] focus-ring"
                            style={stepperButtonStyle(false)}
                            aria-label="הפחתת משקל"
                          >
                            −
                          </button>
                          <input
                            id={weightId}
                            type="number"
                            inputMode="decimal"
                            dir="ltr"
                            step="0.25"
                            value={tempWeight}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setTempWeight(Number.isFinite(val) ? Math.max(0, val) : 0);
                            }}
                            onClick={(e) => e.stopPropagation()}
                            aria-label="משקל בקילוגרמים"
                            className="kinetic-number focus-ring"
                            style={{
                              flex: 1,
                              height: 44,
                              background: 'var(--fs-surface)',
                              border: '2px solid var(--fs-edge)',
                              borderRadius: 12,
                              textAlign: 'center',
                              fontFamily: 'var(--font-display)',
                              fontWeight: 600,
                              fontSize: 18,
                              color: 'var(--fs-heading)',
                              outline: 'none',
                              minWidth: 0,
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => setTempWeight((w) => w + 2.5)}
                            className="transition-transform active:scale-[0.94] focus-ring"
                            style={stepperButtonStyle(true)}
                            aria-label="הגדלת משקל"
                          >
                            +
                          </button>
                        </div>
                      </div>

                      {/* Reps */}
                      <div>
                        <label
                          htmlFor={repsId}
                          style={{
                            display: 'block',
                            fontFamily: 'var(--font-body)',
                            fontSize: 12,
                            letterSpacing: '-0.01em',
                            color: 'var(--color-ink-on-accent)',
                            marginBottom: 6,
                            fontWeight: 700,
                          }}
                        >
                          חזרות
                        </label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <button
                            type="button"
                            onClick={() => setTempReps((r) => Math.max(0, r - 1))}
                            className="transition-transform active:scale-[0.94] focus-ring"
                            style={stepperButtonStyle(false)}
                            aria-label="הפחתת חזרות"
                          >
                            −
                          </button>
                          <input
                            id={repsId}
                            type="number"
                            inputMode="numeric"
                            dir="ltr"
                            value={tempReps}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setTempReps(Number.isFinite(val) ? Math.max(0, val) : 0);
                            }}
                            onClick={(e) => e.stopPropagation()}
                            aria-label="מספר חזרות"
                            className="kinetic-number focus-ring"
                            style={{
                              flex: 1,
                              height: 44,
                              background: 'var(--fs-surface)',
                              border: '2px solid var(--fs-edge)',
                              borderRadius: 12,
                              textAlign: 'center',
                              fontFamily: 'var(--font-display)',
                              fontWeight: 600,
                              fontSize: 18,
                              color: 'var(--fs-heading)',
                              outline: 'none',
                              minWidth: 0,
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => setTempReps((r) => r + 1)}
                            className="transition-transform active:scale-[0.94] focus-ring"
                            style={stepperButtonStyle(true)}
                            aria-label="הגדלת חזרות"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Apply to following sets — the r/Hevy #1 ask. Only shown
                        when there IS something later that would inherit. */}
                    {followingCount > 0 && (
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          cursor: 'pointer',
                          minHeight: 44,
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={applyToFollowing}
                          onChange={(e) => setApplyToFollowing(e.target.checked)}
                          style={{
                            width: 18,
                            height: 18,
                            accentColor: 'var(--fs-panel)',
                            margin: 0,
                          }}
                        />
                        <span
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: 13,
                            fontWeight: 700,
                            color: 'var(--color-ink-on-accent)',
                          }}
                        >
                          החלה על{' '}
                          <span dir="ltr" className="kinetic-number">
                            {followingCount}
                          </span>{' '}
                          הסטים {followingCount === 1 ? 'הבא' : 'הבאים'}
                        </span>
                      </label>
                    )}

                    {/* Actions */}
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        onClick={handleCancel}
                        className="focus-ring"
                        style={{
                          flex: 1,
                          minHeight: 44,
                          padding: '12px 16px',
                          background: 'var(--fs-surface)',
                          border: '2px solid var(--fs-edge)',
                          borderRadius: 12,
                          cursor: 'pointer',
                          fontFamily: 'var(--font-body)',
                          fontWeight: 700,
                          fontSize: 14,
                          color: 'var(--fs-heading)',
                        }}
                      >
                        ביטול
                      </button>
                      <button
                        type="button"
                        onClick={handleSave}
                        className="focus-ring"
                        style={{
                          flex: 1,
                          minHeight: 44,
                          padding: '12px 16px',
                          background: 'var(--fs-panel)',
                          border: '2px solid var(--fs-panel)',
                          borderRadius: 12,
                          cursor: 'pointer',
                          fontFamily: 'var(--font-body)',
                          fontWeight: 700,
                          fontSize: 14,
                          color: 'var(--color-ink-on-dark)',
                        }}
                      >
                        שמירה
                      </button>
                    </div>
                  </div>
                ) : (
                  /* View Mode */
                  <button
                    type="button"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      width: '100%',
                      background: 'transparent',
                      border: 'none',
                      padding: 0,
                      cursor: 'pointer',
                      direction: 'rtl',
                    }}
                    onClick={() => handleStartEdit(index)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      {isCompleted && (
                        <CheckCircleIcon
                          style={{ width: 20, height: 20, color: 'var(--color-check)' }}
                          aria-hidden="true"
                        />
                      )}
                      <span
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontWeight: 600,
                          fontSize: 15,
                          color: 'var(--fs-heading)',
                        }}
                      >
                        סט {index + 1}
                      </span>
                      {!isCompleted && (
                        <span
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: 11,
                            letterSpacing: '-0.01em',
                            color: 'var(--fs-muted)',
                          }}
                        >
                          (טרם הושלם)
                        </span>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontWeight: 600,
                          fontSize: 18,
                          color: 'var(--fs-heading)',
                        }}
                      >
                        <span dir="ltr" className="kinetic-number">
                          {set.weight || 0}
                        </span>
                        <span
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: 12,
                            fontWeight: 500,
                            color: 'var(--fs-muted)',
                            marginInlineStart: 3,
                            marginInlineEnd: 3,
                          }}
                        >
                          ק״ג
                        </span>
                      </span>
                      <span style={{ color: 'var(--fs-muted)' }} aria-hidden="true">
                        ×
                      </span>
                      <span
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontWeight: 600,
                          fontSize: 18,
                          color: 'var(--fs-heading)',
                        }}
                      >
                        <span dir="ltr" className="kinetic-number">
                          {set.reps || 0}
                        </span>
                        <span
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: 12,
                            fontWeight: 500,
                            color: 'var(--fs-muted)',
                            marginInlineStart: 3,
                            marginInlineEnd: 3,
                          }}
                        >
                          חזרות
                        </span>
                      </span>
                      <span
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 8,
                          background: 'var(--fs-surface-2)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: 'var(--fs-muted)',
                        }}
                      >
                        <Pencil size={12} aria-hidden="true" />
                      </span>
                    </div>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </Sheet>
    );
  }
);

SetEditBottomSheet.displayName = 'SetEditBottomSheet';

export default SetEditBottomSheet;
