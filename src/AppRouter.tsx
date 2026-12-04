import { AnimatePresence, m } from 'framer-motion';
import { Unlink } from 'lucide-react';
import {
  type ReactNode,
  Suspense,
  lazy,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useNavigationType,
  useParams,
} from 'react-router-dom';
import { PageLoader, type PageLoaderVariant } from './AppPageLoader';
import {
  getWeightGoalFromOnboarding,
  saveOnboardingData,
  savePartialOnboardingData,
} from './appOnboarding';
import { getPageAccent, getPageLabel } from './appPathMeta';
import { AgeGate } from './components/consent/AgeGate';
import { ConsentGate } from './components/consent/ConsentGate';
import { WelcomeGuideSheet } from './components/guidance/WelcomeGuideSheet';
import { NativePushTapBridge } from './components/push/NativePushTapBridge';
import BottomNav from './components/ui/BottomNav';
import { CommandPalette } from './components/ui/CommandPalette';
import { DesktopSidebar } from './components/ui/DesktopSidebar';
import { ToastContainer } from './components/ui/GlobalToast';
import { OfflineIndicator } from './components/ui/OfflineIndicator';
import { WorkoutProvider } from './components/workout/core';
import { NUTRITION_TRAINEE_UI_ENABLED } from './constants/featureFlags';
import { AgeGateProvider } from './contexts/AgeGateContext';
import { useAuth } from './contexts/AuthContext';
import { CoachProvider, useCoach } from './contexts/CoachContext';
import { ConsentProvider } from './contexts/ConsentContext';
import { DataProvider } from './contexts/DataContext';
import { GuidanceProvider } from './contexts/GuidanceContext';
import { PageThemeProvider } from './contexts/PageThemeContext';
import { PageErrorBoundary } from './errors/PageErrorBoundary';
import { useCloudDataReflection } from './hooks/useCloudDataReflection';
import { useHealthAutoImport } from './hooks/useHealthAutoImport';
import { useIsAppAdmin } from './hooks/useIsAppAdmin';
import { useIsDesktop } from './hooks/useMediaQuery';
import { useReducedMotion } from './hooks/useReducedMotion';
import { useStravaAutoSync } from './hooks/useStravaAutoSync';
import type { OnboardingData } from './pages/OnboardingFlow';
import { hasSignUpIntent, markWelcomeSeen } from './pages/login/firstLaunch';
import type { JoinedCoach } from './pages/onboarding/types';
import { trackFunnel } from './services/analytics/funnel';
import {
  INVITE_CONTINUATION_CHANGED_EVENT,
  type JoinedCoachMarker,
  clearJoinedCoach,
  getJoinedCoach,
  getPendingInviteRedirect,
} from './services/authContinuation';
import { peekLinkedCoach } from './services/coach/invitePeek';
import { trackPageView } from './services/eventTracker';

import type { PersonalItem } from './types';
import { logger } from './utils/logger';
import { safeJsonParse } from './utils/safeJson';
import { cn } from './utils/styles';

// ============================================================================
// Lazy-loaded pages (code-splitting for better initial bundle size)
// ============================================================================

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Login = lazy(() => import('./pages/Login'));
const ResetPassword = lazy(() => import('./pages/ResetPasswordPage'));
const Nutrition = lazy(() => import('./pages/Nutrition'));
const OnboardingFlow = lazy(() => import('./pages/OnboardingFlow'));
const Progress = lazy(() => import('./pages/Progress'));
const Settings = lazy(() => import('./pages/Settings'));
const Templates = lazy(() => import('./pages/Templates'));
const Program = lazy(() => import('./pages/Program'));
const WorkoutDetail = lazy(() => import('./pages/WorkoutDetail'));
const CardioPage = lazy(() => import('./pages/cardio/CardioPage'));
const CardioLogPage = lazy(() => import('./pages/cardio/CardioLogPage'));
const CardioLivePage = lazy(() => import('./pages/cardio/CardioLivePage'));
const RunningCoachPage = lazy(() => import('./pages/cardio/RunningCoachPage'));

