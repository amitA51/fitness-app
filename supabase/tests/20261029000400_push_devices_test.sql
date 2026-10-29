-- ============================================================
-- PUSH DEVICES TESTS (20261029000400_push_devices.sql)
-- A user sees and deletes only their own device tokens; registration goes
-- through register_push_device(), which also hands a token over to the account
-- now signed in on that device. Anonymous callers cannot register.
-- Run with:  supabase test db
-- ============================================================

BEGIN;
SELECT plan(10);

INSERT INTO auth.users (id, instance_id, aud, role, email)
VALUES
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pushA@test.dev'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'pushB@test.dev');

-- ---- as user A ------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);

SELECT lives_ok(
  $$ SELECT public.register_push_device(repeat('A', 64)) $$,
  'a signed-in user registers a device token (upper-case hex is normalised)'
);

SELECT is(
  (SELECT count(*)::int FROM public.push_devices WHERE token = repeat('a', 64)),
  1,
  'the owner sees their own token row'
);

SELECT throws_ok(
  $$ INSERT INTO public.push_devices (user_id, token)
     VALUES ('00000000-0000-0000-0000-0000000000d1', repeat('c', 64)) $$,
  '42501', NULL,
  'a direct INSERT is refused: register_push_device() is the only write path'
);

SELECT throws_ok(
  $$ SELECT public.register_push_device('not-a-token') $$,
  '22023', 'invalid_push_token',
  'a malformed token is rejected'
);

-- ---- as user B ------------------------------------------------------------
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d2","role":"authenticated"}', true);

SELECT is(
  (SELECT count(*)::int FROM public.push_devices WHERE token = repeat('a', 64)),
  0,
  'another user cannot see that row'
);

DELETE FROM public.push_devices WHERE token = repeat('a', 64);
RESET ROLE;
SELECT is(
  (SELECT user_id FROM public.push_devices WHERE token = repeat('a', 64)),
  '00000000-0000-0000-0000-0000000000d1'::uuid,
  'another user cannot delete it either'
);

-- Same iPhone, B signs in after A (A's sign-out cleanup never reached us).
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d2","role":"authenticated"}', true);
SELECT public.register_push_device(repeat('a', 64));
RESET ROLE;
SELECT is(
  (SELECT user_id FROM public.push_devices WHERE token = repeat('a', 64)),
  '00000000-0000-0000-0000-0000000000d2'::uuid,
  'registering a token already on file moves it to the account signed in now'
);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d2","role":"authenticated"}', true);
DELETE FROM public.push_devices WHERE token = repeat('a', 64);
RESET ROLE;
SELECT is(
  (SELECT count(*)::int FROM public.push_devices WHERE token = repeat('a', 64)),
  0,
  'the owner deletes their own token (sign-out cleanup)'
);

-- ---- anonymous ------------------------------------------------------------
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT throws_ok(
  $$ SELECT public.register_push_device(repeat('e', 64)) $$,
  '42501', NULL,
  'an anonymous caller cannot register a device'
);
SELECT throws_ok(
  $$ SELECT count(*) FROM public.push_devices $$,
  '42501', NULL,
  'an anonymous caller cannot read the table'
);

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
