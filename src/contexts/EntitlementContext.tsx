// ============================================================================
// ENTITLEMENT CONTEXT — loads the user's entitlement once after auth and
// exposes premium status + a <PlanGate> for feature gating. Mirrors
// ConsentContext: only cloud-authenticated users are evaluated, and any
// backend gap → FREE (fail-open, never blocks).
//
// The gate is UX-only. Real enforcement of expensive actions (e.g. AI calls)
// must also happen server-side in RLS / edge functions.
// ============================================================================

import {
  type ReactNode,
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  isPremium as computeIsPremium,
  getEntitlement,
} from '../services/billing/entitlementService';
import type { Entitlement } from '../services/billing/types';
import { FREE_ENTITLEMENT, isPremiumFeature } from '../services/billing/types';
import { logger } from '../utils/logger';
import { useAuth } from './AuthContext';

interface EntitlementContextValue {
  /** True while the initial entitlement fetch is in flight. */
  loading: boolean;
  /** The user's effective entitlement (FREE_ENTITLEMENT until loaded / on free). */
  entitlement: Entitlement;
  /** True when the entitlement grants paid access. */
  isPremium: boolean;
  /** Re-fetch the entitlement (call after a successful purchase / restore). */
  refresh: () => Promise<void>;
}

const EntitlementContext = createContext<EntitlementContextValue | null>(null);

export function EntitlementProvider({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const userId = status === 'authenticated' ? (user?.id ?? null) : null;
  const [loading, setLoading] = useState(true);
  const [entitlement, setEntitlement] = useState<Entitlement>(FREE_ENTITLEMENT);
  const generationRef = useRef(0);

  const refresh = useCallback(async () => {
    const generation = ++generationRef.current;
    // Only cloud-authenticated users can have a paid entitlement. Guests
    // (local-only) and unauthenticated states stay on the free plan.
    if (!userId) {
      setEntitlement(FREE_ENTITLEMENT);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const next = await getEntitlement();
      if (generation === generationRef.current) {
        setEntitlement(next);
      }
    } catch (err) {
      logger.app.warn('Entitlement fetch failed; falling back to free tier', err);
      if (generation === generationRef.current) {
        setEntitlement(FREE_ENTITLEMENT);
      }
    } finally {
      if (generation === generationRef.current) {
        setLoading(false);
      }
    }
  }, [userId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo<EntitlementContextValue>(
    () => ({ loading, entitlement, isPremium: computeIsPremium(entitlement), refresh }),
    [loading, entitlement, refresh]
  );

  return <EntitlementContext.Provider value={value}>{children}</EntitlementContext.Provider>;
}

export function useEntitlement(): EntitlementContextValue {
  const ctx = use(EntitlementContext);
  if (!ctx) throw new Error('useEntitlement must be used within an EntitlementProvider');
  return ctx;
}

interface PlanGateProps {
  /** A premium feature key (see PREMIUM_FEATURES). Non-premium keys are never gated. */
  feature: string;
  /** Rendered when the feature is gated and the user is not entitled. */
  fallback?: ReactNode;
  children: ReactNode;
}

/**
 * Renders `children` only when the user may access `feature`. A feature that is
 * not in PREMIUM_FEATURES is always allowed. A premium feature is allowed only
 * for a premium (active/trialing paid) entitlement; otherwise `fallback` (or a
 * minimal locked notice) renders.
 */
export function PlanGate({ feature, fallback, children }: PlanGateProps) {
  const { isPremium, loading } = useEntitlement();

  // Free features, and everything while the entitlement is still loading, pass
  // through — we never flash a paywall over content the user may well own.
  if (!isPremiumFeature(feature) || loading || isPremium) {
    return <>{children}</>;
  }

  return <>{fallback ?? <DefaultLockedNotice />}</>;
}

/** Minimal Fresh Steel fallback when a gated feature has no custom paywall yet. */
function DefaultLockedNotice() {
  return (
    <div
      dir="rtl"
      lang="he"
      role="note"
      className="p-4 text-center border border-[var(--color-separator)] bg-[var(--fs-surface)] text-[var(--fs-ink)]"
      style={{ borderRadius: 'var(--radius-asymmetric)' }}
    >
      תכונה זו זמינה במנוי הפרימיום.
    </div>
  );
}
