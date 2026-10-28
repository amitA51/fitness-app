-- ============================================================================
-- COACH REQUESTS — a trainee can ASK to become a coach; the owner decides.
-- (2026-10-28, batch 47 / T-146)
--
-- Why: since 20260828000000_admin_coach_assignment.sql the only promotion path
-- is admin_set_coach(), which is correct, but a would-be coach had no way to
-- raise a hand: the owner had to learn about them out of band and search them
-- up on /admin. This adds the request half. NOTHING here self-promotes: a
-- request is a row in a queue, and only an app_admins member turns it into a
-- coach account, through admin_set_coach().
--
-- Shape:
--   * one row per user (user_id is the PK) — re-requesting is a no-op error;
--   * a user may INSERT and SELECT only their own row; there is NO client
--     UPDATE or DELETE policy, so status/decided_at are server-owned;
--   * a BEFORE INSERT trigger pins status='pending', decided_at=NULL and
--     created_at=now(), whatever the client sent;
--   * length CHECKs bound every text column;
--   * a GLOBAL rate limit through consume_rate_limit() caps how many new
--     requests land per hour, so a burst of throwaway accounts cannot flood the
--     owner's queue. (A per-user limit would add nothing: the PK already allows
--     one row per user, and a failed insert rolls its rate event back.)
--   * admins read every row (policy) and the identity of each requester
--     (admin_list_coach_requests), and decide with admin_decide_coach_request.
-- ============================================================================

-- ------------------------------------------------------------
-- 1. Table
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.coach_requests (
    user_id       UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    business_name TEXT NOT NULL
                  CHECK (char_length(btrim(business_name)) BETWEEN 2 AND 80),
    phone         TEXT
                  CHECK (phone IS NULL OR char_length(btrim(phone)) BETWEEN 7 AND 20),
    message       TEXT
                  CHECK (message IS NULL OR char_length(message) <= 500),
    status        TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'approved', 'rejected')),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    decided_at    TIMESTAMPTZ
);

-- The admin queue reads "pending, oldest first".
CREATE INDEX IF NOT EXISTS idx_coach_requests_status_created
    ON public.coach_requests (status, created_at);

ALTER TABLE public.coach_requests ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------
-- 2. Policies — own row for users, every row for admins
-- ------------------------------------------------------------
DROP POLICY IF EXISTS "coach_requests_select_own_or_admin" ON public.coach_requests;
CREATE POLICY "coach_requests_select_own_or_admin" ON public.coach_requests
    FOR SELECT USING (user_id = (SELECT auth.uid()) OR public.is_app_admin());

-- A coach has nothing to request; the profiles subquery reads the caller's own
-- row, which profiles_select_visible allows.
DROP POLICY IF EXISTS "coach_requests_insert_own" ON public.coach_requests;
CREATE POLICY "coach_requests_insert_own" ON public.coach_requests
    FOR INSERT WITH CHECK (
        user_id = (SELECT auth.uid())
        AND NOT EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = (SELECT auth.uid()) AND p.role = 'coach'
        )
    );

-- Deliberately no UPDATE / DELETE policy: with RLS on and no policy, every
-- client UPDATE/DELETE is refused. The decision path is the RPC below.

REVOKE ALL ON public.coach_requests FROM anon, authenticated;
GRANT SELECT, INSERT ON public.coach_requests TO authenticated;

COMMENT ON TABLE public.coach_requests IS
  'Requests to become a coach. A user inserts/reads only their own row; status is decided by an app admin through admin_decide_coach_request(). Never self-promotes.';

