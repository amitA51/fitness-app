// ============================================================================
// SendHaloButton — faithful Fresh Steel / Obsidian replication of Scrolltide's
// "Send Halo": an AI composer send button whose luminous halo ring fills and
// brightens progressively as the user types, signalling readiness before tap.
// ============================================================================

import { Send } from 'lucide-react';
import { forwardRef, memo } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';

export interface SendHaloButtonProps {
  /** Whether the form is currently ready to submit. */
  canSend: boolean;
  /** Progress from 0 (empty) to 1 (rich prompt ready) driving halo intensity. */
  fillRatio: number;
  label: string;
  ariaDescribedBy?: string;
}

export const SendHaloButton = memo(
  forwardRef<HTMLButtonElement, SendHaloButtonProps>(function SendHaloButton(
    { canSend, fillRatio, label, ariaDescribedBy },
    ref
  ) {
    const reduced = useReducedMotion();
    const clamped = Math.min(1, Math.max(0, fillRatio));
    const sweepDeg = Math.round(clamped * 360);
    const haloOpacity = canSend ? 0.45 + clamped * 0.55 : clamped * 0.25;

    return (
      <button
        ref={ref}
        type="submit"
        aria-disabled={!canSend}
        aria-describedby={ariaDescribedBy}
        className="send-halo-btn focus-ring active:scale-[0.97] motion-reduce:active:scale-100"
        data-ready={canSend ? 'true' : 'false'}
        style={{
          position: 'relative',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          minHeight: 48,
          minWidth: 48,
          paddingInlineStart: 8,
          paddingInlineEnd: 16,
          borderRadius: 'var(--radius-full)',
          border: canSend
            ? '1px solid color-mix(in srgb, var(--fs-accent) 55%, transparent)'
            : '1px solid var(--color-border)',
          background: canSend ? 'var(--btn-primary-bg)' : 'var(--fs-surface-2)',
          color: canSend ? 'var(--btn-primary-text)' : 'var(--fs-muted)',
          fontFamily: 'var(--font-body)',
          fontSize: 14.5,
          fontWeight: 700,
          cursor: canSend ? 'pointer' : 'default',
          flexShrink: 0,
          boxShadow: canSend
            ? `inset 0 1px 0 rgba(255, 255, 255, 0.28), 0 0 ${Math.round(10 + clamped * 16)}px color-mix(in srgb, var(--fs-accent) ${Math.round(20 + clamped * 26)}%, transparent)`
            : 'none',
          transition: reduced
            ? 'none'
            : 'background-color 220ms ease, color 220ms ease, box-shadow 260ms ease, border-color 220ms ease, transform 120ms ease',
        }}
      >
        {/* Circular arrow inside progressive luminous halo */}
        <span
          aria-hidden="true"
          style={{
            position: 'relative',
            display: 'inline-grid',
            placeItems: 'center',
            width: 34,
            height: 34,
            borderRadius: 9999,
            background: canSend
              ? 'color-mix(in srgb, var(--fs-accent) 20%, transparent)'
              : 'color-mix(in srgb, var(--fs-ink) 6%, transparent)',
            flexShrink: 0,
          }}
        >
          {/* Progressive conic halo ring that fills as text enters */}
          <span
            style={{
              position: 'absolute',
              inset: -2,
              borderRadius: 9999,
              padding: 2,
              background: `conic-gradient(from -90deg, var(--fs-accent) ${sweepDeg}deg, color-mix(in srgb, var(--fs-muted) 22%, transparent) ${sweepDeg}deg)`,
              WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
              WebkitMaskComposite: 'xor',
              mask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
              maskComposite: 'exclude',
              opacity: haloOpacity,
              transition: reduced ? 'none' : 'opacity 220ms ease',
            }}
          />
          <Send
            size={15}
            strokeWidth={2.3}
            className="rtl:-scale-x-100"
            style={{
              transform: canSend && !reduced ? 'scale(1.06)' : 'scale(0.95)',
              transition: reduced ? 'none' : 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />
        </span>
        <span>{label}</span>
      </button>
    );
  })
);

export default SendHaloButton;