// Coach platform pages
const CoachHome = lazy(() => import('./pages/coach/CoachHome'));
const CoachClients = lazy(() => import('./pages/coach/CoachClients'));
const CoachPrograms = lazy(() => import('./pages/coach/CoachPrograms'));
const CoachInvites = lazy(() => import('./pages/coach/CoachInvites'));
const CoachGroups = lazy(() => import('./pages/coach/CoachGroups'));
const CoachMessages = lazy(() => import('./pages/coach/CoachMessages'));
const MessageThread = lazy(() => import('./pages/coach/MessageThread'));
const ClientDetail = lazy(() => import('./pages/coach/ClientDetail'));
const ClientReport = lazy(() => import('./pages/coach/ClientReport'));
const GroupThread = lazy(() => import('./pages/coach/GroupThread'));
const MyCoach = lazy(() => import('./pages/MyCoach'));
const JoinPage = lazy(() => import('./pages/JoinPage'));
const AccessibilityStatement = lazy(() => import('./pages/AccessibilityStatement'));
const TermsPage = lazy(() => import('./pages/legal/TermsPage'));
const PrivacyPage = lazy(() => import('./pages/legal/PrivacyPage'));
const StravaCallbackPage = lazy(() => import('./pages/strava/StravaCallbackPage'));

// Wave 2 — community feed, public profile, billing paywall
const CommunityFeed = lazy(() => import('./pages/community/CommunityFeed'));
const PublicProfilePage = lazy(() => import('./pages/profile/PublicProfilePage'));
const PaywallScreen = lazy(() => import('./pages/billing/PaywallScreen'));

// Hidden operator screen — reached by typing /admin, never linked from the UI.
const AdminUsers = lazy(() => import('./pages/admin/AdminUsers'));

const WorkoutContent = lazy(async () => {
  const mod = await import('./components/workout/ActiveWorkoutNew');
  return { default: mod.WorkoutContent };
});

// ============================================================================
// Shared loading fallback with skeleton
// ============================================================================

// Placeholder item for WorkoutProvider
const placeholderItem: PersonalItem = {
  id: 'temp-workout',
  title: 'אימון חדש',
  exercises: [],
  createdAt: '',
};

// Opt into React Router v7 behavior now to silence the future-flag warnings and
// keep the v6→v7 upgrade a no-op.
const ROUTER_FUTURE = {
  v7_startTransition: true,
  v7_relativeSplatPath: true,
} as const;

// Map a path to the lazy-fallback silhouette family so the loading shape is
// continuous with the page that's about to mount: detail/thread screens open
// with a hero block; list/roster screens open with stacked rows.
const DETAIL_PREFIXES = ['/detail', '/workout/', '/coach/clients/', '/u/'] as const;
const LIST_PREFIXES = [
  '/progress',
  '/program',
  '/templates',
  '/community',
  '/coach/clients',
  '/coach/messages',
  '/coach/programs',
  '/coach/groups',
  '/coach/invites',
  '/my-coach',
] as const;

