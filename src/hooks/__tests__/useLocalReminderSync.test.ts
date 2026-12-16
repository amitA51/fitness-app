import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  native: false,
  syncReminders: vi.fn(async () => undefined),
  workoutListener: null as null | (() => void),
}));

vi.mock('../../utils/platform', () => ({
  isNativePlatform: () => mocks.native,
}));
vi.mock('../../services/localRemindersSync', () => ({
  syncReminders: () => mocks.syncReminders(),
}));
vi.mock('../../services/dataEvents', () => ({
  onWorkoutSaved: (cb: () => void) => {
    mocks.workoutListener = cb;
    return () => {
      if (mocks.workoutListener === cb) mocks.workoutListener = null;
    };
  },
}));

import { useLocalReminderSync } from '../useLocalReminderSync';

describe('useLocalReminderSync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.native = false;
    mocks.workoutListener = null;
  });

  it('no-ops on web without loading localRemindersSync or attaching workout listeners', async () => {
    renderHook(() => useLocalReminderSync());
    await act(async () => {});

    expect(mocks.syncReminders).not.toHaveBeenCalled();
    expect(mocks.workoutListener).toBeNull();
  });

  it('dynamically runs syncReminders on native mount and workout save', async () => {
    mocks.native = true;
    renderHook(() => useLocalReminderSync());
    await act(async () => {});

    expect(mocks.syncReminders).toHaveBeenCalledTimes(1);
    expect(mocks.workoutListener).not.toBeNull();

    await act(async () => {
      mocks.workoutListener?.();
    });
    expect(mocks.syncReminders).toHaveBeenCalledTimes(2);
  });
});
