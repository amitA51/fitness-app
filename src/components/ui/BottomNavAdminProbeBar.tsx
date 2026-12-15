import { memo, useEffect } from 'react';
import { NUTRITION_TRAINEE_UI_ENABLED } from '../../constants/featureFlags';
import { useIsAppAdmin } from '../../hooks/useIsAppAdmin';
import { BottomNavBar } from './BottomNavBar';
import { rememberAppAdmin } from './bottomNavData';

export interface BottomNavAdminProbeBarProps {
  storedUserId: string | null;
}

/**
 * Only mounted when `NUTRITION_TRAINEE_UI_ENABLED` is off and this user's
 * `app_admins` membership is not yet cached. Resolves once via `useIsAppAdmin`,
 * caches the result for subsequent remounts, and renders `BottomNavBar` directly.
 */
export const BottomNavAdminProbeBar = memo(function BottomNavAdminProbeBar({
  storedUserId,
}: BottomNavAdminProbeBarProps) {
  const { isAdmin, loading } = useIsAppAdmin();

  useEffect(() => {
    if (!loading && storedUserId) {
      rememberAppAdmin(storedUserId, isAdmin);
    }
  }, [isAdmin, loading, storedUserId]);

  const showNutritionTab = NUTRITION_TRAINEE_UI_ENABLED || (!loading && isAdmin);
  return <BottomNavBar showNutritionTab={showNutritionTab} />;
});
