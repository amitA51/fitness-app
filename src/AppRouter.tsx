import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { BrowserRouter, Route, Routes, type useLocation } from 'react-router-dom';
import { PageLoader } from './AppPageLoader';
import {
  getWeightGoalFromOnboarding,
  saveOnboardingData,
  savePartialOnboardingData,
} from './appOnboarding';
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
  AiCoachPage,
  CardioLivePage,
  CardioLogPage,
  CardioPage,
  ClientDetail,
  ClientReport,
  CoachClients,
  CoachGroups,
  CoachHome,
  CoachInvites,
  CoachMessages,
  CoachPrograms,
  CommunityFeed,
  Dashboard,
  ExercisesPage,
  FormLabPage,
  GroupThread,
  JoinPage,
  Login,
  MessageThread,
  MyCoach,
  Nutrition,
  OnboardingFlow,
  PaywallScreen,
  PrivacyPage,
  Program,
  Progress,
  PublicProfilePage,
  ResetPassword,
  RunningCoachPage,
  Settings,
  StravaCallbackPage,
  Templates,
  TermsPage,
  WorkoutDetail,
  WorkoutPlaceholder,
} from './router/lazyPages';
import { ROUTER_FUTURE } from './router/routerHelpers';
import { trackFunnel } from './services/analytics/funnel';
import {
  INVITE_CONTINUATION_CHANGED_EVENT,
  type JoinedCoachMarker,
  clearJoinedCoach,
  getJoinedCoach,
  getPendingInviteRedirect,
} from './services/authContinuation';
import { peekLinkedCoach } from './services/coach/invitePeek';
import { safeJsonParse } from './utils/safeJson';

// Hidden operator screen stays declared in AppRouter.tsx per the /admin security audit.
const AdminUsers = lazy(() => import('./pages/admin/AdminUsers'));

// Preserved public re-exports for existing consumers and tests
export { AdminGuard, NutritionGuard, RoleHome } from './router/RouteGuards';
export { pageLoaderVariant, routeSlideOffset } from './router/routerHelpers';

