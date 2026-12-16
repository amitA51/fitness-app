// ============================================================================
// AGE GATE — neutral DOB collection + under-age block.
//
// Collects a date of birth (not a self-disclosing "are you over X?" toggle) and
// lets the server compute/verify age. If the user is under the minimum age, a
// sensitive (non-accusatory) block screen explains guardian consent is required.
// Allowlists /legal/* and /accessibility so blocked users can still read policy.
//
// The blocking dialog itself is lazy-loaded so returning users who have already
// passed the age gate do not pay for the dialog, Button, or focus-trap on boot.
// ============================================================================

import { type ReactNode, Suspense, lazy } from 'react';
import { useLocation } from 'react-router-dom';
import { useAgeGate } from '../../contexts/AgeGateContext';

const PUBLIC_ALLOWLIST = /^\/(legal\/|accessibility)/;

const LazyAgeGateDialog = lazy(() =>
  import('./AgeGateDialog').then((mod) => ({ default: mod.AgeGateDialog }))
);

export function AgeGate({ children }: { children: ReactNode }) {
  const { loading, needsBirthDate, blockedUnderAge, submit } = useAgeGate();
  const location = useLocation();

  const active =
    !loading && (needsBirthDate || blockedUnderAge) && !PUBLIC_ALLOWLIST.test(location.pathname);

  if (!active) return <>{children}</>;

  return (
    <Suspense fallback={null}>
      <LazyAgeGateDialog blockedUnderAge={blockedUnderAge} submit={submit} />
    </Suspense>
  );
}
