import { useCallback, useEffect, useReducer } from 'react';
import { onSyncQueueChanged } from '../../services/dataEvents';
import { getQueueDepth, processQueue } from '../../services/offlineQueue';
import { flushUnsyncedSessions, getUnsyncedRecordCounts } from '../../services/sessionDb';

interface OfflineIndicatorProps {
  /**
   * A guest has no cloud account to sync INTO — the queue never drains for
   * them (processQueue skips unauthenticated users), so showing "pending
   * sync" chrome with a dead button read as "my data is broken". Guest mode
   * is local-only by design; the pending-sync branch must not render there.
   */
  isGuest?: boolean;
}

interface OfflineState {
  isOffline: boolean;
  queueDepth: number;
  unsyncedSessions: number;
  unsyncedOthers: number;
  isSyncing: boolean;
}

type OfflineAction =
  | { type: 'set-offline'; isOffline: boolean }
  | { type: 'set-syncing'; isSyncing: boolean }
  | {
      type: 'set-counts';
      queueDepth?: number;
      unsyncedSessions?: number;
      unsyncedOthers?: number;
    };

function createInitialOfflineState(): OfflineState {
  return {
    isOffline: !navigator.onLine,
    queueDepth: 0,
    unsyncedSessions: 0,
    unsyncedOthers: 0,
    isSyncing: false,
  };
}

function offlineReducer(state: OfflineState, action: OfflineAction): OfflineState {
  switch (action.type) {
    case 'set-offline':
      return state.isOffline === action.isOffline
        ? state
        : { ...state, isOffline: action.isOffline };
    case 'set-syncing':
      return state.isSyncing === action.isSyncing
        ? state
        : { ...state, isSyncing: action.isSyncing };
    case 'set-counts':
      return {
        ...state,
        queueDepth: action.queueDepth ?? state.queueDepth,
        unsyncedSessions: action.unsyncedSessions ?? state.unsyncedSessions,
        unsyncedOthers: action.unsyncedOthers ?? state.unsyncedOthers,
      };
  }
}

