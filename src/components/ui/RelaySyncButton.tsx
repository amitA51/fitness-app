// ============================================================================
// RelaySyncButton — async sync pill inspired by Scrolltide's Relay & Liquid
// Glass ActionButton. Idle pill → label rolls away into an animated mint sync
// groove while running → rolls smoothly into a crisp check beside "סונכרן".
// ============================================================================

import { AnimatePresence, m } from 'framer-motion';
import { Check, RefreshCw } from 'lucide-react';
import { memo, useEffect, useState } from 'react';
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
  const [syncCycle, setSyncCycle] = useState({ wasSyncing: false, showDone: false });

  if (syncCycle.wasSyncing !== isSyncing) {
    setSyncCycle({
      wasSyncing: isSyncing,
      showDone: !isSyncing && syncCycle.wasSyncing,
    });
  }

  useEffect(() => {
    if (!syncCycle.showDone) return undefined;
    triggerHapticEffect('success');
    const timer = setTimeout(() => {
      setSyncCycle((prev) => (prev.showDone ? { ...prev, showDone: false } : prev));
    }, 2200);
    return () => clearTimeout(timer);
  }, [syncCycle.showDone]);

  const isBusy = isSyncing;
  const isDone = !isSyncing && syncCycle.showDone;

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
      className="focus-ring relative w-full min-h-[48px] px-5 text-[15px] font-bold overflow-hidden rounded-full cursor-pointer transition-ui duration-200 active:scale-[0.985] motion-reduce:active:scale-100 disabled:cursor-not-allowed"
      style={{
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
        boxShadow: isBusy
          ? 'inset 0 1px 4px rgba(13, 21, 22, 0.14)'
          : 'inset 0 1px 0 rgba(255, 255, 255, 0.25), var(--shadow-button)',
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
            className="flex items-center justify-center gap-3 w-full"
          >
            {/* Recessed sync groove */}
            <span
              aria-hidden="true"
              className="relative flex-1 max-w-[140px] h-2 rounded-full overflow-hidden"
              style={{
                background: 'color-mix(in srgb, var(--fs-ink) 14%, transparent)',
              }}
            >
              <span
                className="relay-groove-sheen absolute inset-y-0 left-0 w-[48%] rounded-full"
                style={{ background: 'var(--fs-accent)' }}
              />
            </span>
            <span className="text-[13.5px] font-semibold">{syncingLabel}</span>
          </m.span>
        ) : isDone ? (
          <m.span
            key="done"
            initial={reduced ? { opacity: 1 } : { opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
            transition={reduced ? { duration: 0 } : { duration: 0.22, ease: ROLL_EASE }}
            className="inline-flex items-center justify-center gap-2"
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
            className="inline-flex items-center justify-center gap-2"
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
