-- ============================================================================
-- SECURITY WAVE 2 — Coach isolation, atomic invites, Web Push SSRF, DOB lock,
-- user_id immutability, and community image URL hardening
-- ============================================================================
-- Closes audit findings SEC-02, SEC-03, SEC-07, SEC-08 (and UPG-03):
--   1. Atomic public.accept_coach_invite(p_code, p_client_id) (service_role
--      only): locks coach_invites FOR UPDATE, validates pending/expiry/role/
--      not-self/seat-limit atomically, upserts coach_clients (handling
--      reactivation cleanly), and marks the invite accepted in one transaction.
--   2. AFTER UPDATE OF status ON public.coach_clients cascade trigger: when a
--      link transitions to 'ended', immediately removes client_group_members
--      rows for that coach's groups and deletes direct reminders authored by
--      that coach for that client.
--   3. Tightens reminders_select_target and assignments_select_target RLS
--      policies so direct client_id = auth.uid() reads require an active link
--      (public.is_client_of(coach_id)).
--   4. Attaches trg_forbid_user_id_reassignment to public.water_logs and
--      public.workout_schedule (closing the 2 tables omitted in 20260629).
--   5. Hardens public.set_birth_date() so an unverified underage row
--      (age_verified = false) cannot be self-overwritten by the user.
--   6. Adds a NOT VALID CHECK constraint on public.push_subscriptions.endpoint
--      restricting Web Push targets to allowlisted push-service HTTPS domains.
--   7. Tightens public.create_post() _image_url validation to Supabase Storage
--      public object URLs only (blocking external tracking pixels / IP loggers).
--
-- Idempotent: safe to apply multiple times.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Atomic coach invite redemption (eliminates single-use TOCTOU race)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.accept_coach_invite(
  p_code      text,
  p_client_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_code            text;
  v_caller_role     text;
  v_coach_role      text;
  v_invite          public.coach_invites%ROWTYPE;
  v_existing_id     uuid;
  v_existing_status text;
  v_seat_limit      integer;
  v_active_count    integer;
  v_prev_sub        text;
  v_prev_claims     text;
BEGIN
  v_code := upper(btrim(COALESCE(p_code, '')));
  IF p_client_id IS NULL OR v_code = '' OR char_length(v_code) > 64 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid');
  END IF;

  -- Role split: a coach cannot join another coach as a trainee.
  SELECT p.role INTO v_caller_role
  FROM public.profiles p
  WHERE p.id = p_client_id;

  IF v_caller_role = 'coach' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'coaches_cannot_join');
  END IF;

  -- Lock the invite row so concurrent redemptions of the same code serialize.
  SELECT * INTO v_invite
  FROM public.coach_invites ci
  WHERE ci.code = v_code
  FOR UPDATE;

  IF NOT FOUND OR v_invite.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid');
  END IF;

  -- Expire stale invites atomically and persist the expired status.
  IF v_invite.expires_at IS NOT NULL AND v_invite.expires_at < now() THEN
    UPDATE public.coach_invites
    SET status = 'expired'
    WHERE id = v_invite.id
      AND status = 'pending';
    RETURN jsonb_build_object('ok', false, 'error', 'expired');
  END IF;

  -- Reject self-invites.
  IF v_invite.coach_id = p_client_id THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid');
  END IF;

  -- Verify the invite issuer still holds the coach role.
  SELECT p.role INTO v_coach_role
  FROM public.profiles p
  WHERE p.id = v_invite.coach_id;

  IF v_coach_role IS DISTINCT FROM 'coach' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid');
  END IF;

  -- Serialize seat-limit checks per coach so two different invite codes from
  -- the same coach cannot concurrently race past seat_limit.
  PERFORM pg_advisory_xact_lock(
    hashtextextended('coach_accept_seat:' || v_invite.coach_id::text, 0)
  );

  -- Lock any existing link for this (coach, client) pair.
  SELECT cc.id, cc.status
    INTO v_existing_id, v_existing_status
  FROM public.coach_clients cc
  WHERE cc.coach_id = v_invite.coach_id
    AND cc.client_id = p_client_id
  FOR UPDATE;

  -- Already actively linked: keep the invite pending (still usable).
  IF v_existing_status = 'active' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'already');
  END IF;

  -- Enforce the coach's seat limit atomically (covers both fresh links and
  -- reactivation of previously paused/ended/pending links).
  SELECT cs.seat_limit INTO v_seat_limit
  FROM public.coach_subscriptions cs
  WHERE cs.coach_id = v_invite.coach_id;

  IF v_seat_limit IS NULL THEN
    v_seat_limit := 1;
  END IF;

  SELECT count(*)::integer INTO v_active_count
  FROM public.coach_clients cc
  WHERE cc.coach_id = v_invite.coach_id
    AND cc.status = 'active'
    AND (v_existing_id IS NULL OR cc.id <> v_existing_id);

  IF v_active_count >= v_seat_limit THEN
    RETURN jsonb_build_object('ok', false, 'error', 'seat_limit');
  END IF;

  -- Upsert coach_clients (creates new link or cleanly reactivates an existing
  -- pending/paused/ended row). Temporarily clear JWT claim GUCs around the
  -- server-owned activation so trg_enforce_coach_client_activation recognizes
  -- this service-role path even if a session GUC was set earlier.
  v_prev_sub    := current_setting('request.jwt.claim.sub', true);
  v_prev_claims := current_setting('request.jwt.claims', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '', true);

  BEGIN
    INSERT INTO public.coach_clients (
      coach_id,
      client_id,
      status,
      consent_at,
      scopes
    ) VALUES (
      v_invite.coach_id,
      p_client_id,
      'active',
      now(),
      '{"read":true,"write":true}'::jsonb
    )
    ON CONFLICT (coach_id, client_id) DO UPDATE
      SET status     = 'active',
          consent_at = now(),
          updated_at = now();
  EXCEPTION
    WHEN check_violation THEN
      PERFORM set_config('request.jwt.claim.sub', COALESCE(v_prev_sub, ''), true);
      PERFORM set_config('request.jwt.claims', COALESCE(v_prev_claims, ''), true);
      IF SQLERRM LIKE '%seat_limit_reached%' THEN
        RETURN jsonb_build_object('ok', false, 'error', 'seat_limit');
      END IF;
      RAISE;
    WHEN OTHERS THEN
      PERFORM set_config('request.jwt.claim.sub', COALESCE(v_prev_sub, ''), true);
      PERFORM set_config('request.jwt.claims', COALESCE(v_prev_claims, ''), true);
      RAISE;
  END;

  PERFORM set_config('request.jwt.claim.sub', COALESCE(v_prev_sub, ''), true);
  PERFORM set_config('request.jwt.claims', COALESCE(v_prev_claims, ''), true);

  -- Mark the invite consumed in the same transaction.
  UPDATE public.coach_invites
  SET status    = 'accepted',
      client_id = p_client_id
  WHERE id = v_invite.id
    AND status = 'pending';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'invite_already_consumed' USING ERRCODE = 'serialization_failure';
  END IF;

  RETURN jsonb_build_object('ok', true, 'coach_id', v_invite.coach_id);
