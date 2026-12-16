// PRCelebrationBanner — Fresh Steel / Obsidian
// Compact, non-blocking toast-style banner for a just-broken personal record.
// Lime (--fs-signal) is RESERVED for the PR moment app-wide — this is the one
// earned use. No full-screen takeover: the set flow is never interrupted.
//
// Purely visual: WorkoutAriaLive already announces the PR to screen readers,
// so this banner is aria-hidden and pointer-events-none. Auto-dismisses after
// AUTO_HIDE_MS via the parent's HIDE_PR_CELEBRATION dispatch. Under
// prefers-reduced-motion it appears/disappears as a static badge.

import { AnimatePresence, m } from 'framer-motion';
import { Trophy } from 'lucide-react';
import React, { useEffect } from 'react';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { type PersonalRecord, getPRDisplayText } from '../../../services/prService';
import { splitExerciseName } from '../core/exerciseDisplayName';

const AUTO_HIDE_MS = 2500;

const PR_TYPE_LABEL: Record<string, string> = {
  weight: 'שיא משקל',
  volume: 'שיא נפח',
  reps: 'שיא חזרות',
  '1rm': 'שיא 1RM',
};

interface PRCelebrationBannerProps {
  pr: PersonalRecord | null;
  onDismiss: () => void;
}

const PRCelebrationBanner: React.FC<PRCelebrationBannerProps> = ({ pr, onDismiss }) => {
  const reduced = useReducedMotion();

  // Auto-hide. A new PR payload (new id) while visible resets the timer.
  useEffect(() => {
    if (!pr) return undefined;
    const timeout = setTimeout(onDismiss, AUTO_HIDE_MS);
    return () => clearTimeout(timeout);
  }, [pr, onDismiss]);

  return (
    <AnimatePresence>
      {pr && (
        <m.div
          key={pr.id}
          initial={reduced ? { opacity: 1 } : { opacity: 0, y: 16, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduced ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: 12 }}
          transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 320, damping: 26 }}
          aria-hidden="true"
          className="fixed inset-x-0 z-50 flex justify-center pointer-events-none px-4 bottom-[calc(env(safe-area-inset-bottom,0px)+192px)] lg:bottom-[84px]"
        >
          <div
            dir="rtl"
            className="premium-dark-surface pointer-events-auto relative flex items-center gap-3 max-w-[380px] w-full px-4 py-3"
            style={{
              borderRadius: '20px 14px 20px 14px',
              border: '1.5px solid var(--fs-signal)',
              boxShadow:
                'var(--shadow-deep), 0 0 24px color-mix(in srgb, var(--fs-signal) 26%, transparent)',
            }}
          >
            <span
              className="size-[38px] rounded-xl grid place-items-center shrink-0"
              style={{
                background: 'var(--fs-signal)',
                color: 'var(--color-on-mustard)',
              }}
            >
              <Trophy size={18} strokeWidth={2.5} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 mb-0.5">
                <span
                  dir="ltr"
                  className="inline-flex items-center px-[7px] py-[1px] rounded-full text-xs font-extrabold leading-[1.2] tracking-[0.02em] shrink-0"
                  style={{
                    background: 'var(--fs-signal)',
                    color: 'var(--color-on-mustard)',
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  PR
                </span>
                <span
                  className="text-xs font-bold"
                  style={{
                    fontFamily: 'var(--font-body)',
                    color: 'var(--fs-signal)',
                  }}
                >
                  {PR_TYPE_LABEL[pr.type] ?? 'שיא אישי'}
                </span>
              </div>
              <div
                className="truncate font-bold text-[15.5px] leading-[1.2]"
                style={{
                  fontFamily: 'var(--font-display)',
                  color: 'var(--color-ink-on-dark)',
                }}
              >
                {splitExerciseName(pr.exerciseName).primary}
              </div>
              <div
                className="text-xs font-medium tabular-nums mt-0.5"
                style={{
                  fontFamily: 'var(--font-body)',
                  color: 'rgba(var(--text-on-navy-rgb), 0.78)',
                }}
              >
                {getPRDisplayText(pr)
                  .replace(/ק"ג/g, 'ק״ג')
                  .replace(/\s*\|\s*/g, ' · ')}
              </div>
            </div>
          </div>
        </m.div>
      )}
    </AnimatePresence>
  );
};

export default React.memo(PRCelebrationBanner);
