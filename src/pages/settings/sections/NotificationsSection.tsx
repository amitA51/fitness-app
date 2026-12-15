import { Bell } from 'lucide-react';
import type React from 'react';
import { useEffect, useState } from 'react';
import { SettingsCard } from '../../../components/ui/SettingsCard';
import { SettingsRow } from '../../../components/ui/SettingsRow';
import { SectionLabel } from '../../../components/ui/SettingsSectionLabel';
import { SettingsToggle } from '../../../components/ui/SettingsToggle';
import { useWorkoutReminderSchedule } from '../../../hooks/useWorkoutReminderSchedule';
import { isPushSupported } from '../../../services/coach/pushService';
import type { NotificationConfig } from '../../../services/notificationService';
import {
  type NativePushStatus,
  acceptPushRationale,
  disableNativePush,
  getNativePushStatus,
  isNativePushPlatform,
} from '../../../services/push/nativePush';
import { isNativePlatform } from '../../../utils/platform';
import { Divider } from '../components/Divider';
import { SavedIndicator } from '../components/SavedIndicator';

interface Props {
  notificationConfig: NotificationConfig;
  toggleNotification: (key: keyof NotificationConfig) => void;
  notificationsSaved: boolean;
  pushEnabled: boolean;
  togglePush: () => Promise<void>;
  /**
   * Signed in to a real account. Coach push is stored server-side per user
   * (`push_subscriptions`), so for a guest `subscribeToPush` can only fail.
   */
  signedIn?: boolean;
}

/** Sunday first — the Israeli week. `value` is the NotificationConfig day index. */
const REMINDER_DAYS: ReadonlyArray<{ value: number; short: string; label: string }> = [
  { value: 0, short: 'א', label: 'יום ראשון' },
  { value: 1, short: 'ב', label: 'יום שני' },
  { value: 2, short: 'ג', label: 'יום שלישי' },
  { value: 3, short: 'ד', label: 'יום רביעי' },
  { value: 4, short: 'ה', label: 'יום חמישי' },
  { value: 5, short: 'ו', label: 'יום שישי' },
  { value: 6, short: 'ש', label: 'שבת' },
];

export function NotificationsSection({
  notificationConfig,
  toggleNotification,
  notificationsSaved,
  pushEnabled,
  togglePush,
  signedIn = false,
}: Props) {
  // The coach-push row renders only where it can work: a signed-in account on
  // a runtime with Web Push. It used to render everywhere — for a guest the tap
  // failed with a generic toast, and in the Android / iOS shells (no
  // PushManager in the WebView) it was a permanently disabled switch telling a
  // phone user their "browser" was the problem.
  const showPush = signedIn && isPushSupported();
  // The iPhone app has no Web Push (no PushManager in WKWebView); it gets its
  // own APNs switch instead. Signed-in only: the device row is per account.
  const showNativePush = signedIn && !showPush && isNativePushPlatform();

  const schedule = useWorkoutReminderSchedule(notificationConfig);
  const remindersOn = notificationConfig.workoutReminderEnabled;
  const native = isNativePlatform();

  // Permission is asked here and only here — the moment the user turns reminders
  // on. If the OS refuses, the toggle is never flipped.
  const onToggleReminders = async () => {
    if (!remindersOn && !(await schedule.requestEnable())) return;
    await toggleNotification('workoutReminderEnabled');
    schedule.resync();
  };

  return (
    <div className="mb-5">
      <SectionLabel trailing={<SavedIndicator saved={notificationsSaved} />}>התראות</SectionLabel>
      <SettingsCard>
        {/* Gates the missed-workout alert (checkMissedWorkouts) AND the on-device
            schedule (services/localRemindersSync). The nutrition-reminder toggle
            was removed — no scheduler exists, so it did nothing. */}
        <SettingsRow
          icon={<Bell size={15} aria-hidden="true" />}
          label="תזכורת אימון"
          divider={true}
        >
          <SettingsToggle checked={remindersOn} onChange={onToggleReminders} label="תזכורת אימון" />
        </SettingsRow>

        {/* Sits OUTSIDE the enabled-only block on purpose: when the OS refuses,
            the toggle stays off and this is the only thing that explains why. */}
        {schedule.permissionDenied && (
          <div className="px-4 pb-3 pt-1">
            <span
              role="alert"
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: '13px',
                color: 'var(--fs-muted)',
                display: 'block',
              }}
            >
              ההתראות חסומות. אפשר לאשר אותן בהגדרות המכשיר, במסך ההתראות של האפליקציה.
            </span>
          </div>
        )}

        {remindersOn && (
          <>
            <div className="px-4 pb-4">
              <span
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: '13px',
                  color: 'var(--fs-muted)',
                  display: 'block',
                  marginBottom: '10px',
                }}
              >
                {native
                  ? 'התזכורת נשלחת מהמכשיר עצמו, גם כשהאפליקציה סגורה.'
                  : 'ההגדרה נשמרת, אך התזכורות עצמן נשלחות רק באפליקציה לאנדרואיד.'}
              </span>

              {/* One row of seven equal columns: at 390px a wrapping flex row left
                  Saturday alone on a second line. */}
              <div
                className="grid gap-1.5"
                style={{ gridTemplateColumns: 'repeat(7, minmax(0, 1fr))' }}
                role="group"
                aria-label="ימי תזכורת"
              >
                {REMINDER_DAYS.map((day) => {
                  const active = schedule.days.includes(day.value);
                  return (
                    <button
                      type="button"
                      key={day.value}
                      aria-pressed={active}
                      aria-label={day.label}
                      onClick={() => schedule.toggleDay(day.value)}
                      className="focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:outline-none active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,color,border-color,transform] duration-150"
                      style={{
                        minHeight: '44px',
                        fontFamily: 'var(--font-body)',
                        fontSize: '15px',
                        fontWeight: 600,
                        borderRadius: 12,
                        cursor: 'pointer',
                        border: active
                          ? '1px solid var(--fs-edge)'
                          : '1px solid var(--color-border-strong)',
                        // The SELECTION pair, identical to the rest-time chips in
                        // WorkoutPrefsSection one card above — a chip is a
                        // selection, not a call to action, so it must not wear the
                        // mint action fill.
                        ...(active
                          ? { background: 'var(--nav-pill-bg)', color: 'var(--nav-pill-text)' }
                          : { background: 'transparent', color: 'var(--fs-ink)' }),
                      }}
                    >
                      {day.short}
                    </button>
                  );
                })}
              </div>
            </div>

            <Divider />

            <SettingsRow
              icon={<Bell size={15} aria-hidden="true" />}
              label="שעת התזכורת"
              divider={true}
            >
              <input
                type="time"
                dir="ltr"
                value={schedule.time}
                aria-label="שעת התזכורת"
                onChange={(event) => schedule.setTime(event.target.value)}
                className="focus-ring"
                style={{
                  minHeight: '44px',
                  padding: '0 12px',
                  fontFamily: 'var(--font-mono)',
                  fontSize: '15px',
                  borderRadius: 12,
                  border: '1px solid var(--color-border-strong)',
                  background: 'var(--fs-surface-2)',
                  color: 'var(--fs-ink)',
                }}
              />
            </SettingsRow>
          </>
        )}

        <SettingsRow
          icon={<Bell size={15} aria-hidden="true" />}
          label="התראה על שיא אישי"
          divider={showPush || showNativePush}
        >
          <SettingsToggle
            checked={notificationConfig.prNotificationEnabled}
            onChange={() => toggleNotification('prNotificationEnabled')}
            label="התראה על שיא אישי"
          />
        </SettingsRow>

        {showPush && (
          <RealtimePushRow
            hint="הודעות ושיוכים מהמאמן גם כשהאפליקציה סגורה"
            checked={pushEnabled}
            onChange={togglePush}
          />
        )}

        {showNativePush && <IphonePushRow />}
      </SettingsCard>
    </div>
  );
}

