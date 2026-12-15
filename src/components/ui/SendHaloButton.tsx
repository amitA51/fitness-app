// ============================================================================
// SendHaloButton — faithful Fresh Steel / Obsidian replication of Scrolltide's
// "Send Halo": an AI composer send button whose luminous halo ring fills and
// brightens progressively as the user types, signalling readiness before tap.
// ============================================================================

import { Send } from 'lucide-react';
import type React from 'react';
import { memo } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';

export interface SendHaloButtonProps {
  /** Whether the form is currently ready to submit. */
  canSend: boolean;
  /** Progress from 0 (empty) to 1 (rich prompt ready) driving halo intensity. */
  fillRatio: number;
  label: string;
  ariaDescribedBy?: string;
  ref?: React.Ref<HTMLButtonElement>;
}

export const SendHaloButton = memo(function SendHaloButton({
  canSend,
  fillRatio,
  label,
  ariaDescribedBy,
  ref,
}: SendHaloButtonProps) {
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
      className={`send-halo-btn focus-ring relative inline-flex items-center justify-center gap-2 min-h-[48px] min-w-[48px] ps-2 pe-4 rounded-full text-[14.5px] font-bold shrink-0 active:scale-[0.97] motion-reduce:active:scale-100 ${canSend ? 'cursor-pointer' : 'cursor-default'}`}
      data-ready={canSend ? 'true' : 'false'}
      style={{
        border: canSend
          ? '1px solid color-mix(in srgb, var(--fs-accent) 55%, transparent)'
          : '1px solid var(--color-border)',
        background: canSend ? 'var(--btn-primary-bg)' : 'var(--fs-surface-2)',
        color: canSend ? 'var(--btn-primary-text)' : 'var(--fs-muted)',
        fontFamily: 'var(--font-body)',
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
        className="relative inline-grid place-items-center size-[34px] rounded-full shrink-0"
        style={{
          background: canSend
            ? 'color-mix(in srgb, var(--fs-accent) 20%, transparent)'
            : 'color-mix(in srgb, var(--fs-ink) 6%, transparent)',
        }}
      >
        {/* Progressive conic halo ring that fills as text enters */}
        <span
          className="absolute -inset-0.5 rounded-full p-0.5"
          style={{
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
});

export default SendHaloButton;
