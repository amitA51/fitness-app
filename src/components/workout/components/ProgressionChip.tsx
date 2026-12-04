import { Check } from 'lucide-react';
import type { ProgressionSuggestion, SuggestionKind } from '../hooks/useProgressionSuggestion';

const CHIP_TONE: Record<
  SuggestionKind,
  { glyph: string; glyphColor: string; background: string; border: string }
> = {
  increase: {
    glyph: '↑',
    glyphColor: 'var(--fs-link)',
    background: 'color-mix(in srgb, var(--fs-accent) 16%, var(--fs-surface))',
    border: '1px solid color-mix(in srgb, var(--fs-accent) 45%, transparent)',
  },
  hold: {
    glyph: '=',
    glyphColor: 'var(--fs-muted)',
    background: 'var(--fs-surface)',
    border: '1px solid var(--fs-steel)',
  },
  decrease: {
    glyph: '↓',
    glyphColor: 'var(--fs-warn)',
    background: 'var(--color-warning-muted)',
    border: '1px solid color-mix(in srgb, var(--fs-warn) 45%, transparent)',
  },
};

export function ProgressionChip({
  suggestion,
  applied,
  onApply,
}: {
  suggestion: ProgressionSuggestion;
  applied: boolean;
  onApply: () => void;
}) {
  const tone = CHIP_TONE[suggestion.kind];
  return (
    <button
      type="button"
      onClick={onApply}
      aria-label={
        applied ? `כבר בסט הנוכחי: ${suggestion.value}. ${suggestion.reason}` : suggestion.ariaLabel
      }
      data-testid="progression-chip"
      data-kind={suggestion.kind}
      className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-1 active:scale-95 transition-transform"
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
        dir="ltr"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 5,
          padding: '4px 11px',
          borderRadius: 999,
          background: tone.background,
          border: tone.border,
          fontFamily: 'var(--font-display)',
          fontSize: 13,
          fontWeight: 700,
          color: 'var(--fs-ink)',
          fontVariantNumeric: 'tabular-nums',
          letterSpacing: '-0.01em',
          whiteSpace: 'nowrap',
        }}
      >
        {applied ? (
          <Check size={13} strokeWidth={3} aria-hidden style={{ color: tone.glyphColor }} />
        ) : (
          <span aria-hidden style={{ color: tone.glyphColor, fontWeight: 800 }}>
            {tone.glyph}
          </span>
        )}
        {suggestion.value}
      </span>
    </button>
  );
}