const HINT_STYLE = {
  fontFamily: 'var(--font-body)',
  fontSize: '13px',
  color: 'var(--fs-muted)',
  display: 'block',
} as const;

/** The two-line "התראות בזמן אמת" row: browser Web Push, or the iPhone app. */
function RealtimePushRow({
  hint,
  checked,
  onChange,
  disabled = false,
  children,
}: {
  hint: string;
  checked: boolean;
  onChange: () => void | Promise<void>;
  disabled?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col">
      <div className="flex items-start gap-3 ps-4 pe-4 py-3.5 min-h-[52px]">
        <div
          className="w-8 h-8 flex items-center justify-center shrink-0 mt-0.5"
          style={{
            background: 'var(--fs-surface-2)',
            color: 'var(--fs-heading)',
            border: '1px solid var(--color-border)',
            borderRadius: 12,
          }}
        >
          <Bell size={15} aria-hidden="true" />
        </div>
        <div className="flex-1 min-w-0">
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: '15px',
              fontWeight: 500,
              color: 'var(--fs-ink)',
              display: 'block',
            }}
          >
            התראות בזמן אמת
          </span>
          <span style={{ ...HINT_STYLE, marginTop: '2px' }}>{hint}</span>
        </div>
        <div className="shrink-0 self-center">
          <SettingsToggle
            checked={checked}
            onChange={() => void onChange()}
            label="התראות בזמן אמת"
            disabled={disabled}
          />
        </div>
      </div>
      {children}
    </div>
  );
}

/**
 * The iPhone app's switch (APNs, services/push/nativePush). Without it, a user
 * who answered "לא עכשיו" on the in-app card had no way back. On = the card's
 * own accept path (iOS prompt the first time, then register this device); off
 * = this device is removed from the server's list.
 */
function IphonePushRow() {
  const [status, setStatus] = useState<NativePushStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    void getNativePushStatus().then((next) => {
      if (alive) setStatus(next);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (status === null || status === 'unsupported') return null;
  const on = status === 'on';

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      if (on) {
        await disableNativePush();
        setStatus('off');
        return;
      }
      const result = await acceptPushRationale();
      if (result.ok) setStatus('on');
      else if (result.error === 'denied') setStatus('blocked');
      else setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <RealtimePushRow
      hint="נעדכן אתכם כשמגיעה הודעה או תזכורת, גם כשהאפליקציה סגורה. ההתראה לא מציגה את התוכן."
      checked={on}
      onChange={toggle}
      disabled={busy}
    >
      {(status === 'blocked' || failed) && (
        <div className="ps-4 pe-4 pb-3">
          <span role="alert" style={HINT_STYLE}>
            {status === 'blocked'
              ? 'ההתראות חסומות באייפון. אפשר לאשר אותן בהגדרות המכשיר, במסך ההתראות של האפליקציה.'
              : 'ההפעלה לא הצליחה. בדקו את החיבור ונסו שוב.'}
          </span>
        </div>
      )}
    </RealtimePushRow>
  );
}
