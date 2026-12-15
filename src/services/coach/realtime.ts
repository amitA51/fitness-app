// ============================================================================
// COACH PLATFORM — Realtime reflection
// ============================================================================
// Lets a trainee's screen react live when a coach acts on their data. Used for
// the assignments inbox today; the same channel pattern reflects coach edits to
// other trainee-owned tables. No-ops gracefully when Supabase is unconfigured.

import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import type { GroupMessage, Message } from '../../types/coach';
import { toGroupMessage, toMessage } from './mappers';

type Unsubscribe = () => void;

// Monotonic suffix so each subscription gets a UNIQUE channel name. A fixed
// name (`rt:table:user`) collides on React StrictMode remount: supabase returns
// the still-subscribed previous channel and `.on()` after `.subscribe()` throws
// ("cannot add postgres_changes callbacks ... after subscribe()"), which used to
// bubble up and blank out surfaces like TodaysWorkoutCard. Unique names never
// return a stale channel; each subscription removes exactly its own.
let channelSeq = 0;

/** One row-level change, as much of it as a subscriber needs to refetch just that row. */
export interface UserTableChange {
  /** 'INSERT' | 'UPDATE' | 'DELETE' as reported by Realtime. */
  eventType: string;
  /** The changed row's id, or null when the event does not name one. */
  id: string | null;
}

const rowIdOf = (row: unknown): string | null => {
  const id = (row as { id?: unknown } | null | undefined)?.id;
  return typeof id === 'string' && id.length > 0 ? id : null;
};

/**
 * Read the changed row's id off a postgres_changes payload: `new` for an insert
 * or update, `old` (the primary key, under the default replica identity) for a
 * delete. Exported for tests.
 */
export function toUserTableChange(payload: unknown): UserTableChange {
  const p = payload as { eventType?: unknown; new?: unknown; old?: unknown } | null | undefined;
  return {
    eventType: typeof p?.eventType === 'string' ? p.eventType : 'UNKNOWN',
    id: rowIdOf(p?.new) ?? rowIdOf(p?.old),
  };
}

interface PostgresChangesSubscription {
  channelPrefix: string;
  event: '*' | 'INSERT';
  table: string;
  filter?: string;
  onPayload: (payload: { new?: unknown; old?: unknown; eventType?: unknown }) => void;
}

/**
 * Open a unique postgres_changes channel and return a safe unsubscribe handle.
 * Never throws — a realtime failure must not break the calling surface.
 */
function subscribePostgresChanges({
  channelPrefix,
  event,
  table,
  filter,
  onPayload,
}: PostgresChangesSubscription): Unsubscribe {
  if (!isSupabaseConfigured() || !supabase) return () => {};

  try {
    const config = {
      event,
      schema: 'public' as const,
      table,
      ...(filter ? { filter } : {}),
    };
    const channel = supabase
      .channel(`${channelPrefix}:${++channelSeq}`)
      .on('postgres_changes', config, (payload) =>
        onPayload(payload as { new?: unknown; old?: unknown; eventType?: unknown })
      )
      .subscribe();

    return () => {
      void supabase?.removeChannel(channel);
    };
  } catch {
    // Realtime is an enhancement; the caller's initial fetch / poll still works.
    return () => {};
  }
}

/**
 * Subscribe to changes on a trainee-owned table for the given user and invoke
 * `onChange` on any insert/update/delete, with the changed row's id when the
 * event carries one. Returns an unsubscribe function. Never throws — a realtime
 * failure must not break the calling surface.
 *
 * Each subscription is a Realtime channel the server has to evaluate on every
 * write to the table, so open one only for a user who can actually receive
 * changes from someone else (see getCoachLinkState in ./messageService).
 */
export function subscribeToUserTable(
  table: string,
  userId: string,
  onChange: (change: UserTableChange) => void
): Unsubscribe {
  if (!userId) return () => {};
  return subscribePostgresChanges({
    channelPrefix: `rt:${table}:${userId}`,
    event: '*',
    table,
    filter: `user_id=eq.${userId}`,
    onPayload: (payload) => onChange(toUserTableChange(payload)),
  });
}

/**
 * Subscribe to a single coach<->client message thread. Fires `onMessage` with
 * each newly inserted message so an open thread can append it live. Filters on
 * `client_id` (a single realtime filter) and scopes to the coach in-callback.
 */
