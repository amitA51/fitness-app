// ============================================================================
// COACH PLATFORM — shared pure helpers (date formatting + back navigation)
// ============================================================================

/**
 * Resolve the logical PARENT path for a deep coach/trainee leaf, used as the
 * back target on a COLD entry (deep-link / push notification) where there is no
 * in-app history to pop. Pure + exported so it can be unit-tested in isolation.
 *
 *   /coach/messages/:otherId        → /coach/messages
 *   /coach/clients/:id[/report]     → /coach/clients
 *   /coach/groups/:groupId/chat     → /coach   (groups list lives under the home tab)
 *   /coach/invites, /coach/groups   → /coach
 *   /my-coach/messages|groups/...   → /my-coach (trainee side of the shared shell)
 *   anything else                   → /coach
 */
export function resolveCoachBackTarget(pathname: string): string {
  if (pathname.startsWith('/my-coach')) return '/my-coach';
  if (pathname.startsWith('/coach/messages')) return '/coach/messages';
  if (pathname.startsWith('/coach/clients')) return '/coach/clients';
  return '/coach';
}

export const EMPTY_DASH = '—';

export const formatDate = (iso?: string | null): string => {
  if (!iso) return EMPTY_DASH;
  try {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return EMPTY_DASH;
    return parsed.toLocaleDateString('he-IL', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
    });
  } catch {
    return EMPTY_DASH;
  }
};
