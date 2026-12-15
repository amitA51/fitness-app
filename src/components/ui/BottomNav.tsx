import { memo, useState } from 'react';
import { NUTRITION_TRAINEE_UI_ENABLED } from '../../constants/featureFlags';
import { readStoredAuthSession } from '../../lib/supabase';
import { BottomNavAdminProbeBar } from './BottomNavAdminProbeBar';
import { BottomNavBar } from './BottomNavBar';
import { knownAppAdminFor } from './bottomNavData';

// ============================================================================
// BottomNav — 5 fixed tabs + a "More" sheet, branched by role.
//
// Trainee tabs: בית /, אימון /workout, התקדמות /progress, תזונה /nutrition —
// the תזונה tab is hidden while NUTRITION_TRAINEE_UI_ENABLED is off (see
// constants/featureFlags.ts). An app admin still sees it, cached per user so
// remounts after workouts skip redundant app_admins probes.
// Coach tabs:   בית /coach, מתאמנים /coach/clients, הודעות /coach/messages,
//               תוכניות /coach/programs.
// ============================================================================

function BottomNav() {
  const [storedUserId] = useState(() => readStoredAuthSession()?.user?.id ?? null);
  const knownAppAdmin = knownAppAdminFor(storedUserId);
  const needsAppAdminProbe = !NUTRITION_TRAINEE_UI_ENABLED && knownAppAdmin === undefined;

  if (needsAppAdminProbe) {
    return <BottomNavAdminProbeBar storedUserId={storedUserId} />;
  }

  return <BottomNavBar showNutritionTab={NUTRITION_TRAINEE_UI_ENABLED || Boolean(knownAppAdmin)} />;
}

export default memo(BottomNav);
