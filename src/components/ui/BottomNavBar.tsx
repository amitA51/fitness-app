import { LayoutGroup } from 'framer-motion';
import { MessageSquare, MoreHorizontal } from 'lucide-react';
import { Suspense, lazy, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useCoach } from '../../contexts/CoachContext';
import { useScrollContainer } from '../../contexts/ScrollContainerContext';
import { useMountWhileOpen } from '../../hooks/useMountWhileOpen';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useUnreadMessages } from '../../hooks/useUnreadMessages';
import { DUR, FRAMER_EASE } from '../../lib/motionTokens';
import { useCoachWorkspaceEnabled } from '../../services/coach/coachWorkspacePrefs';
import { triggerHapticEffect } from '../../utils/haptics';
import { prefetchRoute } from '../../utils/routePrefetch';
import { BottomNavTabVisual } from './BottomNavTabVisual';
import {
  COACH_MAIN_TABS,
  COACH_MORE_PATHS,
  PERSONAL_COACH_MORE_PATHS,
  TRAINEE_MAIN_TABS,
  TRAINEE_MORE_PATHS,
  buildBottomNavMoreGroups,
  matchesBottomNavPath,
  scrollMainToTop,
} from './bottomNavData';
import { useTraineeChatTarget } from './useTraineeChatTarget';

const LazyBottomNavMoreSheet = lazy(() =>
  import('./BottomNavMoreSheet').then((mod) => ({ default: mod.BottomNavMoreSheet }))
);

const TAB_CLASS =
  'relative flex flex-col items-center justify-center gap-0.5 w-full h-full min-h-[48px] transition-[color,transform] duration-150 ease-out active:scale-[0.95] motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-transparent focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--fs-surface)] rounded-xl';

export interface BottomNavBarProps {
  showNutritionTab: boolean;
}

