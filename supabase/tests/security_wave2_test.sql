-- ============================================================================
-- Security Wave 2 behaviour & isolation test suite
-- ============================================================================
-- Verifies the migrations added in Wave 2:
--   * 20261206000000_security_coach_push_dob_hardening.sql
--   * 20261206000100_billing_coach_seats_projection.sql
--   * 20261206000200_tombstone_retention_pruning.sql
--
-- Covers:
--   1. Underage DOB self-overwrite lock in public.set_birth_date()
--   2. Web Push SSRF allowlist CHECK constraint on public.push_subscriptions
--   3. Supabase Storage public URL enforcement in public.create_post()
--   4. Atomic public.accept_coach_invite() (single-use, expiry, role split,
--      seat limit, already-active, reactivation, service_role-only grant)
--   5. Coach disconnect cascade trigger (client_group_members + direct
--      reminders) and tightened direct-target RLS on reminders & assignments
--   6. user_id immutability on public.water_logs and public.workout_schedule
--   7. Authoritative billing_prices.scope, Paddle -> web_paddle source
--      normalization, and coach_subscriptions seat projection + cancel/expiry
--      reset to free/5
--   8. public.prune_old_tombstones() retention, 30-day safety floor, and
--      service_role-only grant
--
-- Prerequisites:
--   supabase/schema.sql + prior migrations (coach_platform, profiles_role,
--   workout_schedule, age_verification, entitlements, community,
--   security_audit_fixes, billing_core, sync_integrity, rate_limit_atomic,
--   community_write_rpcs) + the three 20261206* migrations.
--
-- Expected final line: "security_wave2: ALL ASSERTIONS PASSED".
-- ============================================================================

BEGIN;

CREATE TEMP TABLE _w2_ids (
  label text PRIMARY KEY,
  id    uuid NOT NULL
);

-- ── Seed test identities ────────────────────────────────────────────────────
DO $$
DECLARE
  v_coach1  uuid;
  v_coach2  uuid;
  v_client1 uuid;
  v_client2 uuid;
  v_minor1  uuid;
  v_adult1  uuid;
BEGIN
  INSERT INTO auth.users (email) VALUES ('w2-coach1@example.com')  RETURNING id INTO v_coach1;
  INSERT INTO auth.users (email) VALUES ('w2-coach2@example.com')  RETURNING id INTO v_coach2;
  INSERT INTO auth.users (email) VALUES ('w2-client1@example.com') RETURNING id INTO v_client1;
  INSERT INTO auth.users (email) VALUES ('w2-client2@example.com') RETURNING id INTO v_client2;
  INSERT INTO auth.users (email) VALUES ('w2-minor1@example.com')  RETURNING id INTO v_minor1;
  INSERT INTO auth.users (email) VALUES ('w2-adult1@example.com')  RETURNING id INTO v_adult1;

  INSERT INTO _w2_ids (label, id) VALUES
    ('coach1',  v_coach1),
    ('coach2',  v_coach2),
    ('client1', v_client1),
    ('client2', v_client2),
    ('minor1',  v_minor1),
    ('adult1',  v_adult1);

  -- Ensure profile rows exist regardless of whether on_auth_user_created ran.
  INSERT INTO public.profiles (id, display_name) VALUES
    (v_coach1,  'Coach One'),
    (v_coach2,  'Coach Two'),
    (v_client1, 'Client One'),
    (v_client2, 'Client Two'),
    (v_minor1,  'Minor One'),
    (v_adult1,  'Adult One')
  ON CONFLICT (id) DO NOTHING;

  -- Promote coach1 and coach2 respecting trg_guard_profile_role.
  INSERT INTO public.coach_profiles (id, business_name) VALUES
    (v_coach1, 'Studio One'),
    (v_coach2, 'Studio Two')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.coach_subscriptions (coach_id, plan, seat_limit, status) VALUES
    (v_coach1, 'free', 5, 'active'),
    (v_coach2, 'free', 5, 'active')
  ON CONFLICT (coach_id) DO UPDATE
    SET plan = 'free', seat_limit = 5, status = 'active';

  UPDATE public.profiles SET role = 'coach' WHERE id IN (v_coach1, v_coach2);
END;
$$;

