// DropSetSheet — log each weight×reps leg within a SINGLE set.
// Built on the foundation <Sheet>. Editing is local inside DropSetSheetBody
// (mounted fresh on open) and committed on form submit.

import { Plus, Trash2 } from 'lucide-react';
import type React from 'react';
import { memo, useCallback, useId, useState } from 'react';
import type { SetSegment, WorkoutSet } from '../../../types';
import { Button } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import { splitExerciseName } from '../core/exerciseDisplayName';

interface DropSetSheetProps {
  isOpen: boolean;
  set: WorkoutSet;
  setIndex: number;
  exerciseName: string;
  weightIncrement: number;
  onSave: (segments: SetSegment[]) => void;
  onClose: () => void;
}

interface EditableSegment extends SetSegment {
  id: string;
}

let segmentUidCounter = 0;
function nextSegmentId(): string {
  segmentUidCounter += 1;
  return `drop-leg-${segmentUidCounter}`;
}

function seedEditableSegments(set: WorkoutSet): EditableSegment[] {
  if (set.segments && set.segments.length > 0) {
    return set.segments.map((s) => ({ id: nextSegmentId(), weight: s.weight, reps: s.reps }));
  }
  return [{ id: nextSegmentId(), weight: set.weight || 0, reps: set.reps || 0 }];
}

const stepBtnStyle: React.CSSProperties = {
  width: 44,
  height: 44,
  minWidth: 44,
  minHeight: 44,
  background: 'var(--fs-surface)',
  border: '1px solid var(--fs-steel)',
  borderRadius: 10,
  fontFamily: 'var(--font-display)',
  color: 'var(--fs-ink)',
};

const numberInputStyle: React.CSSProperties = {
  flex: 1,
  height: 44,
  minWidth: 0,
  background: 'var(--fs-surface)',
  border: '1px solid var(--fs-steel)',
  borderRadius: 10,
  textAlign: 'center',
  fontFamily: 'var(--font-display)',
  fontWeight: 600,
  fontSize: 17,
  color: 'var(--fs-heading)',
};

const fieldLabelStyle: React.CSSProperties = {
  display: 'block',
  fontFamily: 'var(--font-body)',
  fontSize: 12,
  fontWeight: 600,
  color: 'var(--fs-muted)',
  marginBottom: 4,
};

const legRowStyle: React.CSSProperties = {
  background: 'var(--fs-surface)',
  border: '1px solid var(--fs-steel)',
  borderRadius: 14,
};

const legIndexBadgeStyle: React.CSSProperties = {
  width: 24,
  height: 24,
  borderRadius: '50%',
  background: 'color-mix(in srgb, var(--fs-accent) 16%, var(--fs-surface))',
  color: 'var(--fs-accent-2)',
  fontFamily: 'var(--font-mono)',
};

const addLegBtnStyle: React.CSSProperties = {
  minHeight: 44,
  borderRadius: 12,
  background: 'transparent',
  border: '1px dashed color-mix(in srgb, var(--fs-accent) 45%, var(--fs-steel))',
  color: 'var(--fs-accent-2)',
  fontFamily: 'var(--font-display)',
};

const totalVolumeBarStyle: React.CSSProperties = {
  padding: '10px 14px',
  background: 'color-mix(in srgb, var(--fs-accent) 8%, var(--fs-surface))',
  border: '1px solid color-mix(in srgb, var(--fs-accent) 20%, transparent)',
  borderRadius: 12,
};

