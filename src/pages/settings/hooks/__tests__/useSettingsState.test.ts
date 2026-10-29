import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getNotificationConfig } from '../../../../services/notificationService';
import { useSettingsState } from '../useSettingsState';

// useSettingsState pulls workout knobs from SettingsContext — stub it so the
// hook can run without a provider tree.
vi.mock('../../../../contexts/SettingsContext', () => ({
  useSettings: () => ({
    settings: {
      darkMode: false,
      unitSystem: 'metric',
      workoutSettings: { defaultRestTime: 90, autoStartRest: true, hapticsEnabled: true },
    },
    updateSettings: vi.fn(),
    updateWorkoutSettings: vi.fn(),
  }),
}));

// The account email comes from the session AuthContext already holds.
let authUser: { id: string; email?: string } | null = null;
vi.mock('../../../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: authUser }),
}));

// Must stay unused: the email no longer waits on a separate session read.
const getCurrentUser = vi.hoisted(() => vi.fn().mockResolvedValue(null));
vi.mock('../../../../services/supabaseAuth', () => ({ getCurrentUser }));

// One body weight / one name (T-150): the stores the profile propagates into.
const syncProfileWeightToLatest = vi.hoisted(() =>
  vi.fn<[], Promise<number | null>>().mockResolvedValue(null)
);
vi.mock('../../../../services/bodyStatsService', () => ({ syncProfileWeightToLatest }));
const recordWeighInFromProfile = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('../../../../services/bodyWeightReader', () => ({
  isRecordableProfileWeight: (v: unknown) => typeof v === 'number' && v >= 30 && v <= 300,
  recordWeighInFromProfile,
}));
const fillDisplayNameOnce = vi.hoisted(() => vi.fn().mockResolvedValue(false));
const pushDisplayNameFromSettings = vi.hoisted(() => vi.fn().mockResolvedValue(true));
vi.mock('../../../../services/profile/displayNameSync', () => ({
  fillDisplayNameOnce,
  pushDisplayNameFromSettings,
}));

const UNIFIED_KEY = 'sparkos_notification_config';
const LEGACY_KEY = 'notification_settings';

describe('useSettingsState · toggleNotification (bug #1 wiring)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('persists toggles to the unified notificationService key, not the legacy key', async () => {
    // Arrange
    const { result } = renderHook(() => useSettingsState());
    expect(result.current.notificationConfig.prNotificationEnabled).toBe(true);

    // Act — turn the PR toggle off
    await act(async () => {
      await result.current.toggleNotification('prNotificationEnabled');
    });

    // Assert — state, unified storage key, and the service all agree
    expect(result.current.notificationConfig.prNotificationEnabled).toBe(false);
    expect(getNotificationConfig().prNotificationEnabled).toBe(false);
    expect(localStorage.getItem(UNIFIED_KEY)).toContain('"prNotificationEnabled":false');
    // The dead legacy key must no longer be written.
    expect(localStorage.getItem(LEGACY_KEY)).toBeNull();
  });

  it('enabling a reminder requests notification permission', async () => {
    // Arrange
    const requestPermission = vi.fn().mockResolvedValue('granted');
    vi.stubGlobal('Notification', {
      permission: 'default',
      requestPermission,
    });
    const { result } = renderHook(() => useSettingsState());

    // Act — turn the workout reminder on (default is off)
    await act(async () => {
      await result.current.toggleNotification('workoutReminderEnabled');
    });

    // Assert
    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(result.current.notificationConfig.workoutReminderEnabled).toBe(true);
    vi.unstubAllGlobals();
  });

  it('loads the saved profile from the user_profile localStorage key', async () => {
    // Arrange
    localStorage.setItem(
      'user_profile',
      JSON.stringify({ name: 'דנה', weight: 62, gender: 'female' })
    );

    // Act
    const { result } = renderHook(() => useSettingsState());

    // Assert — the new weight/gender fields hydrate from storage
    await waitFor(() => expect(result.current.profile.name).toBe('דנה'));
    expect(result.current.profile.weight).toBe(62);
    expect(result.current.profile.gender).toBe('female');
  });
});