export function pageLoaderVariant(pathname: string): PageLoaderVariant {
  if (DETAIL_PREFIXES.some((p) => pathname.startsWith(p))) return 'detail';
  if (LIST_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return 'list';
  return 'default';
}

// Directional route transition: the incoming page slides a short distance along
// the INLINE axis so list-to-detail flows read as one moving surface. The offset is
// physical (framer animates `x`), so we flip its sign for RTL — and again for a
// back ("POP") navigation — so "forward" always enters from the inline-end and
// "back" from the inline-start, regardless of writing direction.
const ROUTE_SLIDE_PX = 24;

export function routeSlideOffset(isBack: boolean): number {
  const rtl = typeof document !== 'undefined' && document.dir === 'rtl';
  // Forward in LTR enters from the right (+x); RTL mirrors it (−x). Back inverts.
  const forwardSign = rtl ? -1 : 1;
  const sign = isBack ? -forwardSign : forwardSign;
  return sign * ROUTE_SLIDE_PX;
}

// ----------------------------------------------------------------------------
// AppRouter — consumes auth context to decide which top-level screen to show.
// ----------------------------------------------------------------------------

export function AppRouter() {
  const { status, user, clearGuest } = useAuth();
  const userId = user?.id ?? null;
  const [onboardingDone, setOnboardingDone] = useState<boolean>(
    () => localStorage.getItem('onboarding_completed') === 'true'
  );
  const [pendingInviteRedirect, setPendingInviteRedirect] = useState<string | null>(() =>
    getPendingInviteRedirect()
  );
  // An invite this account accepted before onboarding (JoinPage writes it).
  const [joinedMarker, setJoinedMarker] = useState<JoinedCoachMarker | null>(() =>
    getJoinedCoach(userId)
  );
  // The server's answer to "is this account already linked to a coach?", asked
  // once per account before onboarding opens (null coach = asked, none).
  const [accountCoach, setAccountCoach] = useState<{
    userId: string;
    coach: JoinedCoach | null;
  } | null>(null);

  // Local storage is wiped before a different account is exposed. Refresh
  // router state in the same tick so in-memory onboarding state cannot bridge
  // two users on a shared device.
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

  // Re-read local auth-scoped state whenever the signed-in identity changes.
  // The auth transition wipes localStorage for a different account, so router
  // state captured for the previous user must be re-derived at that exact point.
  useEffect(() => {
    setOnboardingDone(localStorage.getItem('onboarding_completed') === 'true');
    setPendingInviteRedirect(getPendingInviteRedirect());
    setJoinedMarker(getJoinedCoach(userId));
  }, [userId]);

  // A signed-in account that reaches onboarding with no invite of its own may
  // still have a coach (joined on another device, or before a reinstall). Ask
  // once, capped (invitePeek PEEK_WAIT_MS), so the who-are-you question is not
  // put to a trainee whose coach is already waiting.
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
      // Accepted seconds ago: the coach cannot have planned anything yet.
      return { name: joinedMarker.coachName, hasPlan: false };
    }
    if (accountCoach && accountCoach.userId === userId) return accountCoach.coach;
    return null;
  }, [joinedMarker, accountCoach, userId]);

  // An account has been used on this device: from now on a sign-out returns
  // to the sign-in choice, never to the first-launch welcome.
  useEffect(() => {
    if (status === 'authenticated') markWelcomeSeen();
  }, [status]);

  // When the user becomes authenticated or enters guest mode, hydrate profile
  // defaults from any previously saved onboarding data. Mirrors the old
  // checkAuth() hydration so returning users keep their profile.
  useEffect(() => {
    if (status !== 'authenticated' && status !== 'guest') return;
    if (!onboardingDone) return;

    const data = safeJsonParse<OnboardingData>(localStorage.getItem('onboarding_data'));
    if (!data) return;

    // Seed profile/prefs from the onboarding snapshot ONLY when they don't exist
    // yet. The previous unconditional write clobbered edits the user later made
    // in Settings — the stale onboarding values won on every authenticated mount
    // (i.e. every reload). Deliberate profile changes go through Settings /
    // saveOnboardingData; this effect is purely a first-run seed + recovery path
    // for the rare case where the profile keys were cleared but onboarding_data
    // survived.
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
          // No activityLevel: this seed used to re-derive it from
          // experienceLevel, so the fabrication survived here even after the
          // save path stopped writing it. Activity volume is never collected in
          // onboarding, so there is nothing to recover.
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
      // Activation step: the denominator for every later funnel rate. Onboarding
      // has no role step — coach status is granted by the app owner on the server
      // (profiles.role) — so the role is a literal, not a read of a field nobody
      // sets. The old `data.role ?? 'trainee'` emitted "" for every user, because
      // `??` does not catch the empty-string sentinel the field defaulted to.
      // `persona` is the who-are-you answer (solo / invited / coach): an intent,
      // never a role, and the number the coach-marketing funnel needs.
      trackFunnel('onboarding_completed', { role: 'trainee', persona: data.persona || 'solo' });
      // The join has been shown and used: onboarding does not run again.
      clearJoinedCoach();
      setOnboardingDone(true);
      // A guest who tapped "שמרו את ההתקדמות בחשבון" on the first-workout
      // screen: the answers are saved above, then guest mode is left so the
      // sign-up form opens. What the guest saved moves into the new account.
      if (status === 'guest' && hasSignUpIntent()) clearGuest();
    },
    [status, clearGuest]
  );

  const handleOnboardingSkip = useCallback(
    (data: OnboardingData) => {
      // The skip dialog promises "you can complete this in settings later", so we
      // must not throw away what the user already typed. Persist only the valid,
      // non-empty fields (mirroring the complete path), then mark onboarding done.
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

  // Strava sends the user back here after they approve the link. On an iPhone
  // that is Safari (or the in-app browser), where the installed app's login does
  // not exist — so the page stands alone, before every auth and onboarding gate.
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

  // Recovery links may establish a short-lived authenticated session. Handle
  // this route before onboarding, consent, and the normal app shell so users
  // always reach the password form instead of being redirected elsewhere.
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
    // Legal + accessibility pages must be reachable WITHOUT auth (App Store /
    // Play require Terms + Privacy links outside the login wall). Everything
    // else falls through to the Login screen.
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

  // Authenticated invite recipients must reach /join before onboarding; the
  // invite is consumed there and clearing it returns new accounts to onboarding,
  // which then knows the coach they joined (joinedCoach).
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
              <AppShell key={user?.id ?? 'guest'} />
            </ConsentGate>
          </ConsentProvider>
        </AgeGate>
      </AgeGateProvider>
    </BrowserRouter>
  );
}

