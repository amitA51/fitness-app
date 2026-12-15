import { m } from 'framer-motion';
import { Activity, Heart, LayoutGrid, User } from 'lucide-react';
import type React from 'react';
import { Suspense, lazy, memo, useCallback, useSyncExternalStore } from 'react';
import { FadeIn } from '../../../components/motion/FadeIn';
import { useIsRTL } from '../../../hooks/useIsRTL';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { triggerHapticEffect } from '../../../utils/haptics';
import '../progress.css';
import type { ProgressTab } from '../types';
import { arrowKeyTargetIndex } from './segmentedControlUtils';

// Lazy-load the WebGL2 glass lens only when motion is enabled on wide viewports
// so reduced-motion visitors and initial Progress never download engine.ts.
const LazyGlassLens = lazy(() => import('../../../components/liquid-glass/glass-lens'));

const PROGRESS_TABS: readonly { key: ProgressTab; label: string; icon: React.ReactNode }[] = [
  { key: 'overview', label: 'סקירה', icon: <LayoutGrid size={14} aria-hidden="true" /> },
  { key: 'workouts', label: 'אימונים', icon: <Activity size={14} aria-hidden="true" /> },
  { key: 'body', label: 'גוף', icon: <User size={14} aria-hidden="true" /> },
  { key: 'recovery', label: 'התאוששות', icon: <Heart size={14} aria-hidden="true" /> },
];

const WIDE_VIEWPORT_QUERY = '(min-width: 640px)';

function subscribeWideViewport(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }
  const mq = window.matchMedia(WIDE_VIEWPORT_QUERY);
  mq.addEventListener?.('change', onStoreChange);
  return () => mq.removeEventListener?.('change', onStoreChange);
}

function getWideViewportSnapshot(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia(WIDE_VIEWPORT_QUERY).matches;
  }
  return window.innerWidth >= 640;
}

interface ProgressTabBarProps {
  activeTab: ProgressTab;
  onSelectTab: (next: ProgressTab) => void;
}

export const ProgressTabBar = memo(function ProgressTabBar({
  activeTab,
  onSelectTab,
}: ProgressTabBarProps) {
  const isRTL = useIsRTL();
  const reducedMotion = useReducedMotion();
  const isWideViewport = useSyncExternalStore(
    subscribeWideViewport,
    getWideViewportSnapshot,
    () => false
  );
  const useGlassLens = !reducedMotion && isWideViewport;

  const handleTabKeyDown = useCallback(
    (e: React.KeyboardEvent, idx: number) => {
      const targetIdx = arrowKeyTargetIndex(e.key, isRTL, idx, PROGRESS_TABS.length);
      if (targetIdx === null) return;
      e.preventDefault();
      const next = PROGRESS_TABS[targetIdx];
      if (!next) return;
      onSelectTab(next.key);
      document.getElementById(`progress-tab-${next.key}`)?.focus();
    },
    [isRTL, onSelectTab]
  );

  return (
    <FadeIn className="pt-4 pb-2">
      <div
        data-glass-host={useGlassLens ? '' : undefined}
        className="liquid-glass-rail relative isolate flex w-full sm:inline-flex sm:w-auto items-center gap-0.5 sm:gap-1 p-1 rounded-full"
        role="tablist"
        aria-label="התקדמות"
      >
        {useGlassLens && (
          <Suspense fallback={null}>
            <LazyGlassLens value={activeTab} />
          </Suspense>
        )}
        {PROGRESS_TABS.map((tab, idx) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              type="button"
              key={tab.key}
              role="tab"
              id={`progress-tab-${tab.key}`}
              aria-selected={isActive}
              aria-controls={`progress-panel-${tab.key}`}
              tabIndex={isActive ? 0 : -1}
              onClick={() => {
                if (!isActive) triggerHapticEffect('selection', 'light');
                onSelectTab(tab.key);
              }}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className="pg-tab-btn relative flex-auto sm:flex-none px-2 sm:px-4 lg:px-5 py-2.5 text-[12.5px] sm:text-[13.5px] lg:text-sm whitespace-nowrap rounded-full focus-ring active:scale-[0.97] motion-reduce:active:scale-100"
            >
              {isActive &&
                (useGlassLens ? (
                  <span
                    data-glass-highlight
                    aria-hidden="true"
                    className="liquid-glass-active-pill absolute inset-0 rounded-full"
                  />
                ) : (
                  <m.span
                    {...(reducedMotion ? {} : { layoutId: 'progress-tab-active-pill' })}
                    transition={
                      reducedMotion
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 460, damping: 36 }
                    }
                    aria-hidden="true"
                    className="liquid-glass-active-pill absolute inset-0 rounded-full shadow-[var(--shadow-card)]"
                  />
                ))}
              <span className="relative z-20 inline-flex items-center gap-1 sm:gap-1.5">
                {tab.icon}
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </FadeIn>
  );
});
