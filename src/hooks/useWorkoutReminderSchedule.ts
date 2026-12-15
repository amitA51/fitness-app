import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { requestReminderPermission, syncReminders } from '../services/localRemindersSync';
import type { NotificationConfig } from '../services/notificationService';
import { saveNotificationConfig } from '../services/notificationService';

const HH_MM = /^(\d{2}):(\d{2})$/;

export interface WorkoutReminderSchedule {
  days: number[];
  time: string;
  /** True once the OS refused permission, so the UI can say how to fix it. */
  permissionDenied: boolean;
  toggleDay: (day: number) => void;
  setTime: (time: string) => void;
  /**
   * Asks for permission. Returns false only when the OS refused — the caller must
   * then leave the toggle OFF. On web there is nothing to ask and the choice is
   * still saved, so this returns true.
   */
  requestEnable: () => Promise<boolean>;
  /** Re-hand the plan to the device after the enabled flag changed. */
  resync: () => void;
}

/**
 * Owns the day/time half of the workout reminder, which has no UI elsewhere.
 *
 * `config` is the source of truth for the initial values; every write goes back
 * to that SAME `NotificationConfig` in localStorage (the one the toggle writes
 * and the on-device scheduler reads) and immediately re-hands the plan to the
 * device. Only day and time are held locally, because nothing outside this UI
 * ever changes them.
 */
export function useWorkoutReminderSchedule(config: NotificationConfig): WorkoutReminderSchedule {
  const [days, setDays] = useState<number[]>(config.workoutReminderDays);
  const [time, setTimeState] = useState<string>(config.workoutReminderTime);
  const [permissionDenied, setPermissionDenied] = useState(false);

  const daysRef = useRef(days);
  daysRef.current = days;
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const toggleDay = useCallback((day: number) => {
    const current = daysRef.current;
    const next = current.includes(day)
      ? current.filter((existing) => existing !== day)
      : [...current, day].sort((a, b) => a - b);
    daysRef.current = next;
    setDays(next);
    saveNotificationConfig({ workoutReminderDays: next });
    void syncReminders();
  }, []);

  const setTime = useCallback((value: string) => {
    setTimeState(value);
    // A native time input reports '' while the user is clearing it — keep that on
    // screen but never persist it, or the stored schedule loses its time.
    if (!HH_MM.test(value)) return;
    saveNotificationConfig({ workoutReminderTime: value });
    void syncReminders();
  }, []);

  const requestEnable = useCallback(async () => {
    const result = await requestReminderPermission();
    const denied = result === 'denied';
    if (isMountedRef.current) {
      setPermissionDenied(denied);
    }
    return !denied;
  }, []);

  const resync = useCallback(() => {
    void syncReminders();
  }, []);

  return useMemo(
    () => ({ days, time, permissionDenied, toggleDay, setTime, requestEnable, resync }),
    [days, time, permissionDenied, toggleDay, setTime, requestEnable, resync]
  );
}
