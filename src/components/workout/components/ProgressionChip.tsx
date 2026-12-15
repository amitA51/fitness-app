import { Check, Equal, Layers, TrendingDown, TrendingUp } from 'lucide-react';
import type { ProgressionSuggestion, SuggestionKind } from '../hooks/useProgressionSuggestion';

const CHIP_TONE: Record<SuggestionKind, { iconColor: string; background: string; border: string }> =
  {
    increase: {
      iconColor: 'var(--fs-link)',
      background: 'color-mix(in srgb, var(--fs-accent) 16%, var(--fs-surface))',
      border: '1px solid color-mix(in srgb, var(--fs-accent) 45%, transparent)',
    },
    hold: {
      iconColor: 'var(--fs-muted)',
      background: 'var(--fs-surface)',
      border: '1px solid var(--fs-steel)',
    },
    decrease: {
      iconColor: 'var(--fs-warn)',
      background: 'var(--color-warning-muted)',
      border: '1px solid color-mix(in srgb, var(--fs-warn) 45%, transparent)',
    },
  };

export interface ProgressionChipSuggestion extends ProgressionSuggestion {
  /** Optional delta badge provided by the progression engine (e.g. "+2.5 ק״ג", "+1 חזרה"). */
  deltaLabel?: string;
  /** Optional numeric weight delta (kg) from the progression engine. */
  weightDelta?: number;
  /** Optional numeric reps delta from the progression engine. */
  repsDelta?: number;
}

export interface ProgressionChipProps {
  suggestion: ProgressionChipSuggestion;
  applied: boolean;
  onApply: () => void;
  /** Optional 1-tap apply to all remaining incomplete working sets. */
  onApplyAll?: () => void;
  /** Count of remaining incomplete working sets (shows Apply-All when > 1). */
  remainingWorkingSets?: number;
  /** True when all remaining working sets already match the target. */
  appliedAll?: boolean;
}

function formatSuggestionDelta(suggestion: ProgressionChipSuggestion): string | null {
  if (suggestion.deltaLabel) return suggestion.deltaLabel;
  if (typeof suggestion.weightDelta === 'number' && suggestion.weightDelta !== 0) {
    const sign = suggestion.weightDelta > 0 ? '+' : '';
    return `${sign}${suggestion.weightDelta} ק״ג`;
  }
  if (typeof suggestion.repsDelta === 'number' && suggestion.repsDelta !== 0) {
    const sign = suggestion.repsDelta > 0 ? '+' : '';
    return `${sign}${suggestion.repsDelta} ${Math.abs(suggestion.repsDelta) === 1 ? 'חזרה' : 'חזרות'}`;
  }
  return null;
}

export function ProgressionChip({
  suggestion,
  applied,
  onApply,
  onApplyAll,
  remainingWorkingSets = 0,
  appliedAll = false,
}: ProgressionChipProps) {
  const tone = CHIP_TONE[suggestion.kind];
  const deltaText = formatSuggestionDelta(suggestion);
  const showCombinedTarget =
    suggestion.weight != null && suggestion.reps != null && !suggestion.value.includes('×');

  const KindIcon =
    suggestion.kind === 'increase'
      ? TrendingUp
      : suggestion.kind === 'decrease'
        ? TrendingDown
        : Equal;

  return (
    <div className="inline-flex items-center flex-wrap justify-center gap-1.5">
      <button
        type="button"
        onClick={onApply}
        aria-label={
          applied
            ? `כבר בסט הנוכחי: ${suggestion.value}. ${suggestion.reason}`
            : suggestion.ariaLabel
        }
        data-testid="progression-chip"
        data-kind={suggestion.kind}
        className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1 active:scale-95 motion-reduce:active:scale-100 transition-transform"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: 44,
          minWidth: 44,
          padding: '0 2px',
          background: 'transparent',
          border: 'none',
          borderRadius: 999,
          cursor: 'pointer',
          WebkitTapHighlightColor: 'transparent',
        }}
      >
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            padding: '5px 11px',
            borderRadius: 999,
            background: tone.background,
            border: tone.border,
            fontFamily: 'var(--font-body)',
            fontSize: 12.5,
            fontWeight: 700,
            color: 'var(--fs-ink)',
            whiteSpace: 'nowrap',
          }}
        >
          {applied ? (
            <Check size={13} strokeWidth={3} aria-hidden="true" style={{ color: tone.iconColor }} />
          ) : (
            <KindIcon
              size={13}
              strokeWidth={2.6}
              aria-hidden="true"
              style={{ color: tone.iconColor }}
            />
          )}
          <span style={{ color: 'var(--fs-accent-text)', fontWeight: 700 }}>יעד היום:</span>
          <span
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 13,
              fontWeight: 700,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {suggestion.value}
            {showCombinedTarget && (
              <>
                {' '}
                ×{' '}
                <span dir="ltr" className="kinetic-number">
                  {suggestion.reps}
                </span>
              </>
            )}
          </span>
          {deltaText && (
            <span
              dir="ltr"
              className="kinetic-number"
              style={{
                padding: '1px 6px',
                borderRadius: 999,
                background: 'var(--fs-surface)',
                color: tone.iconColor,
                fontFamily: 'var(--font-body)',
                fontSize: 11,
                fontWeight: 700,
              }}
            >
              {deltaText}
            </span>
          )}
        </span>
      </button>

      {onApplyAll && remainingWorkingSets > 1 && (
        <button
          type="button"
          onClick={onApplyAll}
          data-testid="progression-apply-all"
          aria-label={`החלת יעד היום (${suggestion.value}) על כל ${remainingWorkingSets} הסטים הנותרים`}
          className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1 active:scale-95 motion-reduce:active:scale-100 transition-transform"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 44,
            padding: '0 2px',
            background: 'transparent',
            border: 'none',
            borderRadius: 999,
            cursor: 'pointer',
            WebkitTapHighlightColor: 'transparent',
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '5px 10px',
              borderRadius: 999,
              background: appliedAll
                ? 'color-mix(in srgb, var(--fs-accent) 18%, var(--fs-surface))'
                : 'var(--fs-surface)',
              border: '1px solid color-mix(in srgb, var(--fs-accent) 32%, var(--color-border))',
              fontFamily: 'var(--font-body)',
              fontSize: 11.5,
              fontWeight: 700,
              color: 'var(--fs-accent-text)',
              whiteSpace: 'nowrap',
            }}
          >
            {appliedAll ? (
              <Check size={12} strokeWidth={3} aria-hidden="true" />
            ) : (
              <Layers size={12} strokeWidth={2.4} aria-hidden="true" />
            )}
            <span>החל לכל הסטים</span>
          </span>
        </button>
      )}
    </div>
  );
}
