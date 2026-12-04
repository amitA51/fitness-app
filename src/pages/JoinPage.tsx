import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { showToast } from '../components/ui/GlobalToast';
import LoadingSpinner from '../components/ui/LoadingSpinner';
import { useAuth } from '../contexts/AuthContext';
import { useCoach } from '../contexts/CoachContext';
import { trackFunnel } from '../services/analytics/funnel';
import {
  clearInviteContinuation,
  getPendingInviteCode,
  rememberInviteContinuation,
  rememberJoinedCoach,
} from '../services/authContinuation';
import { type AcceptResult, acceptInvite } from '../services/coach';
import { peekLinkedCoach } from '../services/coach/invitePeek';
import { withTimeout } from '../utils/withTimeout';
import { inviteErrorMessage } from './coach/useAcceptInvite';

/** How long the invite screen spins before offering a retry. Accepting runs
 * real work in an edge function, so this is longer than a plain read's cap. */
const ACCEPT_WAIT_MS = 15_000;

function getCode(urlCode: string) {
  return urlCode || getPendingInviteCode() || '';
}

export default function JoinPage() {
  const [params] = useSearchParams();
  const { status } = useAuth();
  const code = getCode(params.get('code')?.trim().toUpperCase() || '');

  // Remember the invite for the sign-in round trip. Not for a guest: inside the
  // app shell a stored continuation redirects every screen back to /join, so a
  // guest who chooses "לא עכשיו" would be stuck here. A guest's invite is
  // remembered when they tap sign up.
  useEffect(() => {
    if (status === 'unauthenticated' && code) {
      rememberInviteContinuation(code);
    }
  }, [status, code]);

  if (status === 'loading') {
    return (
      <div className="flex items-center justify-center min-h-screen min-h-[100dvh]" dir="rtl">
        <LoadingSpinner />
      </div>
    );
  }

  // A guest has no cloud account, so the accept call can only fail. They get
  // the same "sign up first" screen as a visitor, instead of a server error.
  if (status === 'unauthenticated' || status === 'guest') {
    return <SignInToJoin code={code} fromGuest={status === 'guest'} />;
  }

  return <AuthenticatedJoinPage code={code} />;
}

function SignInToJoin({ code, fromGuest }: { code: string; fromGuest: boolean }) {
  const navigate = useNavigate();
  const { clearGuest } = useAuth();

  return (
    <div
      className="flex flex-col items-center justify-center min-h-screen min-h-[100dvh] gap-4 px-6"
      dir="rtl"
    >
      <h1
        style={{
          fontFamily: 'var(--font-display)',
          fontSize: 22,
          color: 'var(--fs-ink)',
          textAlign: 'center',
        }}
      >
        הוזמנתם להתחבר למאמן
      </h1>
      <p
        style={{
          fontFamily: 'var(--font-body)',
          fontSize: 15,
          color: 'var(--fs-muted)',
          textAlign: 'center',
          maxWidth: 360,
          lineHeight: 1.6,
          margin: 0,
        }}
      >
        כדי לקבל את ההזמנה, יש להירשם או להתחבר קודם.
      </p>
      <p
        style={{
          fontFamily: 'var(--font-body)',
          fontSize: 13,
          color: 'var(--fs-muted)',
          textAlign: 'center',
          maxWidth: 360,
          lineHeight: 1.6,
          margin: 0,
        }}
      >
        אחרי ההצטרפות המאמן יראה את האימונים, המשקל והתזונה שתתעדו, ויוכל לשלוח לכם תוכניות. אפשר
        להתנתק מהמאמן בכל רגע.
      </p>
      <Button
        variant="primary"
        onClick={() => {
          const redirect = rememberInviteContinuation(code);
          navigate(`/login?next=${encodeURIComponent(redirect ?? '/join')}`);
          // Leaving guest mode is what brings up the sign-in screen.
          if (fromGuest) clearGuest();
        }}
      >
        הרשמה / התחברות
      </Button>
      {fromGuest && (
        <Button variant="ghost" onClick={() => navigate('/', { replace: true })}>
          לא עכשיו
        </Button>
      )}
    </div>
  );
}

