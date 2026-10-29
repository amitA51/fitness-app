-- ============================================================
-- PUSH DEVICES — native iPhone (APNs) device tokens   (T-160, batch 49)
-- ============================================================
-- The iOS app registers with Apple's push service directly (no Firebase) and
-- stores the raw APNs device token here. coach-push-send reads these rows with
-- the service role and POSTs a content-free notice to Apple.
--
-- Why a second table and not new columns on push_subscriptions (Web Push):
--   * push_subscriptions is shaped for Web Push: endpoint TEXT NOT NULL UNIQUE
--     and keys JSONB NOT NULL. An APNs token has neither, so reuse would mean
--     relaxing both NOT NULLs and replacing them with a platform CHECK.
--   * Both Web Push senders (coach-push-send AND reminders-dispatch) read EVERY
--     push_subscriptions row of a user and hand it to web-push. An iOS row in
--     that table would be fed to web-push by reminders-dispatch unless that
--     function changed too.
--   So the clean split is: push_subscriptions = browsers, push_devices = apps.
--
-- Ownership: a user sees and deletes only their own rows. Writes go through
-- register_push_device(), because a device token belongs to the DEVICE: when a
-- different account signs in on the same iPhone (or a sign-out cleanup never
-- reached the server), the token must move to the new account. A plain upsert
-- cannot do that under RLS, since the old owner's row is invisible.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.push_devices (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    platform   TEXT NOT NULL DEFAULT 'ios' CHECK (platform IN ('ios')),
    -- Hex as the Capacitor plugin emits it. Apple: 32 bytes today, "may vary in
    -- length", so the bound is generous rather than exactly 64.
    token      TEXT NOT NULL UNIQUE CHECK (token ~ '^[0-9a-f]{64,200}$'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_push_devices_user ON public.push_devices(user_id);

ALTER TABLE public.push_devices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "push_devices_select_own" ON public.push_devices;
CREATE POLICY "push_devices_select_own" ON public.push_devices
    FOR SELECT USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "push_devices_delete_own" ON public.push_devices;
CREATE POLICY "push_devices_delete_own" ON public.push_devices
    FOR DELETE USING (user_id = (SELECT auth.uid()));

-- No INSERT / UPDATE grant: the only write path is register_push_device().
REVOKE ALL ON public.push_devices FROM anon, authenticated;
GRANT SELECT, DELETE ON public.push_devices TO authenticated;

COMMENT ON TABLE public.push_devices IS
  'Native push device tokens (iOS APNs). A user reads/deletes only their own rows; registration goes through register_push_device(). The coach-push-send edge function reads with the service role.';

-- ------------------------------------------------------------
-- register_push_device(token) — upsert for the CALLER, refresh last_seen
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.register_push_device(p_token TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid   UUID := auth.uid();
    v_token TEXT := lower(btrim(COALESCE(p_token, '')));
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'not_authenticated' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF v_token !~ '^[0-9a-f]{64,200}$' THEN
        RAISE EXCEPTION 'invalid_push_token' USING ERRCODE = 'invalid_parameter_value';
    END IF;

    INSERT INTO public.push_devices (user_id, platform, token)
    VALUES (v_uid, 'ios', v_token)
    ON CONFLICT (token) DO UPDATE
        SET user_id    = EXCLUDED.user_id,
            platform   = EXCLUDED.platform,
            -- A token handed to a different account is a new registration.
            created_at = CASE WHEN public.push_devices.user_id = EXCLUDED.user_id
                              THEN public.push_devices.created_at ELSE NOW() END,
            last_seen  = NOW();
END;
$$;

REVOKE ALL ON FUNCTION public.register_push_device(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_push_device(TEXT) TO authenticated;
