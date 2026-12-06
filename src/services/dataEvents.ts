/**
 * Data-layer UI events
 *
 * Typed wrappers around the cross-cutting DOM events the data layer emits to
 * tell the UI to refresh. Keeping the `window` and cross-tab `BroadcastChannel`
 * event plumbing here means data services emit a domain event instead of
 * touching the DOM directly, and listeners subscribe through a single typed API.
 */

export const DATA_EVENTS_CHANNEL = 'sparkos-events';

export const WORKOUT_SAVED = 'WORKOUT_SAVED';
export const TEMPLATES_CHANGED = 'TEMPLATES_CHANGED';
export const SYNC_QUEUE_CHANGED = 'SYNC_QUEUE_CHANGED';
export const NUTRITION_UPDATED = 'NUTRITION_UPDATED';
export const PROGRAM_PROGRESS_UPDATED = 'PROGRAM_PROGRESS_UPDATED';
export const STORAGE_QUOTA_WARNING = 'STORAGE_QUOTA_WARNING';

export type DataEventName =
  | typeof WORKOUT_SAVED
  | typeof TEMPLATES_CHANGED
  | typeof SYNC_QUEUE_CHANGED
  | typeof NUTRITION_UPDATED
  | typeof PROGRAM_PROGRESS_UPDATED
  | typeof STORAGE_QUOTA_WARNING;

export interface StorageQuotaWarningDetail {
  store?: string;
  message?: string;
}

interface CrossTabEventMessage {
  type: DataEventName;
  senderId: string;
  detail?: unknown;
}

const KNOWN_EVENTS: ReadonlySet<string> = new Set<DataEventName>([
  WORKOUT_SAVED,
  TEMPLATES_CHANGED,
  SYNC_QUEUE_CHANGED,
  NUTRITION_UPDATED,
  PROGRAM_PROGRESS_UPDATED,
  STORAGE_QUOTA_WARNING,
]);

/** Unique identifier for this tab so we ignore our own BroadcastChannel echoes. */
const TAB_SENDER_ID =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

let channel: BroadcastChannel | null = null;
let channelCtor: unknown = null;

const dispatchLocal = (eventName: DataEventName, detail?: unknown): void => {
  if (typeof window === 'undefined') return;
  const event =
    detail !== undefined ? new CustomEvent(eventName, { detail }) : new Event(eventName);
  window.dispatchEvent(event);
};

const ensureChannel = (): BroadcastChannel | null => {
  if (typeof BroadcastChannel === 'undefined') {
    channel = null;
    channelCtor = null;
    return null;
  }

  if (channel && channelCtor === BroadcastChannel) {
    return channel;
  }

  if (channel) {
    try {
      channel.close();
    } catch {
      // Ignore close errors on stale channels.
    }
    channel = null;
  }

  try {
    const next = new BroadcastChannel(DATA_EVENTS_CHANNEL);
    next.onmessage = (event: MessageEvent) => {
      const data = event.data as Partial<CrossTabEventMessage> | null | undefined;
      if (!data || typeof data.type !== 'string' || !KNOWN_EVENTS.has(data.type)) return;
      if (data.senderId === TAB_SENDER_ID) return;
      dispatchLocal(data.type as DataEventName, data.detail);
    };
    channel = next;
    channelCtor = BroadcastChannel;
    return channel;
  } catch {
    channel = null;
    channelCtor = null;
    return null;
  }
};

const emitDomainEvent = (eventName: DataEventName, detail?: unknown): void => {
  dispatchLocal(eventName, detail);

  const bc = ensureChannel();
  if (!bc) return;
  try {
    const message: CrossTabEventMessage =
      detail !== undefined
        ? { type: eventName, senderId: TAB_SENDER_ID, detail }
        : { type: eventName, senderId: TAB_SENDER_ID };
    bc.postMessage(message);
  } catch {
    // BroadcastChannel unavailable or closed — in-tab delivery already succeeded.
  }
};

const subscribeDomainEvent = (eventName: DataEventName, handler: () => void): (() => void) => {
  ensureChannel();
  if (typeof window === 'undefined') return () => {};
  const listener = () => {
    handler();
  };
  window.addEventListener(eventName, listener);
  return () => window.removeEventListener(eventName, listener);
};

/**
 * Notify the UI that a workout session was saved or deleted.
 */
export const emitWorkoutSaved = (): void => {
  emitDomainEvent(WORKOUT_SAVED);
};

/**
 * Subscribe to workout-saved notifications.
 *
 * @param handler  Called whenever a workout session is saved or deleted.
 * @returns A cleanup function that removes the listener.
 */
export const onWorkoutSaved = (handler: () => void): (() => void) =>
  subscribeDomainEvent(WORKOUT_SAVED, handler);

/**
 * Notify the UI that workout templates changed — e.g. a coach edited the
 * trainee's plan and it was merged from the cloud into the local store.
 */
export const emitTemplatesChanged = (): void => {
  emitDomainEvent(TEMPLATES_CHANGED);
};

/**
 * Subscribe to workout-template change notifications.
 *
 * @param handler  Called whenever workout templates change.
 * @returns A cleanup function that removes the listener.
 */
export const onTemplatesChanged = (handler: () => void): (() => void) =>
  subscribeDomainEvent(TEMPLATES_CHANGED, handler);

/**
 * Notify the UI that the offline sync queue, dead-letter store, or unsynced
 * record markers changed.
 */
export const emitSyncQueueChanged = (): void => {
  emitDomainEvent(SYNC_QUEUE_CHANGED);
};

/**
 * Subscribe to sync-queue change notifications.
 */
export const onSyncQueueChanged = (handler: () => void): (() => void) =>
  subscribeDomainEvent(SYNC_QUEUE_CHANGED, handler);

/**
 * Notify the UI that nutrition or hydration logs changed.
 */
export const emitNutritionUpdated = (): void => {
  emitDomainEvent(NUTRITION_UPDATED);
};

/**
 * Subscribe to nutrition/hydration update notifications.
 */
export const onNutritionUpdated = (handler: () => void): (() => void) =>
  subscribeDomainEvent(NUTRITION_UPDATED, handler);

/**
 * Notify the UI that built-in program progress or exercise swaps changed
 * (including after a cloud restore).
 */
export const emitProgramProgressUpdated = (): void => {
  emitDomainEvent(PROGRAM_PROGRESS_UPDATED);
};

/**
 * Subscribe to program-progress update notifications.
 */
export const onProgramProgressUpdated = (handler: () => void): (() => void) =>
  subscribeDomainEvent(PROGRAM_PROGRESS_UPDATED, handler);

/**
 * Notify the UI that local storage quota was exhausted even after cache eviction.
 */
export const emitStorageQuotaWarning = (detail?: StorageQuotaWarningDetail): void => {
  emitDomainEvent(STORAGE_QUOTA_WARNING, detail);
};

/**
 * Subscribe to storage-quota warning notifications.
 */
export const onStorageQuotaWarning = (
  handler: (detail?: StorageQuotaWarningDetail) => void
): (() => void) => {
  ensureChannel();
  if (typeof window === 'undefined') return () => {};
  const listener = (event: Event) => {
    const detail =
      event instanceof CustomEvent
        ? (event.detail as StorageQuotaWarningDetail | undefined)
        : undefined;
    handler(detail);
  };
  window.addEventListener(STORAGE_QUOTA_WARNING, listener);
  return () => window.removeEventListener(STORAGE_QUOTA_WARNING, listener);
};
