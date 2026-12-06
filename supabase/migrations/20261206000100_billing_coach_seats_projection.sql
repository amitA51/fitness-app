-- ============================================================================
-- BILLING WAVE 2 — Authoritative price scope, Paddle source normalization,
-- and coach_subscriptions seat projection
-- ============================================================================
-- Closes audit finding SEC-06 (and UPG-04):
--   1. billing_apply_subscription() now derives `scope` authoritatively from
--      public.billing_prices.scope whenever a matching price row exists (never
--      trusting custom_data/p_scope alone), and pins consumer quantity to 1.
--   2. billing_sync_entitlement() normalizes provider 'paddle' -> 'web_paddle'
--      (and 'stripe' -> 'web_stripe') so public.entitlements.source is never
--      silently stored as NULL on Paddle purchases.
--   3. Adds billing_sync_coach_subscription() trigger on billing_subscriptions
--      so scope = 'coach' lifecycle events project plan, seat_limit, and status
--      onto public.coach_subscriptions (resetting to plan='free', seat_limit=5,
--      status='canceled' on cancellation/expiry when no other active coach
--      subscription remains).
--
-- Idempotent: safe to apply multiple times.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Authoritative consumer entitlement projection (normalizes provider source)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.billing_sync_entitlement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_plan   text := 'free';
  v_status text := NEW.status;
  v_end    timestamptz := NEW.current_period_end;
  v_source text;
BEGIN
  -- Consumer subscriptions drive personal entitlements; coach seat
  -- subscriptions are projected by billing_sync_coach_subscription().
  IF NEW.scope <> 'consumer' THEN
    RETURN NEW;
  END IF;

  IF NEW.price_key IS NOT NULL THEN
    SELECT p.grants_plan INTO v_plan
    FROM public.billing_prices p
    WHERE p.price_key = NEW.price_key;
  END IF;

  -- Unknown price or terminal/incomplete status -> free.
  IF v_plan IS NULL OR NEW.status IN ('canceled', 'expired', 'incomplete') THEN
    v_plan := 'free';
  END IF;

  -- entitlements.status CHECK accepts ('active','trialing','past_due','canceled','expired').
  IF v_status NOT IN ('active', 'trialing', 'past_due', 'canceled', 'expired') THEN
    v_status := 'expired';
  END IF;

  -- Normalize adapter keys ('paddle' -> 'web_paddle', 'stripe' -> 'web_stripe')
  -- to match entitlements.source CHECK ('web_stripe','web_paddle','apple','google').
  v_source := CASE lower(COALESCE(NEW.provider, ''))
    WHEN 'paddle'     THEN 'web_paddle'
    WHEN 'web_paddle' THEN 'web_paddle'
    WHEN 'stripe'     THEN 'web_stripe'
    WHEN 'web_stripe' THEN 'web_stripe'
    WHEN 'apple'      THEN 'apple'
    WHEN 'google'     THEN 'google'
    ELSE NULL
  END;

  INSERT INTO public.entitlements (
    user_id, plan, status, source, current_period_end, updated_at
  ) VALUES (
    NEW.subject_user_id, v_plan, v_status, v_source, v_end, now()
  )
  ON CONFLICT (user_id) DO UPDATE
    SET plan               = EXCLUDED.plan,
        status             = EXCLUDED.status,
        source             = EXCLUDED.source,
        current_period_end = EXCLUDED.current_period_end,
        updated_at         = now();

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.billing_sync_entitlement() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_billing_sync_entitlement ON public.billing_subscriptions;
CREATE TRIGGER trg_billing_sync_entitlement
  AFTER INSERT OR UPDATE ON public.billing_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.billing_sync_entitlement();

-- Backfill any existing consumer Paddle entitlements whose source was stored
-- as NULL before provider normalization existed.
UPDATE public.entitlements e
SET source     = 'web_paddle',
    updated_at = now()
FROM public.billing_subscriptions s
WHERE s.subject_user_id = e.user_id
  AND s.scope = 'consumer'
  AND lower(s.provider) = 'paddle'
  AND e.source IS NULL;

-- ----------------------------------------------------------------------------
-- 2. Coach seat projection: billing_subscriptions (scope='coach') ->
--    public.coach_subscriptions (plan, seat_limit, status)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.billing_sync_coach_subscription()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_live_price_key  text;
  v_live_status     text;
  v_live_seat_limit integer;
  v_live_quantity   integer;
  v_price_seats     integer;
  v_plan            text;
  v_seat_limit      integer;
  v_coach_status    text;
  v_prev_sub        text;
  v_prev_claims     text;