-- ── 1. Underage DOB self-overwrite lock (set_birth_date) ───────────────────
DO $$
DECLARE
  v_minor1    uuid := (SELECT id FROM _w2_ids WHERE label = 'minor1');
  v_adult1    uuid := (SELECT id FROM _w2_ids WHERE label = 'adult1');
  v_minor_dob date := (current_date - interval '12 years')::date;
  v_res       jsonb;
  v_saved_dob date;
  v_verified  boolean;
  v_parental  text;
  v_blocked   boolean;
  v_err       text;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', v_minor1::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_minor1::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  SELECT public.set_birth_date(v_minor_dob, 'IL') INTO v_res;
  ASSERT (v_res->>'verified')::boolean = false,
    format('12yo was unexpectedly verified: %s', v_res);

  -- Attempting to overwrite DOB with an adult date MUST be rejected.
  v_blocked := false;
  v_err := '';
  BEGIN
    PERFORM public.set_birth_date(DATE '1990-01-01', 'IL');
  EXCEPTION
    WHEN insufficient_privilege THEN
      v_blocked := true;
      v_err := SQLERRM;
  END;
  ASSERT v_blocked AND v_err LIKE '%underage_birth_date_locked%',
    format('underage minor was able to overwrite birth_date (%L)', v_err);

  SELECT birth_date, age_verified, parental_consent_status
    INTO v_saved_dob, v_verified, v_parental
  FROM public.user_age_verification
  WHERE user_id = v_minor1;
  ASSERT v_saved_dob = v_minor_dob,
    format('minor birth_date mutated to %s', v_saved_dob);
  ASSERT v_verified = false, 'minor age_verified flipped to true';
  ASSERT v_parental = 'pending', format('unexpected parental_consent_status: %L', v_parental);

  -- Legitimate adult verification still works cleanly.
  PERFORM set_config('request.jwt.claim.sub', v_adult1::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_adult1::text, 'role', 'authenticated')::text, true);
  SELECT public.set_birth_date(DATE '1990-01-01', 'IL') INTO v_res;
  ASSERT (v_res->>'verified')::boolean = true,
    format('adult was not verified: %s', v_res);

  RESET ROLE;
  RAISE NOTICE 'security_wave2 [1/8]: underage DOB lock verified';
END;
$$;

-- ── 2. push_subscriptions.endpoint SSRF CHECK constraint ───────────────────
DO $$
DECLARE
  v_client1 uuid := (SELECT id FROM _w2_ids WHERE label = 'client1');
  v_bad     text;
  v_rejected boolean;
  v_bad_urls text[] := ARRAY[
    'http://fcm.googleapis.com/fcm/send/insecure',
    'https://169.254.169.254/latest/meta-data/',
    'https://127.0.0.1:8080/internal',
    'https://fcm.googleapis.com.evil.com/steal',
    'https://fcm.googleapis.com@evil.com/steal',
    'https://evil.example/fcm.googleapis.com/x'
  ];
