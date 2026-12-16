import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { BrowserRouter, Route, Routes, type useLocation } from 'react-router-dom';
import { PageLoader } from './AppPageLoader';
import { saveOnboardingData, savePartialOnboardingData } from './appOnboarding';
import { AgeGate } from './components/consent/AgeGate';
import { ConsentGate } from './components/consent/ConsentGate';
import { AgeGateProvider } from './contexts/AgeGateContext';
import { useAuth } from './contexts/AuthContext';
import { ConsentProvider } from './contexts/ConsentContext';
import { PageErrorBoundary } from './errors/PageErrorBoundary';
import type { OnboardingData } from './pages/OnboardingFlow';
import { hasSignUpIntent, markWelcomeSeen } from './pages/login/firstLaunch';
import type { JoinedCoach } from './pages/onboarding/types';
import { AppShell } from './router/AppShell';
import { NotFound } from './router/NotFound';
import {
  AdminGuard,
  CoachGuard,
  NutritionGuard,
  RoleHome,
  TraineeGuard,
} from './router/RouteGuards';
import {
  AccessibilityStatement,
  JoinPage,
  Login,
  Nutrition,
  OnboardingFlow,
  PaywallScreen,
  PrivacyPage,
  ResetPassword,
  StravaCallbackPage,
  TermsPage,
} from './router/lazyPages';
import { ensureOnboardingProfileSeeded } from './router/onboardingSeed';
import { COACH_ROUTES, STANDARD_ROUTES, TRAINEE_COACH_ROUTES } from './router/routeConfig';
import { ROUTER_FUTURE } from './router/routerHelpers';
import { trackFunnel } from './services/analytics/funnel';
import {
  INVITE_CONTINUATION_CHANGED_EVENT,
  type JoinedCoachMarker,
  clearJoinedCoach,
  getJoinedCoach,
  getPendingInviteRedirect,
} from './services/authContinuation';

// Hidden operator screen stays declared in AppRouter.tsx per the /admin security audit.
const AdminUsers = lazy(() => import('./pages/admin/AdminUsers'));

// Preserved component re-exports for existing consumers and tests
export { AdminGuard, NutritionGuard, RoleHome } from './router/RouteGuards';

const ONBOARDING_COMPLETED_KEY = 'onboarding_completed';

interface LocalAuthSnapshot {
  userId: string | null;
  onboardingDone: boolean;
  pendingInviteRedirect: string | null;
  joinedMarker: JoinedCoachMarker | null;
}

function readOnboardingDone(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_COMPLETED_KEY) === 'true';
  } catch {
    return false;
  }
}

function readLocalAuthSnapshot(userId: string | null): LocalAuthSnapshot {
  return {
    userId,
    onboardingDone: readOnboardingDone(),
    pendingInviteRedirect: getPendingInviteRedirect(),
    joinedMarker: getJoinedCoach(userId),
  };
}

