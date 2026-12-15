import type { ReactNode } from 'react';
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
  MessageThread,
  MyCoach,
  PrivacyPage,
  Program,
  Progress,
  PublicProfilePage,
  RunningCoachPage,
  Settings,
  Templates,
  TermsPage,
  WorkoutDetail,
  WorkoutPlaceholder,
} from './lazyPages';

export interface RouteEntry {
  path: string;
  pageLabel: string;
  element: ReactNode;
}

/**
 * Standard routes wrapped in `PageErrorBoundary`.
 * Operator and feature-gated routes stay declared directly in `AppRouter.tsx`
 * so route-guard audit tests can verify them in place.
 */
export const STANDARD_ROUTES: readonly RouteEntry[] = [
  { path: '/me', pageLabel: 'אימונים שלי', element: <Dashboard /> },
  { path: '/workout', pageLabel: 'אימון', element: <WorkoutPlaceholder /> },
  { path: '/workout/:templateId', pageLabel: 'אימון', element: <WorkoutPlaceholder /> },
  { path: '/progress', pageLabel: 'עמוד ההתקדמות', element: <Progress /> },
  { path: '/templates', pageLabel: 'תבניות', element: <Templates /> },
  { path: '/program', pageLabel: 'תוכנית האימון', element: <Program /> },
  { path: '/cardio', pageLabel: 'אירובי וספורט', element: <CardioPage /> },
  { path: '/cardio/log', pageLabel: 'רישום אירובי', element: <CardioLogPage /> },
  { path: '/cardio/live', pageLabel: 'אירובי פעיל', element: <CardioLivePage /> },
  { path: '/cardio/coach', pageLabel: 'מאמן הריצה', element: <RunningCoachPage /> },
  { path: '/ai-coach', pageLabel: 'מאמן AI', element: <AiCoachPage /> },
  { path: '/form-lab', pageLabel: 'מעבדת טכניקה', element: <FormLabPage /> },
  { path: '/exercises', pageLabel: 'ספריית תרגילים', element: <ExercisesPage /> },
  { path: '/detail/:id', pageLabel: 'פרטי האימון', element: <WorkoutDetail /> },
  { path: '/settings', pageLabel: 'הגדרות', element: <Settings /> },
  { path: '/join', pageLabel: 'חיבור למאמן', element: <JoinPage /> },
  { path: '/accessibility', pageLabel: 'הצהרת נגישות', element: <AccessibilityStatement /> },
  { path: '/legal/terms', pageLabel: 'תנאי שימוש', element: <TermsPage /> },
  { path: '/legal/privacy', pageLabel: 'מדיניות פרטיות', element: <PrivacyPage /> },
  { path: '/community', pageLabel: 'קהילה', element: <CommunityFeed /> },
  { path: '/u/:userId', pageLabel: 'פרופיל ציבורי', element: <PublicProfilePage /> },
];

/** Coach-only routes (wrapped in `CoachGuard` + `PageErrorBoundary`). */
export const COACH_ROUTES: readonly RouteEntry[] = [
  { path: '/coach', pageLabel: 'מאמן', element: <CoachHome /> },
  { path: '/coach/clients', pageLabel: 'מתאמנים', element: <CoachClients /> },
  { path: '/coach/programs', pageLabel: 'תוכניות', element: <CoachPrograms /> },
  { path: '/coach/invites', pageLabel: 'הזמנות', element: <CoachInvites /> },
  { path: '/coach/groups', pageLabel: 'קבוצות', element: <CoachGroups /> },
  { path: '/coach/messages', pageLabel: 'הודעות', element: <CoachMessages /> },
  {
    path: '/coach/messages/:otherId',
    pageLabel: 'שיחה',
    element: <MessageThread viewer="coach" />,
  },
  { path: '/coach/clients/:id', pageLabel: 'מתאמן', element: <ClientDetail /> },
  { path: '/coach/clients/:id/report', pageLabel: 'דוח התקדמות', element: <ClientReport /> },
  {
    path: '/coach/groups/:groupId/chat',
    pageLabel: 'צ׳אט קבוצתי',
    element: <GroupThread viewer="coach" />,
  },
];

/** Trainee-only coaching routes (wrapped in `TraineeGuard` + `PageErrorBoundary`). */
export const TRAINEE_COACH_ROUTES: readonly RouteEntry[] = [
  { path: '/my-coach', pageLabel: 'מאמן שלי', element: <MyCoach /> },
  {
    path: '/my-coach/messages/:otherId',
    pageLabel: 'שיחה',
    element: <MessageThread viewer="trainee" />,
  },
  {
    path: '/my-coach/groups/:groupId/chat',
    pageLabel: 'צ׳אט קבוצתי',
    element: <GroupThread viewer="member" />,
  },
];
