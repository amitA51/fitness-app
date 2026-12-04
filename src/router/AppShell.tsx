import { AnimatePresence, m } from 'framer-motion';
import {
  type ReactNode,
  Suspense,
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
import { WelcomeGuideSheet } from '../components/guidance/WelcomeGuideSheet';
import { NativePushTapBridge } from '../components/push/NativePushTapBridge';
import BottomNav from '../components/ui/BottomNav';
import { CommandPalette } from '../components/ui/CommandPalette';
import { DesktopSidebar } from '../components/ui/DesktopSidebar';
import { ToastContainer } from '../components/ui/GlobalToast';
import { KeyboardShortcutsModal } from '../components/ui/KeyboardShortcutsModal';
import { OfflineIndicator } from '../components/ui/OfflineIndicator';
import { useAuth } from '../contexts/AuthContext';
import { CoachProvider } from '../contexts/CoachContext';
import { DataProvider } from '../contexts/DataContext';
import { GuidanceProvider } from '../contexts/GuidanceContext';
import { PageThemeProvider } from '../contexts/PageThemeContext';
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
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const openCommandPalette = useCallback(() => setCommandPaletteOpen(true), []);
  const closeCommandPalette = useCallback(() => setCommandPaletteOpen(false), []);
  const openShortcuts = useCallback(() => setShortcutsOpen(true), []);
  const closeShortcuts = useCallback(() => setShortcutsOpen(false), []);

  const mainRef = useRef<HTMLElement | null>(null);
  const liveAnnouncement = useNavigationAccessibility(location.pathname, mainRef);

  const isWorkoutActive =
    location.pathname.startsWith('/workout') ||
    location.pathname.startsWith('/cardio/log') ||
    location.pathname.startsWith('/cardio/live');
  const showDesktopSidebar = isDesktop && !isWorkoutActive;
  const pageAccent = useMemo(() => getPageAccent(location.pathname), [location.pathname]);

  return (
    <DataProvider>
      <CoachProvider>
        <PostAuthInviteRedirect location={location} />
        <GuidanceProvider>
          <PageThemeProvider page={pageAccent}>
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
              <WelcomeGuideSheet />
              <div className="sr-only" aria-live="polite" aria-atomic="true">
                {liveAnnouncement}
              </div>
              {showDesktopSidebar && (
                <DesktopSidebar
                  onOpenCommandPalette={openCommandPalette}
                  onOpenShortcuts={openShortcuts}
                />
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
                <Suspense fallback={<PageLoader variant={pageLoaderVariant(location.pathname)} />}>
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
              {!isWorkoutActive && (
                <CommandPalette
                  isOpen={commandPaletteOpen}
                  onClose={closeCommandPalette}
                  onOpen={openCommandPalette}
                  onOpenShortcuts={openShortcuts}
                />
              )}
              <KeyboardShortcutsModal
                isOpen={shortcutsOpen}
                onClose={closeShortcuts}
                onOpen={openShortcuts}
              />
            </div>
          </PageThemeProvider>
        </GuidanceProvider>
      </CoachProvider>
    </DataProvider>
  );
}
