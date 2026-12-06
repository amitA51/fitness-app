// RPEPicker — rate-of-perceived-exertion picker, built on the foundation
// <Sheet>. Migrated off the bespoke fixed m.div backdrop + popover (and its
// hand-rolled focus trap / backdrop handler): the drag handle, header, scroll
// body, safe-area, focus trap, Esc + backdrop dismissal now come from Sheet.
// Behavior is unchanged: tapping a value auto-selects (no confirm button),
// arrow keys move the radio selection, tags are local annotations.

import { m } from 'framer-motion';
import { memo, useCallback, useEffect, useState } from 'react';
import { useHapticFeedback } from '../../../hooks/useHapticFeedback';
import type { RpeTag } from '../../../types';
import { Sheet } from '../../ui/Sheet';

interface RPEPickerProps {
  isOpen: boolean;
  currentValue: number | null | undefined;
  targetRPE?: string;
  /** Persisted set tag (hydrates the tag row when reopened). */
  currentTag?: RpeTag | null;
  onSelect: (rpe: number | null) => void;
  /** Persist the chosen set tag; without it the tag row is a no-op. */
  onSelectTag?: (tag: RpeTag | null) => void;
  onClose: () => void;
}

const RPE_VALUES = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10] as const;

const RPE_TAGS: { label: string; value: RpeTag }[] = [
  { label: 'טכניקה נקייה', value: 'clean' },
  { label: 'כמעט כשל', value: 'near-failure' },
  { label: 'כאב', value: 'pain' },
  { label: 'להוריד עומס', value: 'deload' },
];

// Explicit RPE / RIR (Reps in Reserve) dual scale so lifters working in either
// system (RP Hypertrophy / MacroFactor / strength blocks) read the exact effort
// without mental math.
const RPE_RIR_INFO: Record<number, { header: string; short: string }> = {
  6: { header: 'RPE 6 · 4 במאגר', short: '4 במאגר' },
  6.5: { header: 'RPE 6.5 · 3–4 במאגר', short: '3–4 במאגר' },
  7: { header: 'RPE 7 · 3 במאגר', short: '3 במאגר' },
  7.5: { header: 'RPE 7.5 · 2–3 במאגר', short: '2–3 במאגר' },
  8: { header: 'RPE 8 · 2 במאגר', short: '2 במאגר' },
  8.5: { header: 'RPE 8.5 · 1–2 במאגר', short: '1–2 במאגר' },
  9: { header: 'RPE 9 · 1 במאגר', short: '1 במאגר' },
  9.5: { header: 'RPE 9.5 · כמעט כשל', short: 'כמעט כשל' },
  10: { header: 'RPE 10 · כשל', short: 'כשל' },
};

