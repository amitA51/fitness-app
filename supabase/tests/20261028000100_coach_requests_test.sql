-- ============================================================
-- COACH REQUEST TESTS — coach_requests RLS, the server-owned fields,
-- admin_list_coach_requests() and admin_decide_coach_request().
-- Mirrors admin_coach_assignment_test.sql.
-- Run with:  supabase test db
-- ============================================================

BEGIN;
SELECT plan(22);

-- ---- seed users (admin D4, requesters A4/B4, future coach C4) --------------
INSERT INTO auth.users (id, instance_id, aud, role, email)
VALUES
  ('00000000-0000-0000-0000-0000000000d4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin4@test.dev'),
  ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a4@test.dev'),
  ('00000000-0000-0000-0000-0000000000b4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b4@test.dev'),
  ('00000000-0000-0000-0000-0000000000c4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'c4@test.dev');

INSERT INTO public.app_admins (user_id)
VALUES ('00000000-0000-0000-0000-0000000000d4');

-- ---- 1. anon has no access at all ------------------------------------------
SET LOCAL ROLE anon;
SELECT throws_ok($$
  SELECT count(*) FROM public.coach_requests
$$, '42501', NULL, 'anon cannot read coach_requests');

-- ---- 2-4. a user files their own request; server pins the status -----------
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a4","role":"authenticated"}', true);
SELECT lives_ok($$
  INSERT INTO public.coach_requests (user_id, business_name, phone, message, status, decided_at)
  VALUES ('00000000-0000-0000-0000-0000000000a4', '  סטודיו א  ', '050-1234567', 'מאמנת כושר', 'approved', now())
$$, 'a user can file their own coach request');

SELECT is(
  (SELECT status FROM public.coach_requests WHERE user_id = '00000000-0000-0000-0000-0000000000a4'),
  'pending', 'a client-sent status is overwritten: a new request is always pending');

SELECT is(
  (SELECT business_name FROM public.coach_requests WHERE user_id = '00000000-0000-0000-0000-0000000000a4'),
  'סטודיו א', 'the business name is trimmed server-side');

-- ---- 5-7. own-row only, one row per user, bounded text ---------------------
SELECT throws_ok($$
  INSERT INTO public.coach_requests (user_id, business_name)
  VALUES ('00000000-0000-0000-0000-0000000000b4', 'בשם מישהו אחר')
$$, '42501', NULL, 'a user cannot file a request for someone else');

SELECT throws_ok($$
  INSERT INTO public.coach_requests (user_id, business_name)
  VALUES ('00000000-0000-0000-0000-0000000000a4', 'בקשה שנייה')
$$, '23505', NULL, 'a second request from the same user is refused (one row per user)');

SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b4","role":"authenticated"}', true);
SELECT throws_ok($$
  INSERT INTO public.coach_requests (user_id, business_name)
  VALUES ('00000000-0000-0000-0000-0000000000b4', 'x')
$$, '23514', NULL, 'a one-letter business name is refused by the length check');

-- ---- 8. B files a valid request, then sees only their own row --------------
INSERT INTO public.coach_requests (user_id, business_name)
VALUES ('00000000-0000-0000-0000-0000000000b4', 'סטודיו ב');
SELECT is(
  (SELECT count(*)::int FROM public.coach_requests),
  1, 'a user sees only their own request');

-- ---- 9-10. no client UPDATE / DELETE path (no grant, no policy) ------------
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a4","role":"authenticated"}', true);
SELECT throws_ok($$
  UPDATE public.coach_requests SET status = 'approved'
  WHERE user_id = '00000000-0000-0000-0000-0000000000a4'
$$, '42501', NULL, 'a user cannot approve their own request with a direct UPDATE');
SELECT throws_ok($$
  DELETE FROM public.coach_requests WHERE user_id = '00000000-0000-0000-0000-0000000000a4'
$$, '42501', NULL, 'a user cannot delete their request row');

-- ---- 11-12. the admin RPCs refuse a non-admin ------------------------------
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a4","role":"authenticated"}', true);
SELECT throws_ok($$
  SELECT * FROM public.admin_list_coach_requests('pending')
$$, '42501', 'not_app_admin', 'a non-admin cannot list coach requests');
SELECT throws_ok($$
  SELECT public.admin_decide_coach_request('00000000-0000-0000-0000-0000000000a4', true)
$$, '42501', 'not_app_admin', 'a non-admin cannot approve a request (not even their own)');

-- ---- 13-14. the admin sees the whole queue --------------------------------
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d4","role":"authenticated"}', true);
SELECT is(
  (SELECT count(*)::int FROM public.coach_requests),
  2, 'an admin reads every request row');
SELECT is(
  (SELECT count(*)::int FROM public.admin_list_coach_requests('pending') WHERE email = 'a4@test.dev'),
  1, 'admin_list_coach_requests() returns the requester''s email');

-- ---- 15-17. approve promotes through admin_set_coach() ---------------------
SELECT lives_ok($$
  SELECT public.admin_decide_coach_request('00000000-0000-0000-0000-0000000000a4', true)
$$, 'an admin can approve a pending request');

RESET ROLE;
SELECT is(
  (SELECT role FROM public.profiles WHERE id = '00000000-0000-0000-0000-0000000000a4'),
  'coach', 'approval leaves the requester with profiles.role = coach');
SELECT is(
  (SELECT business_name FROM public.coach_profiles WHERE id = '00000000-0000-0000-0000-0000000000a4'),
  'סטודיו א', 'approval seeds coach_profiles with the requested business name');

-- ---- 18-20. reject leaves a trainee; a decided request cannot be re-decided
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d4","role":"authenticated"}', true);
SELECT lives_ok($$
  SELECT public.admin_decide_coach_request('00000000-0000-0000-0000-0000000000b4', false)
$$, 'an admin can reject a pending request');
SELECT throws_ok($$
  SELECT public.admin_decide_coach_request('00000000-0000-0000-0000-0000000000a4', false)
$$, 'P0002', 'coach_request_not_pending', 'an already-decided request cannot be decided again');

RESET ROLE;
SELECT is(
  (SELECT p.role || '/' || r.status FROM public.profiles p
     JOIN public.coach_requests r ON r.user_id = p.id
    WHERE p.id = '00000000-0000-0000-0000-0000000000b4'),
  'trainee/rejected', 'a rejected requester stays a trainee and the row reads rejected');

-- ---- 21-22. an existing coach cannot file a request ------------------------
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d4","role":"authenticated"}', true);
SELECT lives_ok($$
  SELECT public.admin_set_coach('00000000-0000-0000-0000-0000000000c4', 'סטודיו ג')
$$, 'setup: the admin promotes C4 directly');
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c4","role":"authenticated"}', true);
SELECT throws_ok($$
  INSERT INTO public.coach_requests (user_id, business_name)
  VALUES ('00000000-0000-0000-0000-0000000000c4', 'כבר מאמן')
$$, '42501', NULL, 'a coach account cannot file a coach request');

SELECT * FROM finish();
ROLLBACK;
