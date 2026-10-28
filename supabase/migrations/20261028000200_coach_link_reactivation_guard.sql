-- ============================================================================
-- COACH LINK RE-ACTIVATION GUARD — an ENDED link stays ended (2026-10-28, T-146)
--
-- Why: coach_clients_update_party (20260529000000_coach_platform.sql) lets
-- either party UPDATE the row, and enforce_coach_client_activation()
-- (20260629000000_security_audit_fixes.sql) only stops the CLIENT from setting
-- 'active'. So a coach could take a link the trainee ENDED ("ניתוק המאמן") and
-- set it back to 'active' (or 'paused', then 'active') with one UPDATE —
-- regaining read/write access to the trainee's data without new consent.
-- is_coach_of() only checks status = 'active', so that is a full re-grant.
--
-- After this migration an ended link can be re-opened only by the
-- coach-invite-accept edge function (service role, auth.uid() IS NULL), i.e.
-- by the trainee accepting a fresh invite. Pause / resume between 'active'
-- and 'paused' is unchanged: that is the coach's own tool and the trainee's
-- consent still stands.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.guard_coach_link_reactivation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- Service-role calls (the invite-accept edge function) have no end-user JWT.
    IF auth.uid() IS NULL THEN
        RETURN NEW;
    END IF;

    IF OLD.status = 'ended' AND NEW.status IS DISTINCT FROM 'ended' THEN
        RAISE EXCEPTION 'coach_link_ended'
            USING ERRCODE = 'check_violation',
                  HINT = 'An ended coach link is re-opened only by the trainee accepting a new invite.';
    END IF;

    RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.guard_coach_link_reactivation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_coach_link_reactivation ON public.coach_clients;
CREATE TRIGGER trg_guard_coach_link_reactivation
    BEFORE UPDATE OF status ON public.coach_clients
    FOR EACH ROW EXECUTE FUNCTION public.guard_coach_link_reactivation();
