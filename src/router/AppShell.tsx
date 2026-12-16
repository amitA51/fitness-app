import { AnimatePresence, m } from 'framer-motion';
import {
  type ComponentType,
  Suspense,
  lazy,
  memo,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { PageLoader } from '../AppPageLoader';
import { getPageAccent } from '../appPathMeta';
import BottomNav from '../components/ui/BottomNav';
import { ToastContainer } from '../components/ui/GlobalToast';
import { OfflineIndicator } from '../components/ui/OfflineIndicator';
import { useAuth } from '../contexts/AuthContext';
import { CoachProvider } from '../contexts/CoachContext';
import { DataProvider } from '../contexts/DataContext';
import { GuidanceProvider, useGuidance } from '../contexts/GuidanceContext';
import { PageThemeProvider } from '../contexts/PageThemeContext';
import { ScrollContainerProvider } from '../contexts/ScrollContainerContext';
import { useCloudDataReflection } from '../hooks/useCloudDataReflection';
import { useHealthAutoImport } from '../hooks/useHealthAutoImport';
import { useIsDesktop } from '../hooks/useMediaQuery';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { useStravaAutoSync } from '../hooks/useStravaAutoSync';
import { getPendingInviteRedirect } from '../services/authContinuation';
import { getPlatform, isNativePlatform } from '../utils/platform';
import { scheduleIdlePrefetch } from '../utils/routePrefetch';
import { cn } from '../utils/styles';
import { pageLoaderVariant, routeSlideOffset } from './routerHelpers';
import { useNavigationAccessibility } from './useNavigationAccessibility';

const MemoizedBottomNav = memo(BottomNav);

const LazyDesktopSidebar = lazy(() =>
  import('../components/ui/DesktopSidebar').then((mod) => ({ default: mod.DesktopSidebar }))
);
const LazyCommandPalette = lazy(() =>
  import('../components/ui/CommandPalette').then((mod) => ({ default: mod.CommandPalette }))
);
const LazyKeyboardShortcutsModal = lazy(() =>
  import('../components/ui/KeyboardShortcutsModal').then((mod) => ({
    default: mod.KeyboardShortcutsModal,
  }))
);
const LazyWelcomeGuideSheet = lazy(() => import('../components/guidance/WelcomeGuideSheet'));
const LazyNativePushTapBridge = lazy(() =>
  import('../components/push/NativePushTapBridge').then((mod) => ({
    default: mod.NativePushTapBridge,
  }))
);

const OPEN_SHORTCUTS_EVENT = 'sparkos:open-shortcuts';

function isEditableElement(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName?.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
  return el.isContentEditable;
}

/**
 * Only fetches and mounts `WelcomeGuideSheet` when guidance is actually opened,
 * keeping returning sessions off the welcome-sheet chunk during cold boot.
 */
function WelcomeGuideHost() {
  const { hasOpenedWelcome } = useGuidance();

  if (!hasOpenedWelcome) return null;
  return (
    <Suspense fallback={null}>
      <LazyWelcomeGuideSheet />
    </Suspense>
  );
}

function PostAuthInviteRedirect({
  pathname,
  search,
}: {
  pathname: string;
  search: string;
}) {
  const navigate = useNavigate();

  useEffect(() => {
    const redirect = getPendingInviteRedirect();
    if (!redirect || `${pathname}${search}` === redirect) return;
    navigate(redirect, { replace: true });
  }, [pathname, search, navigate]);

  return null;
}

export interface AppShellProps {
  RoutesView: ComponentType<{ location: ReturnType<typeof useLocation> }>;
}

export function AppShell({ RoutesView }: AppShellProps) {
  const routeLocation = useLocation();
  const { pathname, search } = routeLocation;
  const navigationType = useNavigationType();
  const reduceMotion = useReducedMotion();
  const slideX = useMemo(() => routeSlideOffset(navigationType === 'POP'), [navigationType]);
  useCloudDataReflection();
  useStravaAutoSync();
  useHealthAutoImport();

  const { isGuest } = useAuth();
  const isDesktop = useIsDesktop();
  const isIosNative = isNativePlatform() && getPlatform() === 'ios';
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [commandPaletteMounted, setCommandPaletteMounted] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [shortcutsMounted, setShortcutsMounted] = useState(false);

  const openCommandPalette = useCallback(() => {
    setCommandPaletteMounted(true);
    setCommandPaletteOpen(true);
  }, []);
  const closeCommandPalette = useCallback(() => setCommandPaletteOpen(false), []);
  const openShortcuts = useCallback(() => {
    setShortcutsMounted(true);
    setShortcutsOpen(true);
  }, []);
  const closeShortcuts = useCallback(() => setShortcutsOpen(false), []);

  const mainRef = useRef<HTMLElement | null>(null);
  const liveAnnouncement = useNavigationAccessibility(pathname, mainRef);

  const isWorkoutActive =
    pathname.startsWith('/workout') ||
    pathname.startsWith('/cardio/log') ||
    pathname.startsWith('/cardio/live');
  const showDesktopSidebar = isDesktop && !isWorkoutActive;
  const pageAccent = useMemo(() => getPageAccent(pathname), [pathname]);

  // Close the command palette if the user navigates into an active workout.
  useEffect(() => {
    if (isWorkoutActive) {
      setCommandPaletteOpen(false);
    }
  }, [isWorkoutActive]);

  // Predictively warm top solo-training route chunks during post-paint idle slices
  // so navigating to Workout, Templates, or Progress opens without chunk wait.
  useEffect(() => {
    if (isWorkoutActive) return;
    return scheduleIdlePrefetch();
  }, [isWorkoutActive]);

  // Lightweight global shortcut + custom-event listeners stay mounted in AppShell
  // so CommandPalette and KeyboardShortcutsModal chunks load strictly on demand.
  const handleGlobalKeyDown = useEffectEvent((e: KeyboardEvent) => {
    // Ctrl+K / Cmd+K — physical KeyK check works on Hebrew keyboard layouts too.
    if (
      !isWorkoutActive &&
      (e.metaKey || e.ctrlKey) &&
      !e.altKey &&
      (e.code === 'KeyK' || e.key.toLowerCase() === 'k')
    ) {
      const openDialog = document.querySelector('[role="dialog"]');
      if (openDialog && !commandPaletteOpen) return;
      e.preventDefault();
      if (commandPaletteOpen) {
        closeCommandPalette();
      } else {
        openCommandPalette();
      }
      return;
    }

    // `?` (Shift+/) opens the keyboard shortcuts modal.
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isEditableElement(e.target)) return;
    if (e.key === '?' || (e.shiftKey && e.code === 'Slash')) {
      const openDialog = document.querySelector('[role="dialog"]');
      if (openDialog && !shortcutsOpen) return;
      e.preventDefault();
      if (shortcutsOpen) {
        closeShortcuts();
      } else {
        openShortcuts();
      }
    }
  });

  const handleOpenShortcutsEvent = useEffectEvent(() => {
    openShortcuts();
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: React 19 useEffectEvent callbacks are non-reactive
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => handleGlobalKeyDown(e);
    const onOpenShortcuts = () => handleOpenShortcutsEvent();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener(OPEN_SHORTCUTS_EVENT, onOpenShortcuts);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener(OPEN_SHORTCUTS_EVENT, onOpenShortcuts);
    };
  }, []);

  return (
    <DataProvider>
      <CoachProvider>
        <PostAuthInviteRedirect pathname={pathname} search={search} />
        <GuidanceProvider>
          <PageThemeProvider page={pageAccent}>
            <ScrollContainerProvider mainRef={mainRef}>
              <a href="#main-content" className="skip-link">
                דילוג לתוכן הראשי
              </a>
              <div
                className={cn(
                  'app-shell min-h-screen min-h-[100dvh] flex flex-col',
                  showDesktopSidebar && 'lg:flex-row'
                )}
                style={{ background: 'var(--fs-bg)', color: 'var(--fs-ink)' }}
              >
                <OfflineIndicator isGuest={isGuest} />
                <ToastContainer />
                {isIosNative && (
                  <Suspense fallback={null}>
                    <LazyNativePushTapBridge />
                  </Suspense>
                )}
                <WelcomeGuideHost />
                <div className="sr-only" aria-live="polite" aria-atomic="true">
                  {liveAnnouncement}
                </div>
                {showDesktopSidebar && (
                  <Suspense
                    fallback={
                      <aside
                        aria-hidden="true"
                        className="sticky top-0 h-screen h-[100dvh] shrink-0"
                        style={{
                          width: 260,
                          background: 'var(--fs-surface)',
                          borderInlineEnd: '1px solid var(--color-border)',
                        }}
                      />
                    }
                  >
                    <LazyDesktopSidebar
                      onOpenCommandPalette={openCommandPalette}
                      onOpenShortcuts={openShortcuts}
                    />
                  </Suspense>
                )}
                <main
                  ref={mainRef}
                  id="main-content"
                  className={cn('flex-1 min-w-0 overflow-y-auto')}
                  tabIndex={-1}
                  style={{
                    contain: 'layout style',
                    ...(!isWorkoutActive &&
                      !isDesktop && {
                        paddingBottom:
                          'calc(var(--nav-height) + env(safe-area-inset-bottom, 0px) + var(--space-4))',
                      }),
                  }}
                >
                  <Suspense fallback={<PageLoader variant={pageLoaderVariant(pathname)} />}>
                    <AnimatePresence mode="wait" initial={false}>
                      {reduceMotion ? (
                        <div key={pathname}>
                          <RoutesView location={routeLocation} />
                        </div>
                      ) : (
                        <m.div
                          key={pathname}
                          initial={{ opacity: 0, x: slideX }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, transition: { duration: 0 } }}
                          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                        >
                          <RoutesView location={routeLocation} />
                        </m.div>
                      )}
                    </AnimatePresence>
                  </Suspense>
                </main>
                {!isWorkoutActive && !isDesktop && <MemoizedBottomNav />}
                {!isWorkoutActive && commandPaletteMounted && (
                  <Suspense fallback={null}>
                    <LazyCommandPalette
                      isOpen={commandPaletteOpen}
                      onClose={closeCommandPalette}
                      onOpen={openCommandPalette}
                      onOpenShortcuts={openShortcuts}
                      listenToShortcut={false}
                    />
                  </Suspense>
                )}
                {shortcutsMounted && (
                  <Suspense fallback={null}>
                    <LazyKeyboardShortcutsModal
                      isOpen={shortcutsOpen}
                      onClose={closeShortcuts}
                      onOpen={openShortcuts}
                      listenToShortcut={false}
                    />
                  </Suspense>
                )}
              </div>
            </ScrollContainerProvider>
          </PageThemeProvider>
        </GuidanceProvider>
      </CoachProvider>
    </DataProvider>
  );
}