describe('useSettingsState · account email', () => {
  beforeEach(() => {
    localStorage.clear();
    authUser = null;
    getCurrentUser.mockClear();
  });

  it('shows the signed-in email on the FIRST render, without a network round-trip', () => {
    // A slow server used to leave "לא מחוברים לחשבון" up until a session read
    // (which can refresh the token over the network) came back.
    authUser = { id: 'u1', email: 'lifter@example.com' };

    const { result } = renderHook(() => useSettingsState());

    expect(result.current.authEmail).toBe('lifter@example.com');
    expect(getCurrentUser).not.toHaveBeenCalled();
  });

  it('follows the session when it changes', () => {
    const { result, rerender } = renderHook(() => useSettingsState());
    expect(result.current.authEmail).toBeNull();

    authUser = { id: 'u2', email: 'new@example.com' };
    rerender();

    expect(result.current.authEmail).toBe('new@example.com');
  });
});

describe('useSettingsState · one body weight', () => {
  beforeEach(() => {
    localStorage.clear();
    authUser = null;
    syncProfileWeightToLatest.mockReset();
    syncProfileWeightToLatest.mockResolvedValue(null);
    recordWeighInFromProfile.mockClear();
  });

  it('shows the latest weigh-in in the weight row, not the stale profile weight', async () => {
    localStorage.setItem('user_profile', JSON.stringify({ name: 'דנה', weight: 85 }));
    syncProfileWeightToLatest.mockResolvedValue(78);

    const { result } = renderHook(() => useSettingsState());

    await waitFor(() => expect(result.current.profile.weight).toBe(78));
    // Loading is not an edit: no weigh-in is recorded for it.
    expect(recordWeighInFromProfile).not.toHaveBeenCalled();
  });

  it('editing the weight records a weigh-in', async () => {
    localStorage.setItem('user_profile', JSON.stringify({ name: 'דנה', weight: 85 }));
    const { result } = renderHook(() => useSettingsState());
    await waitFor(() => expect(result.current.profile.weight).toBe(85));

    act(() => result.current.commitProfile({ ...result.current.profile, weight: 83 }));

    expect(recordWeighInFromProfile).toHaveBeenCalledTimes(1);
    expect(recordWeighInFromProfile).toHaveBeenCalledWith(83);
    expect(JSON.parse(localStorage.getItem('user_profile') ?? '{}').weight).toBe(83);
  });

  it('a half-typed weight or an unrelated field change records nothing', async () => {
    localStorage.setItem('user_profile', JSON.stringify({ name: 'דנה', weight: 85 }));
    const { result } = renderHook(() => useSettingsState());
    await waitFor(() => expect(result.current.profile.weight).toBe(85));

    act(() => result.current.commitProfile({ ...result.current.profile, weight: 8 }));
    act(() => result.current.commitProfile({ ...result.current.profile, gender: 'female' }));

    expect(recordWeighInFromProfile).not.toHaveBeenCalled();
  });
});

describe('useSettingsState · one name', () => {
  beforeEach(() => {
    localStorage.clear();
    authUser = null;
    syncProfileWeightToLatest.mockResolvedValue(null);
    fillDisplayNameOnce.mockClear();
    pushDisplayNameFromSettings.mockClear();
  });

  it('a signed-in profile load runs the one-time display-name fill with the local name', async () => {
    authUser = { id: 'u1', email: 'dana@example.com' };
    localStorage.setItem('user_profile', JSON.stringify({ name: ' דנה ' }));

    renderHook(() => useSettingsState());

    await waitFor(() =>
      expect(fillDisplayNameOnce).toHaveBeenCalledWith({
        userId: 'u1',
        email: 'dana@example.com',
        localName: 'דנה',
      })
    );
  });

  it('a signed-in name edit updates the public display name too', async () => {
    authUser = { id: 'u1', email: 'dana@example.com' };
    localStorage.setItem('user_profile', JSON.stringify({ name: 'דנה' }));
    const { result } = renderHook(() => useSettingsState());
    await waitFor(() => expect(result.current.profile.name).toBe('דנה'));

    act(() => result.current.commitProfile({ ...result.current.profile, name: 'דנה כהן' }));

    expect(pushDisplayNameFromSettings).toHaveBeenCalledWith({
      userId: 'u1',
      localName: 'דנה כהן',
    });
  });

  it('a guest keeps only the local name: no fill, no push', async () => {
    localStorage.setItem('user_profile', JSON.stringify({ name: 'דנה' }));
    const { result } = renderHook(() => useSettingsState());
    await waitFor(() => expect(result.current.profile.name).toBe('דנה'));

    act(() => result.current.commitProfile({ ...result.current.profile, name: 'דנה כהן' }));

    expect(JSON.parse(localStorage.getItem('user_profile') ?? '{}').name).toBe('דנה כהן');
    expect(fillDisplayNameOnce).not.toHaveBeenCalled();
    expect(pushDisplayNameFromSettings).not.toHaveBeenCalled();
  });
});