// ============================================================================
// Route guards (UX-only — Supabase RLS is the real authorization boundary).
// These key off the SERVER role (`isCoach`, from profiles.role): CoachGuard
// keeps trainees out of /coach/*; TraineeGuard keeps coaches out of
// trainee-only surfaces (/my-coach*, /join). RoleHome makes "/" land each
// account on its own home: coach → /coach command center, trainee → personal
// Dashboard. A coach still has personal training of their own: /me
// ("האימונים שלי") reaches it directly and never redirects.
// ============================================================================

// Until the server answers, `isCoach` is the role cached on the last visit (see
// RoleHome). Both guards trust it instead of showing a loader: a returning
// coach gets the coach screens at once, a trainee never waits, and an answer
// that disagrees redirects the moment it lands. Only a coach screen opened with
// no cached coach role waits CoachContext's short read cap.
function CoachGuard({ children }: { children: ReactNode }) {
  const { isCoach, loading } = useCoach();
  if (isCoach) return <>{children}</>;
  if (loading) return <PageLoader />;
  return <Navigate to="/" replace />;
}

function TraineeGuard({ children }: { children: ReactNode }) {
  const { isCoach } = useCoach();
  if (isCoach) return <Navigate to="/coach" replace />;
  return <>{children}</>;
}

/**
 * "/" never waits on the role reads. Until the server answers, `isCoach` is the
 * role cached on the last visit, so a trainee (or a brand-new account, which has
 * no cache) gets the Dashboard at once, and a returning coach goes straight to
 * /coach, where CoachGuard waits CoachContext's short cap at most. An answer
 * that disagrees re-renders this: a new coach is redirected, and a demoted coach
 * is bounced home again by CoachGuard. Exported for the route test.
 */
export function RoleHome() {
  const { isCoach } = useCoach();
  if (isCoach) return <Navigate to="/coach" replace />;
  return (
    <PageErrorBoundary pageLabel="מסך הבית">
      <Dashboard />
    </PageErrorBoundary>
  );
}

/**
 * AdminGuard — same shape as CoachGuard, keyed off app_admins membership
 * instead of profiles.role. Exported so the redirect can be unit-tested: with
 * coach promotion now living behind /admin, this guard is the only client-side
 * gate on the screen (the RPCs refuse a non-admin server-side regardless).
 * Renders nothing but the loader while the check is in flight — redirecting
 * early would bounce a real admin home on every cold load.
 */