-- ------------------------------------------------------------
-- 3. BEFORE INSERT — server-owned fields + global rate limit
-- ------------------------------------------------------------
-- SECURITY DEFINER so it may call consume_rate_limit(), which is revoked from
-- client roles (20260726130000_rate_limit_atomic.sql).
CREATE OR REPLACE FUNCTION public.coach_requests_before_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    NEW.status        := 'pending';
    NEW.decided_at    := NULL;
    NEW.created_at    := now();
    NEW.business_name := btrim(NEW.business_name);
    NEW.phone         := NULLIF(btrim(COALESCE(NEW.phone, '')), '');
    NEW.message       := NULLIF(btrim(COALESCE(NEW.message, '')), '');

    IF NOT public.consume_rate_limit('coach_request_insert', 'global', 3600, 30) THEN
        RAISE EXCEPTION 'coach_request_rate_limited' USING ERRCODE = 'P0001';
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.coach_requests_before_insert() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_coach_requests_before_insert ON public.coach_requests;
CREATE TRIGGER trg_coach_requests_before_insert
    BEFORE INSERT ON public.coach_requests
    FOR EACH ROW EXECUTE FUNCTION public.coach_requests_before_insert();

-- ------------------------------------------------------------
-- 4. admin_list_coach_requests() — the queue, with who is asking
-- ------------------------------------------------------------
-- Same reason as admin_list_users(): profiles RLS hides other users from an
-- admin, and auth.users is unreachable from a client role, so the identity
-- (email, display name) comes through ONE gated SECURITY DEFINER projection.
CREATE OR REPLACE FUNCTION public.admin_list_coach_requests(_status TEXT DEFAULT 'pending')
RETURNS TABLE (
    user_id       UUID,
    email         TEXT,
    display_name  TEXT,
    business_name TEXT,
    phone         TEXT,
    message       TEXT,
    status        TEXT,
    created_at    TIMESTAMPTZ,
    decided_at    TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT public.is_app_admin() THEN
        RAISE EXCEPTION 'not_app_admin' USING ERRCODE = 'insufficient_privilege';
    END IF;

    RETURN QUERY
    SELECT r.user_id,
           u.email::TEXT,
           p.display_name,
           r.business_name,
           r.phone,
           r.message,
           r.status,
           r.created_at,
           r.decided_at
    FROM public.coach_requests r
    JOIN auth.users u ON u.id = r.user_id
    LEFT JOIN public.profiles p ON p.id = r.user_id
    WHERE _status IS NULL OR r.status = _status
    ORDER BY r.created_at ASC
    LIMIT 100;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_coach_requests(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_coach_requests(TEXT) TO authenticated;

COMMENT ON FUNCTION public.admin_list_coach_requests(TEXT) IS
  'Admin-only coach-request queue with the requester''s email and display name. Refuses unless is_app_admin(). Oldest first, capped at 100.';

-- ------------------------------------------------------------
-- 5. admin_decide_coach_request() — approve (promote) or reject
-- ------------------------------------------------------------
-- Approve runs admin_set_coach() with the business name from the request, so
-- there is still exactly ONE promotion code path. auth.uid() is read from the
-- request JWT, so the nested is_app_admin() check inside admin_set_coach()
-- sees the same caller.
CREATE OR REPLACE FUNCTION public.admin_decide_coach_request(_user UUID, _approve BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_business_name TEXT;
BEGIN
    IF NOT public.is_app_admin() THEN
        RAISE EXCEPTION 'not_app_admin' USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF _approve IS NULL THEN
        RAISE EXCEPTION 'coach_request_decision_required' USING ERRCODE = 'P0001';
    END IF;

    SELECT r.business_name INTO v_business_name
    FROM public.coach_requests r
    WHERE r.user_id = _user AND r.status = 'pending'
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'coach_request_not_pending' USING ERRCODE = 'P0002';
    END IF;

    IF _approve THEN
        PERFORM public.admin_set_coach(_user, v_business_name);
    END IF;

    UPDATE public.coach_requests
    SET status     = CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,
        decided_at = now()
    WHERE user_id = _user;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_decide_coach_request(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_decide_coach_request(UUID, BOOLEAN) TO authenticated;

COMMENT ON FUNCTION public.admin_decide_coach_request(UUID, BOOLEAN) IS
  'Admin-only decision on a pending coach request. Approve = admin_set_coach() with the requested business name. Refuses unless is_app_admin().';
