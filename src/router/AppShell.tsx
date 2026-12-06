import { AnimatePresence, m } from 'framer-motion';
import {
  type ReactNode,
  Suspense,
  lazy,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { PageLoader } from '../AppPageLoader';
import { getPageAccent } from '../appPathMeta';
import { NativePushTapBridge } from '../components/push/NativePushTapBridge';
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
  const { isWelcomeOpen } = useGuidance();
  const [everOpened, setEverOpened] = useState(isWelcomeOpen);

  useEffect(() => {
    if (isWelcomeOpen) setEverOpened(true);
  }, [isWelcomeOpen]);

  if (!everOpened) return null;
  return (
    <Suspense fallback={null}>
      <LazyWelcomeGuideSheet />
    </Suspense>
  );
}

function PostAuthInviteRedirect({ location }: { location: ReturnType<typeof useLocation> }) {
  const navigate = useNavigate();

  useEffect(() => {
    const redirect = getPendingInviteRedirect();
    if (!redirect || `${location.pathname}${location.search}` === redirect) return;
    navigate(redirect, { replace: true });
  }, [location.pathname, location.search, navigate]);

  return null;
}

export interface AppShellProps {
  renderRoutes: (location: ReturnType<typeof useLocation>) => ReactNode;
}

export function AppShell({ renderRoutes }: AppShellProps) {
  const location = useLocation();
  const navigationType = useNavigationType();
  const reduceMotion = useReducedMotion() ?? false;
  const slideX = useMemo(() => routeSlideOffset(navigationType === 'POP'), [navigationType]);
  useCloudDataReflection();
  useStravaAutoSync();
  useHealthAutoImport();

  const { isGuest } = useAuth();
  const isDesktop = useIsDesktop();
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
  const liveAnnouncement = useNavigationAccessibility(location.pathname, mainRef);

  const isWorkoutActive =
    location.pathname.startsWith('/workout') ||
    location.pathname.startsWith('/cardio/log') ||
    location.pathname.startsWith('/cardio/live');
  const showDesktopSidebar = isDesktop && !isWorkoutActive;
  const pageAccent = useMemo(() => getPageAccent(location.pathname), [location.pathname]);

  // Close the command palette if the user navigates into an active workout.
  useEffect(() => {
    if (isWorkoutActive) {
      setCommandPaletteOpen(false);
    }
  }, [isWorkoutActive]);

  // Lightweight global shortcut + custom-event listeners stay mounted in AppShell
  // so CommandPalette and KeyboardShortcutsModal chunks load strictly on demand.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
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
    };

    const onOpenShortcutsEvent = () => {
      openShortcuts();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener(OPEN_SHORTCUTS_EVENT, onOpenShortcutsEvent);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener(OPEN_SHORTCUTS_EVENT, onOpenShortcutsEvent);
    };
  }, [
    isWorkoutActive,
    commandPaletteOpen,
    shortcutsOpen,
    openCommandPalette,
    closeCommandPalette,
    openShortcuts,
    closeShortcuts,
  ]);

  return (
    <DataProvider>
      <CoachProvider>
        <PostAuthInviteRedirect location={location} />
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
                <NativePushTapBridge />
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
                  <Suspense
                    fallback={<PageLoader variant={pageLoaderVariant(location.pathname)} />}
                  >
                    <AnimatePresence mode="wait" initial={false}>
                      {reduceMotion ? (
                        <div key={location.pathname}>{renderRoutes(location)}</div>
                      ) : (
                        <m.div
                          key={location.pathname}
                          initial={{ opacity: 0, x: slideX }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, transition: { duration: 0 } }}
                          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                        >
                          {renderRoutes(location)}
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