BEGIN
  IF NEW.scope <> 'coach' THEN
    RETURN NEW;
  END IF;

  -- Minimal billing-only test fixtures may omit coach_subscriptions.
  IF to_regclass('public.coach_subscriptions') IS NULL THEN
    RETURN NEW;
  END IF;

  -- Pick the authoritative coach subscription for this user:
  --   * If the incoming row is live (active/trialing/past_due), project it.
  --   * If the incoming row became canceled/expired/incomplete, check whether
  --     another live coach subscription still exists for this coach before
  --     resetting back to the free tier (guards against late cancel webhooks
  --     from a superseded subscription).
  IF NEW.status IN ('active', 'trialing', 'past_due') THEN
    v_live_price_key  := NEW.price_key;
    v_live_status     := NEW.status;
    v_live_seat_limit := NEW.seat_limit;
    v_live_quantity   := NEW.quantity;
  ELSE
    SELECT s.price_key, s.status, s.seat_limit, s.quantity
      INTO v_live_price_key, v_live_status, v_live_seat_limit, v_live_quantity
    FROM public.billing_subscriptions s
    WHERE s.subject_user_id = NEW.subject_user_id
      AND s.scope = 'coach'
      AND s.status IN ('active', 'trialing', 'past_due')
    ORDER BY
      CASE WHEN s.status IN ('active', 'trialing') THEN 0 ELSE 1 END ASC,
      COALESCE(s.seat_limit, 0) DESC,
      s.updated_at DESC
    LIMIT 1;
  END IF;

  IF v_live_status IS NOT NULL THEN
    -- Resolve seat_limit from the subscription row or fallback to billing_prices.
    IF v_live_seat_limit IS NULL AND v_live_price_key IS NOT NULL THEN
      SELECT p.seat_limit INTO v_price_seats
      FROM public.billing_prices p
      WHERE p.price_key = v_live_price_key;

      IF v_price_seats IS NOT NULL THEN
        v_live_seat_limit := v_price_seats * GREATEST(COALESCE(v_live_quantity, 1), 1);
      END IF;
    END IF;

    -- Clamp to coach_subscriptions_seat_limit_check (0..500), minimum 1 seat.
    v_seat_limit := LEAST(GREATEST(COALESCE(v_live_seat_limit, 5), 1), 500);

    -- Derive coach_subscriptions.plan ('free'|'solo'|'starter'|'pro'|'elite').
    v_plan := CASE
      WHEN lower(COALESCE(v_live_price_key, '')) ~ '(^|_)elite($|_)'   THEN 'elite'
      WHEN lower(COALESCE(v_live_price_key, '')) ~ '(^|_)pro($|_)'     THEN 'pro'
      WHEN lower(COALESCE(v_live_price_key, '')) ~ '(^|_)starter($|_)' THEN 'starter'
      WHEN lower(COALESCE(v_live_price_key, '')) ~ '(^|_)solo($|_)'    THEN 'solo'
      WHEN v_seat_limit >= 50 THEN 'elite'
      WHEN v_seat_limit >= 25 THEN 'pro'
      WHEN v_seat_limit >= 10 THEN 'starter'
      ELSE 'solo'
    END;

    -- coach_subscriptions.status CHECK accepts ('active','past_due','canceled').
    v_coach_status := CASE
      WHEN v_live_status = 'past_due' THEN 'past_due'
      ELSE 'active'
    END;
  ELSE
    -- No active/trialing/past_due coach subscription remains -> reset to free/5.
    v_plan         := 'free';
    v_seat_limit   := 5;
    v_coach_status := CASE
      WHEN NEW.status IN ('canceled', 'expired') THEN 'canceled'
      ELSE 'active'
    END;
  END IF;

  -- Temporarily clear JWT claim GUCs around the server-owned upsert so
  -- trg_guard_coach_subscription_fields allows this billing trigger write even
  -- if a session GUC was left populated in a test/admin transaction.
  v_prev_sub    := current_setting('request.jwt.claim.sub', true);
  v_prev_claims := current_setting('request.jwt.claims', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '', true);

  BEGIN
    INSERT INTO public.coach_subscriptions (
      coach_id, plan, seat_limit, status, updated_at
    ) VALUES (
      NEW.subject_user_id, v_plan, v_seat_limit, v_coach_status, now()
    )
    ON CONFLICT (coach_id) DO UPDATE
      SET plan       = EXCLUDED.plan,
          seat_limit = EXCLUDED.seat_limit,
          status     = EXCLUDED.status,
          updated_at = now();
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('request.jwt.claim.sub', COALESCE(v_prev_sub, ''), true);
    PERFORM set_config('request.jwt.claims', COALESCE(v_prev_claims, ''), true);
    RAISE;
  END;

  PERFORM set_config('request.jwt.claim.sub', COALESCE(v_prev_sub, ''), true);
  PERFORM set_config('request.jwt.claims', COALESCE(v_prev_claims, ''), true);

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.billing_sync_coach_subscription() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_billing_sync_coach_subscription ON public.billing_subscriptions;
CREATE TRIGGER trg_billing_sync_coach_subscription
  AFTER INSERT OR UPDATE ON public.billing_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.billing_sync_coach_subscription();

