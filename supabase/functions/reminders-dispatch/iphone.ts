// ============================================================================
// reminders-dispatch — a due coach reminder on the trainee's iPhone (APNs).
// ----------------------------------------------------------------------------
// Pure (no Deno globals, no Supabase client): index.ts injects the device
// lookup, fetch and the delete, so this is unit-tested from
// src/services/push/__tests__/remindersDispatchApns.test.ts.
//
// PRIVACY: the coach's reminder title and body NEVER reach Apple. This module
// does not even receive them; the alert is one fixed sentence. The trainee
// reads the reminder itself in the app. Web Push (encrypted end to end) keeps
// carrying title/body as before, in index.ts.
// ============================================================================

import {
  type ApnsConfig,
  type ApnsDevice,
  type ApnsPayload,
  type ApnsSendDeps,
  type ApnsSendOutcome,
  buildContentFreePayload,
  sendApnsToDevices,
} from '../_shared/apns.ts';

/** The only words Apple ever sees for a reminder. */
export const REMINDER_ALERT_TEXT = 'תזכורת מהמאמן';
/** Where the tap lands: the trainee's coach screen, which lists reminders. */
export const REMINDER_URL = '/my-coach';
/** Notification Center groups every coach reminder in one stack. */
export const REMINDER_THREAD_ID = 'coach-reminders';

export function buildReminderApnsPayload(): ApnsPayload {
  return buildContentFreePayload(REMINDER_ALERT_TEXT, REMINDER_URL, REMINDER_THREAD_ID);
}

export interface ReminderIphoneDeps extends ApnsSendDeps {
  /** iOS push_devices rows of these users (service role). */
  listDevices: (userIds: readonly string[]) => Promise<{
    devices: ApnsDevice[];
    error: string | null;
  }>;
}

export interface ReminderIphoneOutcome extends ApnsSendOutcome {
  /** The device read failed; nothing was sent to Apple. */
  readError: string | null;
}

/** Sends the fixed reminder notice to every iPhone of the reminder's targets. */
export async function sendReminderToIphones(
  targets: readonly string[],
  config: ApnsConfig,
  deps: ReminderIphoneDeps
): Promise<ReminderIphoneOutcome> {
  const empty: ReminderIphoneOutcome = {
    sent: 0,
    failed: 0,
    removedIds: [],
    reasons: [],
    readError: null,
  };
  if (targets.length === 0) return empty;
  const { devices, error } = await deps.listDevices(targets);
  if (error) return { ...empty, readError: error };
  if (devices.length === 0) return empty;
  const outcome = await sendApnsToDevices(devices, buildReminderApnsPayload(), config, deps);
  return { ...outcome, readError: null };
}
