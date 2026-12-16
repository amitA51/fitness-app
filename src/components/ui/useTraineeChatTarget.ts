import { useEffect, useState } from 'react';
import { COACH_LINK_STATE_EVENT } from '../../services/coach/coachLinkEvents';
import { getCoachLinkState } from '../../services/coach/coachLinkState';

// Hash anchor MyCoach scrolls to when a trainee with multiple coaches taps the
// "הודעות" entry — lands them on the coaches list so they can pick a thread.
const COACHES_LIST_HASH = '#coaches';

/**
 * Resolve the trainee's chat deep-link target from their active coaches:
 *   - exactly one  -> straight into that 1-to-1 thread
 *   - two or more  -> MyCoach scrolled to the coaches list (pick a coach there)
 *   - none / error -> null, so the chat entry is omitted entirely
 *
 * Reads the shared, cached coach-link probe (the unread badge uses the same one)
 * instead of issuing its own listMyCoaches request on every mount.
 */
export function useTraineeChatTarget(enabled: boolean): string | null {
  const [coachIds, setCoachIds] = useState<readonly string[]>([]);

  useEffect(() => {
    if (!enabled) return;
    let active = true;

    const applyLink = (ids: readonly string[]) => {
      setCoachIds((prev) => (prev.length === 0 && ids.length === 0 ? prev : ids));
    };

    const handleLinkChange = () => {
      void getCoachLinkState()
        .then((link) => {
          if (active && link) applyLink(link.coachIds);
        })
        .catch(() => {
          /* offline / pre-migration — keep chat entry hidden */
        });
    };

    void getCoachLinkState()
      .then((link) => {
        if (active && link) applyLink(link.coachIds);
      })
      .catch(() => {
        /* offline / pre-migration — keep chat entry hidden */
      });

    window.addEventListener(COACH_LINK_STATE_EVENT, handleLinkChange);
    return () => {
      active = false;
      window.removeEventListener(COACH_LINK_STATE_EVENT, handleLinkChange);
    };
  }, [enabled]);

  if (!enabled) return null;
  if (coachIds.length === 1 && coachIds[0]) return `/my-coach/messages/${coachIds[0]}`;
  if (coachIds.length > 1) return `/my-coach${COACHES_LIST_HASH}`;
  return null;
}