END;
$$;

REVOKE ALL ON FUNCTION public.accept_coach_invite(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_coach_invite(text, uuid) TO service_role;

COMMENT ON FUNCTION public.accept_coach_invite(text, uuid) IS
  'Service-role-only atomic coach invite redemption. Locks coach_invites FOR UPDATE, enforces role/expiry/seat limits, upserts/reactivates coach_clients, and marks the invite accepted in one transaction.';

-- ----------------------------------------------------------------------------
-- 2. Disconnect revocation cascade on public.coach_clients
-- ----------------------------------------------------------------------------
-- Runs as SECURITY DEFINER so trainee-initiated disconnects (where the trainee
-- lacks DELETE RLS on client_group_members and reminders) still revoke group
-- memberships and direct reminders instantaneously.
CREATE OR REPLACE FUNCTION public.cascade_coach_client_disconnect()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.status = 'ended' AND OLD.status IS DISTINCT FROM 'ended' THEN
    -- Remove the client from all groups owned by this coach.
    DELETE FROM public.client_group_members m
    USING public.client_groups g
    WHERE m.group_id = g.id
      AND g.coach_id = NEW.coach_id
      AND m.client_id = NEW.client_id;

    -- Delete direct reminders authored by this coach targeting this client.
    -- Group reminders (client_id IS NULL) stay intact for remaining active members.
    DELETE FROM public.reminders r
    WHERE r.coach_id = NEW.coach_id
      AND r.client_id = NEW.client_id;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.cascade_coach_client_disconnect() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_cascade_coach_client_disconnect ON public.coach_clients;
CREATE TRIGGER trg_cascade_coach_client_disconnect
  AFTER UPDATE OF status ON public.coach_clients
  FOR EACH ROW
  WHEN (NEW.status = 'ended' AND OLD.status IS DISTINCT FROM 'ended')
  EXECUTE FUNCTION public.cascade_coach_client_disconnect();

COMMENT ON FUNCTION public.cascade_coach_client_disconnect() IS
  'AFTER UPDATE OF status trigger on coach_clients: on transition to ended, removes the client from the coach''s groups and deletes direct reminders from that coach to that client.';

-- ----------------------------------------------------------------------------
-- 3. Tighten direct-target RLS on reminders and assignments
-- ----------------------------------------------------------------------------
-- Previously direct client_id = auth.uid() reads did not verify an active link,
-- letting ended/paused relationships keep exposing reminders and assignments.
DROP POLICY IF EXISTS "reminders_select_target" ON public.reminders;
CREATE POLICY "reminders_select_target" ON public.reminders
  FOR SELECT TO authenticated
  USING (
    (client_id = (SELECT auth.uid()) AND public.is_client_of(coach_id))
    OR (group_id IS NOT NULL AND public.is_group_member(group_id))
  );

DROP POLICY IF EXISTS "assignments_select_target" ON public.assignments;
CREATE POLICY "assignments_select_target" ON public.assignments
  FOR SELECT TO authenticated
  USING (
    (client_id = (SELECT auth.uid()) AND public.is_client_of(coach_id))
    OR (group_id IS NOT NULL AND public.is_group_member(group_id))
  );

-- ----------------------------------------------------------------------------
-- 4. Attach user_id immutability trigger to water_logs and workout_schedule
-- ----------------------------------------------------------------------------
-- Defensively ensure public.forbid_user_id_reassignment() matches 20260629.
CREATE OR REPLACE FUNCTION public.forbid_user_id_reassignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'user_id_is_immutable' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.forbid_user_id_reassignment() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  v_table  text;
  v_tables text[] := ARRAY['water_logs', 'workout_schedule'];
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = v_table
    ) THEN
      RAISE NOTICE 'trg_forbid_user_id_reassignment: skipping missing table %', v_table;
      CONTINUE;
    END IF;

    EXECUTE format('DROP TRIGGER IF EXISTS trg_forbid_user_id_reassignment ON public.%I', v_table);
    EXECUTE format(
      'CREATE TRIGGER trg_forbid_user_id_reassignment BEFORE UPDATE ON public.%I '
      'FOR EACH ROW EXECUTE FUNCTION public.forbid_user_id_reassignment()',
      v_table
    );
  END LOOP;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. Underage DOB self-overwrite lock in public.set_birth_date()
