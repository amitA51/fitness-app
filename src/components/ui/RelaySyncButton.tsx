// ============================================================================
// RelaySyncButton — async sync pill inspired by Scrolltide's Relay & Liquid
// Glass ActionButton. Idle pill → label rolls away into an animated mint sync
// groove while running → rolls smoothly into a crisp check beside "סונכרן".
// ============================================================================

import { AnimatePresence, m } from 'framer-motion';
import { Check, RefreshCw } from 'lucide-react';
import { memo, useEffect, useRef, useState } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { triggerHapticEffect } from '../../utils/haptics';

export interface RelaySyncButtonProps {
  idleLabel: string;
  syncingLabel?: string;
  doneLabel?: string;
  isSyncing: boolean;
  disabled?: boolean;
  onClick: () => void;
}

const ROLL_EASE = [0.16, 1, 0.3, 1] as const;

export const RelaySyncButton = memo(function RelaySyncButton({
  idleLabel,
  syncingLabel = 'מסנכרנים…',
  doneLabel = 'סונכרן',
  isSyncing,
  disabled = false,
  onClick,
}: RelaySyncButtonProps) {
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState<'idle' | 'syncing' | 'done'>(isSyncing ? 'syncing' : 'idle');
  const prevSyncingRef = useRef(isSyncing);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    if (isSyncing) {
      setPhase('syncing');
    } else if (prevSyncingRef.current && !isSyncing) {
      setPhase('done');
      triggerHapticEffect('success');
      timer = setTimeout(() => setPhase('idle'), 2200);
    }
    prevSyncingRef.current = isSyncing;
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [isSyncing]);

  const isDone = phase === 'done';
  const isBusy = phase === 'syncing';

  return (
    <button
      type="button"
      onClick={() => {
        if (disabled || isBusy) return;
        triggerHapticEffect('tap', 'light');
        onClick();
      }}
      disabled={disabled || isBusy}
      aria-busy={isBusy || undefined}
      className="focus-ring relative w-full overflow-hidden rounded-full transition-transform active:scale-[0.985] motion-reduce:active:scale-100 disabled:cursor-not-allowed"
      style={{
        minHeight: 48,
        padding: '0 20px',
        border: isDone
          ? '1px solid color-mix(in srgb, var(--fs-accent) 60%, transparent)'
          : '1px solid color-mix(in srgb, var(--fs-surface-shine) 35%, transparent)',
        background: isDone
          ? 'var(--fs-accent)'
          : isBusy
            ? 'var(--fs-surface-2)'
            : 'var(--btn-primary-bg)',
        color: isDone
          ? 'var(--color-ink-on-accent)'
          : isBusy
            ? 'var(--fs-ink)'
            : 'var(--btn-primary-text)',
        opacity: disabled && !isBusy ? 0.45 : 1,
        fontFamily: 'var(--font-body)',
        fontSize: 15,
        fontWeight: 700,
        cursor: disabled || isBusy ? 'not-allowed' : 'pointer',
        boxShadow: isBusy
          ? 'inset 0 1px 4px rgba(13, 21, 22, 0.14)'
          : 'inset 0 1px 0 rgba(255, 255, 255, 0.25), var(--shadow-button)',
        transition: 'background-color 220ms ease, color 220ms ease, box-shadow 220ms ease',
      }}
    >
      <AnimatePresence mode="wait" initial={false}>
        {isBusy ? (
          <m.span
            key="syncing"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -12 }}
            transition={reduced ? { duration: 0 } : { duration: 0.2, ease: ROLL_EASE }}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 12,
              width: '100%',
            }}
          >
            {/* Recessed sync groove */}
            <span
              aria-hidden="true"
              style={{
                position: 'relative',
                flex: 1,
                maxWidth: 140,
                height: 8,
                borderRadius: 999,
                overflow: 'hidden',
                background: 'color-mix(in srgb, var(--fs-ink) 14%, transparent)',
              }}
            >
              <span
                className="relay-groove-sheen"
                style={{
                  position: 'absolute',
                  insetBlock: 0,
                  left: 0,
                  width: '48%',
                  borderRadius: 999,
                  background: 'var(--fs-accent)',
                }}
              />
            </span>
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>{syncingLabel}</span>
          </m.span>
        ) : isDone ? (
          <m.span
            key="done"
            initial={reduced ? { opacity: 1 } : { opacity: 0, scale: 0.9, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
            transition={reduced ? { duration: 0 } : { duration: 0.22, ease: ROLL_EASE }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
            }}
          >
            <Check size={17} strokeWidth={2.75} aria-hidden="true" />
            <span>{doneLabel}</span>
          </m.span>
        ) : (
          <m.span
            key="idle"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -10 }}
            transition={reduced ? { duration: 0 } : { duration: 0.18, ease: ROLL_EASE }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
            }}
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span>{idleLabel}</span>
          </m.span>
        )}
      </AnimatePresence>
    </button>
  );
});

export default RelaySyncButton;
