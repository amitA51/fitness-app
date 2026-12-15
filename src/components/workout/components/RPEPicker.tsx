// RPEPicker — rate-of-perceived-exertion picker, built on the foundation <Sheet>.
// Tapping a value auto-selects (no confirm button); arrow keys move the radio
// selection; tags persist optional effort annotations.

import type React from 'react';
import { memo, useCallback, useState } from 'react';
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

const RPE_TAGS: readonly { label: string; value: RpeTag }[] = [
  { label: 'טכניקה נקייה', value: 'clean' },
  { label: 'כמעט כשל', value: 'near-failure' },
  { label: 'כאב', value: 'pain' },
  { label: 'להוריד עומס', value: 'deload' },
];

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

const targetBadgeStyle: React.CSSProperties = {
  fontFamily: 'var(--font-body)',
  color: 'var(--fs-accent-text)',
  padding: '4px 10px',
  background: 'var(--fs-surface-2)',
  borderRadius: 'var(--radius-full)',
};

const rpeTileBaseStyle: React.CSSProperties = {
  minHeight: 54,
  padding: '10px 6px',
  borderRadius: 'var(--radius-asymmetric)',
  transition: 'background-color 120ms ease, border-color 120ms ease, color 120ms ease',
};

const tagBtnBaseStyle: React.CSSProperties = {
  minHeight: 44,
  padding: '8px 14px',
  borderRadius: 'var(--radius-asymmetric)',
  fontFamily: 'var(--font-body)',
  transition: 'background-color 120ms ease, border-color 120ms ease, color 120ms ease',
};

const RPEPickerBody = memo<{
  currentValue: number | null | undefined;
  targetRPE?: string;
  currentTag?: RpeTag | null;
  onSelect: (rpe: number | null) => void;
  onSelectTag?: (tag: RpeTag | null) => void;
}>(({ currentValue, targetRPE, currentTag, onSelect, onSelectTag }) => {
  // Prop-anchored local override: reflects optimistic clicks even if a caller is
  // uncontrolled, while immediately tracking external prop updates with zero useEffect.
  const [draftRpe, setDraftRpe] = useState<{
    from: number | null | undefined;
    value: number | null;
  } | null>(null);
  const [draftTag, setDraftTag] = useState<{
    from: RpeTag | null | undefined;
    value: RpeTag | null;
  } | null>(null);
  const haptics = useHapticFeedback();

  const selected =
    draftRpe && draftRpe.from === currentValue ? draftRpe.value : (currentValue ?? null);
  const selectedTag =
    draftTag && draftTag.from === currentTag ? draftTag.value : (currentTag ?? null);

  const handleSelectRpe = useCallback(
    (value: number) => {
      const next = selected === value ? null : value;
      setDraftRpe({ from: currentValue, value: next });
      haptics.selection();
      onSelect(next);
    },
    [selected, currentValue, onSelect, haptics]
  );

  const handleSelectTag = useCallback(
    (tagValue: RpeTag) => {
      const next = selectedTag === tagValue ? null : tagValue;
      setDraftTag({ from: currentTag, value: next });
      haptics.selection();
      onSelectTag?.(next);
    },
    [selectedTag, currentTag, haptics, onSelectTag]
  );

  const currentInfo = selected !== null ? RPE_RIR_INFO[selected] : null;

  return (
    <>
      {/* Sub-header: current RPE · RIR label + target badge */}
      <div className="flex items-center justify-between gap-2 mb-4 min-h-[28px]">
        {currentInfo ? (
          <div
            className="font-bold text-lg"
            style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
          >
            {currentInfo.header}
          </div>
        ) : (
          <span
            className="text-sm font-medium"
            style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
          >
            בחרו רמת מאמץ (כמה חזרות נשארו במאגר)
          </span>
        )}
        {targetRPE && (
          <span className="text-xs font-bold shrink-0" style={targetBadgeStyle}>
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
          if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault();
            const next = RPE_VALUES[Math.min(idx + 1, RPE_VALUES.length - 1)]!;
            handleSelectRpe(next);
          } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault();
            const prev = RPE_VALUES[Math.max(idx - 1, 0)]!;
            handleSelectRpe(prev);
          }
        }}
        className="grid grid-cols-3 gap-2 mb-[18px]"
      >
        {RPE_VALUES.map((rpe) => {
          const isActive = selected === rpe;
          const info = RPE_RIR_INFO[rpe];
          return (
            <button
              key={rpe}
              type="button"
              onClick={() => handleSelectRpe(rpe)}
              role="radio"
              aria-checked={isActive}
              aria-label={info?.header ?? `RPE ${rpe}`}
              tabIndex={isActive || (selected === null && rpe === RPE_VALUES[0]) ? 0 : -1}
              className={`chip magnetic-card focus-ring flex flex-col items-center justify-center gap-[3px] cursor-pointer font-inherit transition-transform duration-100 active:scale-[0.94] motion-reduce:active:scale-100${isActive ? ' accent-glow' : ''}`}
              style={{
                ...rpeTileBaseStyle,
                background: isActive ? 'var(--fs-accent)' : 'var(--fs-surface-2)',
                border: isActive ? '1.5px solid var(--fs-accent)' : '1px solid var(--color-border)',
              }}
            >
              <span
                dir="ltr"
                className="kinetic-number font-bold text-xl leading-none"
                style={{
                  fontFamily: 'var(--font-display)',
                  color: isActive ? 'var(--color-ink-on-accent)' : 'var(--fs-heading)',
                }}
              >
                {rpe}
              </span>
              <span
                className="text-xs font-semibold leading-tight"
                style={{
                  fontFamily: 'var(--font-body)',
                  color: isActive ? 'var(--color-ink-on-accent)' : 'var(--fs-muted)',
                }}
              >
                {info?.short ?? ''}
              </span>
            </button>
          );
        })}
      </div>

      {/* Tags */}
      <div>
        <span
          className="block mb-2 text-xs font-bold"
          style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
        >
          תיוג סט
        </span>
        <div className="flex flex-wrap gap-2">
          {RPE_TAGS.map((tag) => {
            const isActive = selectedTag === tag.value;
            return (
              <button
                key={tag.value}
                type="button"
                onClick={() => handleSelectTag(tag.value)}
                aria-pressed={isActive}
                className="focus-ring text-sm font-bold cursor-pointer transition-transform duration-100 active:scale-[0.95] motion-reduce:active:scale-100"
                style={{
                  ...tagBtnBaseStyle,
                  background: isActive ? 'var(--fs-accent)' : 'var(--fs-surface-2)',
                  border: isActive
                    ? '1.5px solid var(--fs-accent)'
                    : '1px solid var(--color-border)',
                  color: isActive ? 'var(--color-ink-on-accent)' : 'var(--fs-ink)',
                }}
              >
                {tag.label}
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
});
RPEPickerBody.displayName = 'RPEPickerBody';

const RPEPicker = memo<RPEPickerProps>(
  ({ isOpen, currentValue, targetRPE, currentTag, onSelect, onSelectTag, onClose }) => (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title="RPE / RIR · דירוג מאמץ"
      ariaLabel="בחירת דירוג מאמץ RPE ו-RIR"
    >
      <RPEPickerBody
        currentValue={currentValue}
        {...(targetRPE !== undefined ? { targetRPE } : {})}
        {...(currentTag !== undefined ? { currentTag } : {})}
        onSelect={onSelect}
        {...(onSelectTag ? { onSelectTag } : {})}
      />
    </Sheet>
  )
);

RPEPicker.displayName = 'RPEPicker';

export default RPEPicker;
