// ============================================================================
// PaywallScreen — /paywall (authed)
//
// Plan-comparison screen with a live waitlist CTA.
// On mount: checks hasJoinedWaitlist() and shows confirmed state if already in.
// CTA: calls joinWaitlist('paywall') and switches to a confirmed state.
//
// Design: Fresh Steel / Obsidian. All colors via var(--fs-*) tokens.
// Numbers render dir="ltr". Both light and dark tested.
// ============================================================================

import { ArrowRight, Sparkles, Zap } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useEntitlement } from '../../contexts/EntitlementContext';
import { trackFunnel } from '../../services/analytics/funnel';
import { hasJoinedWaitlist, joinWaitlist } from '../../services/billing/waitlistService';
import { PaywallComparisonTable } from './components/PaywallComparisonTable';
import { PurchasePanel } from './components/PurchasePanel';
import { WaitlistCta, type WaitlistState } from './components/WaitlistCta';
import './paywall.css';

export default function PaywallScreen() {
  const navigate = useNavigate();
  const [waitlistState, setWaitlistState] = useState<WaitlistState>('checking');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  // Null until PurchasePanel reports back, so we never flash the wrong CTA.
  const [canPurchase, setCanPurchase] = useState<boolean | null>(null);
  const { refresh: refreshEntitlement } = useEntitlement();
  const handleAvailability = useCallback((available: boolean) => {
    setCanPurchase(available);
  }, []);

  // On mount: record the funnel step and check if already joined.
  useEffect(() => {
    let cancelled = false;
    // Top of the conversion funnel: without this the operator cannot compute a
    // paywall → checkout → subscribe rate at all.
    trackFunnel('paywall_viewed');
    hasJoinedWaitlist().then((joined) => {
      if (cancelled) return;
      setWaitlistState(joined ? 'joined' : 'idle');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // The provider redirects back to /paywall?checkout=success. The webhook is the
  // source of truth for the entitlement, but it may land a moment later, so we
  // re-read it here to avoid showing a just-paying customer a locked app.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const outcome = new URLSearchParams(window.location.search).get('checkout');
    if (outcome !== 'success') return;

    trackFunnel('checkout_completed');
    void refreshEntitlement();
    // Drop the query param so a refresh does not re-record the conversion.
    window.history.replaceState({}, '', '/paywall');
  }, [refreshEntitlement]);

  const handleJoinWaitlist = async () => {
    setWaitlistState('submitting');
    setErrorMessage(null);
    const { error } = await joinWaitlist('paywall');
    if (error) {
      setErrorMessage(error);
      setWaitlistState('error');
    } else {
      setWaitlistState('joined');
    }
  };

  return (
    <div className="paywall-root min-h-screen min-h-[100dvh] flex flex-col" dir="rtl" lang="he">
      {/* ── Header ── */}
      <header className="paywall-header flex items-center gap-3 px-5">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="paywall-back-btn focus-ring flex items-center justify-center size-11"
          aria-label="חזרה"
        >
          {/* RTL: ArrowRight points right = forward in Hebrew reading direction = back in nav. */}
          <ArrowRight size={20} className="ltr:rotate-180" aria-hidden="true" />
        </button>
        <h1 className="paywall-header-title">שדרוג לפרו</h1>
      </header>

      {/* ── Content container (reading-capped on desktop) ── */}
      <main id="main-content" className="page-shell page-shell--reading flex-1">
        {/* ── Hero ── */}
        <section className="py-8 flex flex-col items-center text-center gap-3">
          <div
            className="paywall-hero-icon flex items-center justify-center size-16 mb-1"
            aria-hidden="true"
          >
            <Sparkles size={32} strokeWidth={2} />
          </div>
          <h2 className="paywall-hero-title">התקדמו באימון לרמה הבאה</h2>
          <p className="paywall-hero-subtitle">
            כל הכלים שצריך כדי להתאמן חכם יותר, לעקוב אחרי ההתקדמות ולהגיע ליעדים מהר יותר.
          </p>
        </section>

        {/* ── Plan comparison table ── */}
        <PaywallComparisonTable />

        {/* ── Purchase path ── */}
        {/* Renders only when billing is live (release flag + an active server
          price). Until then it returns null and the waitlist below is the CTA,
          which keeps the screen honest instead of showing a dead buy button. */}
        <PurchasePanel onAvailabilityChange={handleAvailability} />

        {/* ── Pricing note ── */}
        {canPurchase === false && (
          <section className="pb-4 flex flex-col items-center gap-2">
            <div className="paywall-notice flex items-center gap-2.5 px-4 py-3 w-full">
              {/* Accent mark on light surface uses --fs-accent-text (4.81:1) for WCAG AA. */}
              <Zap size={16} className="paywall-notice-icon" aria-hidden="true" />
              <span className="paywall-notice-text">
                מנוי הפרימיום יושק בקרוב. הצטרפו לרשימת ההמתנה וקבלו גישה מוקדמת.
              </span>
            </div>
          </section>
        )}

        {/* ── CTA ── */}
        {canPurchase === false && (
          <section className="paywall-cta-section flex flex-col items-center gap-3">
            <WaitlistCta
              state={waitlistState}
              errorMessage={errorMessage}
              onJoin={handleJoinWaitlist}
            />
            {waitlistState !== 'joined' && (
              <p className="paywall-footnote">ביטול בכל עת. ללא התחייבות.</p>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