function AppRoutes({ location }: { location: ReturnType<typeof useLocation> }) {
  return (
    <Routes location={location}>
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/" element={<RoleHome />} />
      <Route
        path="/me"
        element={
          <PageErrorBoundary pageLabel="אימונים שלי">
            <Dashboard />
          </PageErrorBoundary>
        }
      />
      <Route
        path="/workout"
        element={
          <PageErrorBoundary pageLabel="אימון">
            <WorkoutPlaceholder />
          </PageErrorBoundary>
        }
      />
      <Route
        path="/workout/:templateId"
        element={
          <PageErrorBoundary pageLabel="אימון">
            <WorkoutPlaceholder />
          </PageErrorBoundary>
        }
      />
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
      <Route
        path="/progress"
        element={
          <PageErrorBoundary pageLabel="עמוד ההתקדמות">
            <Progress />
          </PageErrorBoundary>
        }
      />
      <Route
        path="/templates"
        element={
          <PageErrorBoundary pageLabel="תבניות">
            <Templates />
          </PageErrorBoundary>
        }
      />
      <Route
        path="/program"
        element={
          <PageErrorBoundary pageLabel="תוכנית האימון">
            <Program />
          </PageErrorBoundary>
        }
      />
      <Route
        path="/cardio"
        element={
          <PageErrorBoundary pageLabel="אירובי וספורט">
            <CardioPage />
          </PageErrorBoundary>
        }
      />
      <Route
        path="/cardio/log"
        element={
          <PageErrorBoundary pageLabel="רישום אירובי">
            <CardioLogPage />
          </PageErrorBoundary>
        }
      />
      <Route
        path="/cardio/live"
        element={
          <PageErrorBoundary pageLabel="אירובי פעיל">
            <CardioLivePage />
          </PageErrorBoundary>
        }
      />
      <Route
        path="/cardio/coach"
        element={
          <PageErrorBoundary pageLabel="מאמן הריצה">
            <RunningCoachPage />
          </PageErrorBoundary>
        }
      />
      <Route
        path="/ai-coach"
        element={
          <PageErrorBoundary pageLabel="מאמן AI">
            <AiCoachPage />
          </PageErrorBoundary>
        }
      />
      <Route
        path="/form-lab"
        element={
          <PageErrorBoundary pageLabel="מעבדת טכניקה">
            <FormLabPage />
          </PageErrorBoundary>
        }
      />
      <Route
        path="/exercises"
        element={
          <PageErrorBoundary pageLabel="ספריית תרגילים">
            <ExercisesPage />
          </PageErrorBoundary>
        }
      />
      <Route
        path="/detail/:id"
        element={
          <PageErrorBoundary pageLabel="פרטי האימון">
            <WorkoutDetail />
          </PageErrorBoundary>
        }
      />
      <Route
        path="/settings"
        element={
          <PageErrorBoundary pageLabel="הגדרות">
            <Settings />
          </PageErrorBoundary>
        }
      />
      <Route
        path="/coach"
        element={
          <CoachGuard>
            <PageErrorBoundary pageLabel="מאמן">
              <CoachHome />
            </PageErrorBoundary>
          </CoachGuard>
        }
      />
      <Route
        path="/coach/clients"
        element={
          <CoachGuard>
            <PageErrorBoundary pageLabel="מתאמנים">
              <CoachClients />
            </PageErrorBoundary>
          </CoachGuard>
        }
      />
      <Route
        path="/coach/programs"
        element={
          <CoachGuard>
            <PageErrorBoundary pageLabel="תוכניות">
              <CoachPrograms />
            </PageErrorBoundary>
          </CoachGuard>
        }
      />
      <Route
        path="/coach/invites"
        element={
          <CoachGuard>
            <PageErrorBoundary pageLabel="הזמנות">
              <CoachInvites />
            </PageErrorBoundary>
          </CoachGuard>
        }
      />
      <Route
        path="/coach/groups"
        element={
          <CoachGuard>
            <PageErrorBoundary pageLabel="קבוצות">
              <CoachGroups />
            </PageErrorBoundary>
          </CoachGuard>
        }
      />
      <Route
        path="/coach/messages"
        element={
          <CoachGuard>
            <PageErrorBoundary pageLabel="הודעות">
              <CoachMessages />
            </PageErrorBoundary>
          </CoachGuard>
        }
      />
      <Route
        path="/coach/messages/:otherId"
        element={
          <CoachGuard>
            <PageErrorBoundary pageLabel="שיחה">
              <MessageThread viewer="coach" />
            </PageErrorBoundary>
          </CoachGuard>
        }
      />
      <Route
        path="/coach/clients/:id"
        element={
          <CoachGuard>
            <PageErrorBoundary pageLabel="מתאמן">
              <ClientDetail />
            </PageErrorBoundary>
          </CoachGuard>
        }
      />
      <Route
        path="/coach/clients/:id/report"
        element={
          <CoachGuard>
            <PageErrorBoundary pageLabel="דוח התקדמות">
              <ClientReport />
            </PageErrorBoundary>
          </CoachGuard>
        }
      />
      <Route
        path="/coach/groups/:groupId/chat"
        element={
          <CoachGuard>
            <PageErrorBoundary pageLabel="צ׳אט קבוצתי">
              <GroupThread viewer="coach" />
            </PageErrorBoundary>
          </CoachGuard>
        }
      />
      <Route
        path="/my-coach"
        element={
          <TraineeGuard>
            <PageErrorBoundary pageLabel="מאמן שלי">
              <MyCoach />
            </PageErrorBoundary>
          </TraineeGuard>
        }
      />
      <Route
        path="/my-coach/messages/:otherId"
        element={
          <TraineeGuard>
            <PageErrorBoundary pageLabel="שיחה">
              <MessageThread viewer="trainee" />
            </PageErrorBoundary>
          </TraineeGuard>
        }
      />
      <Route
        path="/my-coach/groups/:groupId/chat"
        element={
          <TraineeGuard>
            <PageErrorBoundary pageLabel="צ׳אט קבוצתי">
              <GroupThread viewer="member" />
            </PageErrorBoundary>
          </TraineeGuard>
        }
      />
      <Route
        path="/join"
        element={
          <PageErrorBoundary pageLabel="חיבור למאמן">
            <JoinPage />
          </PageErrorBoundary>
        }
      />
      <Route
        path="/accessibility"
        element={
          <PageErrorBoundary pageLabel="הצהרת נגישות">
            <AccessibilityStatement />
          </PageErrorBoundary>
        }
      />
      <Route
        path="/legal/terms"
        element={
          <PageErrorBoundary pageLabel="תנאי שימוש">
            <TermsPage />
          </PageErrorBoundary>
        }
      />
      <Route
        path="/legal/privacy"
        element={
          <PageErrorBoundary pageLabel="מדיניות פרטיות">
            <PrivacyPage />
          </PageErrorBoundary>
        }
      />
      <Route
        path="/community"
        element={
          <PageErrorBoundary pageLabel="קהילה">
            <CommunityFeed />
          </PageErrorBoundary>
        }
      />
      <Route
        path="/u/:userId"
        element={
          <PageErrorBoundary pageLabel="פרופיל ציבורי">
            <PublicProfilePage />
          </PageErrorBoundary>
        }
      />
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

const renderRoutes = (location: ReturnType<typeof useLocation>) => (
  <AppRoutes location={location} />
);

export function AppRouter() {
  const { status, user, clearGuest } = useAuth();
  const userId = user?.id ?? null;
  const [onboardingDone, setOnboardingDone] = useState<boolean>(
    () => localStorage.getItem('onboarding_completed') === 'true'
  );
  const [pendingInviteRedirect, setPendingInviteRedirect] = useState<string | null>(() =>
    getPendingInviteRedirect()
  );
  const [joinedMarker, setJoinedMarker] = useState<JoinedCoachMarker | null>(() =>
    getJoinedCoach(userId)
  );
  const [accountCoach, setAccountCoach] = useState<{
    userId: string;
    coach: JoinedCoach | null;
  } | null>(null);

  useEffect(() => {
    const refreshLocalAuthState = () => {
      setOnboardingDone(localStorage.getItem('onboarding_completed') === 'true');
      setPendingInviteRedirect(getPendingInviteRedirect());
      setJoinedMarker(getJoinedCoach(userId));
    };
    window.addEventListener('auth:local-data-cleared', refreshLocalAuthState);
    window.addEventListener(INVITE_CONTINUATION_CHANGED_EVENT, refreshLocalAuthState);
    return () => {
      window.removeEventListener('auth:local-data-cleared', refreshLocalAuthState);
      window.removeEventListener(INVITE_CONTINUATION_CHANGED_EVENT, refreshLocalAuthState);
    };
  }, [userId]);

  useEffect(() => {
    setOnboardingDone(localStorage.getItem('onboarding_completed') === 'true');
    setPendingInviteRedirect(getPendingInviteRedirect());
    setJoinedMarker(getJoinedCoach(userId));
  }, [userId]);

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
    void peekLinkedCoach({ checkPlan: true }).then((found) => {
      if (!live) return;
      setAccountCoach({
        userId,
        coach: found ? { name: found.name, hasPlan: found.hasPlan } : null,
      });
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
  }, [status]);

  useEffect(() => {
    if (status !== 'authenticated' && status !== 'guest') return;
    if (!onboardingDone) return;

    const data = safeJsonParse<OnboardingData>(localStorage.getItem('onboarding_data'));
    if (!data) return;

    if (localStorage.getItem('user_profile') === null) {
      localStorage.setItem(
        'user_profile',
        JSON.stringify({
          name: data.name,
          age: data.age,
          height: data.height,
          weight: data.weight,
          gender: data.gender,
          weightGoal: getWeightGoalFromOnboarding(data.primaryGoal),
        })
      );
    }
    if (localStorage.getItem('workout_prefs') === null) {
      localStorage.setItem(
        'workout_prefs',
        JSON.stringify({
          autoStartRest: true,
          hapticsEnabled: true,
        })
      );
    }
  }, [status, onboardingDone]);

  const handleOnboardingComplete = useCallback(
    (data: OnboardingData) => {
      saveOnboardingData(data);
      trackFunnel('onboarding_completed', { role: 'trainee', persona: data.persona || 'solo' });
      clearJoinedCoach();
      setOnboardingDone(true);
      if (status === 'guest' && hasSignUpIntent()) clearGuest();
    },
    [status, clearGuest]
  );

  const handleOnboardingSkip = useCallback(
    (data: OnboardingData) => {
      savePartialOnboardingData(data, joinedCoach);
      localStorage.setItem('onboarding_completed', 'true');
      clearJoinedCoach();
      setOnboardingDone(true);
    },
    [joinedCoach]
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
              <AppShell key={user?.id ?? 'guest'} renderRoutes={renderRoutes} />
            </ConsentGate>
          </ConsentProvider>
        </AgeGate>
      </AgeGateProvider>
    </BrowserRouter>
  );
}
