import { useCallback, useMemo, useState } from 'react';
import { SIGN_OUT_STEP_TIMEOUT_MS, settlesWithin } from '../../../services/authErrors';
import { signOut } from '../../../services/supabaseAuth';
import { logger } from '../../../utils/logger';

interface SignOutRisk {
  changes: number;
  sessions: number;
  records: number;
}

const EMPTY_RISK: SignOutRisk = { changes: 0, sessions: 0, records: 0 };

/**
 * Wait for one flush step, bounded so a slow/overloaded server never stalls
 * the sign-out tap for minutes. Anything not pushed in time is still counted
 * by the guard below, so the warning remains accurate.
 */
async function flushStep(label: string, step: () => Promise<unknown>): Promise<void> {
  const task = step().catch((err: unknown) => {
    logger.app.warn(`handleSignOut: ${label} failed`, err);
  });
  if (!(await settlesWithin(task, SIGN_OUT_STEP_TIMEOUT_MS))) {
    logger.app.warn(`handleSignOut: ${label} did not finish in time`);
  }
}

function buildSignOutDescription({ changes, sessions, records }: SignOutRisk): string {
  if (sessions === 0 && records === 0) {
    return 'יש שינויים שטרם סונכרנו לענן — להתנתק בכל זאת? שינויים שלא סונכרנו יימחקו.';
  }
  const parts: string[] = [];
  if (sessions > 0) {
    parts.push(
      sessions === 1
        ? 'במכשיר שמור אימון אחד שטרם הגיע לענן.'
        : `במכשיר שמורים ${sessions} אימונים שטרם הגיעו לענן.`
    );
  }
  if (records > 0) {
    if (sessions > 0) {
      parts.push(
        records === 1
          ? 'שמורה גם רשומה אחת נוספת שטרם הגיעה לענן.'
          : `שמורות גם ${records} רשומות נוספות שטרם הגיעו לענן.`
      );
    } else {
      parts.push(
        records === 1
          ? 'במכשיר שמורה רשומה אחת שטרם הגיעה לענן.'
          : `במכשיר שמורות ${records} רשומות שטרם הגיעו לענן.`
      );
    }
  }
  if (changes > 0) {
    parts.push('יש גם שינויים נוספים שטרם סונכרנו.');
  }
  parts.push('אם תתנתקו כעת הנתונים האלה יימחקו — בטלו וסנכרנו קודם.');
  return parts.join(' ');
}

/**
 * Sign-out data-loss guard for Settings.
 * Flushes unsynced ledger + offline queue (time-bounded), inspects what still
 * lives only on this device (active queue, held/dead-letter, unsynced sessions
 * and other ledgered records), and warns the user by naming what is at risk
 * before wiping local storage.
 */
export function useSignOutGuard(onSignedOut: () => void) {
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutRisk, setSignOutRisk] = useState<SignOutRisk>(EMPTY_RISK);

  const performSignOut = useCallback(async () => {
    setSigningOut(true);
    try {
      await signOut();
    } catch (err) {
      logger.app.warn('handleSignOut: signOut threw', err);
    }
    onSignedOut();
    window.location.reload();
  }, [onSignedOut]);

  const handleSignOut = useCallback(async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      const { getDeadLetterCount, getQueueDepth, processQueue } = await import(
        '../../../services/offlineQueue'
      );
      const { flushUnsyncedSessions, getUnsyncedRecordCounts } = await import(
        '../../../services/sessionDb'
      );

      if (navigator.onLine) {
        await flushStep('unsynced-ledger flush', flushUnsyncedSessions);
      }

      let depth = await getQueueDepth();
      if (depth > 0 && navigator.onLine) {
        await flushStep('offline-queue flush', processQueue);
        depth = await getQueueDepth();
      }

      const held = await getDeadLetterCount();
      const unsynced = await getUnsyncedRecordCounts();
      if (depth + held + unsynced.total > 0) {
        setSignOutRisk({
          changes: depth + held,
          sessions: unsynced.sessions,
          records: unsynced.others,
        });
        setShowSignOutConfirm(true);
        setSigningOut(false);
        return;
      }
    } catch (err) {
      logger.app.warn('handleSignOut: offline-queue check failed', err);
    }
    await performSignOut();
  }, [performSignOut, signingOut]);

  const signOutDescription = useMemo(() => buildSignOutDescription(signOutRisk), [signOutRisk]);

  return {
    signingOut,
    showSignOutConfirm,
    setShowSignOutConfirm,
    signOutDescription,
    handleSignOut,
    performSignOut,
  };
}
