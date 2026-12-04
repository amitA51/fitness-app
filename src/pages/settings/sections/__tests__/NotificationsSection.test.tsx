// ============================================================================
// NotificationsSection — the 'תזכורת אימון' schedule UI
// ============================================================================
// The toggle used to be cosmetic: nothing scheduled anything, and there was no
// day/time UI at all. These tests pin the three things that make it real:
//   1. the day/time controls appear only when reminders are ON, and every change
//      lands in the SAME NotificationConfig the device scheduler reads;
//   2. permission is requested at the moment of turning reminders on — and a
//      refusal leaves the toggle OFF instead of saving a promise we cannot keep;
//   3. every chip is a 44px target with a Hebrew accessible name.
// ============================================================================

import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NotificationConfig } from '../../../../services/notificationService';
import { getNotificationConfig } from '../../../../services/notificationService';
import { NotificationsSection } from '../NotificationsSection';

const requestReminderPermission = vi.fn(
  async (): Promise<'granted' | 'denied' | 'unsupported'> => 'granted'
);
const syncReminders = vi.fn(async () => {});
vi.mock('../../../../services/localRemindersSync', () => ({
  requestReminderPermission: () => requestReminderPermission(),
  syncReminders: () => syncReminders(),
}));

// The real push service reaches for a service worker and a VAPID key.
const push = vi.hoisted(() => ({ supported: false }));
vi.mock('../../../../services/coach/pushService', () => ({
  isPushSupported: () => push.supported,
}));

// iPhone push (APNs). The real module reaches for the Capacitor plugin.
const iphone = vi.hoisted(() => ({
  platform: false,
  status: 'off' as 'unsupported' | 'blocked' | 'on' | 'off',
  getNativePushStatus: vi.fn(),
  acceptPushRationale: vi.fn(),
  disableNativePush: vi.fn(),
}));
vi.mock('../../../../services/push/nativePush', () => ({
  isNativePushPlatform: () => iphone.platform,
  getNativePushStatus: () => iphone.getNativePushStatus(),
  acceptPushRationale: () => iphone.acceptPushRationale(),
  disableNativePush: () => iphone.disableNativePush(),
}));

const config = (overrides: Partial<NotificationConfig> = {}): NotificationConfig => ({
  workoutReminderEnabled: true,
  workoutReminderTime: '18:00',
  workoutReminderDays: [0, 1],
  missedWorkoutAlertDays: 3,
  lastNudgeScheduledAt: null,
  nutritionReminderEnabled: false,
  nutritionReminderTimes: [],
  prNotificationEnabled: true,
  ...overrides,
});

const renderSection = (overrides: Partial<NotificationConfig> = {}, signedIn = false) => {
  const toggleNotification = vi.fn();
  render(
    <NotificationsSection
      notificationConfig={config(overrides)}
      toggleNotification={toggleNotification}
      notificationsSaved={false}
      pushEnabled={false}
      togglePush={async () => {}}
      signedIn={signedIn}
    />
  );
  return { toggleNotification };
};

beforeEach(() => {
  localStorage.clear();
  push.supported = false;
  iphone.platform = false;
  iphone.status = 'off';
  iphone.getNativePushStatus.mockReset().mockImplementation(async () => iphone.status);
  iphone.acceptPushRationale.mockReset().mockResolvedValue({ ok: true });
  iphone.disableNativePush.mockReset().mockResolvedValue(undefined);
  requestReminderPermission.mockReset();
  requestReminderPermission.mockResolvedValue('granted');
  syncReminders.mockClear();
});

