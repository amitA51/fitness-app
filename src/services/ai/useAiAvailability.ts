// ============================================================================
// useAiAvailability — shared availability & guest/offline gate for AI surfaces
// ============================================================================
// Checks Supabase configuration, signed-in user session, and browser network
// connectivity so every AI surface (Coach, Meal Parser, Exercise Q&A, Workout
// Builder, Exercise Swapper, Debriefs) gates consistently before asking for
// consent or hitting ai-chat (which rejects anonymous callers with 401).

import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { isSupabaseConfigured } from '../../lib/supabase';

export type AiAvailabilityReason = 'ok' | 'guest' | 'offline' | 'unconfigured';

export interface AiAvailability {
  available: boolean;
  reason: AiAvailabilityReason;
  isGuest: boolean;
  isOffline: boolean;
}

function readNavigatorOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

export function useAiAvailability(): AiAvailability {
  const { user } = useAuth();
  const [online, setOnline] = useState<boolean>(readNavigatorOnline);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return useMemo<AiAvailability>(() => {
    const configured = isSupabaseConfigured();
    const isGuest = !user;
    const isOffline = !online;

    let reason: AiAvailabilityReason;
    if (!configured) {
      reason = 'unconfigured';
    } else if (isGuest) {
      reason = 'guest';
    } else if (isOffline) {
      reason = 'offline';
    } else {
      reason = 'ok';
    }

    return {
      available: reason === 'ok',
      reason,
      isGuest,
      isOffline,
    };
  }, [user, online]);
}
