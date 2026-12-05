-- ============================================================================
-- record_consent: derive is_minor & guardian_acknowledged server-side (2026-12-04)
--
-- Why: 20260824030000 noted that client-supplied minor flags are worthless as
-- evidence, yet the function body still inserted COALESCE(_is_minor, false) and
-- COALESCE(_guardian_ack, false). Also fixes the PostgREST header lookup: HTTP
-- headers in `request.headers` use hyphenated lowercase keys ('user-agent'),
-- not 'user_agent'.
--
-- Server-authoritative derivation from public.user_age_verification:
--   * is_minor              = (age row exists AND age_verified = false)
--   * guardian_acknowledged = (parental_consent_status = 'granted')
--
-- Keeps the exact 5-parameter signature so existing clients stay compatible;
-- _is_minor and _guardian_ack are intentionally ignored.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.record_consent(
  _doc_type text,
  _version text,
  _locale text DEFAULT 'he',
  _is_minor boolean DEFAULT false,
  _guardian_ack boolean DEFAULT false
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  h text;
  headers_raw text;
  headers_json jsonb;
  ua text;
  v_age_verified boolean;
  v_parental_status text;
  v_is_minor boolean := false;
  v_guardian_ack boolean := false;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'unauthenticated' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT content_hash INTO h
  FROM public.legal_documents
  WHERE doc_type = _doc_type
    AND version = _version
    AND locale = _locale
    AND is_published;

  IF h IS NULL THEN
    RAISE EXCEPTION 'unknown_legal_version' USING ERRCODE = 'check_violation';
  END IF;

  -- Server-side evidence: the caller's real User-Agent from PostgREST request headers.
  headers_raw := current_setting('request.headers', true);
  IF headers_raw IS NOT NULL AND length(trim(headers_raw)) > 0 THEN
    BEGIN
      headers_json := headers_raw::jsonb;
      ua := COALESCE(headers_json->>'user-agent', headers_json->>'user_agent');
    EXCEPTION WHEN others THEN
      ua := NULL;
    END;
  END IF;

  -- Server-side derivation of minor / guardian status from user_age_verification.
  -- Client-supplied _is_minor / _guardian_ack are ignored to prevent forgery.
  SELECT age_verified, parental_consent_status
    INTO v_age_verified, v_parental_status
  FROM public.user_age_verification
  WHERE user_id = uid;

  IF FOUND THEN
    v_is_minor := NOT COALESCE(v_age_verified, false);
    v_guardian_ack := (v_parental_status = 'granted');
  END IF;

  INSERT INTO public.user_consents (
    user_id,
    doc_type,
    version,
    locale,
    content_hash,
    user_agent,
    is_minor,
    guardian_acknowledged
  )
  VALUES (
    uid,
    _doc_type,
    _version,
    _locale,
    h,
    ua,
    v_is_minor,
    v_guardian_ack
  )
  ON CONFLICT (user_id, doc_type, version) DO NOTHING;  -- audit immutable
END;
$$;

REVOKE ALL ON FUNCTION public.record_consent(text, text, text, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_consent(text, text, text, boolean, boolean) TO authenticated;
