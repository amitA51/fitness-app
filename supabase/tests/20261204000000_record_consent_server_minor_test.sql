-- ============================================================
-- RECORD_CONSENT SERVER-DERIVED MINOR & GUARDIAN FLAGS TESTS
-- Verifies that record_consent() ignores client-forged _is_minor /
-- _guardian_ack flags, derives them strictly from user_age_verification,
-- and captures PostgREST's hyphenated 'user-agent' request header.
-- Run with:  supabase test db
-- ============================================================

BEGIN;
SELECT plan(9);

-- ---- seed test users & published legal document ----------------------------
INSERT INTO auth.users (id, instance_id, aud, role, email)
VALUES
  ('00000000-0000-0000-0000-00000000c101', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'adult@test.dev'),
  ('00000000-0000-0000-0000-00000000c102', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'minor_pending@test.dev'),
  ('00000000-0000-0000-0000-00000000c103', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'minor_granted@test.dev'),
  ('00000000-0000-0000-0000-00000000c104', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'no_age_row@test.dev');

INSERT INTO public.legal_documents (doc_type, version, locale, effective_date, content_hash, is_published)
VALUES ('terms', '2026-12-04-test', 'he', now() - interval '1 day', 'sha256-test-consent-server-minor', true)
ON CONFLICT (doc_type, version, locale) DO NOTHING;

INSERT INTO public.user_age_verification (user_id, birth_date, age_verified, min_age_at_verification, age_verified_at, parental_consent_status)
VALUES
  ('00000000-0000-0000-0000-00000000c101', '1995-01-01', true, 16, now(), 'not_required'),
  ('00000000-0000-0000-0000-00000000c102', '2014-01-01', false, 16, now(), 'pending'),
  ('00000000-0000-0000-0000-00000000c103', '2014-01-01', false, 16, now(), 'granted');

-- ---- 1. anon cannot execute record_consent ---------------------------------
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT throws_ok($$
  SELECT public.record_consent('terms', '2026-12-04-test', 'he', false, false)
$$, '42501', NULL, 'anon cannot call record_consent');

RESET ROLE;

-- ---- 2-4. adult forging _is_minor=true, _guardian_ack=true is ignored ------
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000c101","role":"authenticated"}', true);
SELECT set_config('request.headers', '{"user-agent":"SparkOS-Test/1.0"}', true);

SELECT lives_ok($$
  SELECT public.record_consent('terms', '2026-12-04-test', 'he', true, true)
$$, 'adult can record consent');

SELECT is(
  (SELECT is_minor::text || '/' || guardian_acknowledged::text
   FROM public.user_consents
   WHERE user_id = '00000000-0000-0000-0000-00000000c101' AND version = '2026-12-04-test'),
  'false/false',
  'adult cannot forge is_minor or guardian_acknowledged'
);

SELECT is(
  (SELECT user_agent
   FROM public.user_consents
   WHERE user_id = '00000000-0000-0000-0000-00000000c101' AND version = '2026-12-04-test'),
  'SparkOS-Test/1.0',
  'captures hyphenated user-agent header from request.headers'
);

-- ---- 5-6. minor (pending) forging _is_minor=false, _guardian_ack=true ------
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000c102","role":"authenticated"}', true);
SELECT lives_ok($$
  SELECT public.record_consent('terms', '2026-12-04-test', 'he', false, true)
$$, 'minor with pending parental consent can record consent');

SELECT is(
  (SELECT is_minor::text || '/' || guardian_acknowledged::text
   FROM public.user_consents
   WHERE user_id = '00000000-0000-0000-0000-00000000c102' AND version = '2026-12-04-test'),
  'true/false',
  'minor with pending status gets is_minor=true and guardian_acknowledged=false regardless of client args'
);

-- ---- 7-8. minor (granted) forging _is_minor=false, _guardian_ack=false -----
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000c103","role":"authenticated"}', true);
SELECT lives_ok($$
  SELECT public.record_consent('terms', '2026-12-04-test', 'he', false, false)
$$, 'minor with granted parental consent can record consent');

SELECT is(
  (SELECT is_minor::text || '/' || guardian_acknowledged::text
   FROM public.user_consents
   WHERE user_id = '00000000-0000-0000-0000-00000000c103' AND version = '2026-12-04-test'),
  'true/true',
  'minor with granted status gets is_minor=true and guardian_acknowledged=true from server state'
);

-- ---- 9. user without user_age_verification row defaults safely -------------
SELECT set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000c104","role":"authenticated"}', true);
SELECT public.record_consent('terms', '2026-12-04-test', 'he', true, true);
SELECT is(
  (SELECT is_minor::text || '/' || guardian_acknowledged::text
   FROM public.user_consents
   WHERE user_id = '00000000-0000-0000-0000-00000000c104' AND version = '2026-12-04-test'),
  'false/false',
  'user with no age verification row defaults to false/false and ignores client args'
);

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
