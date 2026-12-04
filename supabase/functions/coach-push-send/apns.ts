// ============================================================================
// coach-push-send — the iPhone notice for a coach <-> trainee message.
// ----------------------------------------------------------------------------
// The APNs transport (secrets, ES256 provider token, POST to Apple, dead-token
// cleanup) lives in ../_shared/apns.ts and is shared with reminders-dispatch.
// This file only chooses the FIXED words Apple sees for a message push.
//
// PRIVACY: the alert only says that something arrived and from which side
// ("הודעה חדשה מהמאמן"). No message text, no names. The caller's title/body
// never reach this module.
// ============================================================================

import { type ApnsPayload, buildContentFreePayload } from '../_shared/apns.ts';
import type { PushDirection } from './policy.ts';

/** The only words Apple ever sees. Fixed strings: nothing from the caller. */
export const APNS_ALERT_TEXT: Record<PushDirection, { conversation: string; other: string }> = {
  coach_to_client: { conversation: 'הודעה חדשה מהמאמן', other: 'עדכון חדש מהמאמן' },
  client_to_coach: { conversation: 'הודעה חדשה מהמתאמן', other: 'עדכון חדש מהמתאמן' },
  self: { conversation: 'יש לכם הודעה חדשה', other: 'יש לכם עדכון חדש' },
};

/** A 1:1 thread (/coach/messages/:id, /my-coach/messages/:id) or a group chat. */
const isConversationPath = (url: string): boolean =>
  /\/messages\/[^/]+$/.test(url) || /\/groups\/[^/]+\/chat$/.test(url);

export function buildApnsPayload(direction: PushDirection, url: string): ApnsPayload {
  const text = APNS_ALERT_TEXT[direction];
  return buildContentFreePayload(
    isConversationPath(url) ? text.conversation : text.other,
    url,
    url
  );
}
