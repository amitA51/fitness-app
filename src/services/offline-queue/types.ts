/**
 * Shared types, owner sentinels, and timing/retry constants for the offline
 * mutation queue.
 */

export type MutationType =
  | 'template:create'
  | 'template:update'
  | 'template:delete'
  | 'session:create'
  | 'session:update'
  | 'session:delete'
  | 'exercise:create'
  | 'exercise:update'
  | 'exercise:delete'
  | 'bodyweight:create'
  | 'bodyweight:delete'
  | 'measurement:create'
  | 'measurement:delete'
  | 'record:create'
  | 'record:delete'
  | 'recovery:create'
  | 'recovery:delete'
  | 'nutrition:create'
  | 'nutrition:update'
  | 'nutrition:delete'
  | 'setting:update'
  | 'ai:create'
  | 'ai:update'
  | 'ai:delete'
  | 'water:create'
  | 'water:delete'
  // Mark a coach-planned workout done for a session finished while the server
  // could not be reached. Payload: ScheduleReconcileInput (keyed by session id).
  | 'schedule:reconcile';

export interface QueuedMutation {
  id: string;
  type: MutationType;
  payload: unknown;
  /** Owner of the mutation, stamped at enqueue time for cross-account safety. */
  userId?: string;
  timestamp: number;
  /** Monotonic sequence breaking same-millisecond FIFO ties deterministically. */
  seq?: number;
  /** Failures that count toward MAX_RETRIES — the server answered and refused. */
  retryCount: number;
  /** Transient failures (network, timeout, 5xx, 429) that space backoff without burning retries. */
  transientFailures?: number;
  /** First failure timestamp (ms epoch) bounding MAX_UNREACHABLE_MS. */
  firstFailedAt?: number;
  lastError?: string;
  /** Earliest time this entry may be attempted again (ms epoch). */
  nextAttemptAt?: number;
}

/**
 * A mutation that could not be synced and has stopped being retried.
 * Payload is preserved so the user can inspect, retry, or export from Settings.
 */
export interface DeadLetterMutation extends QueuedMutation {
  /** When the entry was moved out of the active queue. */
  failedAt: number;
  /** Why it stopped being retried. */
  reason: 'max_retries' | 'permanent_error' | 'ownerless' | 'unreachable';
}

export interface QueueMutationOptions {
  /**
   * The account the change was made under, captured at the moment of the write
   * so background hand-offs never get re-attributed across a sign-out.
   */
  ownerId?: string;
}

/** Owner sentinels for writes made with no active account attribution. */
export const GUEST_OWNER = '__guest__';
export const UNKNOWN_OWNER = '__unknown__';

/** True when the entry has no real account behind it (incl. pre-ownership rows). */
export function isOwnerless(userId: string | undefined): boolean {
  return !userId || userId === GUEST_OWNER || userId === UNKNOWN_OWNER;
}

export const STORE_NAME = 'mutation_queue';
export const DEAD_LETTER_STORE = 'dead_letter_queue';
/** Cross-tab lease store, read/written by services/syncLock.ts. */
export const LEASE_STORE = 'sync_leases';

/** Refusals (see `retryCount`) allowed before moving to the held store. */
export const MAX_RETRIES = 5;

/** How long a write may stay unanswered due to outage before being held (7 days). */
export const MAX_UNREACHABLE_MS = 7 * 24 * 60 * 60 * 1000;

/** Minimum unanswered attempts required before MAX_UNREACHABLE_MS triggers. */
export const MIN_UNREACHABLE_ATTEMPTS = MAX_RETRIES;

/** Backoff per consecutive failure (ms): 5s, 30s, 2m, 10m, then every 30m. */
export const RETRY_BACKOFF_MS = [5_000, 30_000, 120_000, 600_000, 1_800_000];

export function backoffFor(failures: number): number {
  const index = Math.min(Math.max(failures - 1, 0), RETRY_BACKOFF_MS.length - 1);
  return RETRY_BACKOFF_MS[index] ?? 1_800_000;
}

/** Longest a single replayed write may take before timing out (transient). */
export const MUTATION_TIMEOUT_MS = 30_000;

/** Max wait for auth owner resolution during enqueue. */
export const OWNER_LOOKUP_TIMEOUT_MS = 2_000;

/** Max wait for signed-in user resolution at the start of a queue pass. */
export const PASS_USER_LOOKUP_TIMEOUT_MS = 10_000;

/** Stop a pass early after this many consecutive transient failures. */
export const MAX_CONSECUTIVE_TRANSIENT_PER_PASS = 2;

/** True when the browser reports no connectivity. Conservative: unknown = online. */
export function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}
