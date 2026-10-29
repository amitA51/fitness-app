// ============================================================================
// NativePushTapBridge — a tapped iPhone notification opens its conversation.
// ----------------------------------------------------------------------------
// Mount ONCE inside the router (it needs useNavigate). Renders nothing; does
// nothing outside the iOS app. The notification's `url` is the MessageThread
// route the sender chose (/my-coach/messages/:coachId, /coach/messages/:clientId)
// and is checked to be an in-app path before navigating.
// ============================================================================

import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { installPushTapHandler } from '../../services/push/nativePush';

export function NativePushTapBridge() {
  const navigate = useNavigate();

  useEffect(() => {
    let cleanup: (() => void) | null = null;
    let alive = true;
    void installPushTapHandler((path) => navigate(path)).then((remove) => {
      if (alive) cleanup = remove;
      else remove();
    });
    return () => {
      alive = false;
      cleanup?.();
    };
  }, [navigate]);

  return null;
}

export default NativePushTapBridge;
