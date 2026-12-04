import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { PageLoader } from '../AppPageLoader';
import { NUTRITION_TRAINEE_UI_ENABLED } from '../constants/featureFlags';
import { useCoach } from '../contexts/CoachContext';
import { PageErrorBoundary } from '../errors/PageErrorBoundary';
import { useIsAppAdmin } from '../hooks/useIsAppAdmin';
import { Dashboard } from './lazyPages';

export function CoachGuard({ children }: { children: ReactNode }) {
  const { isCoach, loading } = useCoach();
  if (isCoach) return <>{children}</>;
  if (loading) return <PageLoader />;
  return <Navigate to="/" replace />;
}

export function TraineeGuard({ children }: { children: ReactNode }) {
  const { isCoach } = useCoach();
  if (isCoach) return <Navigate to="/coach" replace />;
  return <>{children}</>;
}

/**
 * "/" lands each account on its own home without waiting on role fetches:
 * cached coach role goes to /coach, trainees land directly on Dashboard.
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

export function AdminGuard({ children }: { children: ReactNode }) {
  const { isAdmin, loading } = useIsAppAdmin();
  if (loading) return <PageLoader />;
  if (!isAdmin) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export function NutritionGuard({ children }: { children: ReactNode }) {
  const { isAdmin, loading } = useIsAppAdmin();
  if (NUTRITION_TRAINEE_UI_ENABLED) return <>{children}</>;
  if (loading) return <PageLoader />;
  if (!isAdmin) return <Navigate to="/" replace />;
  return <>{children}</>;
}
