-- ============================================================
-- COACH LINK RE-ACTIVATION GUARD TESTS — an ended link cannot be re-opened
-- by the coach (or the trainee) from a client session; pause/resume still
-- works; the service role (invite-accept edge function) still can.
-- Run with:  supabase test db
-- ============================================================

BEGIN;
SELECT plan(6);

INSERT INTO auth.users (id, instance_id, aud, role, email)
VALUES
  ('00000000-0000-0000-0000-0000000000c5', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'coach5@test.dev'),
  ('00000000-0000-0000-0000-0000000000a5', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a5@test.dev'),
  ('00000000-0000-0000-0000-0000000000b5', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b5@test.dev');

INSERT INTO public.coach_subscriptions (coach_id, plan, seat_limit, status)
VALUES ('00000000-0000-0000-0000-0000000000c5', 'pro', 10, 'active');

-- C5 coaches A5 (ended by the trainee) and B5 (active).
INSERT INTO public.coach_clients (coach_id, client_id, status, consent_at)
VALUES
  ('00000000-0000-0000-0000-0000000000c5', '00000000-0000-0000-0000-0000000000a5', 'ended', NOW()),
  ('00000000-0000-0000-0000-0000000000c5', '00000000-0000-0000-0000-0000000000b5', 'active', NOW());

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c5","role":"authenticated"}', true);

-- ---- 1-2. the coach cannot re-open an ended link ---------------------------
SELECT throws_ok($$
  UPDATE public.coach_clients SET status = 'active'
  WHERE coach_id = '00000000-0000-0000-0000-0000000000c5' AND client_id = '00000000-0000-0000-0000-0000000000a5'
$$, '23514', 'coach_link_ended', 'a coach cannot set an ended link back to active');

SELECT throws_ok($$
  UPDATE public.coach_clients SET status = 'paused'
  WHERE coach_id = '00000000-0000-0000-0000-0000000000c5' AND client_id = '00000000-0000-0000-0000-0000000000a5'
$$, '23514', 'coach_link_ended', 'a coach cannot move an ended link to paused (a step towards active)');

-- ---- 3-4. pause and resume an active link still work -----------------------
SELECT lives_ok($$
  UPDATE public.coach_clients SET status = 'paused'
  WHERE coach_id = '00000000-0000-0000-0000-0000000000c5' AND client_id = '00000000-0000-0000-0000-0000000000b5'
$$, 'a coach can pause an active link');

SELECT lives_ok($$
  UPDATE public.coach_clients SET status = 'active'
  WHERE coach_id = '00000000-0000-0000-0000-0000000000c5' AND client_id = '00000000-0000-0000-0000-0000000000b5'
$$, 'a coach can resume a paused link');

-- ---- 5. the trainee can still end it ---------------------------------------
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b5","role":"authenticated"}', true);
SELECT lives_ok($$
  UPDATE public.coach_clients SET status = 'ended'
  WHERE coach_id = '00000000-0000-0000-0000-0000000000c5' AND client_id = '00000000-0000-0000-0000-0000000000b5'
$$, 'a trainee can end a link');

-- ---- 6. the service role (invite-accept edge function) can re-open ---------
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
SELECT lives_ok($$
  UPDATE public.coach_clients SET status = 'active'
  WHERE coach_id = '00000000-0000-0000-0000-0000000000c5' AND client_id = '00000000-0000-0000-0000-0000000000a5'
$$, 'a server-side call with no end-user JWT (fresh invite accepted) re-opens an ended link');

SELECT * FROM finish();
ROLLBACK;