export function AdminGuard({ children }: { children: ReactNode }) {
  const { isAdmin, loading } = useIsAppAdmin();
  if (loading) return <PageLoader />;
  if (!isAdmin) return <Navigate to="/" replace />;
  return <>{children}</>;
}

/**
 * NutritionGuard — the single seam that keeps the trainee nutrition screen out
 * of sight while NUTRITION_TRAINEE_UI_ENABLED is off. Read the flag's docblock
 * (constants/featureFlags.ts) for WHY: the owner has not decided whether the
 * nutrition feature stays, so the screen is hidden rather than removed.
 *
 * Off (today): everyone is redirected home EXCEPT a member of app_admins, who
 * reaches the screen normally — the owner has to be able to open it to decide
 * anything about it. On: a pass-through for everyone, which is what makes the
 * flag a one-line revert.
 *
 * Same loading contract as AdminGuard: render nothing until the app_admins
 * lookup settles, or an admin gets bounced home on every cold load.
 */
export function NutritionGuard({ children }: { children: ReactNode }) {
  const { isAdmin, loading } = useIsAppAdmin();
  if (NUTRITION_TRAINEE_UI_ENABLED) return <>{children}</>;
  if (loading) return <PageLoader />;
  if (!isAdmin) return <Navigate to="/" replace />;
  return <>{children}</>;
}

// ============================================================================
// AppRoutes — single source of truth for the route tree.
// Accepts the current location so AnimatePresence can key on pathname changes.
// ============================================================================

function AppRoutes({ location }: { location: ReturnType<typeof useLocation> }) {
  return (
    <Routes location={location}>
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/" element={<RoleHome />} />
      {/* Coach personal-training mode ("האימונים שלי") — same Dashboard, but
          never role-redirects, so coaches can reach their own training data. */}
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
      {/* Trainee nutrition surface — hidden behind NUTRITION_TRAINEE_UI_ENABLED
          while the owner decides whether the feature stays. Non-admins are
          redirected home; app admins reach it normally. */}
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
      {/* /join stays reachable for coaches too — JoinPage itself explains that
          coaches cannot link to another coach (clearer than a silent bounce
          when someone opens an invite deep link). */}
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
      {/* The billing stack is complete but switched off, and no monetization
          model has been chosen yet — so the paywall is an admin-only scaffold:
          a member of app_admins can open it to judge it, nobody else reaches
          it. Same contract as the operator screen below, loader included: the
          guard renders nothing until the app_admins lookup settles, because
          redirecting early bounces a real admin home on every cold load. */}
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
      {/* Hidden operator screen. No nav entry anywhere — reached by URL only,
          and only by a member of app_admins. */}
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

// ============================================================================
// NotFound — visible signal for broken/expired deep links (vs. a silent bounce
// home that hides the breakage from users and QA). Tokenized, RTL, both modes.
// ============================================================================

function NotFound() {
  const navigate = useNavigate();
  return (
    <div
      dir="rtl"
      lang="he"
      role="alert"
      className="min-h-screen min-h-[100dvh] flex flex-col items-center justify-center text-center"
      style={{ background: 'var(--fs-bg)', padding: '24px 20px', gap: 20 }}
    >
      <Unlink size={56} strokeWidth={1.5} aria-hidden="true" style={{ color: 'var(--fs-muted)' }} />
      <div style={{ maxWidth: 320 }}>
        <h1
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 600,
            fontSize: 24,
            letterSpacing: '-0.01em',
            color: 'var(--fs-ink)',
            margin: 0,
          }}
        >
          הקישור לא נמצא או פג תוקפו
        </h1>
        <p
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 15,
            lineHeight: 1.6,
            color: 'var(--fs-muted)',
            margin: '10px 0 0',
          }}
        >
          ייתכן שהדף הוסר, השתנה, או שהקישור ששותף אתכם אינו תקין יותר.
        </p>
      </div>
      <button
        type="button"
        onClick={() => navigate('/')}
        className="start-workout-btn active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-2"
        style={{ minHeight: 48, paddingInline: 28 }}
      >
        חזרה לבית
      </button>
    </div>
  );
}