function AuthenticatedJoinPage({ code }: { code: string }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { isCoach, loading: coachLoading } = useCoach();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const didRun = useRef(false);
  // The accept request still running, if any. A retry after a slow-server
  // timeout joins it instead of sending the same invite a second time.
  const pendingRef = useRef<Promise<AcceptResult> | null>(null);
  const joinedRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleResult = useCallback(
    async (res: AcceptResult) => {
      if (joinedRef.current) return;
      if (res.ok) {
        joinedRef.current = true;
        trackFunnel('coach_invite_accepted');
        // A brand-new account has not done onboarding yet, and clearing the
        // continuation below hands the screen to it, unmounting the app shell
        // and its toast host. Leave onboarding a note of who was joined, with
        // the coach's name when it can be read in time (PEEK_WAIT_MS).
        const firstRun = localStorage.getItem('onboarding_completed') !== 'true';
        if (firstRun && user) {
          const coach = await peekLinkedCoach({ coachId: res.coachId });
          rememberJoinedCoach({
            userId: user.id,
            coachId: res.coachId ?? coach?.coachId ?? '',
            coachName: coach?.name ?? null,
          });
        }
        // The continuation has been consumed: clear it so the router stops
        // redirecting back to /join and a brand-new account can reach onboarding.
        // Done even when a late answer lands after the user left this screen.
        clearInviteContinuation();
        // Onboarding says "מחוברים ל..." itself; the toast is for an account
        // that stays in the app shell.
        if (!firstRun) showToast('התחברתם למאמן', 'success');
        // Only move the user if they are still here; never yank them elsewhere.
        if (mountedRef.current) navigate('/my-coach', { replace: true });
      } else if (mountedRef.current) {
        setError(inviteErrorMessage(res.error));
      }
    },
    [navigate, user]
  );

  // Single accept path, callable from both the auto-run effect and the retry CTA.
  // The spinner waits ACCEPT_WAIT_MS at most; after that the screen offers a
  // retry, and if the original request still lands while it is open, the join
  // completes on its own.
  const runAccept = useCallback(async () => {
    setError('');
    setBusy(true);
    if (!pendingRef.current) {
      const started: Promise<AcceptResult> = acceptInvite(code)
        .catch((): AcceptResult => ({ ok: false, error: 'server' }))
        .finally(() => {
          if (pendingRef.current === started) pendingRef.current = null;
        });
      pendingRef.current = started;
    }
    const request = pendingRef.current;
    try {
      const res = await withTimeout(request, ACCEPT_WAIT_MS, 'acceptInvite');
      // The spinner stays up while a successful join reads the coach's name.
      await handleResult(res);
      if (mountedRef.current) setBusy(false);
    } catch {
      void request.then((late) => {
        if (late.ok) void handleResult(late);
      });
      if (!mountedRef.current) return;
      setBusy(false);
      setError('השרת לא הגיב בזמן. נסו שוב בעוד רגע.');
    }
  }, [code, handleResult]);

  // Signed in: auto-accept. Coaches never auto-accept — a coach has no coach of
  // their own (the edge function rejects them too; this is the friendly
  // client-side gate for invite deep links).
  useEffect(() => {
    if (coachLoading || isCoach) return;
    if (code && !didRun.current) {
      didRun.current = true;
      void runAccept();
    }
  }, [code, coachLoading, isCoach, runAccept]);

  // Loading state
  if (coachLoading || busy) {
    return (
      <div className="flex items-center justify-center min-h-screen min-h-[100dvh]" dir="rtl">
        <LoadingSpinner />
      </div>
    );
  }

  // Coach account opened an invite link — explain instead of silently bouncing.
  if (isCoach) {
    return (
      <div
        className="flex flex-col items-center justify-center min-h-screen min-h-[100dvh] gap-4 px-6"
        dir="rtl"
      >
        <h1
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: 22,
            color: 'var(--fs-ink)',
          }}
        >
          חשבון מאמן לא יכול להתחבר למאמן אחר
        </h1>
        <p
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 15,
            color: 'var(--fs-muted)',
            textAlign: 'center',
          }}
        >
          ההזמנה הזו מיועדת למתאמנים. כדי לקבל אותה, יש להתחבר עם חשבון מתאמן.
        </p>
        <Button
          variant="primary"
          onClick={() => {
            // A coach can never consume a trainee invite: drop the continuation
            // so the router stops sending them back here.
            clearInviteContinuation();
            navigate('/coach', { replace: true });
          }}
        >
          למרכז המאמן
        </Button>
      </div>
    );
  }

  // Error state (authenticated but invite failed)
  if (error) {
    const retry = () => {
      didRun.current = false;
      void runAccept();
    };
    return (
      <div
        className="flex flex-col items-center justify-center min-h-screen min-h-[100dvh] gap-4 px-6"
        dir="rtl"
      >
        <p
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 16,
            color: 'var(--color-error)',
            textAlign: 'center',
          }}
        >
          {error}
        </p>
        {code && (
          <p
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 12,
              color: 'var(--fs-muted)',
            }}
          >
            קוד:{' '}
            <bdi dir="ltr" style={{ letterSpacing: '-0.01em' }}>
              {code}
            </bdi>
          </p>
        )}
        <div className="flex flex-col items-center gap-2 w-full max-w-xs">
          <Button variant="primary" fullWidth onClick={retry}>
            נסו שוב
          </Button>
          <Button
            variant="ghost"
            fullWidth
            onClick={() => {
              // Abandoning the deep link must release the continuation, or the
              // router keeps returning the user to this failing screen.
              clearInviteContinuation();
              navigate('/my-coach');
            }}
          >
            להזין קוד ידנית
          </Button>
        </div>
      </div>
    );
  }

  // No code at all
  return (
    <div
      className="flex flex-col items-center justify-center min-h-screen min-h-[100dvh] gap-4 px-6"
      dir="rtl"
    >
      <p
        style={{
          fontFamily: 'var(--font-body)',
          fontSize: 16,
          color: 'var(--fs-muted)',
        }}
      >
        לא נמצא קוד הזמנה
      </p>
      <Button
        variant="ghost"
        onClick={() => {
          clearInviteContinuation();
          navigate('/');
        }}
      >
        חזרה
      </Button>
    </div>
  );
}
