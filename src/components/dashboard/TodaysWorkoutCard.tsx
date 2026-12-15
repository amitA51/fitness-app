// ============================================================================
// TodaysWorkoutCard — trainee Dashboard card for the coach-scheduled day
// Fresh Steel / Obsidian design system
// ============================================================================
// Surfaces today's coach-scheduled workouts. Invisible for guests and when the
// trainee has nothing scheduled today (renders null), so it never adds noise to
// a self-guided user's home. Reflects coach edits live via the workout_schedule
// realtime channel — opened only for a trainee with an active coach, the only
// one whose schedule anybody else can change. Load errors are swallowed (render
// null) — the Dashboard must not break if this online-only surface fails.

import { Check, Play, RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { COACH_LINK_STATE_EVENT } from '../../services/coach/coachLinkEvents';
import { getCoachLinkState } from '../../services/coach/messageService';
import { subscribeToUserTable } from '../../services/coach/realtime';
import {
  type ScheduledWorkout,
  getTodaysScheduledWorkouts,
  markScheduleStatus,
  undoScheduleSkip,
} from '../../services/coach/scheduleService';
import { getCurrentUser } from '../../services/supabaseAuth';
import { prepareTemplateForStart } from '../../services/supabaseSyncOrchestrator';
import { toLocalDateStr } from '../../utils/dateUtils';
import { logger } from '../../utils/logger';
import { Button } from '../ui/Button';
import { showToast } from '../ui/GlobalToast';
import { DASHBOARD_SURFACE_CARD } from './surfaceStyles';
import type { CoachPlan } from './useCoachPlan';

function CardShell({ children }: { children: React.ReactNode }) {
  return (
    <section
      className={DASHBOARD_SURFACE_CARD}
      aria-labelledby="todays-workout-title"
      style={{ padding: 18 }}
    >
      <h2
        id="todays-workout-title"
        style={{
          fontFamily: 'var(--font-display)',
          fontWeight: 700,
          fontSize: 16.5,
          lineHeight: 1.2,
          color: 'var(--fs-ink)',
          margin: '0 0 12px',
        }}
      >
        האימון של היום
      </h2>
      <div style={{ display: 'grid', gap: 10 }}>{children}</div>
    </section>
  );
}

/** Shown under a row whose workout could not be loaded for a start. */
const START_ERROR_TEXT = 'לא הצלחנו לטעון את האימון. בדקו את החיבור ונסו שוב.';

/** A skip that did not reach the server: the coach still sees the workout as planned. */
const SKIP_ERROR_TEXT = 'הדילוג לא נשמר. בדקו את החיבור ונסו שוב.';

/** Shown after a skip lands, with a "ביטול" action: a mis-tap must not stick. */
const SKIPPED_TEXT = 'דילגתם על האימון';
const UNDO_LABEL = 'ביטול';
/** How long the undo stays on screen. Long enough to notice a mis-tap in a gym. */
const UNDO_WINDOW_MS = 6000;
const UNDO_ERROR_TEXT = 'ביטול הדילוג לא נשמר. בדקו את החיבור ונסו שוב.';

interface RowProps {
  item: ScheduledWorkout;
  onStart: (item: ScheduledWorkout) => void;
  onSkip: (item: ScheduledWorkout) => void;
  onUndoSkip: (item: ScheduledWorkout) => void;
  isBusy: boolean;
  /** Inline error for this row's last start attempt, if it failed. */
  startError: string | null;
}

function ScheduledRow({ item, onStart, onSkip, onUndoSkip, isBusy, startError }: RowProps) {
  const isDone = item.status === 'done';
  const isSkipped = item.status === 'skipped';
  const title = item.title?.trim() || 'אימון';

  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '12px 14px',
          background: 'var(--fs-surface-2)',
          border: '1px solid var(--color-border)',
          borderRadius: 'var(--radius-lg)',
        }}
      >
        <div className="flex-1 min-w-0" style={{ opacity: isSkipped ? 0.65 : 1 }}>
          <div
            className="truncate"
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 15,
              fontWeight: 600,
              color: 'var(--fs-ink)',
            }}
          >
            <bdi>{title}</bdi>
          </div>
          {(isDone || isSkipped) && (
            <div style={{ fontFamily: 'var(--font-body)', fontSize: 12, color: 'var(--fs-muted)' }}>
              {isDone ? 'בוצע' : 'דולג'}
            </div>
          )}
        </div>

        {isDone ? (
          <span
            aria-label="האימון בוצע"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 36,
              height: 36,
              borderRadius: 999,
              background: 'var(--fs-accent)',
              color: 'var(--color-ink-on-accent)',
              flexShrink: 0,
            }}
          >
            <Check size={18} aria-hidden="true" />
          </span>
        ) : isSkipped ? (
          <Button
            variant="ghost"
            size="sm"
            className="whitespace-nowrap"
            icon={<RotateCcw size={14} aria-hidden="true" />}
            isLoading={isBusy}
            onClick={() => onUndoSkip(item)}
            aria-label={`ביטול דילוג על ${title}`}
          >
            ביטול דילוג
          </Button>
        ) : (
          <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
            <Button
              variant="ghost"
              size="sm"
              className="whitespace-nowrap"
              onClick={() => onSkip(item)}
              disabled={isBusy}
              aria-label={`דלגו על ${title}`}
            >
              דלגו
            </Button>
            <Button
              variant="primary"
              size="sm"
              className="whitespace-nowrap"
              icon={<Play size={14} fill="currentColor" aria-hidden="true" />}
              isLoading={isBusy}
              onClick={() => onStart(item)}
              aria-label={`התחילו את ${title}`}
            >
              התחילו
            </Button>
          </div>
        )}
      </div>
      {startError && !isBusy && (
        <div
          role="alert"
          style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, paddingInline: 4 }}
        >
          <p
            style={{
              flex: 1,
              margin: 0,
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              lineHeight: 1.4,
              color: 'var(--color-error-fg)',
            }}
          >
            {startError}
          </p>
          <Button variant="ghost" size="sm" onClick={() => onStart(item)}>
            נסו שוב
          </Button>
        </div>
      )}
    </div>
  );
}