export function subscribeToThread(
  coachId: string,
  clientId: string,
  onMessage: (message: Message) => void
): Unsubscribe {
  if (!coachId || !clientId) return () => {};
  return subscribePostgresChanges({
    channelPrefix: `rt:messages:${coachId}:${clientId}`,
    event: 'INSERT',
    table: 'messages',
    filter: `client_id=eq.${clientId}`,
    onPayload: (payload) => {
      const row = payload.new as Record<string, unknown> | undefined;
      if (row && row.coach_id === coachId) onMessage(toMessage(row));
    },
  });
}

/**
 * Subscribe to new messages in a group thread. Fires `onMessage` with each
 * newly inserted message so an open group chat can append it live.
 */
export function subscribeToGroupThread(
  groupId: string,
  onMessage: (m: GroupMessage) => void
): Unsubscribe {
  if (!groupId) return () => {};
  return subscribePostgresChanges({
    channelPrefix: `rt:group_messages:${groupId}`,
    event: 'INSERT',
    table: 'group_messages',
    filter: `group_id=eq.${groupId}`,
    onPayload: (payload) => {
      const row = payload.new as Record<string, unknown> | undefined;
      if (row) onMessage(toGroupMessage(row));
    },
  });
}

/**
 * Hub-level: subscribe to ALL newly inserted 1:1 messages addressed to this
 * coach (any client). Lets the messages hub refresh previews/unread badges
 * live instead of waiting for the next poll. Filters on `coach_id` — one
 * realtime filter, mirroring subscribeToThread's single-filter approach.
 */
export function subscribeToCoachClientMessages(
  coachId: string,
  onActivity: () => void
): Unsubscribe {
  if (!coachId) return () => {};
  return subscribePostgresChanges({
    channelPrefix: `rt:messages:inbox:${coachId}`,
    event: 'INSERT',
    table: 'messages',
    filter: `coach_id=eq.${coachId}`,
    onPayload: () => onActivity(),
  });
}

/**
 * Hub-level: subscribe to newly inserted group messages across ALL of the
 * viewer's groups. `group_messages` has no coach_id column and the group set
 * is dynamic, so no server-side filter is possible here — we subscribe broadly
 * and rely on RLS (WALRUS) to deliver only rows the signed-in user may read,
 * i.e. messages in their own groups.
 */
export function subscribeToCoachGroupMessages(onActivity: () => void): Unsubscribe {
  return subscribePostgresChanges({
    channelPrefix: 'rt:group_messages:inbox',
    event: 'INSERT',
    table: 'group_messages',
    onPayload: () => onActivity(),
  });
}

/** Minimum spacing between summary refreshes triggered by realtime events. */
export const INBOX_REFRESH_MIN_INTERVAL_MS = 1_000;

export interface ThrottledRefresh {
  /** Invoke `fn` now if the interval elapsed, otherwise schedule one trailing call. */
  run: () => void;
  /** Drop any pending trailing call (use on unmount). */
  cancel: () => void;
}

/**
 * Leading + trailing throttle for realtime-driven refreshes: the first event
 * fires immediately, a burst collapses into at most one call per
 * `intervalMs`, and the last event in a burst is never lost (trailing call).
 * Pure timer logic — exported for tests.
 */
export function createThrottledRefresh(
  fn: () => void,
  intervalMs: number = INBOX_REFRESH_MIN_INTERVAL_MS
): ThrottledRefresh {
  let lastRun = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const invoke = () => {
    lastRun = Date.now();
    fn();
  };

  return {
    run: () => {
      const elapsed = Date.now() - lastRun;
      if (elapsed >= intervalMs) {
        invoke();
      } else if (timer === null) {
        timer = setTimeout(() => {
          timer = null;
          invoke();
        }, intervalMs - elapsed);
      }
    },
    cancel: () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    },
  };
}

/**
 * Subscribe to assignment changes for a trainee. Uses a unique channel name
 * and swallows channel setup errors so StrictMode remounts never crash MyCoach.
 */
export function subscribeToAssignments(clientId: string, onChange: () => void): Unsubscribe {
  if (!clientId) return () => {};
  return subscribePostgresChanges({
    channelPrefix: `rt:assignments:${clientId}`,
    event: '*',
    table: 'assignments',
    filter: `client_id=eq.${clientId}`,
    onPayload: () => onChange(),
  });
}