// Memoized BottomNav to prevent re-renders on location changes within same accent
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

// Separate component to render the main app content
function AppShell() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const reduceMotion = useReducedMotion() ?? false;
  // A browser/in-app "back" is a POP; PUSH/REPLACE read as forward.
  const slideX = useMemo(() => routeSlideOffset(navigationType === 'POP'), [navigationType]);
  // Reflect coach edits to trainee-owned data live (pull-on-mount + realtime
  // merge). Self-guards for guests / unconfigured Supabase.
  useCloudDataReflection();
  // Strava activities (Garmin → Strava → here) while the app is open. A no-op
  // for anyone who never linked Strava.
  useStravaAutoSync();
  // Watch workouts from Apple Health / Health Connect. A no-op on the web and
  // for anyone who never turned the import on.
  useHealthAutoImport();
  // Guest mode hides the pending-sync banner (a guest has no cloud target).
  const { isGuest } = useAuth();
  const isDesktop = useIsDesktop();
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const openCommandPalette = useCallback(() => setCommandPaletteOpen(true), []);
  const closeCommandPalette = useCallback(() => setCommandPaletteOpen(false), []);
  const mainRef = useRef<HTMLElement | null>(null);
  const prevPathRef = useRef<string | null>(null);

  // Focused flows hide the bottom nav: an active workout, and the cardio log /
  // live screens. The /cardio picker and the running coach keep it — the coach
  // is a place runners browse, not a flow they are in the middle of.
  const isWorkoutActive =
    location.pathname.startsWith('/workout') ||
    location.pathname.startsWith('/cardio/log') ||
    location.pathname.startsWith('/cardio/live');
  const showDesktopSidebar = isDesktop && !isWorkoutActive;

  const pageAccent = useMemo(() => getPageAccent(location.pathname), [location.pathname]);

  // Live-region text is kept in state so React flushes the DOM update before
  // the rAF fires — guaranteeing screen readers see the new text on the same
  // frame as the focus move (WCAG 2.4.2 / live-region timing fix).
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  useLayoutEffect(() => {
    if (prevPathRef.current) {
      try {
        sessionStorage.setItem(`scroll:${prevPathRef.current}`, String(window.scrollY));
      } catch (error) {
        logger.app.warn('Failed to persist scroll position', error);
      }
    }

    // Resolve the restore target up front (sessionStorage reads only, no layout
    // reads): a stored finite value restores that position, otherwise top.
    let targetY = 0;
    try {
      const raw = sessionStorage.getItem(`scroll:${location.pathname}`);
      if (raw) {
        const y = Number(raw);
        if (Number.isFinite(y)) targetY = y;
      }
    } catch (error) {
      logger.app.warn('Failed to restore scroll position', error);
    }

    // Set document title (WCAG 2.4.2) — one call site, driven by PATH_LABEL_MAP.
    const label = getPageLabel(location.pathname);
    document.title = `${label} — SparkOS Fitness`;

    // Single rAF: scroll + focus + live-region update after the new route paints.
    requestAnimationFrame(() => {
      window.scrollTo({ top: targetY, behavior: 'auto' });
      const el = mainRef.current ?? (document.getElementById('main-content') as HTMLElement | null);
      el?.focus({ preventScroll: true });
      // Announce navigation AFTER paint so the live region fires in the same
      // frame as the focus move (avoids the race where the old page is still
      // in the DOM when the region updates).
      setLiveAnnouncement(`ניווט: ${label}`);
    });

    prevPathRef.current = location.pathname;
    trackPageView(location.pathname);
  }, [location.pathname]);

  // Surface any coach-set reminders that are due, as local notifications, while
  // the app is open. (Delivery when the app is closed is handled by Web Push.)
  // The loop lives in reminderService (startReminderLoop): due reminders are
  // checked every minute against a cached list, the list is re-read from the
  // server at most every 5 minutes, one run at a time, and nothing runs while
  // the tab is hidden.
  useEffect(() => {
    let active = true;
    let stopLoop: (() => void) | null = null;

    import('./services/coach/reminderService')
      .then(({ startReminderLoop }) => {
        if (active) stopLoop = startReminderLoop();
      })
      .catch((err) => logger.app.warn('Reminder loop failed to load', err));

    return () => {
      active = false;
      stopLoop?.();
    };
  }, []);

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
              {/* A tapped iPhone notification opens its conversation. Renders
                  nothing, and does nothing outside the iOS app. */}
              <NativePushTapBridge />
              {/* First-use guidance — auto-opens once, re-launchable from Settings. */}
              <WelcomeGuideSheet />
              <div className="sr-only" aria-live="polite" aria-atomic="true">
                {liveAnnouncement}
              </div>
              {showDesktopSidebar && <DesktopSidebar onOpenCommandPalette={openCommandPalette} />}
              {/* Scroll/focus container — IS the <main> landmark. Pages that
                previously rendered their own <main> now use <div> to avoid
                nested-main invalid HTML (Dashboard, coach/_shared). */}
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
                  {reduceMotion ? (
                    <AppRoutes location={location} />
                  ) : (
                    <AnimatePresence mode="wait" initial={false}>
                      <m.div
                        key={location.pathname}
                        // Directional slide along the inline axis (sign-aware for
                        // RTL + forward/back) so list-to-detail flows feel like one
                        // moving surface rather than a flat crossfade.
                        initial={{ opacity: 0, x: slideX }}
                        animate={{ opacity: 1, x: 0 }}
                        // Instant exit (mode="wait" proceeds immediately) so the
                        // outgoing route doesn't slide to a blank gap before the new
                        // one mounts — the incoming page just slides in.
                        exit={{ opacity: 0, transition: { duration: 0 } }}
                        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                      >
                        <AppRoutes location={location} />
                      </m.div>
                    </AnimatePresence>
                  )}
                </Suspense>
              </main>
              {!isWorkoutActive && !isDesktop && <MemoizedBottomNav />}
              {!isWorkoutActive && (
                <CommandPalette
                  isOpen={commandPaletteOpen}
                  onClose={closeCommandPalette}
                  onOpen={openCommandPalette}
                />
              )}
            </div>
          </PageThemeProvider>
        </GuidanceProvider>
      </CoachProvider>
    </DataProvider>
  );
}

