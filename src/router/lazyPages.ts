import { lazy } from 'react';

// ============================================================================
// Lazy-loaded pages (code-splitting for fast initial boot)
// ============================================================================

export const Dashboard = lazy(() => import('../pages/Dashboard'));
export const Login = lazy(() => import('../pages/Login'));
export const ResetPassword = lazy(() => import('../pages/ResetPasswordPage'));
export const Nutrition = lazy(() => import('../pages/Nutrition'));
export const OnboardingFlow = lazy(() => import('../pages/OnboardingFlow'));
export const Progress = lazy(() => import('../pages/Progress'));
export const Settings = lazy(() => import('../pages/Settings'));
export const Templates = lazy(() => import('../pages/Templates'));
export const Program = lazy(() => import('../pages/Program'));
export const WorkoutDetail = lazy(() => import('../pages/WorkoutDetail'));
export const CardioPage = lazy(() => import('../pages/cardio/CardioPage'));
export const CardioLogPage = lazy(() => import('../pages/cardio/CardioLogPage'));
export const CardioLivePage = lazy(() => import('../pages/cardio/CardioLivePage'));
export const RunningCoachPage = lazy(() => import('../pages/cardio/RunningCoachPage'));
export const AiCoachPage = lazy(() => import('../pages/AiCoachPage'));
export const FormLabPage = lazy(() => import('../pages/FormLabPage'));
export const ExercisesPage = lazy(() => import('../pages/ExercisesPage'));

// Coach platform pages
export const CoachHome = lazy(() => import('../pages/coach/CoachHome'));
export const CoachClients = lazy(() => import('../pages/coach/CoachClients'));
export const CoachPrograms = lazy(() => import('../pages/coach/CoachPrograms'));
export const CoachInvites = lazy(() => import('../pages/coach/CoachInvites'));
export const CoachGroups = lazy(() => import('../pages/coach/CoachGroups'));
export const CoachMessages = lazy(() => import('../pages/coach/CoachMessages'));
export const MessageThread = lazy(() => import('../pages/coach/MessageThread'));
export const ClientDetail = lazy(() => import('../pages/coach/ClientDetail'));
export const ClientReport = lazy(() => import('../pages/coach/ClientReport'));
export const GroupThread = lazy(() => import('../pages/coach/GroupThread'));
export const MyCoach = lazy(() => import('../pages/MyCoach'));
export const JoinPage = lazy(() => import('../pages/JoinPage'));
export const AccessibilityStatement = lazy(() => import('../pages/AccessibilityStatement'));
export const TermsPage = lazy(() => import('../pages/legal/TermsPage'));
export const PrivacyPage = lazy(() => import('../pages/legal/PrivacyPage'));
export const StravaCallbackPage = lazy(() => import('../pages/strava/StravaCallbackPage'));

// Community, public profile, billing screens (AdminUsers stays in AppRouter.tsx per security contract)
export const CommunityFeed = lazy(() => import('../pages/community/CommunityFeed'));
export const PublicProfilePage = lazy(() => import('../pages/profile/PublicProfilePage'));
export const PaywallScreen = lazy(() => import('../pages/billing/PaywallScreen'));

// Lazy-loaded workout route wrapper so WorkoutProvider, workoutReducer, and immer
// stay completely out of the cold-boot entry bundle.
export const WorkoutPlaceholder = lazy(async () => {
  const mod = await import('./WorkoutPlaceholder');
  return { default: mod.WorkoutPlaceholder };
});

export const WorkoutContent = lazy(async () => {
  const mod = await import('../components/workout/ActiveWorkoutNew');
  return { default: mod.WorkoutContent };
});
