import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COACH_WORKSPACE_CHANGED_EVENT,
  COACH_WORKSPACE_STORAGE_KEY,
  isCoachWorkspaceEnabled,
  setCoachWorkspaceEnabled,
  useCoachWorkspaceEnabled,
} from '../coachWorkspacePrefs';

describe('coachWorkspacePrefs', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('defaults to false (Personal-First Solo Mode) when storage is empty', () => {
    expect(isCoachWorkspaceEnabled()).toBe(false);
  });

  it('persists true/false values and dispatches COACH_WORKSPACE_CHANGED_EVENT', () => {
    const listener = vi.fn();
    window.addEventListener(COACH_WORKSPACE_CHANGED_EVENT, listener);

    try {
      setCoachWorkspaceEnabled(true);
      expect(localStorage.getItem(COACH_WORKSPACE_STORAGE_KEY)).toBe('true');
      expect(isCoachWorkspaceEnabled()).toBe(true);
      expect(listener).toHaveBeenCalledTimes(1);

      setCoachWorkspaceEnabled(false);
      expect(localStorage.getItem(COACH_WORKSPACE_STORAGE_KEY)).toBe('false');
      expect(isCoachWorkspaceEnabled()).toBe(false);
      expect(listener).toHaveBeenCalledTimes(2);
    } finally {
      window.removeEventListener(COACH_WORKSPACE_CHANGED_EVENT, listener);
    }
  });

  it('treats unexpected stored strings as false', () => {
    localStorage.setItem(COACH_WORKSPACE_STORAGE_KEY, '1');
    expect(isCoachWorkspaceEnabled()).toBe(false);
  });

  it('degrades safely to false when localStorage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });

    expect(isCoachWorkspaceEnabled()).toBe(false);
    expect(() => setCoachWorkspaceEnabled(true)).not.toThrow();
  });

  it('updates useCoachWorkspaceEnabled subscribers on same-tab changes and storage events', () => {
    const { result } = renderHook(() => useCoachWorkspaceEnabled());
    expect(result.current).toBe(false);

    act(() => {
      setCoachWorkspaceEnabled(true);
    });
    expect(result.current).toBe(true);

    act(() => {
      localStorage.setItem(COACH_WORKSPACE_STORAGE_KEY, 'false');
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: COACH_WORKSPACE_STORAGE_KEY,
          newValue: 'false',
        })
      );
    });
    expect(result.current).toBe(false);

    // Unrelated storage key changes should not break state
    act(() => {
      localStorage.setItem(COACH_WORKSPACE_STORAGE_KEY, 'true');
      window.dispatchEvent(new StorageEvent('storage', { key: 'unrelated_key', newValue: 'x' }));
    });
    expect(result.current).toBe(false);

    // Storage clear (key === null) refreshes the hook snapshot
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: null }));
    });
    expect(result.current).toBe(true);
  });
});
