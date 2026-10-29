// ============================================================================
// coach-push-send — who may push to whom (pure, no Deno globals, unit-tested
// from src/services/push/__tests__/coachPushPolicy.test.ts).
// ----------------------------------------------------------------------------
// Allowed:
//   * self            — a user notifying their own devices;
//   * coach_to_client — the caller is an ACTIVE coach of the target;
//   * client_to_coach — the caller is an ACTIVE client of the target (a trainee
//     answering their coach). Before batch 49 this direction was refused with
//     403, so a trainee's reply never reached the coach's closed app.
// Anything else is forbidden. A failed link lookup is "unavailable", never a
// silent yes or no: the caller fails closed.
// ============================================================================

export type PushDirection = 'self' | 'coach_to_client' | 'client_to_coach';

/** Is there an ACTIVE coach_clients row with this coach and this client? */
export type ActiveLinkLookup = (
  coachId: string,
  clientId: string
) => Promise<{ active: boolean; error: string | null }>;

export type PushAuthorization =
  | { ok: true; direction: PushDirection }
  | { ok: false; error: 'forbidden' | 'unavailable'; detail?: string };

export async function authorizePush(
  callerId: string,
  targetUserId: string,
  isActiveLink: ActiveLinkLookup
): Promise<PushAuthorization> {
  if (!callerId || !targetUserId) return { ok: false, error: 'forbidden' };
  if (callerId === targetUserId) return { ok: true, direction: 'self' };

  const asCoach = await isActiveLink(callerId, targetUserId);
  if (asCoach.error) return { ok: false, error: 'unavailable', detail: asCoach.error };
  if (asCoach.active) return { ok: true, direction: 'coach_to_client' };

  const asClient = await isActiveLink(targetUserId, callerId);
  if (asClient.error) return { ok: false, error: 'unavailable', detail: asClient.error };
  if (asClient.active) return { ok: true, direction: 'client_to_coach' };

  return { ok: false, error: 'forbidden' };
}