export const BottomNavBar = memo(function BottomNavBar({ showNutritionTab }: BottomNavBarProps) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { isCoach } = useCoach();
  const coachWorkspaceEnabled = useCoachWorkspaceEnabled();
  const showCoachShell = isCoach && coachWorkspaceEnabled;
  const { mainRef } = useScrollContainer();
  const unread = useUnreadMessages();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreMounted = useMountWhileOpen(moreOpen);
  const reduced = useReducedMotion();

  const ulRef = useRef<HTMLUListElement>(null);
  const prevUnreadRef = useRef(unread);

  const mainTabs = useMemo(() => {
    const tabs = showCoachShell ? COACH_MAIN_TABS : TRAINEE_MAIN_TABS;
    if (showNutritionTab) return tabs;
    return tabs.filter(({ path }) => path !== '/nutrition');
  }, [showCoachShell, showNutritionTab]);
  const morePaths = showCoachShell
    ? COACH_MORE_PATHS
    : isCoach
      ? PERSONAL_COACH_MORE_PATHS
      : TRAINEE_MORE_PATHS;

  // Trainee chat deep-link target (resolved from active coaches). Coaches reach
  // chat via the dedicated הודעות tab, so this only fetches for trainees.
  const traineeChatTarget = useTraineeChatTarget(!isCoach);

  const tapHaptic = useCallback(() => {
    if (!reduced) triggerHapticEffect('selection');
  }, [reduced]);

  const handleScrollToTop = useCallback(() => {
    scrollMainToTop(mainRef?.current ?? null, reduced);
  }, [mainRef, reduced]);

  const isMoreActive = useMemo(
    () => morePaths.some((p) => matchesBottomNavPath(pathname, p)),
    [pathname, morePaths]
  );

  // Longest match wins so nested coach paths light the right tab
  // (/coach/clients/:id -> מתאמנים, not בית which is a prefix of everything).
  const activeMainPath = useMemo(() => {
    const matches = mainTabs.filter(({ path }) => matchesBottomNavPath(pathname, path));
    if (matches.length === 0) return undefined;
    return matches.reduce((best, t) => (t.path.length > best.path.length ? t : best)).path;
  }, [pathname, mainTabs]);

  // Badge pop only when the unread count INCREASES (not on every render).
  useEffect(() => {
    const increased = unread > prevUnreadRef.current;
    prevUnreadRef.current = unread;
    if (reduced || !increased) return;
    const badge = ulRef.current?.querySelector<HTMLElement>('.js-nav-badge');
    if (badge && typeof badge.animate === 'function') {
      const anim = badge.animate(
        [
          { transform: 'scale(0.85)', opacity: 0.7 },
          { transform: 'scale(1)', opacity: 1 },
        ],
        {
          duration: DUR.base * 1000,
          easing: `cubic-bezier(${FRAMER_EASE.popHard.join(', ')})`,
          fill: 'none',
        }
      );
      return () => {
        anim.cancel();
      };
    }
  }, [unread, reduced]);

  const moreGroups = useMemo(
    () => buildBottomNavMoreGroups(showCoachShell, traineeChatTarget, isCoach),
    [showCoachShell, traineeChatTarget, isCoach]
  );

  const handleMoreNavigate = useCallback(
    (path: string) => {
      tapHaptic();
      setMoreOpen(false);
      navigate(path);
    },
    [tapHaptic, navigate]
  );

  const handleCloseMore = useCallback(() => setMoreOpen(false), []);

  return (
    <>
      <nav
        aria-label="ניווט ראשי"
        className="fixed bottom-0 inset-x-0 z-nav safe-area-bottom glass-nav"
        style={{
          contain: 'layout style paint',
          borderTop: '1px solid var(--nav-border)',
          borderInline: 'none',
          borderBottom: 'none',
          boxShadow: 'var(--nav-shadow), inset 0 1px 0 var(--fs-surface-shine-strong)',
        }}
      >
        <LayoutGroup id="bottom-nav">
          <ul
            ref={ulRef}
            className="relative flex justify-around items-center min-h-16 max-w-md mx-auto px-1"
            style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 6px)' }}
          >
            {mainTabs.map(({ path, label, icon }) => {
              const isActive = path === activeMainPath;
              const tabBadge = showCoachShell && path === '/coach/messages' ? unread : 0;
              return (
                <li key={path} className="flex-1 h-full">
                  <Link
                    to={path}
                    aria-current={isActive ? 'page' : undefined}
                    aria-label={tabBadge > 0 ? `${label} (${tabBadge} הודעות שלא נקראו)` : label}
                    onTouchStart={() => prefetchRoute(path)}
                    onMouseEnter={() => prefetchRoute(path)}
                    onFocus={() => prefetchRoute(path)}
                    onClick={(e) => {
                      tapHaptic();
                      if (!isActive) return;
                      e.preventDefault();
                      handleScrollToTop();
                    }}
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter' && e.key !== ' ') return;
                      e.preventDefault();
                      tapHaptic();
                      const linkEl = e.currentTarget as HTMLAnchorElement;
                      if (!isActive) linkEl.click();
                      else handleScrollToTop();
                    }}
                    className={TAB_CLASS}
                  >
                    <BottomNavTabVisual
                      icon={icon}
                      label={label}
                      isActive={isActive}
                      reduced={reduced}
                      badgeCount={tabBadge}
                    />
                  </Link>
                </li>
              );
            })}

            {/* "עוד" — opens the role sheet; for trainees it carries the unread
                badge (coaches see it on the הודעות tab instead). */}
            <li className="flex-1 h-full">
              <button
                type="button"
                onClick={() => {
                  tapHaptic();
                  setMoreOpen(true);
                }}
                aria-haspopup="dialog"
                aria-expanded={moreOpen}
                aria-current={isMoreActive ? 'page' : undefined}
                aria-label={!isCoach && unread > 0 ? `עוד (${unread} הודעות שלא נקראו)` : 'עוד'}
                className={TAB_CLASS}
              >
                <BottomNavTabVisual
                  icon={!isCoach && unread > 0 ? MessageSquare : MoreHorizontal}
                  label="עוד"
                  isActive={isMoreActive}
                  reduced={reduced}
                  badgeCount={isCoach ? 0 : unread}
                />
              </button>
            </li>
          </ul>
        </LayoutGroup>
      </nav>

      {moreMounted && (
        <Suspense fallback={null}>
          <LazyBottomNavMoreSheet
            isOpen={moreOpen}
            onClose={handleCloseMore}
            groups={moreGroups}
            pathname={pathname}
            unread={unread}
            onNavigate={handleMoreNavigate}
          />
        </Suspense>
      )}
    </>
  );
});