-- ----------------------------------------------------------------------------
-- Once a user submits an underage DOB (age_verified = false), they cannot
-- re-call set_birth_date() with an adult DOB to bypass the age gate. Only a
-- server-side parental-consent / support flow (service_role) may lift the block.
CREATE OR REPLACE FUNCTION public.set_birth_date(_dob date, _country text DEFAULT 'XX')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid               uuid := auth.uid();
  v_yrs               integer;
  v_threshold         smallint;
  v_existing_verified boolean;
  v_affected          integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'unauthenticated' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF _dob IS NULL OR _dob > current_date OR _dob < DATE '1900-01-01' THEN
    RAISE EXCEPTION 'invalid_birth_date' USING ERRCODE = 'check_violation';
  END IF;

  -- Lock any existing verification row and reject self-overwrite if unverified.
  SELECT uav.age_verified INTO v_existing_verified
  FROM public.user_age_verification uav
  WHERE uav.user_id = v_uid
  FOR UPDATE;

  IF FOUND AND v_existing_verified = false THEN
    RAISE EXCEPTION 'underage_birth_date_locked'
      USING ERRCODE = 'insufficient_privilege',
            HINT = 'An unverified underage birth date cannot be self-updated.';
  END IF;

  SELECT t.min_age INTO v_threshold
  FROM public.age_thresholds t
  WHERE t.country_code IN (_country, 'XX')
  ORDER BY (t.country_code = _country) DESC
  LIMIT 1;

  IF v_threshold IS NULL THEN
    v_threshold := 16;
  END IF;

  v_yrs := date_part('year', age(_dob))::integer;

  INSERT INTO public.user_age_verification (
    user_id,
    birth_date,
    age_verified,
    min_age_at_verification,
    age_verified_at,
    parental_consent_status
  ) VALUES (
    v_uid,
    _dob,
    v_yrs >= v_threshold,
    v_threshold,
    now(),
    CASE WHEN v_yrs >= v_threshold THEN 'not_required' ELSE 'pending' END
  )
  ON CONFLICT (user_id) DO UPDATE SET
    birth_date              = EXCLUDED.birth_date,
    age_verified            = EXCLUDED.age_verified,
    min_age_at_verification = EXCLUDED.min_age_at_verification,
    age_verified_at         = EXCLUDED.age_verified_at,
    parental_consent_status = EXCLUDED.parental_consent_status
  WHERE public.user_age_verification.age_verified = true;

  GET DIAGNOSTICS v_affected = ROW_COUNT;
  IF v_affected = 0 THEN
    RAISE EXCEPTION 'underage_birth_date_locked'
      USING ERRCODE = 'insufficient_privilege',
            HINT = 'An unverified underage birth date cannot be self-updated.';
  END IF;

  RETURN jsonb_build_object(
    'age', v_yrs,
    'min_age', v_threshold,
    'verified', v_yrs >= v_threshold
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_birth_date(date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_birth_date(date, text) TO authenticated;

COMMENT ON FUNCTION public.set_birth_date(date, text) IS
  'Server-authoritative DOB & age check. Rejects self-updating birth_date once an existing row has age_verified = false.';

-- ----------------------------------------------------------------------------
-- 6. Web Push endpoint SSRF allowlist constraint on public.push_subscriptions
-- ----------------------------------------------------------------------------
-- Added NOT VALID so any pre-existing legacy rows do not abort deployment;
-- every new INSERT and UPDATE is strictly validated immediately.
DO $$
BEGIN
  IF to_regclass('public.push_subscriptions') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conname = 'push_subscriptions_endpoint_allowlist_chk'
         AND conrelid = 'public.push_subscriptions'::regclass
     ) THEN
    ALTER TABLE public.push_subscriptions
      ADD CONSTRAINT push_subscriptions_endpoint_allowlist_chk
      CHECK (
        char_length(endpoint) <= 2048
        AND endpoint ~ '^https://([a-z0-9-]+\.)?(googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)/[^[:space:][:cntrl:]]*$'
      ) NOT VALID;
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 7. Tighten public.create_post() _image_url to Supabase Storage public URLs
-- ----------------------------------------------------------------------------
-- Parameter list intentionally has no DEFAULTs (matches 20260726140000).
CREATE OR REPLACE FUNCTION public.create_post(
  _body      text,
  _topic     text,
  _image_url text
)
RETURNS public.posts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_row  public.posts;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'unauthenticated';
  END IF;

  _body := btrim(COALESCE(_body, ''));
  IF char_length(_body) < 1 OR char_length(_body) > 4000 THEN
    RAISE EXCEPTION 'invalid_body';
  END IF;

  _topic := nullif(btrim(COALESCE(_topic, '')), '');
  IF _topic IS NOT NULL AND char_length(_topic) > 40 THEN
    RAISE EXCEPTION 'invalid_topic';
  END IF;

  -- Allow only Supabase Storage public object URLs (prevents external tracking
  -- pixels, IP loggers, signed/private URL leaks, and path traversal).
  _image_url := nullif(btrim(COALESCE(_image_url, '')), '');
  IF _image_url IS NOT NULL THEN
    IF char_length(_image_url) > 500
       OR _image_url !~ '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/[^[:space:][:cntrl:]]+$'
       OR _image_url ~ '\.\.' THEN
      RAISE EXCEPTION 'invalid_image_url';
    END IF;
  END IF;

  -- 10 posts/hour and 40/day. `rate_limited` is the literal the client matches.
  IF NOT public.consume_rate_limit('community_post_hour', v_user::text, 3600, 10) THEN
    RAISE EXCEPTION 'rate_limited';
  END IF;
  IF NOT public.consume_rate_limit('community_post_day', v_user::text, 86400, 40) THEN
    RAISE EXCEPTION 'rate_limited';
  END IF;

  INSERT INTO public.posts (author_id, body, topic, image_url)
  VALUES (v_user, _body, _topic, _image_url)
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.create_post(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_post(text, text, text) TO authenticated;

COMMENT ON FUNCTION public.create_post(text, text, text) IS
  'The only way to create a post. Validates body/topic/Supabase-Storage-only image_url, enforces an atomic per-user window, and returns the inserted row.';
