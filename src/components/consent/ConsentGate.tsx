// ============================================================================
// CONSENT GATE — blocking (re-)acceptance screen.
//
// When the signed-in user must accept updated terms/privacy, this replaces the
// app with a full-screen consent prompt. It allowlists the public /legal/* and
// /accessibility routes so the user can READ the documents before accepting.
// Fail-open: dormant until the legal_documents seed exists (no rows → no block).
//
// The blocking dialog is lazy-loaded so returning users who already consented
// do not pay for ConsentCheckboxes or focus-trap code in the cold-boot chunk.
// ============================================================================

import { type ReactNode, Suspense, lazy } from 'react';
import { useLocation } from 'react-router-dom';
import { useConsent } from '../../contexts/ConsentContext';

// Routes that must stay reachable even while consent is pending (so the user
// can read what they are being asked to accept).
const PUBLIC_ALLOWLIST = /^\/(legal\/|accessibility)/;

const LazyConsentGateDialog = lazy(() =>
  import('./ConsentGateDialog').then((mod) => ({ default: mod.ConsentGateDialog }))
);

export function ConsentGate({ children }: { children: ReactNode }) {
  const { loading, needsConsent, statusUnavailable, accept } = useConsent();
  const location = useLocation();

  const blocking = !loading && needsConsent && !PUBLIC_ALLOWLIST.test(location.pathname);

  if (!blocking) return <>{children}</>;

  return (
    <Suspense fallback={null}>
      <LazyConsentGateDialog statusUnavailable={statusUnavailable} accept={accept} />
    </Suspense>
  );
}