BEGIN
  PERFORM set_config('request.jwt.claim.sub', v_client1::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_client1::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  -- Legitimate push service endpoints must be accepted.
  INSERT INTO public.push_subscriptions (user_id, endpoint, keys) VALUES
    (v_client1, 'https://fcm.googleapis.com/fcm/send/w2-token-1', '{"p256dh":"p1","auth":"a1"}'::jsonb),
    (v_client1, 'https://updates.push.services.mozilla.com/wpush/v2/w2-token-2', '{"p256dh":"p2","auth":"a2"}'::jsonb),
    (v_client1, 'https://web.push.apple.com/Qw2-token-3', '{"p256dh":"p3","auth":"a3"}'::jsonb),
    (v_client1, 'https://wns2-bl2p.notify.windows.com/w/?token=w2-token-4', '{"p256dh":"p4","auth":"a4"}'::jsonb);

  -- SSRF / arbitrary endpoints must be rejected by CHECK constraint.
  FOREACH v_bad IN ARRAY v_bad_urls LOOP
    v_rejected := false;
    BEGIN
      INSERT INTO public.push_subscriptions (user_id, endpoint, keys)
      VALUES (v_client1, v_bad, '{"p256dh":"p","auth":"a"}'::jsonb);
    EXCEPTION
      WHEN check_violation THEN
        v_rejected := true;
    END;
    ASSERT v_rejected, format('SSRF push endpoint was accepted: %L', v_bad);
  END LOOP;

  RESET ROLE;
  RAISE NOTICE 'security_wave2 [2/8]: push_subscriptions SSRF constraint verified';
END;
$$;

-- ── 3. create_post _image_url Supabase Storage allowlist ───────────────────
DO $$
DECLARE
  v_client1 uuid := (SELECT id FROM _w2_ids WHERE label = 'client1');
  v_post    public.posts;
  v_bad     text;
  v_rejected boolean;
  v_err     text;
  v_bad_imgs text[] := ARRAY[
    'https://evil.example/tracker.png',
    'http://myproj123.supabase.co/storage/v1/object/public/community/pic.webp',
    'https://myproj123.supabase.co/storage/v1/object/sign/progress-photos/pic.webp',
    'https://myproj123.supabase.co/storage/v1/object/public/community/../private/pic.webp',
    'https://myproj123.supabase.co/storage/v1/object/public/'
  ];
BEGIN
  PERFORM set_config('request.jwt.claim.sub', v_client1::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_client1::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  SELECT * INTO v_post
  FROM public.create_post(
    'אימון מעולה היום',
    'strength',
    'https://myproj123.supabase.co/storage/v1/object/public/community/pic.webp'
  );
  ASSERT v_post.id IS NOT NULL, 'valid Supabase Storage image URL was rejected';

  FOREACH v_bad IN ARRAY v_bad_imgs LOOP
    v_rejected := false;
    v_err := '';
    BEGIN
      PERFORM public.create_post('post with bad image', NULL, v_bad);
    EXCEPTION
      WHEN others THEN
        v_rejected := true;
        v_err := SQLERRM;
    END;
    ASSERT v_rejected AND v_err LIKE '%invalid_image_url%',
      format('disallowed image_url %L was not rejected with invalid_image_url (got %L)', v_bad, v_err);
  END LOOP;

  RESET ROLE;
  RAISE NOTICE 'security_wave2 [3/8]: create_post image_url allowlist verified';
END;
$$;

-- ── 4. Atomic accept_coach_invite() ────────────────────────────────────────
DO $$
DECLARE
  v_coach1  uuid := (SELECT id FROM _w2_ids WHERE label = 'coach1');
  v_coach2  uuid := (SELECT id FROM _w2_ids WHERE label = 'coach2');
  v_client1 uuid := (SELECT id FROM _w2_ids WHERE label = 'client1');
  v_client2 uuid := (SELECT id FROM _w2_ids WHERE label = 'client2');
  v_res     jsonb;
  v_status  text;
  v_denied  boolean;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '', true);

  INSERT INTO public.coach_invites (coach_id, code, status, expires_at) VALUES
    (v_coach1, 'W2OK0001', 'pending', now() + interval '7 days'),
    (v_coach1, 'W2OK0002', 'pending', now() + interval '7 days'),
    (v_coach1, 'W2EXP001', 'pending', now() - interval '1 day'),
    (v_coach1, 'W2REAC01', 'pending', now() + interval '7 days');

  -- Tighten seat_limit to 1 to verify seat enforcement atomically.
  UPDATE public.coach_subscriptions SET seat_limit = 1 WHERE coach_id = v_coach1;

  -- Coaches cannot join another coach (or themselves).
  SELECT public.accept_coach_invite('W2OK0001', v_coach2) INTO v_res;
  ASSERT (v_res->>'ok')::boolean = false AND v_res->>'error' = 'coaches_cannot_join',
    format('coach2 was allowed to join: %s', v_res);

  SELECT public.accept_coach_invite('W2OK0001', v_coach1) INTO v_res;
  ASSERT (v_res->>'ok')::boolean = false AND v_res->>'error' = 'coaches_cannot_join',
    format('coach1 self-invite was allowed: %s', v_res);

  -- Expired invite is rejected and persisted as status = 'expired'.
  SELECT public.accept_coach_invite('W2EXP001', v_client1) INTO v_res;
  ASSERT (v_res->>'ok')::boolean = false AND v_res->>'error' = 'expired',
    format('expired invite did not return expired: %s', v_res);
  SELECT status INTO v_status FROM public.coach_invites WHERE code = 'W2EXP001';
  ASSERT v_status = 'expired', format('expired invite status not persisted: %L', v_status);

  -- Happy path: client1 redeems W2OK0001.
  SELECT public.accept_coach_invite('w2ok0001', v_client1) INTO v_res;
  ASSERT (v_res->>'ok')::boolean = true AND (v_res->>'coach_id')::uuid = v_coach1,
    format('valid invite failed: %s', v_res);

  SELECT status INTO v_status FROM public.coach_invites WHERE code = 'W2OK0001';
  ASSERT v_status = 'accepted', format('accepted invite status is %L', v_status);

  -- Single-use: a second trainee reusing W2OK0001 must be rejected.
  SELECT public.accept_coach_invite('W2OK0001', v_client2) INTO v_res;
  ASSERT (v_res->>'ok')::boolean = false AND v_res->>'error' = 'invalid',
    format('consumed invite was reused: %s', v_res);

  -- Already-active client re-accepting a pending invite gets 'already', invite stays pending.
  SELECT public.accept_coach_invite('W2OK0002', v_client1) INTO v_res;
  ASSERT (v_res->>'ok')::boolean = false AND v_res->>'error' = 'already',
    format('already-active client got unexpected result: %s', v_res);
  SELECT status INTO v_status FROM public.coach_invites WHERE code = 'W2OK0002';
  ASSERT v_status = 'pending', 'already-active check wrongly consumed invite';

  -- Seat limit: coach1 has 1/1 active seats -> client2 gets 'seat_limit', invite stays pending.
  SELECT public.accept_coach_invite('W2OK0002', v_client2) INTO v_res;
  ASSERT (v_res->>'ok')::boolean = false AND v_res->>'error' = 'seat_limit',
    format('seat limit was not enforced: %s', v_res);
  SELECT status INTO v_status FROM public.coach_invites WHERE code = 'W2OK0002';
  ASSERT v_status = 'pending', 'seat-limit failure wrongly consumed invite';

  -- Raise seat_limit back to 5 and connect client2 for the cascade/RLS tests.
  UPDATE public.coach_subscriptions SET seat_limit = 5 WHERE coach_id = v_coach1;
  SELECT public.accept_coach_invite('W2OK0002', v_client2) INTO v_res;
  ASSERT (v_res->>'ok')::boolean = true, format('client2 accept after seat raise failed: %s', v_res);

  -- Authenticated clients must not be able to execute accept_coach_invite directly.
  v_denied := false;
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.accept_coach_invite('W2REAC01', v_client1);
  EXCEPTION
    WHEN insufficient_privilege THEN
      v_denied := true;
  END;
  RESET ROLE;
  ASSERT v_denied, 'authenticated role could call service_role-only accept_coach_invite';

  RAISE NOTICE 'security_wave2 [4/8]: atomic accept_coach_invite verified';
END;
$$;

-- ── 5. Coach disconnect cascade & tightened direct RLS ─────────────────────
DO $$
DECLARE
  v_coach1      uuid := (SELECT id FROM _w2_ids WHERE label = 'coach1');
  v_client1     uuid := (SELECT id FROM _w2_ids WHERE label = 'client1');
  v_client2     uuid := (SELECT id FROM _w2_ids WHERE label = 'client2');
  v_group_id    uuid;
  v_rem_direct  uuid;
  v_rem_group   uuid;
  v_asgn_direct uuid;
  v_asgn_group  uuid;
  v_count       integer;
  v_res         jsonb;
  v_status      text;
BEGIN
  -- Seed a group with client1 + client2, direct/group reminders, direct/group assignments.
  INSERT INTO public.client_groups (coach_id, name)
  VALUES (v_coach1, 'Morning Crew')
  RETURNING id INTO v_group_id;

  INSERT INTO public.client_group_members (group_id, client_id) VALUES
    (v_group_id, v_client1),
    (v_group_id, v_client2);

  INSERT INTO public.reminders (coach_id, client_id, title, schedule)
  VALUES (v_coach1, v_client1, 'Direct Reminder', '{"time":"08:00"}'::jsonb)
  RETURNING id INTO v_rem_direct;

  INSERT INTO public.reminders (coach_id, group_id, title, schedule)
  VALUES (v_coach1, v_group_id, 'Group Reminder', '{"time":"09:00"}'::jsonb)
  RETURNING id INTO v_rem_group;

  INSERT INTO public.assignments (coach_id, client_id, kind, title)
  VALUES (v_coach1, v_client1, 'note', 'Direct Note')
  RETURNING id INTO v_asgn_direct;

  INSERT INTO public.assignments (coach_id, group_id, kind, title)
  VALUES (v_coach1, v_group_id, 'announcement', 'Group Announcement')
  RETURNING id INTO v_asgn_group;

  -- Active client1 sees both direct and group reminders & assignments.
  PERFORM set_config('request.jwt.claim.sub', v_client1::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_client1::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO v_count FROM public.reminders WHERE coach_id = v_coach1;
  ASSERT v_count = 2, format('active client1 expected 2 reminders, saw %s', v_count);
  SELECT count(*) INTO v_count FROM public.assignments WHERE coach_id = v_coach1;
  ASSERT v_count = 2, format('active client1 expected 2 assignments, saw %s', v_count);

  -- Trainee-initiated disconnect (as ROLE authenticated) must trigger SECURITY DEFINER cascade.
  UPDATE public.coach_clients
  SET status = 'ended'
  WHERE coach_id = v_coach1 AND client_id = v_client1;

  RESET ROLE;

  -- Cascade removed client1 from coach1's group, preserved client2.
  SELECT count(*) INTO v_count FROM public.client_group_members
  WHERE group_id = v_group_id AND client_id = v_client1;
  ASSERT v_count = 0, 'disconnect cascade did not remove client1 from client_group_members';

  SELECT count(*) INTO v_count FROM public.client_group_members
  WHERE group_id = v_group_id AND client_id = v_client2;
  ASSERT v_count = 1, 'disconnect cascade wrongly removed unrelated client2 from group';

  -- Cascade deleted direct reminder for client1, preserved group reminder.
  SELECT count(*) INTO v_count FROM public.reminders WHERE id = v_rem_direct;
  ASSERT v_count = 0, 'disconnect cascade did not delete direct reminder';

  SELECT count(*) INTO v_count FROM public.reminders WHERE id = v_rem_group;
  ASSERT v_count = 1, 'disconnect cascade wrongly deleted group reminder';

  -- Insert a lingering direct reminder (simulating any pre-existing direct row)
  -- to independently prove reminders_select_target RLS blocks ended clients too.
  INSERT INTO public.reminders (coach_id, client_id, title, schedule)
  VALUES (v_coach1, v_client1, 'Lingering Direct Reminder', '{"time":"10:00"}'::jsonb);

  -- Ended client1 must now see 0 reminders and 0 assignments from coach1.
  PERFORM set_config('request.jwt.claim.sub', v_client1::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_client1::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO v_count FROM public.reminders WHERE coach_id = v_coach1;
  ASSERT v_count = 0, format('disconnected client1 still saw %s reminder(s)', v_count);
  SELECT count(*) INTO v_count FROM public.assignments WHERE coach_id = v_coach1;
  ASSERT v_count = 0, format('disconnected client1 still saw %s assignment(s)', v_count);

  -- Still-active client2 continues to see the group reminder and group assignment.
  PERFORM set_config('request.jwt.claim.sub', v_client2::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_client2::text, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO v_count FROM public.reminders WHERE id = v_rem_group;
  ASSERT v_count = 1, 'active client2 lost access to group reminder';
  SELECT count(*) INTO v_count FROM public.assignments WHERE id = v_asgn_group;
  ASSERT v_count = 1, 'active client2 lost access to group assignment';

  RESET ROLE;

  -- Reactivation via accept_coach_invite cleanly flips ended -> active.
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '', true);
  SELECT public.accept_coach_invite('W2REAC01', v_client1) INTO v_res;
  ASSERT (v_res->>'ok')::boolean = true,
    format('reactivation via accept_coach_invite failed: %s', v_res);
  SELECT status INTO v_status FROM public.coach_clients
  WHERE coach_id = v_coach1 AND client_id = v_client1;
  ASSERT v_status = 'active', format('reactivated link status is %L', v_status);

  RAISE NOTICE 'security_wave2 [5/8]: disconnect cascade, direct RLS, and reactivation verified';
END;
$$;

-- ── 6. water_logs & workout_schedule user_id immutability ──────────────────
DO $$
DECLARE
  v_coach1   uuid := (SELECT id FROM _w2_ids WHERE label = 'coach1');
  v_client1  uuid := (SELECT id FROM _w2_ids WHERE label = 'client1');
  v_client2  uuid := (SELECT id FROM _w2_ids WHERE label = 'client2');
  v_water_id text := '22222222-2222-2222-2222-222222222201';
  v_sched_id uuid;
  v_amount   integer;
  v_title    text;
  v_rejected boolean;
  v_err      text;
BEGIN
  INSERT INTO public.water_logs (id, user_id, date, amount_ml)
  VALUES (v_water_id, v_client1, '2026-12-06', 500);

  INSERT INTO public.workout_schedule (coach_id, user_id, scheduled_date, title, status)
  VALUES (v_coach1, v_client1, DATE '2026-12-06', 'Upper A', 'planned')
  RETURNING id INTO v_sched_id;

  -- Coach1 is an active coach of BOTH client1 and client2; normal edits succeed,
  -- but cross-client user_id reassignment must be blocked on both tables.
  PERFORM set_config('request.jwt.claim.sub', v_coach1::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_coach1::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  UPDATE public.water_logs SET amount_ml = 750 WHERE id = v_water_id;
  SELECT amount_ml INTO v_amount FROM public.water_logs WHERE id = v_water_id;
  ASSERT v_amount = 750, format('normal water_logs update failed: amount_ml=%s', v_amount);

  UPDATE public.workout_schedule SET title = 'Upper A (Updated)' WHERE id = v_sched_id;
  SELECT title INTO v_title FROM public.workout_schedule WHERE id = v_sched_id;
  ASSERT v_title = 'Upper A (Updated)', format('normal workout_schedule update failed: title=%L', v_title);

  v_rejected := false;
  v_err := '';
  BEGIN
    UPDATE public.water_logs SET user_id = v_client2 WHERE id = v_water_id;
  EXCEPTION
    WHEN check_violation THEN
      v_rejected := true;
      v_err := SQLERRM;
  END;
  ASSERT v_rejected AND v_err LIKE '%user_id_is_immutable%',
    format('water_logs allowed user_id reassignment (%L)', v_err);

  v_rejected := false;
  v_err := '';
  BEGIN
    UPDATE public.workout_schedule SET user_id = v_client2 WHERE id = v_sched_id;
  EXCEPTION
    WHEN check_violation THEN
      v_rejected := true;
      v_err := SQLERRM;
  END;
  ASSERT v_rejected AND v_err LIKE '%user_id_is_immutable%',
    format('workout_schedule allowed user_id reassignment (%L)', v_err);

  RESET ROLE;
  RAISE NOTICE 'security_wave2 [6/8]: water_logs & workout_schedule user_id immutability verified';
END;
$$;

-- ── 7. Billing scope authority, Paddle normalization & coach seat projection
DO $$
DECLARE
  v_coach1   uuid := (SELECT id FROM _w2_ids WHERE label = 'coach1');
  v_adult1   uuid := (SELECT id FROM _w2_ids WHERE label = 'adult1');
  v_applied  boolean;
  v_scope    text;
  v_qty      integer;
  v_plan     text;
  v_status   text;
  v_source   text;
  v_seats    integer;
BEGIN
  INSERT INTO public.billing_prices (
    price_key, scope, grants_plan, provider, provider_price_id,
    currency, unit_amount, tax_inclusive, billing_interval, seat_limit, is_active
  ) VALUES
    ('w2_pro_monthly',   'consumer', 'pro_monthly', 'paddle', 'pri_w2_cons', 'ILS', 3900,  true, 'month', NULL, true),
    ('w2_coach_starter', 'coach',    'free',        'paddle', 'pri_w2_cstr', 'ILS', 19900, true, 'month', 10,   true);

  -- Consumer price with tampered p_scope='coach' & p_quantity=5 must resolve to consumer/1 + source='web_paddle'.
  SELECT applied INTO v_applied
  FROM public.billing_apply_subscription(
    v_adult1, 'coach', 'paddle', 'sub_w2_cons_1', 'w2_pro_monthly', 'active', 5,
    now(), now() + interval '30 days', false, '2026-12-01 10:00:00+00', '{}'::jsonb
  );
  ASSERT v_applied, 'consumer billing_apply_subscription failed';

  SELECT scope, quantity INTO v_scope, v_qty
  FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_w2_cons_1';
  ASSERT v_scope = 'consumer', format('tampered scope was not overridden: %L', v_scope);
  ASSERT v_qty = 1, format('consumer quantity was not clamped to 1: %s', v_qty);

  SELECT plan, status, source INTO v_plan, v_status, v_source
  FROM public.entitlements WHERE user_id = v_adult1;
  ASSERT v_plan = 'pro_monthly' AND v_status = 'active',
    format('unexpected consumer entitlement: %L / %L', v_plan, v_status);
  ASSERT v_source = 'web_paddle',
    format('paddle provider was not normalized to web_paddle (got %L)', v_source);

  -- Coach price with dropped p_scope='consumer' must resolve to scope='coach'
  -- and project plan='starter', seat_limit=20, status='active' onto coach_subscriptions.
  SELECT applied INTO v_applied
  FROM public.billing_apply_subscription(
    v_coach1, 'consumer', 'paddle', 'sub_w2_coach_1', 'w2_coach_starter', 'active', 2,
    now(), now() + interval '30 days', false, '2026-12-01 10:00:00+00', '{}'::jsonb
  );
  ASSERT v_applied, 'coach billing_apply_subscription failed';

  SELECT scope, seat_limit INTO v_scope, v_seats
  FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_w2_coach_1';
  ASSERT v_scope = 'coach', format('coach price scope was not derived from billing_prices: %L', v_scope);
  ASSERT v_seats = 20, format('expected 20 seats (10 x 2), got %s', v_seats);

  -- Must NOT grant a personal pro entitlement.
  SELECT plan INTO v_plan FROM public.entitlements WHERE user_id = v_coach1;
  ASSERT v_plan IS NULL OR v_plan = 'free',
    format('coach subscription leaked into personal entitlements: %L', v_plan);

  SELECT plan, seat_limit, status INTO v_plan, v_seats, v_status
  FROM public.coach_subscriptions WHERE coach_id = v_coach1;
  ASSERT v_plan = 'starter' AND v_seats = 20 AND v_status = 'active',
    format('coach_subscriptions projection mismatch: plan=%L seats=%s status=%L', v_plan, v_seats, v_status);

  -- Cancellation resets coach_subscriptions to free / 5 / canceled.
  SELECT applied INTO v_applied
  FROM public.billing_apply_subscription(
    v_coach1, 'consumer', 'paddle', 'sub_w2_coach_1', 'w2_coach_starter', 'canceled', 2,
    now(), now(), true, '2026-12-02 10:00:00+00', '{}'::jsonb
  );
  ASSERT v_applied, 'coach cancellation apply failed';

  SELECT plan, seat_limit, status INTO v_plan, v_seats, v_status
  FROM public.coach_subscriptions WHERE coach_id = v_coach1;
  ASSERT v_plan = 'free' AND v_seats = 5 AND v_status = 'canceled',
    format('coach cancel did not reset to free/5/canceled: plan=%L seats=%s status=%L', v_plan, v_seats, v_status);

  -- Trialing activates seats; expired resets back to free / 5 / canceled.
  PERFORM public.billing_apply_subscription(
    v_coach1, 'coach', 'paddle', 'sub_w2_coach_1', 'w2_coach_starter', 'trialing', 3,
    now(), now() + interval '14 days', false, '2026-12-03 10:00:00+00', '{}'::jsonb
  );
  SELECT plan, seat_limit, status INTO v_plan, v_seats, v_status
  FROM public.coach_subscriptions WHERE coach_id = v_coach1;
  ASSERT v_plan = 'starter' AND v_seats = 30 AND v_status = 'active',
    format('coach trialing projection mismatch: plan=%L seats=%s status=%L', v_plan, v_seats, v_status);

  PERFORM public.billing_apply_subscription(
    v_coach1, 'coach', 'paddle', 'sub_w2_coach_1', 'w2_coach_starter', 'expired', 3,
    now() - interval '14 days', now(), true, '2026-12-04 10:00:00+00', '{}'::jsonb
  );
  SELECT plan, seat_limit, status INTO v_plan, v_seats, v_status
  FROM public.coach_subscriptions WHERE coach_id = v_coach1;
  ASSERT v_plan = 'free' AND v_seats = 5 AND v_status = 'canceled',
    format('coach expiry did not reset to free/5/canceled: plan=%L seats=%s status=%L', v_plan, v_seats, v_status);

  RAISE NOTICE 'security_wave2 [7/8]: billing scope authority, paddle source & coach seat projection verified';
END;
$$;

-- ── 8. Tombstone retention pruning (prune_old_tombstones) ──────────────────
DO $$
DECLARE
  v_adult1 uuid := (SELECT id FROM _w2_ids WHERE label = 'adult1');
  v_res    jsonb;
  v_count  integer;
  v_denied boolean;
BEGIN
  -- Seed live, recent tombstone (20d), and old tombstone (120d) rows.
  INSERT INTO public.workout_templates (id, user_id, name, deleted_at) VALUES
    ('33333333-3333-3333-3333-333333333301', v_adult1, 'w2-live',   NULL),
    ('33333333-3333-3333-3333-333333333302', v_adult1, 'w2-recent', now() - interval '20 days'),
    ('33333333-3333-3333-3333-333333333303', v_adult1, 'w2-old',    now() - interval '120 days');

  INSERT INTO public.water_logs (id, user_id, date, amount_ml, deleted_at) VALUES
    ('44444444-4444-4444-4444-444444444401', v_adult1, '2026-12-06', 300, NULL),
    ('44444444-4444-4444-4444-444444444402', v_adult1, '2026-11-15', 300, now() - interval '20 days'),
    ('44444444-4444-4444-4444-444444444403', v_adult1, '2026-07-01', 300, now() - interval '120 days');

  SELECT public.prune_old_tombstones(90) INTO v_res;
  ASSERT (v_res->>'workout_templates')::integer >= 1,
    format('expected >=1 pruned workout_templates, got %s', v_res);
  ASSERT (v_res->>'water_logs')::integer >= 1,
    format('expected >=1 pruned water_logs, got %s', v_res);
  ASSERT (v_res->>'total')::integer >= 2,
    format('expected total >= 2, got %s', v_res);

  -- 120d tombstones must be gone; live + 20d tombstones must survive.
  SELECT count(*) INTO v_count FROM public.workout_templates
  WHERE id = '33333333-3333-3333-3333-333333333303';
  ASSERT v_count = 0, '120d workout_templates tombstone was not pruned';

  SELECT count(*) INTO v_count FROM public.workout_templates
  WHERE id IN ('33333333-3333-3333-3333-333333333301', '33333333-3333-3333-3333-333333333302');
  ASSERT v_count = 2, format('live or 20d workout_templates row was wrongly pruned (%s left)', v_count);

  SELECT count(*) INTO v_count FROM public.water_logs
  WHERE id = '44444444-4444-4444-4444-444444444403';
  ASSERT v_count = 0, '120d water_logs tombstone was not pruned';

  SELECT count(*) INTO v_count FROM public.water_logs
  WHERE id IN ('44444444-4444-4444-4444-444444444401', '44444444-4444-4444-4444-444444444402');
  ASSERT v_count = 2, format('live or 20d water_logs row was wrongly pruned (%s left)', v_count);

  -- 30-day safety floor: passing p_retention_days = 5 must NOT delete 20d tombstones.
  SELECT public.prune_old_tombstones(5) INTO v_res;
  SELECT count(*) INTO v_count FROM public.workout_templates
  WHERE id = '33333333-3333-3333-3333-333333333302';
  ASSERT v_count = 1, '30-day safety floor failed: 20d tombstone was pruned with retention=5';

  -- Authenticated clients must not be able to execute prune_old_tombstones.
  v_denied := false;
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.prune_old_tombstones(90);
  EXCEPTION
    WHEN insufficient_privilege THEN
      v_denied := true;
  END;
  RESET ROLE;
  ASSERT v_denied, 'authenticated role could call service_role-only prune_old_tombstones';

  RAISE NOTICE 'security_wave2 [8/8]: prune_old_tombstones verified';
  RAISE NOTICE 'security_wave2: ALL ASSERTIONS PASSED';
END;
$$;

ROLLBACK;
