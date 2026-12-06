import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DATA_EVENTS_CHANNEL,
  NUTRITION_UPDATED,
  PROGRAM_PROGRESS_UPDATED,
  STORAGE_QUOTA_WARNING,
  SYNC_QUEUE_CHANGED,
  TEMPLATES_CHANGED,
  WORKOUT_SAVED,
  emitNutritionUpdated,
  emitProgramProgressUpdated,
  emitStorageQuotaWarning,
  emitSyncQueueChanged,
  emitTemplatesChanged,
  emitWorkoutSaved,
  onNutritionUpdated,
  onProgramProgressUpdated,
  onStorageQuotaWarning,
  onSyncQueueChanged,
  onTemplatesChanged,
  onWorkoutSaved,
} from '../dataEvents';

interface MockChannelInstance {
  name: string;
  posted: unknown[];
  closed: boolean;
  onmessage: ((event: MessageEvent) => void) | null;
  receive: (data: unknown) => void;
}

function createMockBroadcastChannel() {
  const instances: MockChannelInstance[] = [];

  class MockBroadcastChannel implements MockChannelInstance {
    readonly name: string;
    readonly posted: unknown[] = [];
    onmessage: ((event: MessageEvent) => void) | null = null;
    closed = false;

    constructor(name: string) {
      this.name = name;
      instances.push(this);
    }

    postMessage(message: unknown): void {
      this.posted.push(message);
      for (const peer of instances) {
        if (peer === this || peer.closed || peer.name !== this.name) continue;
        peer.onmessage?.({ data: message } as MessageEvent);
      }
    }

    close(): void {
      this.closed = true;
    }

    receive(data: unknown): void {
      this.onmessage?.({ data } as MessageEvent);
    }
  }

  return { MockBroadcastChannel, instances };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('dataEvents in-tab delivery', () => {
  it.each([
    [WORKOUT_SAVED, emitWorkoutSaved, onWorkoutSaved],
    [TEMPLATES_CHANGED, emitTemplatesChanged, onTemplatesChanged],
    [SYNC_QUEUE_CHANGED, emitSyncQueueChanged, onSyncQueueChanged],
    [NUTRITION_UPDATED, emitNutritionUpdated, onNutritionUpdated],
    [PROGRAM_PROGRESS_UPDATED, emitProgramProgressUpdated, onProgramProgressUpdated],
  ] as const)('emits and unsubscribes %s locally', (_name, emit, subscribe) => {
    const handler = vi.fn();
    const unsubscribe = subscribe(handler);

    emit();
    expect(handler).toHaveBeenCalledTimes(1);

    unsubscribe();
    emit();
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('delivers optional quota warning detail and cleans up listeners', () => {
    const handler = vi.fn();
    const unsubscribe = onStorageQuotaWarning(handler);

    emitStorageQuotaWarning({ store: 'workout_sessions', message: 'quota full' });
    emitStorageQuotaWarning();

    expect(handler).toHaveBeenCalledTimes(2);
    expect(handler).toHaveBeenNthCalledWith(1, {
      store: 'workout_sessions',
      message: 'quota full',
    });
    expect(handler).toHaveBeenNthCalledWith(2, undefined);

    unsubscribe();
    emitStorageQuotaWarning({ store: 'nutrition_logs' });
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('keeps other subscribers active when one unsubscribes', () => {
    const first = vi.fn();
    const second = vi.fn();
    const offFirst = onSyncQueueChanged(first);
    const offSecond = onSyncQueueChanged(second);

    offFirst();
    emitSyncQueueChanged();

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);

    offSecond();
  });
});

describe('dataEvents cross-tab BroadcastChannel propagation', () => {
  it('broadcasts emitted events on the sparkos-events channel with a senderId', () => {
    const { MockBroadcastChannel, instances } = createMockBroadcastChannel();
    vi.stubGlobal('BroadcastChannel', MockBroadcastChannel);

    emitWorkoutSaved();
    emitSyncQueueChanged();

    expect(instances).toHaveLength(1);
    const ch = instances[0];
    expect(ch?.name).toBe(DATA_EVENTS_CHANNEL);
    expect(ch?.posted).toHaveLength(2);

    const first = ch?.posted[0] as { type?: string; senderId?: string } | undefined;
    const second = ch?.posted[1] as { type?: string; senderId?: string } | undefined;
    expect(first?.type).toBe(WORKOUT_SAVED);
    expect(second?.type).toBe(SYNC_QUEUE_CHANGED);
    expect(typeof first?.senderId).toBe('string');
    expect(first?.senderId).toBe(second?.senderId);
  });

  it('delivers messages from another tab to local subscribers without re-broadcasting', () => {
    const { MockBroadcastChannel, instances } = createMockBroadcastChannel();
    vi.stubGlobal('BroadcastChannel', MockBroadcastChannel);

    const nutritionHandler = vi.fn();
    const progressHandler = vi.fn();
    const quotaHandler = vi.fn();

    const offNutrition = onNutritionUpdated(nutritionHandler);
    const offProgress = onProgramProgressUpdated(progressHandler);
    const offQuota = onStorageQuotaWarning(quotaHandler);

    const ch = instances[0];
    expect(ch).toBeDefined();

    ch?.receive({ type: NUTRITION_UPDATED, senderId: 'remote-tab-1' });
    ch?.receive({ type: PROGRAM_PROGRESS_UPDATED, senderId: 'remote-tab-1' });
    ch?.receive({
      type: STORAGE_QUOTA_WARNING,
      senderId: 'remote-tab-1',
      detail: { store: 'workout_sessions' },
    });

    expect(nutritionHandler).toHaveBeenCalledTimes(1);
    expect(progressHandler).toHaveBeenCalledTimes(1);
    expect(quotaHandler).toHaveBeenCalledWith({ store: 'workout_sessions' });
    // Receiving remote messages must never re-post them back to BroadcastChannel.
    expect(ch?.posted).toHaveLength(0);

    offNutrition();
    offProgress();
    offQuota();
  });

  it('ignores self-echo messages matching this tab senderId', () => {
    const { MockBroadcastChannel, instances } = createMockBroadcastChannel();
    vi.stubGlobal('BroadcastChannel', MockBroadcastChannel);

    const handler = vi.fn();
    const off = onTemplatesChanged(handler);

    emitTemplatesChanged();
    expect(handler).toHaveBeenCalledTimes(1);

    const ch = instances[0];
    const selfMessage = ch?.posted[0];
    expect(selfMessage).toBeDefined();

    // Simulate a BroadcastChannel echoing the tab's own message back to it.
    ch?.receive(selfMessage);
    expect(handler).toHaveBeenCalledTimes(1);

    off();
  });

  it('ignores unknown or malformed BroadcastChannel messages', () => {
    const { MockBroadcastChannel, instances } = createMockBroadcastChannel();
    vi.stubGlobal('BroadcastChannel', MockBroadcastChannel);

    const handler = vi.fn();
    const off = onWorkoutSaved(handler);
    const ch = instances[0];

    expect(() => {
      ch?.receive(null);
      ch?.receive(undefined);
      ch?.receive('WORKOUT_SAVED');
      ch?.receive({ type: 'UNKNOWN_EVENT', senderId: 'other-tab' });
      ch?.receive({ senderId: 'other-tab' });
    }).not.toThrow();

    expect(handler).not.toHaveBeenCalled();
    off();
  });

  it('falls back cleanly to in-tab delivery when BroadcastChannel is unavailable or throws', () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    const localHandler = vi.fn();
    const offLocal = onWorkoutSaved(localHandler);

    expect(() => emitWorkoutSaved()).not.toThrow();
    expect(localHandler).toHaveBeenCalledTimes(1);
    offLocal();

    class ThrowingBroadcastChannel {
      constructor() {
        throw new Error('BroadcastChannel disabled');
      }
    }
    vi.stubGlobal('BroadcastChannel', ThrowingBroadcastChannel);

    const fallbackHandler = vi.fn();
    const offFallback = onNutritionUpdated(fallbackHandler);

    expect(() => emitNutritionUpdated()).not.toThrow();
    expect(fallbackHandler).toHaveBeenCalledTimes(1);
    offFallback();
  });

  it('swallows postMessage errors without failing in-tab delivery', () => {
    class BrokenPostChannel {
      onmessage: ((event: MessageEvent) => void) | null = null;
      postMessage(): void {
        throw new DOMException('Channel is closed', 'InvalidStateError');
      }
      close(): void {}
    }
    vi.stubGlobal('BroadcastChannel', BrokenPostChannel);

    const handler = vi.fn();
    const off = onProgramProgressUpdated(handler);

    expect(() => emitProgramProgressUpdated()).not.toThrow();
    expect(handler).toHaveBeenCalledTimes(1);
    off();
  });
});