COMMENT ON FUNCTION public.billing_sync_coach_subscription() IS
  'Projects scope=coach rows in billing_subscriptions onto public.coach_subscriptions (plan, seat_limit, status), resetting to free/5 on cancellation/expiry.';

-- ----------------------------------------------------------------------------
-- 3. Update billing_apply_subscription() to derive scope from billing_prices
-- ----------------------------------------------------------------------------
-- Exact 12-argument signature preserved from 20260726100000_billing_core.sql.
CREATE OR REPLACE FUNCTION public.billing_apply_subscription(
  p_user_id                  uuid,
  p_scope                    text,
  p_provider                 text,
  p_provider_subscription_id text,
  p_price_key                text,
  p_status                   text,
  p_quantity                 integer,
  p_current_period_start     timestamptz,
  p_current_period_end       timestamptz,
  p_cancel_at_period_end     boolean,
  p_event_at                 timestamptz,
  p_snapshot                 jsonb
)
RETURNS TABLE (applied boolean, reason text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_existing_event_at timestamptz;
  v_price_scope       text;
  v_price_seat_limit  integer;
  v_effective_scope   text;
  v_quantity          integer;
  v_computed_seats    integer;
BEGIN
  SELECT latest_event_at INTO v_existing_event_at
  FROM public.billing_subscriptions
  WHERE provider = p_provider
    AND provider_subscription_id = p_provider_subscription_id
  FOR UPDATE;

  IF v_existing_event_at IS NOT NULL AND p_event_at < v_existing_event_at THEN
    RETURN QUERY SELECT false, 'stale_event';
    RETURN;
  END IF;

  -- Authoritative lookup from the server-owned price catalogue. Whenever a
  -- matching billing_prices row exists, its scope overrides caller/custom_data.
  IF p_price_key IS NOT NULL THEN
    SELECT p.scope, p.seat_limit
      INTO v_price_scope, v_price_seat_limit
    FROM public.billing_prices p
    WHERE p.price_key = p_price_key;
  END IF;

  v_effective_scope := COALESCE(v_price_scope, p_scope);

  -- Consumer plans always have quantity = 1; coach seat plans scale by quantity.
  v_quantity := CASE
    WHEN v_effective_scope = 'consumer' THEN 1
    ELSE GREATEST(COALESCE(p_quantity, 1), 1)
  END;

  v_computed_seats := CASE
    WHEN v_price_seat_limit IS NULL THEN NULL
    ELSE v_price_seat_limit * v_quantity
  END;

  INSERT INTO public.billing_subscriptions AS s (
    subject_user_id,
    scope,
    provider,
    provider_subscription_id,
    price_key,
    status,
    quantity,
    seat_limit,
    current_period_start,
    current_period_end,
    cancel_at_period_end,
    latest_event_at,
    provider_snapshot,
    updated_at
  ) VALUES (
    p_user_id,
    v_effective_scope,
    p_provider,
    p_provider_subscription_id,
    p_price_key,
    p_status,
    v_quantity,
    v_computed_seats,
    p_current_period_start,
    p_current_period_end,
    COALESCE(p_cancel_at_period_end, false),
    p_event_at,
    COALESCE(p_snapshot, '{}'::jsonb),
    now()
  )
  ON CONFLICT (provider, provider_subscription_id) DO UPDATE
    SET subject_user_id      = EXCLUDED.subject_user_id,
        scope                = EXCLUDED.scope,
        price_key            = EXCLUDED.price_key,
        status               = EXCLUDED.status,
        quantity             = EXCLUDED.quantity,
        seat_limit           = EXCLUDED.seat_limit,
        current_period_start = EXCLUDED.current_period_start,
        current_period_end   = EXCLUDED.current_period_end,
        cancel_at_period_end = EXCLUDED.cancel_at_period_end,
        latest_event_at      = EXCLUDED.latest_event_at,
        provider_snapshot    = EXCLUDED.provider_snapshot,
        updated_at           = now();

  RETURN QUERY SELECT true, 'applied';
END;
$$;

REVOKE ALL ON FUNCTION public.billing_apply_subscription(
  uuid, text, text, text, text, text, integer, timestamptz, timestamptz, boolean,
  timestamptz, jsonb
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.billing_apply_subscription(
  uuid, text, text, text, text, text, integer, timestamptz, timestamptz, boolean,
  timestamptz, jsonb
) TO service_role;

COMMENT ON FUNCTION public.billing_apply_subscription(
  uuid, text, text, text, text, text, integer, timestamptz, timestamptz, boolean,
  timestamptz, jsonb
) IS
  'Idempotent, out-of-order-safe webhook subscription writer. Derives scope authoritatively from billing_prices.scope when present.';