// ============================================================================
// Workout Placeholder - wraps the actual workout component
// ============================================================================

const noop = () => {};

function WorkoutPlaceholder() {
  const navigate = useNavigate();
  const { templateId } = useParams<{ templateId?: string }>();
  const handleExit = useCallback(() => navigate('/'), [navigate]);

  return (
    <WorkoutProvider item={placeholderItem} onUpdate={noop} onExit={handleExit}>
      <Suspense
        fallback={
          <div
            className="flex-center h-64"
            role="status"
            aria-live="polite"
            aria-label="מסך האימון נטען"
          >
            <div
              className="w-8 h-8 animate-spin"
              style={{
                // The spinner is pure geometry — no text label survives a bad
                // fill, so the stroke must invert with the theme. --fs-primary
                // does not (navy in light, near-black #0a0a0a in dark → 1.05:1
                // on --fs-surface, i.e. an apparently frozen screen). --fs-heading
                // is the house token for the strongest foreground mark on
                // bg/surface and inverts on purpose (#16292d → #f0f0f0).
                border: '2px solid var(--fs-heading)',
                borderTopColor: 'transparent',
                borderRadius: '50%',
              }}
            />
          </div>
        }
      >
        <WorkoutContent
          item={placeholderItem}
          onUpdate={noop}
          onExit={handleExit}
          initialTemplateId={templateId}
        />
      </Suspense>
    </WorkoutProvider>
  );
}
