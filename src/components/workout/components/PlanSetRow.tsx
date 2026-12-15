// PlanSetRow — compact per-set editor for the pre-workout planning table.
//
// SetInputCard (the active-workout input) is ~160px tall and built for a single
// focused set, so it does not fit a dense planning table. This row is a slim
// (~52px) weight + reps editor: a tappable numeric field flanked by −/+ steppers,
// matching the editorial token system. Empty fields fall back to a faint ghost
// placeholder (previous-workout value) without committing it, so values are
// "pre-filled but not marked done" until the trainee types or steps them.

import { Minus, Plus, X } from 'lucide-react';
import { memo, useCallback, useState } from 'react';
import { triggerHaptic } from '../../../utils/haptics';

const round2 = (n: number): number => Math.round(n * 100) / 100;

interface StepperFieldProps {
  value: number;
  ghost?: number;
  step: number;
  integer: boolean;
  ariaLabel: string;
  onChange: (value: number) => void;
}

const StepperField = memo<StepperFieldProps>(
  ({ value, ghost, step, integer, ariaLabel, onChange }) => {
    // Keep only the mid-typing draft while the prop matches what we last committed,
    // so states like "12." survive typing while external updates (steppers / fill)
    // take effect immediately during render without an effect.
    const [draft, setDraft] = useState<{ raw: string; syncedValue: number } | null>(null);
    const text = draft && draft.syncedValue === value ? draft.raw : value ? String(value) : '';

    const commitText = useCallback(
      (raw: string) => {
        const cleaned = raw.replace(integer ? /[^0-9]/g : /[^0-9.]/g, '');
        const parsed = cleaned === '' ? 0 : Number.parseFloat(cleaned);
        const nextValue = Number.isNaN(parsed) ? 0 : Math.max(0, round2(parsed));
        setDraft({ raw: cleaned, syncedValue: nextValue });
        onChange(nextValue);
      },
      [integer, onChange]
    );

    const step10 = useCallback(
      (dir: 1 | -1) => {
        triggerHaptic('light');
        setDraft(null);
        onChange(Math.max(0, round2(value + dir * step)));
      },
      [value, step, onChange]
    );

    const hasGhost = !value && ghost != null && ghost > 0;

    return (
      <div
        className="flex items-center"
        style={{
          gap: 4,
          background: 'var(--fs-surface-2)',
          border: '1px solid color-mix(in srgb, var(--color-border) 75%, transparent)',
          borderRadius: 10,
          padding: '3px 4px',
        }}
      >
        <button
          type="button"
          onClick={() => step10(-1)}
          aria-label={`הפחתת ${ariaLabel}`}
          className="flex items-center justify-center shrink-0 cursor-pointer focus-ring transition-transform duration-100 active:scale-95"
          style={{
            width: 32,
            height: 32,
            background: 'var(--fs-surface)',
            border: '1px solid var(--color-border)',
            borderRadius: 8,
            color: 'var(--fs-ink)',
          }}
        >
          <Minus style={{ width: 15, height: 15 }} aria-hidden="true" />
        </button>

        <input
          type="text"
          inputMode={integer ? 'numeric' : 'decimal'}
          dir="ltr"
          value={text}
          placeholder={hasGhost ? String(ghost) : '0'}
          onChange={(e) => commitText(e.target.value)}
          onBlur={() => setDraft(null)}
          aria-label={ariaLabel}
          className="min-w-0 flex-1 text-center bg-transparent rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
          style={{
            width: 44,
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: 17,
            fontVariantNumeric: 'tabular-nums',
            color: value ? 'var(--fs-ink)' : 'color-mix(in srgb, var(--fs-muted) 60%, transparent)',
            border: 'none',
          }}
        />

        <button
          type="button"
          onClick={() => step10(1)}
          aria-label={`הוספת ${ariaLabel}`}
          className="flex items-center justify-center shrink-0 cursor-pointer focus-ring transition-transform duration-100 active:scale-95"
          style={{
            width: 32,
            height: 32,
            background: 'var(--fs-accent)',
            borderRadius: 8,
            // --fs-heading resolves near-white in dark mode, which measured
            // 1.50:1 against the accent fill. --color-ink-on-accent is the token
            // that exists precisely for text/icons ON an accent surface.
            color: 'var(--color-ink-on-accent)',
          }}
        >
          <Plus style={{ width: 15, height: 15 }} aria-hidden="true" />
        </button>
      </div>
    );
  }
);
StepperField.displayName = 'StepperField';

export interface PlanSetRowProps {
  /** Zero-based index in the exercise's set list. */
  index: number;
  weight: number;
  reps: number;
  weightIncrement: number;
  ghostWeight?: number;
  ghostReps?: number;
  canRemove: boolean;
  onChange: (field: 'weight' | 'reps', value: number) => void;
  onRemove: () => void;
}

const PlanSetRow = memo<PlanSetRowProps>(
  ({
    index,
    weight,
    reps,
    weightIncrement,
    ghostWeight,
    ghostReps,
    canRemove,
    onChange,
    onRemove,
  }) => {
    const handleWeightChange = useCallback((v: number) => onChange('weight', v), [onChange]);
    const handleRepsChange = useCallback((v: number) => onChange('reps', v), [onChange]);

    return (
      <div
        className="grid items-center"
        style={{
          gridTemplateColumns: '28px 1fr 1fr 32px',
          gap: 8,
          padding: '4px 0',
        }}
      >
        {/* Set number badge */}
        <div
          className="flex items-center justify-center font-mono text-xs font-bold rounded-[6px]"
          style={{
            width: 28,
            height: 28,
            // --fs-panel is legal here: the badge sits inside the exercise card,
            // whose fill is --fs-surface (WorkoutPlanScreen.tsx:274), NOT the
            // elevated --fs-surface-2 that would make this token 1.00:1. As a
            // deliberate dark chrome band --fs-primary vanished at 1.05:1 (dark)
            // and 1.06:1 (dark+HC); --fs-panel is 1.25:1 / 1.47:1. The --fs-accent
            // numeral on it stays far clear: 8.84:1 (dark), 10.25:1 (both HC).
            background: 'var(--fs-panel)',
            color: 'var(--fs-accent)',
          }}
          aria-hidden="true"
        >
          {index + 1}
        </div>

        <StepperField
          value={weight}
          ghost={ghostWeight}
          step={weightIncrement}
          integer={false}
          ariaLabel={`משקל לסט ${index + 1}`}
          onChange={handleWeightChange}
        />

        <StepperField
          value={reps}
          ghost={ghostReps}
          step={1}
          integer={true}
          ariaLabel={`חזרות לסט ${index + 1}`}
          onChange={handleRepsChange}
        />

        {/* Remove set */}
        <button
          type="button"
          onClick={() => {
            if (!canRemove) return;
            triggerHaptic('light');
            onRemove();
          }}
          disabled={!canRemove}
          aria-label={`הסרת סט ${index + 1}`}
          className="flex items-center justify-center cursor-pointer focus-ring disabled:opacity-30 disabled:cursor-not-allowed"
          style={{
            width: 32,
            height: 32,
            color: 'var(--fs-muted)',
          }}
        >
          <X style={{ width: 16, height: 16 }} aria-hidden="true" />
        </button>
      </div>
    );
  }
);
PlanSetRow.displayName = 'PlanSetRow';

export default PlanSetRow;
