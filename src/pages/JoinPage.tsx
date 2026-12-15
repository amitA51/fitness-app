import { AlertCircle, ShieldAlert, UserPlus } from 'lucide-react';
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
import { peekLinkedCoach } from '../services/coach/invitePeek';
import { type AcceptResult, acceptInvite } from '../services/coach/inviteService';
import { withTimeout } from '../utils/withTimeout';
import { inviteErrorMessage } from './coach/useAcceptInvite';

/** How long the invite screen spins before offering a retry. Accepting runs
 * real work in an edge function, so this is longer than a plain read's cap. */
const ACCEPT_WAIT_MS = 15_000;

function getCode(urlCode: string) {
  return urlCode || getPendingInviteCode() || '';
}

function JoinShell({ children }: { children: React.ReactNode }) {
  return (
    <main
      id="main-content"
      dir="rtl"
      lang="he"
      className="min-h-screen min-h-[100dvh] flex items-center justify-center px-5 py-8"
      style={{ background: 'var(--fs-bg)' }}
    >
      <div
        className="w-full flex flex-col items-center gap-4 text-center"
        style={{
          maxWidth: 420,
          background: 'var(--fs-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: 'var(--radius-asymmetric)',
          boxShadow: 'var(--shadow-card)',
          padding: '28px 24px',
        }}
      >
        {children}
      </div>
    </main>
  );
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
      <main
        id="main-content"
        className="flex items-center justify-center min-h-screen min-h-[100dvh]"
        style={{ background: 'var(--fs-bg)' }}
        dir="rtl"
        lang="he"
      >
        <output aria-live="polite" aria-label="טוען הזמנה">
          <LoadingSpinner />
        </output>
      </main>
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
    <JoinShell>
      <div
        aria-hidden="true"
        className="flex items-center justify-center size-14"
        style={{
          borderRadius: 'var(--radius-asymmetric)',
          background: 'var(--fs-accent)',
          color: 'var(--color-ink-on-accent)',
        }}
      >
        <UserPlus size={26} />
      </div>
      <h1
        style={{
          fontFamily: 'var(--font-display)',
          fontWeight: 600,
          fontSize: 22,
          color: 'var(--fs-ink)',
          margin: 0,
        }}
      >
        הוזמנתם להתחבר למאמן
      </h1>
      <p
        style={{
          fontFamily: 'var(--font-body)',
          fontSize: 15,
          color: 'var(--fs-muted)',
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
          maxWidth: 360,
          lineHeight: 1.6,
          margin: 0,
        }}
      >
        אחרי ההצטרפות המאמן יראה את האימונים, המשקל והתזונה שתתעדו, ויוכל לשלוח לכם תוכניות. אפשר
        להתנתק מהמאמן בכל רגע.
      </p>
      <div className="flex flex-col gap-2 w-full mt-2">
        <Button
          variant="primary"
          fullWidth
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
          <Button variant="ghost" fullWidth onClick={() => navigate('/', { replace: true })}>
            לא עכשיו
          </Button>
        )}
      </div>
    </JoinShell>
  );
}

function AuthenticatedJoinPage({ code }: { code: string }) {
  const navigate = useNavigate();
  const { isCoach, loading: coachLoading } = useCoach();

  // Loading state while coach status resolves
  if (coachLoading) {
    return (
      <main
        id="main-content"
        className="flex items-center justify-center min-h-screen min-h-[100dvh]"
        style={{ background: 'var(--fs-bg)' }}
        dir="rtl"
        lang="he"
      >
        <output aria-live="polite" aria-label="בודקים את פרטי החשבון">
          <LoadingSpinner />
        </output>
      </main>
    );
  }

  // Coach account opened an invite link — explain instead of silently bouncing.
  if (isCoach) {
    return (
      <JoinShell>
        <div
          aria-hidden="true"
          className="flex items-center justify-center size-14"
          style={{
            borderRadius: 'var(--radius-asymmetric)',
            background: 'var(--color-warning-muted)',
            color: 'var(--fs-warn)',
          }}
        >
          <ShieldAlert size={26} />
        </div>
        <h1
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 600,
            fontSize: 22,
            color: 'var(--fs-ink)',
            margin: 0,
          }}
        >
          חשבון מאמן לא יכול להתחבר למאמן אחר
        </h1>
        <p
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 15,
            color: 'var(--fs-muted)',
            lineHeight: 1.6,
            margin: 0,
          }}
        >
          ההזמנה הזו מיועדת למתאמנים. כדי לקבל אותה, יש להתחבר עם חשבון מתאמן.
        </p>
        <Button
          variant="primary"
          fullWidth
          onClick={() => {
            // A coach can never consume a trainee invite: drop the continuation
            // so the router stops sending them back here.
            clearInviteContinuation();
            navigate('/coach', { replace: true });
          }}
        >
          למרכז המאמן
        </Button>
      </JoinShell>
    );
  }

  // No code at all
  if (!code) {
    return (
      <JoinShell>
        <p
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 16,
            color: 'var(--fs-muted)',
            margin: 0,
          }}
        >
          לא נמצא קוד הזמנה
        </p>
        <Button
          variant="ghost"
          fullWidth
          onClick={() => {
            clearInviteContinuation();
            navigate('/');
          }}
        >
          חזרה
        </Button>
      </JoinShell>
    );
  }

  return <TraineeInviteAcceptor key={code} code={code} />;
}

function TraineeInviteAcceptor({ code }: { code: string }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  // The accept request still running, if any. A retry after a slow-server
  // timeout joins it instead of sending the same invite a second time.
  const pendingRef = useRef<Promise<AcceptResult> | null>(null);
  const joinedRef = useRef(false);
  const mountedRef = useRef(true);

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

  // Single accept path, callable from both the auto-run mount effect and retry CTA.
  // The spinner waits ACCEPT_WAIT_MS at most; after that the screen offers a
  // retry, and if the original request still lands while it is open, the join
  // completes on its own.
  const executeAccept = useCallback(async () => {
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

  useEffect(() => {
    mountedRef.current = true;
    void executeAccept();
    return () => {
      mountedRef.current = false;
    };
  }, [executeAccept]);

  const handleRetry = () => {
    setError('');
    setBusy(true);
    void executeAccept();
  };

  if (busy) {
    return (
      <main
        id="main-content"
        className="flex items-center justify-center min-h-screen min-h-[100dvh]"
        style={{ background: 'var(--fs-bg)' }}
        dir="rtl"
        lang="he"
      >
        <output aria-live="polite" aria-label="מאשרים את ההזמנה">
          <LoadingSpinner />
        </output>
      </main>
    );
  }

  return (
    <JoinShell>
      <div
        aria-hidden="true"
        className="flex items-center justify-center size-14"
        style={{
          borderRadius: 'var(--radius-asymmetric)',
          background: 'var(--color-error-muted)',
          color: 'var(--color-error)',
        }}
      >
        <AlertCircle size={26} />
      </div>
      <p
        role="alert"
        style={{
          fontFamily: 'var(--font-body)',
          fontSize: 16,
          color: 'var(--color-error)',
          margin: 0,
        }}
      >
        {error}
      </p>
      <p
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: 12,
          color: 'var(--fs-muted)',
          margin: 0,
        }}
      >
        קוד:{' '}
        <bdi dir="ltr" style={{ letterSpacing: '-0.01em' }}>
          {code}
        </bdi>
      </p>
      <div className="flex flex-col items-center gap-2 w-full mt-2">
        <Button variant="primary" fullWidth onClick={handleRetry}>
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
    </JoinShell>
  );
}