const DropSetSheetBody = memo<{
  formId: string;
  set: WorkoutSet;
  setIndex: number;
  displayExerciseName: string;
  weightIncrement: number;
  onSave: (segments: SetSegment[]) => void;
  onClose: () => void;
}>(({ formId, set, setIndex, displayExerciseName, weightIncrement, onSave, onClose }) => {
  const [segments, setSegments] = useState<EditableSegment[]>(() => seedEditableSegments(set));

  const updateLeg = useCallback((id: string, field: keyof SetSegment, value: number) => {
    setSegments((prev) =>
      prev.map((leg) => (leg.id === id ? { ...leg, [field]: Math.max(0, value) } : leg))
    );
  }, []);

  const addLeg = useCallback(() => {
    setSegments((prev) => {
      const last = prev[prev.length - 1];
      const nextWeight = last
        ? Math.max(0, Math.round((last.weight - weightIncrement * 2) * 100) / 100)
        : 0;
      return [...prev, { id: nextSegmentId(), weight: nextWeight, reps: last?.reps ?? 0 }];
    });
  }, [weightIncrement]);

  const removeLeg = useCallback((id: string) => {
    setSegments((prev) => prev.filter((leg) => leg.id !== id));
  }, []);

  const handleSubmit = useCallback(
    (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const meaningful = segments.flatMap(({ weight, reps }) =>
        weight > 0 || reps > 0 ? [{ weight, reps }] : []
      );
      onSave(meaningful.length > 1 ? meaningful : []);
      onClose();
    },
    [segments, onSave, onClose]
  );

  const totalVolume = segments.reduce(
    (sum, s) => sum + (s.weight > 0 && s.reps > 0 ? s.weight * s.reps : 0),
    0
  );

  return (
    <form id={formId} onSubmit={handleSubmit}>
      <p
        className="text-start mb-3 text-xs font-medium"
        style={{
          fontFamily: 'var(--font-body)',
          letterSpacing: '-0.01em',
          color: 'var(--fs-muted)',
        }}
      >
        {displayExerciseName} · סט {setIndex + 1}
      </p>

      <div className="flex flex-col gap-2.5">
        {segments.map((leg, index) => (
          <div key={leg.id} className="flex items-end gap-2 p-3" style={legRowStyle}>
            <span
              aria-hidden="true"
              className="self-center shrink-0 flex items-center justify-center text-xs font-semibold"
              style={legIndexBadgeStyle}
            >
              {index + 1}
            </span>

            <div className="flex-1 min-w-0">
              <span style={fieldLabelStyle}>ק״ג</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  className="focus-ring flex items-center justify-center cursor-pointer font-semibold text-lg transition-transform active:scale-[0.94]"
                  style={stepBtnStyle}
                  aria-label="הפחתת משקל"
                  onClick={() =>
                    updateLeg(
                      leg.id,
                      'weight',
                      Math.round((leg.weight - weightIncrement) * 100) / 100
                    )
                  }
                >
                  −
                </button>
                <input
                  type="number"
                  inputMode="decimal"
                  dir="ltr"
                  step="0.5"
                  value={leg.weight || 0}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    if (raw === '') {
                      updateLeg(leg.id, 'weight', 0);
                      return;
                    }
                    const parsed = Number.parseFloat(raw);
                    if (Number.isFinite(parsed)) {
                      updateLeg(leg.id, 'weight', Math.max(0, parsed));
                    }
                  }}
                  className="focus-ring kinetic-number"
                  style={numberInputStyle}
                  aria-label={`משקל מקטע ${index + 1}`}
                />
                <button
                  type="button"
                  className="focus-ring flex items-center justify-center cursor-pointer font-semibold text-lg transition-transform active:scale-[0.94]"
                  style={stepBtnStyle}
                  aria-label="הגדלת משקל"
                  onClick={() =>
                    updateLeg(
                      leg.id,
                      'weight',
                      Math.round((leg.weight + weightIncrement) * 100) / 100
                    )
                  }
                >
                  +
                </button>
              </div>
            </div>

            <div className="flex-1 min-w-0">
              <span style={fieldLabelStyle}>חזרות</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  className="focus-ring flex items-center justify-center cursor-pointer font-semibold text-lg transition-transform active:scale-[0.94]"
                  style={stepBtnStyle}
                  aria-label="הפחתת חזרות"
                  onClick={() => updateLeg(leg.id, 'reps', leg.reps - 1)}
                >
                  −
                </button>
                <input
                  type="number"
                  inputMode="numeric"
                  dir="ltr"
                  value={leg.reps || 0}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    if (raw === '') {
                      updateLeg(leg.id, 'reps', 0);
                      return;
                    }
                    const parsed = Number.parseInt(raw, 10);
                    if (Number.isFinite(parsed)) {
                      updateLeg(leg.id, 'reps', Math.max(0, parsed));
                    }
                  }}
                  className="focus-ring kinetic-number"
                  style={numberInputStyle}
                  aria-label={`חזרות מקטע ${index + 1}`}
                />
                <button
                  type="button"
                  className="focus-ring flex items-center justify-center cursor-pointer font-semibold text-lg transition-transform active:scale-[0.94]"
                  style={stepBtnStyle}
                  aria-label="הגדלת חזרות"
                  onClick={() => updateLeg(leg.id, 'reps', leg.reps + 1)}
                >
                  +
                </button>
              </div>
            </div>

            {segments.length > 1 && (
              <button
                type="button"
                onClick={() => removeLeg(leg.id)}
                aria-label={`מחיקת מקטע ${index + 1}`}
                className="focus-ring self-end flex items-center justify-center cursor-pointer"
                style={{
                  ...stepBtnStyle,
                  color: 'var(--color-error)',
                }}
              >
                <Trash2 size={16} strokeWidth={2.25} aria-hidden="true" />
              </button>
            )}
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={addLeg}
        className="focus-ring mt-3 w-full flex items-center justify-center gap-1.5 text-sm font-semibold cursor-pointer active:scale-[0.98] motion-reduce:active:scale-100"
        style={addLegBtnStyle}
      >
        <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
        הוספת מקטע
      </button>

      <div className="mt-3.5 flex justify-between items-center" style={totalVolumeBarStyle}>
        <span
          className="text-xs font-bold"
          style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
        >
          נפח כולל
        </span>
        <span
          dir="ltr"
          className="kinetic-number text-base font-semibold"
          style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-ink)' }}
        >
          {totalVolume.toLocaleString()} ק״ג
        </span>
      </div>
    </form>
  );
});
DropSetSheetBody.displayName = 'DropSetSheetBody';

const DropSetSheet = memo<DropSetSheetProps>(
  ({ isOpen, set, setIndex, exerciseName, weightIncrement, onSave, onClose }) => {
    const formId = useId();
    const displayExerciseName = splitExerciseName(exerciseName).primary;

    const footer = (
      <div className="flex gap-2">
        <Button type="button" variant="ghost" onClick={onClose} style={{ flex: 1 }}>
          ביטול
        </Button>
        <Button type="submit" form={formId} variant="primary" style={{ flex: 1 }}>
          שמירה
        </Button>
      </div>
    );

    return (
      <Sheet
        isOpen={isOpen}
        onClose={onClose}
        title="מקטעי דרופ-סט"
        ariaLabel={`מקטעי דרופ-סט · סט ${setIndex + 1} ${displayExerciseName}`}
        footer={footer}
      >
        <DropSetSheetBody
          formId={formId}
          set={set}
          setIndex={setIndex}
          displayExerciseName={displayExerciseName}
          weightIncrement={weightIncrement}
          onSave={onSave}
          onClose={onClose}
        />
      </Sheet>
    );
  }
);

DropSetSheet.displayName = 'DropSetSheet';

export default DropSetSheet;