// T-167: on the iPhone app there is no Web Push, so the row above never shows
// there. A user who said "לא עכשיו" on the in-app card had no way back.
describe('NotificationsSection · iPhone push switch', () => {
  const SWITCH = { name: 'התראות בזמן אמת' };

  it('is absent outside the iPhone app, even signed in', () => {
    iphone.platform = false;
    renderSection({}, true);
    expect(screen.queryByRole('switch', SWITCH)).toBeNull();
    expect(iphone.getNativePushStatus).not.toHaveBeenCalled();
  });

  it('is absent for a guest in the iPhone app', () => {
    iphone.platform = true;
    renderSection({}, false);
    expect(screen.queryByRole('switch', SWITCH)).toBeNull();
    expect(iphone.getNativePushStatus).not.toHaveBeenCalled();
  });

  it('is absent when the plugin is missing (status unsupported)', async () => {
    iphone.platform = true;
    iphone.status = 'unsupported';
    renderSection({}, true);
    await waitFor(() => expect(iphone.getNativePushStatus).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByRole('switch', SWITCH)).toBeNull();
  });

  it('after "not now": off, and turning it on runs the card accept path', async () => {
    iphone.platform = true;
    iphone.status = 'off';
    renderSection({}, true);

    const sw = await screen.findByRole('switch', SWITCH);
    expect(sw).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(sw);

    expect(iphone.acceptPushRationale).toHaveBeenCalledTimes(1);
    expect(iphone.disableNativePush).not.toHaveBeenCalled();
    expect(await screen.findByRole('switch', SWITCH)).toHaveAttribute('aria-checked', 'true');
  });

  it('when on, turning it off removes this device', async () => {
    iphone.platform = true;
    iphone.status = 'on';
    renderSection({}, true);

    const sw = await screen.findByRole('switch', SWITCH);
    expect(sw).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(sw);

    expect(iphone.disableNativePush).toHaveBeenCalledTimes(1);
    expect(iphone.acceptPushRationale).not.toHaveBeenCalled();
    expect(await screen.findByRole('switch', SWITCH)).toHaveAttribute('aria-checked', 'false');
  });

  it('explains where to allow them when iOS Settings blocks notifications', async () => {
    iphone.platform = true;
    iphone.status = 'blocked';
    renderSection({ workoutReminderEnabled: false }, true);

    expect(await screen.findByRole('alert')).toHaveTextContent('ההתראות חסומות באייפון');
    expect(screen.getByRole('switch', SWITCH)).toHaveAttribute('aria-checked', 'false');
  });

  it('a refusal at the iOS prompt leaves it off and explains why', async () => {
    iphone.platform = true;
    iphone.acceptPushRationale.mockResolvedValue({ ok: false, error: 'denied' });
    renderSection({ workoutReminderEnabled: false }, true);

    await userEvent.click(await screen.findByRole('switch', SWITCH));

    expect(await screen.findByRole('alert')).toHaveTextContent('ההתראות חסומות באייפון');
    expect(screen.getByRole('switch', SWITCH)).toHaveAttribute('aria-checked', 'false');
  });

  it('a failed save leaves it off with a retry hint', async () => {
    iphone.platform = true;
    iphone.acceptPushRationale.mockResolvedValue({ ok: false, error: 'save_failed' });
    renderSection({ workoutReminderEnabled: false }, true);

    await userEvent.click(await screen.findByRole('switch', SWITCH));

    expect(await screen.findByRole('alert')).toHaveTextContent('בדקו את החיבור ונסו שוב');
    expect(screen.getByRole('switch', SWITCH)).toHaveAttribute('aria-checked', 'false');
  });

  it('never shows next to the browser row', () => {
    iphone.platform = true;
    push.supported = true;
    renderSection({}, true);
    expect(screen.getAllByRole('switch', SWITCH)).toHaveLength(1);
    expect(iphone.getNativePushStatus).not.toHaveBeenCalled();
  });
});

// T-142: the coach-push row used to render for everyone. A guest's tap could
// only fail (push_subscriptions is per account), and in the Android / iOS
// shells — no PushManager in the WebView — it was a permanently disabled
// switch blaming "the browser". It now renders only where it can work.
describe('NotificationsSection · coach push row', () => {
  it('is absent for a guest even where Web Push exists', () => {
    push.supported = true;
    renderSection({}, false);

    expect(screen.queryByRole('switch', { name: 'התראות בזמן אמת' })).toBeNull();
  });

  it('is absent, not disabled, where Web Push does not exist', () => {
    push.supported = false;
    renderSection({}, true);

    expect(screen.queryByRole('switch', { name: 'התראות בזמן אמת' })).toBeNull();
    expect(screen.queryByText('הדפדפן לא תומך בהתראות')).toBeNull();
  });

  it('renders an enabled switch for a signed-in account with Web Push', () => {
    push.supported = true;
    renderSection({}, true);

    const sw = screen.getByRole('switch', { name: 'התראות בזמן אמת' });
    expect(sw).not.toBeDisabled();
  });
});