export function OfflineIndicator({ isGuest = false }: OfflineIndicatorProps) {
  // Queue depth alone was a blind spot with the same shape as the sign-out
  // guard's: a record written while getCurrentUser() returned null (a 401
  // during token refresh) entered no queue, so this component rendered
  // NOTHING — a reassuring "all synced" at the exact moment the only copy of
  // that record was on the device. The ledger in sessionDb is the second
  // input that closes it.
  //
  // T-115: the ledger now covers nutrition, water and body-stat rows too, so
  // `others` is counted alongside workouts. Before that, an orphaned meal or
  // weigh-in was counted by nothing and wiped by sign-out's store loop.
  const [state, dispatch] = useReducer(offlineReducer, undefined, createInitialOfflineState);
  const { isOffline, queueDepth, unsyncedSessions, unsyncedOthers, isSyncing } = state;

  const refreshQueueDepth = useCallback(async () => {
    const [depthResult, countsResult] = await Promise.allSettled([
      getQueueDepth(),
      isGuest ? Promise.resolve({ sessions: 0, others: 0, total: 0 }) : getUnsyncedRecordCounts(),
    ]);
    dispatch({
      type: 'set-counts',
      queueDepth: depthResult.status === 'fulfilled' ? depthResult.value : undefined,
      unsyncedSessions:
        countsResult.status === 'fulfilled' ? countsResult.value.sessions : undefined,
      unsyncedOthers: countsResult.status === 'fulfilled' ? countsResult.value.others : undefined,
    });
  }, [isGuest]);

  // Force a sync pass now. Success/failure feedback is surfaced by the queue
  // itself via the shared toast; here we just refresh the visible depth.
  const handleSyncNow = async () => {
    if (isSyncing) return;
    dispatch({ type: 'set-syncing', isSyncing: true });
    try {
      // A ledgered-only workout is in no queue, so processQueue cannot see it.
      // Flush ledgered workouts and drain the queue concurrently, then refresh
      // the visible pending counts once both settle.
      await Promise.all([flushUnsyncedSessions(), processQueue()]);
      await refreshQueueDepth();
    } catch {
      // ignore — the queue keeps its items and the periodic retry will run
    } finally {
      dispatch({ type: 'set-syncing', isSyncing: false });
    }
  };

  useEffect(() => {
    const handleOnline = () => {
      dispatch({ type: 'set-offline', isOffline: false });
      void refreshQueueDepth();
    };
    const handleOffline = () => dispatch({ type: 'set-offline', isOffline: true });
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [refreshQueueDepth]);

  useEffect(() => {
    void refreshQueueDepth();
  }, [refreshQueueDepth]);

  // React immediately when mutations are queued (e.g. online 5xx failure),
  // drained, or moved to dead-letter without waiting for an offline transition.
  useEffect(() => {
    if (isGuest) return;
    return onSyncQueueChanged(() => {
      void refreshQueueDepth();
    });
  }, [isGuest, refreshQueueDepth]);

  // A signed-out visitor with leftover queued rows used to poll every 5s
  // forever behind a banner they could never clear.
  const shouldPoll =
    !isGuest && (isOffline || queueDepth > 0 || unsyncedSessions > 0 || unsyncedOthers > 0);

  useEffect(() => {
    if (!shouldPoll) return;

    let active = true;

    const poll = async () => {
      const [depthResult, countsResult] = await Promise.allSettled([
        getQueueDepth(),
        getUnsyncedRecordCounts(),
      ]);
      if (!active) return;
      dispatch({
        type: 'set-counts',
        queueDepth: depthResult.status === 'fulfilled' ? depthResult.value : undefined,
        unsyncedSessions:
          countsResult.status === 'fulfilled' ? countsResult.value.sessions : undefined,
        unsyncedOthers: countsResult.status === 'fulfilled' ? countsResult.value.others : undefined,
      });
    };

    const id = setInterval(poll, 5000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, [shouldPoll]);

  // Only ever counted for a real account: a guest's local-only records are not
  // "waiting for the cloud", so they must not raise this banner.
  const atRiskSessions = isGuest ? 0 : unsyncedSessions;
  const atRiskOthers = isGuest ? 0 : unsyncedOthers;
  const atRiskTotal = atRiskSessions + atRiskOthers;

  // Naming the thing is the whole point — "0 pending" was the lie. Workouts get
  // named as workouts; once other kinds are mixed in, the honest word for the
  // combined set is רשומות.
  const atRiskLabel =
    atRiskOthers === 0 ? (
      atRiskSessions === 1 ? (
        'אימון אחד שמור במכשיר בלבד'
      ) : (
        <>
          <span dir="ltr" className="kinetic-number">
            {atRiskSessions}
          </span>{' '}
          אימונים שמורים במכשיר בלבד
        </>
      )
    ) : atRiskTotal === 1 ? (
      'רשומה אחת שמורה במכשיר בלבד'
    ) : (
      <>
        <span dir="ltr" className="kinetic-number">
          {atRiskTotal}
        </span>{' '}
        רשומות שמורות במכשיר בלבד
      </>
    );

  if (isGuest && !isOffline) return null;

  if (!isOffline && queueDepth === 0 && atRiskTotal === 0) return null;

  if (!isOffline && (queueDepth > 0 || atRiskTotal > 0)) {
    return (
      <output
        aria-live="polite"
        aria-label="מצב סנכרון"
        className="glass-surface-dark scale-pop-in sticky top-0 inset-x-0 z-50 text-center text-sm font-mono py-1 flex items-center justify-center gap-2 w-full"
        style={{
          color: 'var(--fs-ink)',
          paddingTop: 'calc(env(safe-area-inset-top, 0px) + 4px)',
        }}
      >
        <span className="breathing-dot warn" aria-hidden="true" />
        {queueDepth > 0 ? (
          queueDepth === 1 ? (
            <span>פעולה אחת ממתינה לסנכרון</span>
          ) : (
            <span>
              <span dir="ltr" className="kinetic-number">
                {queueDepth}
              </span>{' '}
              פעולות ממתינות לסנכרון
            </span>
          )
        ) : (
          // The queue is empty and a record still exists only here.
          <span>{atRiskLabel}</span>
        )}
        <button
          type="button"
          onClick={handleSyncNow}
          disabled={isSyncing}
          aria-label="סנכרון עכשיו"
          className={`inline-flex items-center justify-center min-h-[44px] py-0.5 px-2.5 bg-transparent border-0 text-[13px] tracking-[-0.01em] font-semibold transition-opacity focus-visible:outline-2 focus-visible:outline-transparent focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-2 ${
            isSyncing ? 'cursor-not-allowed opacity-50' : 'cursor-pointer opacity-100'
          }`}
          style={{ color: 'var(--fs-accent-text)' }}
        >
          {isSyncing ? 'מסנכרן…' : 'סנכרון עכשיו'}
        </button>
      </output>
    );
  }

  // offline
  return (
    <output
      aria-live="polite"
      aria-label="מצב סנכרון"
      className="glass-surface-dark scale-pop-in sticky top-0 inset-x-0 z-50 text-center text-sm font-mono py-2 flex items-center justify-center gap-2 w-full"
      style={{
        color: 'var(--fs-ink)',
        paddingTop: 'calc(env(safe-area-inset-top, 0px) + 8px)',
      }}
    >
      <span className="breathing-dot warn" aria-hidden="true" />
      {queueDepth > 0 && !isGuest ? (
        queueDepth === 1 ? (
          <span>לא מחובר · פעולה אחת בתור</span>
        ) : (
          <span>
            לא מחובר ·{' '}
            <span dir="ltr" className="kinetic-number">
              {queueDepth}
            </span>{' '}
            פעולות בתור
          </span>
        )
      ) : atRiskTotal > 0 ? (
        <span>לא מחובר · {atRiskLabel}</span>
      ) : (
        'אין חיבור - האפליקציה פועלת במצב לא מקוון'
      )}
    </output>
  );
}