function AppRoutes({ location }: { location: ReturnType<typeof useLocation> }) {
  return (
    <Routes location={location}>
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/" element={<RoleHome />} />
      {STANDARD_ROUTES.map(({ path, pageLabel, element }) => (
        <Route
          key={path}
          path={path}
          element={<PageErrorBoundary pageLabel={pageLabel}>{element}</PageErrorBoundary>}
        />
      ))}
      <Route
        path="/nutrition"
        element={
          <NutritionGuard>
            <PageErrorBoundary pageLabel="עמוד התזונה">
              <Nutrition />
            </PageErrorBoundary>
          </NutritionGuard>
        }
      />
      {COACH_ROUTES.map(({ path, pageLabel, element }) => (
        <Route
          key={path}
          path={path}
          element={
            <CoachGuard>
              <PageErrorBoundary pageLabel={pageLabel}>{element}</PageErrorBoundary>
            </CoachGuard>
          }
        />
      ))}
      {TRAINEE_COACH_ROUTES.map(({ path, pageLabel, element }) => (
        <Route
          key={path}
          path={path}
          element={
            <TraineeGuard>
              <PageErrorBoundary pageLabel={pageLabel}>{element}</PageErrorBoundary>
            </TraineeGuard>
          }
        />
      ))}
      <Route
        path="/paywall"
        element={
          <AdminGuard>
            <PageErrorBoundary pageLabel="מנוי פרימיום">
              <PaywallScreen />
            </PageErrorBoundary>
          </AdminGuard>
        }
      />
      <Route
        path="/admin"
        element={
          <AdminGuard>
            <PageErrorBoundary pageLabel="ניהול משתמשים">
              <AdminUsers />
            </PageErrorBoundary>
          </AdminGuard>
        }
      />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

export function AppRouter() {
  const { status, user, clearGuest } = useAuth();
  const userId = user?.id ?? null;
  const [localAuth, setLocalAuth] = useState<LocalAuthSnapshot>(() =>
    readLocalAuthSnapshot(userId)
  );
  const [accountCoach, setAccountCoach] = useState<{
    userId: string;
    coach: JoinedCoach | null;
  } | null>(null);

  useEffect(() => {
    const refreshLocalAuthState = () => {
      setLocalAuth(readLocalAuthSnapshot(userId));
    };
    window.addEventListener('auth:local-data-cleared', refreshLocalAuthState);
    window.addEventListener(INVITE_CONTINUATION_CHANGED_EVENT, refreshLocalAuthState);
    return () => {
      window.removeEventListener('auth:local-data-cleared', refreshLocalAuthState);
      window.removeEventListener(INVITE_CONTINUATION_CHANGED_EVENT, refreshLocalAuthState);
    };
  }, [userId]);

  const activeLocalAuth = localAuth.userId === userId ? localAuth : readLocalAuthSnapshot(userId);
  const { onboardingDone, pendingInviteRedirect, joinedMarker } = activeLocalAuth;

  const needsAccountCoachCheck =
    status === 'authenticated' &&
    userId !== null &&
    !onboardingDone &&
    !pendingInviteRedirect &&
    !joinedMarker &&
    accountCoach?.userId !== userId;

  useEffect(() => {
    if (!needsAccountCoachCheck || userId === null) return;
    let live = true;
    void import('./services/coach/invitePeek')
      .then(({ peekLinkedCoach }) => peekLinkedCoach({ checkPlan: true }))
      .then((found) => {
        if (!live) return;
        setAccountCoach({
          userId,
          coach: found ? { name: found.name, hasPlan: found.hasPlan } : null,
        });
      })
      .catch(() => {
        if (!live) return;
        setAccountCoach({ userId, coach: null });
      });
    return () => {
      live = false;
    };
  }, [needsAccountCoachCheck, userId]);

  const joinedCoach = useMemo<JoinedCoach | null>(() => {
    if (joinedMarker && joinedMarker.userId === userId) {
      return { name: joinedMarker.coachName, hasPlan: false };
    }
    if (accountCoach && accountCoach.userId === userId) return accountCoach.coach;
    return null;
  }, [joinedMarker, accountCoach, userId]);

  useEffect(() => {
    if (status === 'authenticated') markWelcomeSeen();
    if (status === 'authenticated' || status === 'guest') {
      ensureOnboardingProfileSeeded();
    }
  }, [status]);

  const handleOnboardingComplete = useCallback(
    (data: OnboardingData) => {
      saveOnboardingData(data);
      trackFunnel('onboarding_completed', { role: 'trainee', persona: data.persona || 'solo' });
      clearJoinedCoach();
      setLocalAuth((prev) => ({
        ...prev,
        userId,
        onboardingDone: true,
        joinedMarker: null,
      }));
      if (status === 'guest' && hasSignUpIntent()) clearGuest();
    },
    [status, clearGuest, userId]
  );

  const handleOnboardingSkip = useCallback(
    (data: OnboardingData) => {
      savePartialOnboardingData(data, joinedCoach);
      try {
        localStorage.setItem(ONBOARDING_COMPLETED_KEY, 'true');
      } catch {
        // best-effort persistence
      }
      clearJoinedCoach();
      setLocalAuth((prev) => ({
        ...prev,
        userId,
        onboardingDone: true,
        joinedMarker: null,
      }));
    },
    [joinedCoach, userId]
  );

  if (status === 'loading') {
    return <PageLoader />;
  }

  if (typeof window !== 'undefined' && window.location.pathname === '/strava/callback') {
    return (
      <BrowserRouter future={ROUTER_FUTURE}>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/strava/callback" element={<StravaCallbackPage />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    );
  }

  if (typeof window !== 'undefined' && window.location.pathname === '/reset-password') {
    return (
      <BrowserRouter future={ROUTER_FUTURE}>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/reset-password" element={<ResetPassword />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    );
  }

  if (status === 'unauthenticated') {
    return (
      <BrowserRouter future={ROUTER_FUTURE}>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/join" element={<JoinPage />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/legal/terms" element={<TermsPage />} />
            <Route path="/legal/privacy" element={<PrivacyPage />} />
            <Route path="/accessibility" element={<AccessibilityStatement />} />
            <Route path="*" element={<Login />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    );
  }

  if (!onboardingDone && !pendingInviteRedirect) {
    if (needsAccountCoachCheck) return <PageLoader />;
    return (
      <Suspense fallback={<PageLoader />}>
        <OnboardingFlow
          onComplete={handleOnboardingComplete}
          onSkip={handleOnboardingSkip}
          joinedCoach={joinedCoach}
        />
      </Suspense>
    );
  }

  return (
    <BrowserRouter future={ROUTER_FUTURE}>
      <AgeGateProvider>
        <AgeGate>
          <ConsentProvider>
            <ConsentGate>
              <AppShell key={user?.id ?? 'guest'} RoutesView={AppRoutes} />
            </ConsentGate>
          </ConsentProvider>
        </AgeGate>
      </AgeGateProvider>
    </BrowserRouter>
  );
}