const RPEPicker = memo<RPEPickerProps>(
  ({ isOpen, currentValue, targetRPE, currentTag, onSelect, onSelectTag, onClose }) => {
    const [selected, setSelected] = useState<number | null>(currentValue ?? null);
    const [selectedTag, setSelectedTag] = useState<RpeTag | null>(currentTag ?? null);
    const haptics = useHapticFeedback();

    // Sync selected value + tag when they change or the picker opens (so a saved
    // tag re-hydrates instead of resetting — the bug this fixes).
    useEffect(() => {
      if (isOpen) {
        setSelected(currentValue ?? null);
        setSelectedTag(currentTag ?? null);
      }
    }, [currentValue, currentTag, isOpen]);

    const handleSelect = useCallback(
      (value: number) => {
        const newValue = selected === value ? null : value;
        setSelected(newValue);
        haptics.selection();
        // Auto-select on tap (no confirm button needed)
        onSelect(newValue);
      },
      [selected, onSelect, haptics]
    );

    const handleTagSelect = useCallback(
      (tagValue: RpeTag) => {
        const next = selectedTag === tagValue ? null : tagValue;
        setSelectedTag(next);
        haptics.selection();
        onSelectTag?.(next);
      },
      [selectedTag, haptics, onSelectTag]
    );

    const currentInfo = selected !== null ? RPE_RIR_INFO[selected] : null;

    return (
      <Sheet
        isOpen={isOpen}
        onClose={onClose}
        title="RPE / RIR · דירוג מאמץ"
        ariaLabel="בחירת דירוג מאמץ RPE ו-RIR"
      >
        {/* Sub-header: current RPE · RIR label + target badge */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            marginBottom: 16,
            minHeight: 28,
          }}
        >
          {currentInfo ? (
            <div
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontSize: 17,
                color: 'var(--fs-heading)',
              }}
            >
              {currentInfo.header}
            </div>
          ) : (
            <span
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                fontWeight: 500,
                color: 'var(--fs-muted)',
              }}
            >
              בחרו רמת מאמץ (כמה חזרות נשארו במאגר)
            </span>
          )}
          {targetRPE && (
            <span
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 11.5,
                color: 'var(--fs-accent-text)',
                fontWeight: 700,
                padding: '4px 10px',
                background: 'var(--fs-surface-2)',
                borderRadius: 'var(--radius-full)',
                flexShrink: 0,
              }}
            >
              יעד:{' '}
              <span dir="ltr" className="kinetic-number">
                RPE {targetRPE}
              </span>
            </span>
          )}
        </div>

        {/* RPE 0.5-increment grid (6–10) with explicit RIR equivalents */}
        <div
          role="radiogroup"
          aria-label="ערך RPE"
          tabIndex={-1}
          onKeyDown={(e) => {
            const currentIdx =
              selected !== null ? RPE_VALUES.indexOf(selected as (typeof RPE_VALUES)[number]) : 0;
            const idx = currentIdx >= 0 ? currentIdx : 0;
            // RTL layout: ArrowLeft = visually forward = higher RPE value
            //             ArrowRight = visually backward = lower RPE value
            if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
              e.preventDefault();
              const next = RPE_VALUES[Math.min(idx + 1, RPE_VALUES.length - 1)]!;
              handleSelect(next);
            } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
              e.preventDefault();
              const prev = RPE_VALUES[Math.max(idx - 1, 0)]!;
              handleSelect(prev);
            }
          }}
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 8,
            marginBottom: 18,
          }}
        >
          {RPE_VALUES.map((rpe) => {
            const isActive = selected === rpe;
            const info = RPE_RIR_INFO[rpe];
            return (
              <m.button
                key={rpe}
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => handleSelect(rpe)}
                role="radio"
                aria-checked={isActive}
                aria-label={info?.header ?? `RPE ${rpe}`}
                tabIndex={isActive || (selected === null && rpe === RPE_VALUES[0]) ? 0 : -1}
                className={`chip magnetic-card focus-ring${isActive ? ' accent-glow' : ''}`}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 3,
                  minHeight: 54,
                  padding: '10px 6px',
                  background: isActive ? 'var(--fs-accent)' : 'var(--fs-surface-2)',
                  border: isActive
                    ? '1.5px solid var(--fs-accent)'
                    : '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-asymmetric)',
                  cursor: 'pointer',
                  transition:
                    'background-color 120ms ease, border-color 120ms ease, color 120ms ease',
                  fontFamily: 'inherit',
                }}
              >
                <span
                  dir="ltr"
                  className="kinetic-number"
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontWeight: 700,
                    fontSize: 20,
                    lineHeight: 1,
                    color: isActive ? 'var(--color-ink-on-accent)' : 'var(--fs-heading)',
                  }}
                >
                  {rpe}
                </span>
                <span
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 11,
                    fontWeight: 600,
                    lineHeight: 1.15,
                    color: isActive ? 'var(--color-ink-on-accent)' : 'var(--fs-muted)',
                  }}
                >
                  {info?.short ?? ''}
                </span>
              </m.button>
            );
          })}
        </div>

        {/* Tags */}
        <div>
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 12,
              color: 'var(--fs-muted)',
              fontWeight: 700,
              display: 'block',
              marginBottom: 8,
            }}
          >
            תיוג סט
          </span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {RPE_TAGS.map((tag) => {
              const isActive = selectedTag === tag.value;
              return (
                <m.button
                  key={tag.value}
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={() => handleTagSelect(tag.value)}
                  aria-pressed={isActive}
                  className="focus-ring"
                  style={{
                    minHeight: 44,
                    padding: '8px 14px',
                    background: isActive ? 'var(--fs-accent)' : 'var(--fs-surface-2)',
                    border: isActive
                      ? '1.5px solid var(--fs-accent)'
                      : '1px solid var(--color-border)',
                    borderRadius: 'var(--radius-asymmetric)',
                    fontFamily: 'var(--font-body)',
                    fontSize: 13,
                    fontWeight: 700,
                    color: isActive ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
                    cursor: 'pointer',
                    transition:
                      'background-color 120ms ease, border-color 120ms ease, color 120ms ease',
                  }}
                >
                  {tag.label}
                </m.button>
              );
            })}
          </div>
        </div>
      </Sheet>
    );
  }
);

RPEPicker.displayName = 'RPEPicker';

export default RPEPicker;
