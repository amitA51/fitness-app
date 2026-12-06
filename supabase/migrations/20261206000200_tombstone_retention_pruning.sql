-- ============================================================================
-- TOMBSTONE RETENTION PRUNING — 90-day garbage collection across synced tables
-- ============================================================================
-- Closes audit finding PSQ-05 (and UPG-03 in 08_perf_sync_tests.json):
--   All 11 multi-device synced tables stamp `deleted_at` tombstones
--   (20260726120000_sync_integrity.sql), and every 24h full pull / new-device
--   sign-in downloads all tombstones. Without retention pruning, soft-deleted
--   rows accumulate forever in Postgres and slow down full pulls indefinitely.
--
--   1. public.prune_old_tombstones(p_retention_days integer DEFAULT 90)
--      hard-deletes rows where deleted_at IS NOT NULL and older than
--      GREATEST(COALESCE(p_retention_days, 90), 30) days (30-day safety floor
--      so offline devices retain an adequate deletion propagation window).
--   2. Schedules a weekly pg_cron maintenance job (Sundays 03:00 UTC) when
--      pg_cron is installed.
--
-- Idempotent: safe to apply multiple times, and safe on Postgres instances
-- without pg_cron or without optional synced tables.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.prune_old_tombstones(
  p_retention_days integer DEFAULT 90
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_retention_days integer := GREATEST(COALESCE(p_retention_days, 90), 30);
  v_cutoff         timestamptz := now() - make_interval(days => v_retention_days);
  v_table          text;
  v_deleted        integer;
  v_total          integer := 0;
  v_counts         jsonb := '{}'::jsonb;
  -- All 11 multi-device synced tables from 20260726120000_sync_integrity.sql,
  -- ordered child-first so FK constraints between tombstoned rows never block.
  v_synced_tables  text[] := ARRAY[
    'personal_records',
    'recovery_logs',
    'workout_sessions',
    'workout_templates',
    'personal_exercises',
    'body_weight',
    'body_measurements',
    'nutrition_logs',
    'ai_conversations',
    'user_settings',
    'water_logs'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_synced_tables LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = v_table
        AND column_name = 'deleted_at'
    ) THEN
      v_counts := v_counts || jsonb_build_object(v_table, 0);
      CONTINUE;
    END IF;

    EXECUTE format(
      'DELETE FROM public.%I WHERE deleted_at IS NOT NULL AND deleted_at < $1',
      v_table
    ) USING v_cutoff;

    GET DIAGNOSTICS v_deleted = ROW_COUNT;
    v_counts := v_counts || jsonb_build_object(v_table, v_deleted);
    v_total  := v_total + v_deleted;
  END LOOP;

  RETURN v_counts || jsonb_build_object('total', v_total);
END;
$$;

REVOKE ALL ON FUNCTION public.prune_old_tombstones(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prune_old_tombstones(integer) TO service_role;

COMMENT ON FUNCTION public.prune_old_tombstones(integer) IS
  'Service-role-only maintenance RPC: hard-deletes soft-deleted tombstones older than GREATEST(p_retention_days, 30) days across all 11 synced tables and returns per-table and total deleted counts as jsonb.';

-- ----------------------------------------------------------------------------
-- Weekly pg_cron schedule (Sundays at 03:00 UTC) when pg_cron is available
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  v_job_id bigint;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    EXECUTE $sql$
      SELECT jobid FROM cron.job WHERE jobname = 'prune_old_tombstones_weekly' LIMIT 1
    $sql$ INTO v_job_id;

    IF v_job_id IS NOT NULL THEN
      EXECUTE 'SELECT cron.unschedule($1)' USING v_job_id;
    END IF;

    EXECUTE $sql$
      SELECT cron.schedule(
        'prune_old_tombstones_weekly',
        '0 3 * * 0',
        'SELECT public.prune_old_tombstones(90);'
      )
    $sql$;
  END IF;
END;
$$;