export interface TodaysWorkoutCardProps {
  /**
   * Optional coach plan already loaded by the parent Dashboard via `useCoachPlan`.
   * When provided, today's scheduled rows are derived directly from `coachPlan`
   * with zero duplicate queries and zero mount skeleton CLS for self-guided users.
   * Omitted when mounted standalone (e.g. unit tests), falling back to a self-fetch.
   */
  coachPlan?: CoachPlan;
  /**
   * Reports whether a coach has actually scheduled something for today.
   *
   * WHY: this card and ProgramCard both answer "what is next". A trainee must
   * never see two competing next-blocks, and only this card knows whether its
   * online-only schedule resolved to anything. The Dashboard listens and hides
   * the self-guided ProgramCard while a coach-scheduled workout exists — the
   * coach's plan wins, since it is the one someone else is expecting today.
   */
  onHasScheduleChange?: (hasSchedule: boolean) => void;
  /**
   * Called after the trainee skips today's coach workout or undoes that skip
   * (the write landed and the card re-read its rows). Home re-reads its own
   * coach plan so the masthead and the quiet start line follow at once instead
   * of still pointing at a workout that is now skipped.
   */
  onScheduleChanged?: () => void;
}

export function TodaysWorkoutCard({
  coachPlan,
  onHasScheduleChange,
  onScheduleChanged,
}: TodaysWorkoutCardProps = {}) {
  const navigate = useNavigate();
  const isManaged = coachPlan !== undefined;
  const [userId, setUserId] = useState<string | null>(null);
  const [standaloneItems, setStandaloneItems] = useState<ScheduledWorkout[]>([]);
  const [managedOverride, setManagedOverride] = useState<
    Record<string, ScheduledWorkout['status']>
  >({});
  const [loading, setLoading] = useState(!isManaged);
  const [failed, setFailed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [startError, setStartError] = useState<{ id: string; message: string } | null>(null);
  const mountedRef = useRef(true);

  const managedTodayItems = useMemo(() => {
    if (!coachPlan?.coached) return [];
    const today = toLocalDateStr(new Date());
    return coachPlan.rows
      .filter((r) => r.scheduledDate === today)
      .map((r) => {
        const nextStatus = managedOverride[r.id];
        return nextStatus ? { ...r, status: nextStatus } : r;
      });
  }, [coachPlan, managedOverride]);

  // Clear local optimistic overrides once fresh rows arrive from useCoachPlan.
  useEffect(() => {
    if (isManaged && coachPlan?.rows) {
      setManagedOverride({});
    }
  }, [isManaged, coachPlan?.rows]);

  const items = isManaged ? managedTodayItems : standaloneItems;

  const load = useCallback(async () => {
    if (isManaged) {
      onScheduleChanged?.();
      return;
    }
    try {
      const rows = await getTodaysScheduledWorkouts();
      if (!mountedRef.current) return;
      setStandaloneItems(rows);
      setFailed(false);
    } catch (e) {
      if (!mountedRef.current) return;
      setFailed(true);
      logger.db.warn('TodaysWorkoutCard load failed (non-fatal)', e);
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [isManaged, onScheduleChanged]);

  // Managed mode: open the realtime channel ONLY when useCoachPlan confirmed an
  // active coach link — zero probes or fetches for self-guided users.
  useEffect(() => {
    mountedRef.current = true;
    if (!isManaged) {
      return () => {
        mountedRef.current = false;
      };
    }
    if (!coachPlan?.coached) {
      return () => {
        mountedRef.current = false;
      };
    }

    let unsubscribe: (() => void) | undefined;
    void (async () => {
      try {
        const user = await getCurrentUser();
        if (!mountedRef.current || !user) return;
        unsubscribe = subscribeToUserTable('workout_schedule', user.id, () => {
          onScheduleChanged?.();
        });
      } catch {
        /* live updates unavailable — the loaded data still renders */
      }
    })();

    return () => {
      mountedRef.current = false;
      unsubscribe?.();
    };
  }, [isManaged, coachPlan?.coached, onScheduleChanged]);

  // Standalone mode (when coachPlan prop is not passed): self-fetch + realtime.
  useEffect(() => {
    if (isManaged) return;
    mountedRef.current = true;
    let unsubscribe: (() => void) | undefined;
    let initialised = false;

    const syncChannel = async () => {
      try {
        const [uid, link] = await Promise.all([getCurrentUser(), getCoachLinkState()]);
        if (!mountedRef.current || link === null) return;
        const wanted = Boolean(uid) && link.coachIds.length > 0;
        if (wanted && uid && !unsubscribe) {
          unsubscribe = subscribeToUserTable('workout_schedule', uid.id, () => void load());
        } else if (!wanted && unsubscribe) {
          unsubscribe();
          unsubscribe = undefined;
        }
      } catch {
        /* live updates unavailable — the loaded data still renders */
      }
    };

    void (async () => {
      try {
        const user = await getCurrentUser();
        if (!mountedRef.current) return;
        if (!user) {
          setUserId(null);
          setLoading(false);
          return;
        }
        setUserId(user.id);
        await load();
      } catch (e) {
        if (!mountedRef.current) return;
        setFailed(true);
        setLoading(false);
        logger.db.warn('TodaysWorkoutCard init failed (non-fatal)', e);
        return;
      }
      if (!mountedRef.current) return;
      initialised = true;
      await syncChannel();
    })();

    const onLinkStateChange = () => {
      if (!initialised || !mountedRef.current) return;
      void load();
      void syncChannel();
    };
    window.addEventListener(COACH_LINK_STATE_EVENT, onLinkStateChange);

    return () => {
      mountedRef.current = false;
      window.removeEventListener(COACH_LINK_STATE_EVENT, onLinkStateChange);
      unsubscribe?.();
    };
  }, [isManaged, load]);

  // Start at once when the workout is already on this device (the coach's latest
  // version is fetched in the background). Otherwise fetch just that workout,
  // capped at TEMPLATE_START_WAIT_MS, and show an inline error with a retry
  // instead of a button that spins until the request times out.
  const handleStart = useCallback(
    async (item: ScheduledWorkout) => {
      const { templateId } = item;
      if (!templateId) return;
      setStartError(null);
      setBusyId(item.id);
      try {
        await prepareTemplateForStart(templateId);
        navigate(`/workout/${templateId}`);
      } catch (e) {
        logger.workout.warn('Failed to start scheduled workout', e);
        if (!mountedRef.current) return;
        setBusyId(null);
        setStartError({ id: item.id, message: START_ERROR_TEXT });
      }
    },
    [navigate]
  );

  // Undo a skip: back to planned, so the coach sees it as still to do. Runs
  // even when the card has unmounted (the toast outlives it); only the state
  // updates are skipped then.
  const handleUndoSkip = useCallback(
    async (item: ScheduledWorkout) => {
      if (mountedRef.current) setBusyId(item.id);
      try {
        const { error } = await undoScheduleSkip(item.id);
        if (error) {
          logger.db.warn('Failed to undo a skipped scheduled workout', error);
          showToast(UNDO_ERROR_TEXT, 'error');
          return;
        }
        if (isManaged && mountedRef.current) {
          setManagedOverride((prev) => ({ ...prev, [item.id]: 'planned' }));
        }
        await load();
        if (!isManaged) onScheduleChanged?.();
      } catch (e) {
        logger.db.warn('Failed to undo a skipped scheduled workout', e);
        showToast(UNDO_ERROR_TEXT, 'error');
      } finally {
        if (mountedRef.current) setBusyId(null);
      }
    },
    [isManaged, load, onScheduleChanged]
  );

  const handleSkip = useCallback(
    async (item: ScheduledWorkout) => {
      setBusyId(item.id);
      try {
        // markScheduleStatus reports a failed write in `error`; it does not throw.
        // Unchecked, a failed skip spun and then left the row as it was.
        const { error } = await markScheduleStatus(item.id, 'skipped');
        if (error) {
          logger.db.warn('Failed to skip scheduled workout', error);
          showToast(SKIP_ERROR_TEXT, 'error');
          return;
        }
        if (isManaged && mountedRef.current) {
          setManagedOverride((prev) => ({ ...prev, [item.id]: 'skipped' }));
        }
        await load();
        if (!isManaged) onScheduleChanged?.();
        // A mis-tap on "דלגו" used to mark the coach's workout skipped for good.
        showToast(SKIPPED_TEXT, {
          variant: 'info',
          duration: UNDO_WINDOW_MS,
          action: { label: UNDO_LABEL, onClick: () => void handleUndoSkip(item) },
        });
      } catch (e) {
        logger.db.warn('Failed to skip scheduled workout', e);
        showToast(SKIP_ERROR_TEXT, 'error');
      } finally {
        if (mountedRef.current) setBusyId(null);
      }
    },
    [isManaged, load, handleUndoSkip, onScheduleChanged]
  );

  // Only a RESOLVED, non-empty schedule counts as "the coach owns today" — a
  // still-loading or failed fetch must not suppress the program card.
  const hasSchedule = isManaged
    ? Boolean(coachPlan?.coached) && items.length > 0
    : Boolean(userId) && !failed && !loading && items.length > 0;
  useEffect(() => {
    onHasScheduleChange?.(hasSchedule);
  }, [hasSchedule, onHasScheduleChange]);

  // Invisible for guests, self-guided users, while loading (zero CLS!), and on error.
  if (!isManaged && (!userId || failed || loading)) return null;
  if (items.length === 0) return null;

  return (
    <CardShell>
      {items.map((item) => (
        <ScheduledRow
          key={item.id}
          item={item}
          onStart={handleStart}
          onSkip={handleSkip}
          onUndoSkip={handleUndoSkip}
          isBusy={busyId === item.id}
          startError={startError?.id === item.id ? startError.message : null}
        />
      ))}
    </CardShell>
  );
}

export default TodaysWorkoutCard;
