import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getPageLabel } from '../appPathMeta';
import { trackPageView } from '../services/eventTracker';
import { logger } from '../utils/logger';

/**
 * Handles route-change scroll persistence/restoration, WCAG 2.4.2 document title,
 * focus management, screen-reader live announcement, and coach reminder loop.
 */
export function useNavigationAccessibility(
  pathname: string,
  mainRef: RefObject<HTMLElement | null>
): string {
  const prevPathRef = useRef<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  useLayoutEffect(() => {
    if (prevPathRef.current) {
      try {
        sessionStorage.setItem(`scroll:${prevPathRef.current}`, String(window.scrollY));
      } catch (error) {
        logger.app.warn('Failed to persist scroll position', error);
      }
    }

    let targetY = 0;
    try {
      const raw = sessionStorage.getItem(`scroll:${pathname}`);
      if (raw) {
        const y = Number(raw);
        if (Number.isFinite(y)) targetY = y;
      }
    } catch (error) {
      logger.app.warn('Failed to restore scroll position', error);
    }

    const label = getPageLabel(pathname);
    document.title = `${label} — SparkOS Fitness`;

    const rafId = requestAnimationFrame(() => {
      window.scrollTo({ top: targetY, behavior: 'auto' });
      const el = mainRef.current ?? (document.getElementById('main-content') as HTMLElement | null);
      el?.focus({ preventScroll: true });
      setLiveAnnouncement(`ניווט: ${label}`);
    });

    prevPathRef.current = pathname;
    trackPageView(pathname);

    return () => cancelAnimationFrame(rafId);
  }, [pathname, mainRef]);

  useEffect(() => {
    let active = true;
    let stopLoop: (() => void) | null = null;

    import('../services/coach/reminderService')
      .then(({ startReminderLoop }) => {
        if (active) stopLoop = startReminderLoop();
      })
      .catch((err) => logger.app.warn('Reminder loop failed to load', err));

    return () => {
      active = false;
      stopLoop?.();
    };
  }, []);

  return liveAnnouncement;
}