describe('NotificationsSection · PR toggle', () => {
  it('has a Hebrew-only label and toggles prNotificationEnabled', async () => {
    const { toggleNotification } = renderSection();

    await userEvent.click(screen.getByRole('switch', { name: 'התראה על שיא אישי' }));

    expect(toggleNotification).toHaveBeenCalledWith('prNotificationEnabled');
    expect(screen.queryByText(/PR/)).toBeNull();
  });
});

describe('NotificationsSection · reminder schedule', () => {
  it('hides the day and time controls while reminders are off', () => {
    renderSection({ workoutReminderEnabled: false });

    expect(screen.queryByRole('group', { name: 'ימי תזכורת' })).toBeNull();
    expect(screen.queryByLabelText('שעת התזכורת')).toBeNull();
  });

  it('renders seven day chips, Sunday first, 44px tall, on ONE seven-column row', () => {
    renderSection();

    const group = screen.getByRole('group', { name: 'ימי תזכורת' });
    const chips = within(group).getAllByRole('button');
    expect(chips).toHaveLength(7);
    expect(chips.map((chip) => chip.getAttribute('aria-label'))).toEqual([
      'יום ראשון',
      'יום שני',
      'יום שלישי',
      'יום רביעי',
      'יום חמישי',
      'יום שישי',
      'שבת',
    ]);
    // Seven 44px-wide chips do not fit a 390px card, and a wrapping row left
    // Saturday alone on a second line. One equal-column row is the platform's
    // own weekday pattern (Android Clock): each chip takes 1/7 of the row
    // (~40px, well over the 24px WCAG 2.5.8 floor) at the full 44px height.
    expect(group.style.gridTemplateColumns).toBe('repeat(7, minmax(0, 1fr))');
    for (const chip of chips) {
      expect(chip.style.minHeight).toBe('44px');
    }
  });

  it('marks the stored days as pressed and the rest as not', () => {
    renderSection({ workoutReminderDays: [0, 1] });

    expect(screen.getByRole('button', { name: 'יום ראשון' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: 'יום שלישי' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
  });

  it('persists a day into the shared NotificationConfig and resyncs the device', async () => {
    renderSection({ workoutReminderDays: [0, 1] });

    await userEvent.click(screen.getByRole('button', { name: 'יום שלישי' }));

    expect(getNotificationConfig().workoutReminderDays).toEqual([0, 1, 2]);
    expect(syncReminders).toHaveBeenCalled();
  });

  it('removes a day that was already chosen', async () => {
    renderSection({ workoutReminderDays: [0, 1] });

    await userEvent.click(screen.getByRole('button', { name: 'יום שני' }));

    expect(getNotificationConfig().workoutReminderDays).toEqual([0]);
  });

  it('persists the reminder time', () => {
    renderSection();

    fireEvent.change(screen.getByLabelText('שעת התזכורת'), { target: { value: '19:30' } });

    expect(getNotificationConfig().workoutReminderTime).toBe('19:30');
    expect(syncReminders).toHaveBeenCalled();
  });

  it('does not persist a half-cleared time', () => {
    renderSection();

    fireEvent.change(screen.getByLabelText('שעת התזכורת'), { target: { value: '' } });

    expect(localStorage.getItem('sparkos_notification_config')).toBeNull();
  });
});

describe('NotificationsSection · permission', () => {
  it('asks for permission only when turning reminders ON', async () => {
    const { toggleNotification } = renderSection({ workoutReminderEnabled: false });

    await userEvent.click(screen.getByRole('switch', { name: 'תזכורת אימון' }));

    expect(requestReminderPermission).toHaveBeenCalledTimes(1);
    expect(toggleNotification).toHaveBeenCalledWith('workoutReminderEnabled');
  });

  it('does not ask again when turning reminders OFF', async () => {
    const { toggleNotification } = renderSection({ workoutReminderEnabled: true });

    await userEvent.click(screen.getByRole('switch', { name: 'תזכורת אימון' }));

    expect(requestReminderPermission).not.toHaveBeenCalled();
    expect(toggleNotification).toHaveBeenCalledWith('workoutReminderEnabled');
  });

  it('leaves the toggle OFF and explains itself when the OS refuses', async () => {
    requestReminderPermission.mockResolvedValue('denied');
    const { toggleNotification } = renderSection({ workoutReminderEnabled: false });

    await userEvent.click(screen.getByRole('switch', { name: 'תזכורת אימון' }));

    expect(toggleNotification).not.toHaveBeenCalled();
    expect(await screen.findByRole('alert')).toHaveTextContent('ההתראות חסומות');
  });
});
